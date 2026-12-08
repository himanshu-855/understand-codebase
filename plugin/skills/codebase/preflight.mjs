import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  analyzeRepository,
  classifyIncrementalChange,
  createBatches,
  getUcDir,
  loadFingerprints,
  readJsonIfExists,
  saveFingerprints,
  saveKnowledgeGraph,
  saveMeta,
  updateConfig,
  writeJsonAtomic,
} from "../../packages/core/dist/index.js";

function computeBatchHash(rootDir, batch) {
  const hash = crypto.createHash("sha256");
  for (const nid of [...batch.nodeIds].sort()) {
    hash.update(`node:${nid}\0`);
  }
  for (const fp of [...batch.filePaths].sort()) {
    const abs = path.join(rootDir, fp);
    hash.update(`file:${fp}\0`);
    if (fs.existsSync(abs)) {
      hash.update(fs.readFileSync(abs));
    }
    hash.update("\0");
  }
  return hash.digest("hex");
}

function clearOldIntermediate(interDir) {
  if (!fs.existsSync(interDir)) return;
  const staleExact = new Set([
    "batch-state.json",
    "layers.json",
    "tour.json",
    "project-description.json",
    "code-lessons.json",
    "merged-graph.json",
    "merge-warnings.json",
  ]);
  for (const entry of fs.readdirSync(interDir)) {
    if (staleExact.has(entry) || (entry.startsWith("batch-") && entry.endsWith(".json"))) {
      fs.rmSync(path.join(interDir, entry), { force: true });
    }
  }
}

export async function runPreflight(targetPath = ".", options = {}) {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const fullFlag = Boolean(options.full);

  const configUpdates = {};
  if (options.language !== undefined) configUpdates.outputLanguage = options.language;
  if (options.autoUpdate !== undefined) configUpdates.autoUpdate = options.autoUpdate;
  const config = updateConfig(resolved, configUpdates);

  const { graph, fingerprints } = await analyzeRepository(resolved, {
    exclude: options.exclude ?? [],
  });

  const prevFingerprints = fullFlag ? null : loadFingerprints(resolved);
  const existingGraph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  const plan = classifyIncrementalChange(prevFingerprints, fingerprints);

  const fileCount = graph.nodes.filter(
    (n) => n.filePath && n.id.endsWith(`:${n.filePath}`)
  ).length;

  if (plan.action === "skip" && existingGraph) {
    // Cosmetic or no changes: update metadata & fingerprints with 0 model calls
    saveMeta(resolved, {
      analyzedAt: graph.project.analyzedAt,
      gitCommitHash: graph.project.gitCommitHash,
      fileCount,
    });
    saveFingerprints(resolved, fingerprints);
    return { plan, batchesWritten: 0, config };
  }

  // Carry over existing summaries/tags/layers/tour for unchanged nodes when partial/architecture
  if (existingGraph && (plan.action === "partial" || plan.action === "architecture")) {
    const prevNodes = new Map((existingGraph.nodes ?? []).map((n) => [n.id, n]));
    const affectedSet = new Set(plan.affectedFiles);

    for (const node of graph.nodes) {
      if (node.filePath && affectedSet.has(node.filePath)) {
        continue;
      }
      const prev = prevNodes.get(node.id);
      if (prev) {
        node.summary = prev.summary ?? node.summary;
        node.tags = prev.tags ?? node.tags;
        node.complexity = prev.complexity ?? node.complexity;
        if (prev.languageNotes) node.languageNotes = prev.languageNotes;
      }
    }
    graph.project.description = existingGraph.project?.description ?? "";
    if (plan.action === "partial") {
      const currentIds = new Set(graph.nodes.map((n) => n.id));
      graph.layers = (existingGraph.layers ?? [])
        .map((layer) => ({
          ...layer,
          nodeIds: (layer.nodeIds ?? []).filter((id) => currentIds.has(id)),
        }))
        .filter((layer) => layer.nodeIds.length > 0);
      graph.tour = (existingGraph.tour ?? [])
        .map((step) => ({
          ...step,
          nodeIds: (step.nodeIds ?? []).filter((id) => currentIds.has(id)),
        }))
        .filter((step) => step.nodeIds.length > 0);
    }
  }

  saveKnowledgeGraph(resolved, graph);
  saveMeta(resolved, {
    analyzedAt: graph.project.analyzedAt,
    gitCommitHash: graph.project.gitCommitHash,
    fileCount,
  });

  const interDir = path.join(ucDir, "intermediate");
  fs.mkdirSync(interDir, { recursive: true });
  if (fullFlag) {
    clearOldIntermediate(interDir);
  }
  writeJsonAtomic(path.join(interDir, "incremental-plan.json"), plan);

  // Build batches ONLY for affected files when partial/architecture
  const fullBatchPlan = createBatches(graph);
  const affectedSet = new Set(plan.affectedFiles);
  const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));
  const filteredBatches = (
    plan.action === "full"
      ? fullBatchPlan.batches
      : fullBatchPlan.batches
          .map((b) => {
            const filePaths = b.filePaths.filter((fp) => affectedSet.has(fp));
            const fileSet = new Set(filePaths);
            const nodeIds = b.nodeIds.filter((id) => {
              const node = nodesById.get(id);
              return node?.filePath ? fileSet.has(node.filePath) : false;
            });
            return { ...b, filePaths, nodeIds };
          })
          .filter((b) => b.filePaths.length > 0)
  ).map((b) => ({
    ...b,
    batchHash: computeBatchHash(resolved, b),
  }));

  // Invalidate any stale batch-*.json whose hash no longer matches the current batch
  const statePath = path.join(interDir, "batch-state.json");
  const prevState = readJsonIfExists(statePath);
  if (prevState && typeof prevState === "object") {
    const retries = prevState.retries ?? {};
    const completedHashes = prevState.completedHashes ?? {};
    for (const b of filteredBatches) {
      if (completedHashes[b.batchId] !== b.batchHash) {
        const staleBatchFile = path.join(interDir, `${b.batchId}.json`);
        if (fs.existsSync(staleBatchFile)) {
          fs.rmSync(staleBatchFile, { force: true });
        }
        delete retries[b.batchId];
        delete completedHashes[b.batchId];
      }
    }
    writeJsonAtomic(statePath, { retries, completedHashes });
  } else {
    for (const b of filteredBatches) {
      const staleBatchFile = path.join(interDir, `${b.batchId}.json`);
      if (fs.existsSync(staleBatchFile)) {
        fs.rmSync(staleBatchFile, { force: true });
      }
    }
  }

  writeJsonAtomic(path.join(interDir, "batches.json"), {
    totalFiles: filteredBatches.reduce((acc, b) => acc + b.filePaths.length, 0),
    batches: filteredBatches,
  });

  return { plan, batchesWritten: filteredBatches.length, config };
}

function parsePreflightArgs(argv) {
  let target = ".";
  let full = false;
  let language;
  let autoUpdate;
  const exclude = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--full") {
      full = true;
    } else if (arg === "--auto-update") {
      autoUpdate = true;
    } else if (arg === "--no-auto-update") {
      autoUpdate = false;
    } else if (arg === "--language" && i + 1 < argv.length) {
      language = argv[++i];
    } else if (arg === "--exclude" && i + 1 < argv.length) {
      for (const item of argv[++i].split(",")) {
        const trimmed = item.trim();
        if (trimmed) exclude.push(trimmed);
      }
    } else if (!arg.startsWith("-")) {
      target = arg;
    }
  }
  return { target, full, language, autoUpdate, exclude };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const { target, full, language, autoUpdate, exclude } = parsePreflightArgs(
    process.argv.slice(2)
  );
  runPreflight(target, { full, language, autoUpdate, exclude })
    .then(({ plan, batchesWritten, config }) => {
      console.log(JSON.stringify({ ...plan, batchesWritten, config }, null, 2));
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
