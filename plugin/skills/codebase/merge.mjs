import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const DEFAULT_EDGE_WEIGHTS = {
  contains: 1.0,
  inherits: 0.9,
  implements: 0.9,
  calls: 0.8,
  exports: 0.8,
  defines_schema: 0.8,
  imports: 0.7,
  deploys: 0.7,
  migrates: 0.7,
  depends_on: 0.6,
  configures: 0.6,
  triggers: 0.6,
};

function normalizeId(rawId) {
  return String(rawId).replace(/\\/g, "/").trim();
}

function writeJsonAtomic(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const suffix = crypto.randomBytes(6).toString("hex");
  const tempPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${suffix}.tmp`);
  const serialized = `${JSON.stringify(data, null, 2)}\n`;
  try {
    fs.writeFileSync(tempPath, serialized, "utf8");
    fs.renameSync(tempPath, filePath);
  } catch (err) {
    if (fs.existsSync(tempPath)) {
      fs.rmSync(tempPath, { force: true });
    }
    throw err;
  }
}

function inferSourceStem(filePath) {
  let stem = filePath;
  for (const marker of ["/__tests__/", "/tests/", "/test/"]) {
    stem = stem.split(marker).join("/");
  }
  for (const prefix of ["__tests__/", "tests/", "test/"]) {
    if (stem.startsWith(prefix)) {
      stem = stem.slice(prefix.length);
    }
  }
  let name = path.posix.basename(stem);
  for (const suffix of [".test.", ".spec."]) {
    if (name.includes(suffix)) {
      name = name.replace(suffix, ".");
    }
  }
  if (name.startsWith("test_") && name.endsWith(".py")) {
    name = name.slice("test_".length);
  }
  if (name.endsWith("_test.py")) {
    name = `${name.slice(0, -"_test.py".length)}.py`;
  }
  if (name.endsWith("_test.go")) {
    name = `${name.slice(0, -"_test.go".length)}.go`;
  }
  return path.posix.basename(name, path.posix.extname(name)).toLowerCase();
}

function isTestFile(filePath) {
  const lower = filePath.toLowerCase();
  const base = path.posix.basename(lower);
  return (
    lower.includes("/__tests__/") ||
    lower.startsWith("__tests__/") ||
    lower.includes("/tests/") ||
    lower.startsWith("tests/") ||
    lower.includes("/test/") ||
    lower.startsWith("test/") ||
    base.includes(".test.") ||
    base.includes(".spec.") ||
    (base.startsWith("test_") && base.endsWith(".py")) ||
    base.endsWith("_test.py") ||
    base.endsWith("_test.go")
  );
}

export function mergeGraph(rootDir) {
  const resolvedRoot = path.resolve(rootDir);
  const ucDir = path.join(resolvedRoot, ".uc");
  const intermediateDir = path.join(ucDir, "intermediate");
  const graphPath = path.join(ucDir, "knowledge-graph.json");

  if (!fs.existsSync(graphPath)) {
    throw new Error(`Missing ${graphPath}`);
  }

  const graph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
  const warnings = [];

  // Parser-derived nodes are authoritative: agents cannot add, delete, or alter structural fields
  const nodesById = new Map();
  for (const node of graph.nodes ?? []) {
    const nid = normalizeId(node.id);
    node.id = nid;
    if (typeof node.filePath === "string") {
      node.filePath = node.filePath.replace(/\\/g, "/");
    }
    nodesById.set(nid, node);
  }

  // Apply project-description.json if present
  const descPath = path.join(intermediateDir, "project-description.json");
  if (fs.existsSync(descPath)) {
    try {
      const descData = JSON.parse(fs.readFileSync(descPath, "utf8"));
      if (descData && typeof descData === "object" && typeof descData.description === "string") {
        graph.project = graph.project ?? {};
        graph.project.description = descData.description.trim();
      }
    } catch (err) {
      warnings.push(`Invalid JSON in project-description.json: ${err.message}`);
    }
  }

  // Apply batch-*.json updates (never invent nodes/paths or alter structural fields)
  const extraEdges = [];
  if (fs.existsSync(intermediateDir)) {
    const batchFiles = fs
      .readdirSync(intermediateDir)
      .filter((f) => f.startsWith("batch-") && f.endsWith(".json") && f !== "batch-state.json")
      .sort();

    for (const batchFile of batchFiles) {
      let batchData;
      try {
        batchData = JSON.parse(fs.readFileSync(path.join(intermediateDir, batchFile), "utf8"));
      } catch (err) {
        warnings.push(`Invalid JSON in ${batchFile}: ${err.message}`);
        continue;
      }

      for (const upd of batchData?.nodeUpdates ?? []) {
        if (!upd || typeof upd !== "object" || Array.isArray(upd)) continue;
        const nid = normalizeId(upd.id ?? "");
        const targetNode = nodesById.get(nid);
        if (!targetNode) {
          warnings.push(`Rejected unknown/invented node ID '${nid}' in ${batchFile}`);
          continue;
        }
        if (typeof upd.summary === "string") {
          targetNode.summary = upd.summary.trim();
        }
        if (Array.isArray(upd.tags)) {
          targetNode.tags = [...new Set(upd.tags.map((t) => String(t).trim()).filter(Boolean))].sort();
        }
        if (upd.complexity === "simple" || upd.complexity === "moderate" || upd.complexity === "complex") {
          targetNode.complexity = upd.complexity;
        }
        if (typeof upd.languageNotes === "string" && upd.languageNotes.trim()) {
          targetNode.languageNotes = upd.languageNotes.trim();
        }
      }

      for (const edge of batchData?.edges ?? []) {
        if (edge && typeof edge === "object" && !Array.isArray(edge)) {
          extraEdges.push(edge);
        }
      }
    }
  }

  // Apply layers.json and tour.json if present, rejecting unknown node IDs
  const validIds = new Set(nodesById.keys());
  const layersPath = path.join(intermediateDir, "layers.json");
  if (fs.existsSync(layersPath)) {
    try {
      const layersData = JSON.parse(fs.readFileSync(layersPath, "utf8"));
      if (layersData && typeof layersData === "object" && Array.isArray(layersData.layers)) {
        const cleanedLayers = [];
        for (const layer of layersData.layers) {
          if (!layer || typeof layer !== "object" || Array.isArray(layer)) {
            warnings.push("Ignored non-object layer entry in layers.json");
            continue;
          }
          const kept = [];
          for (const rawId of layer.nodeIds ?? []) {
            const nid = normalizeId(rawId);
            if (!validIds.has(nid)) {
              warnings.push(`Rejected unknown node ID '${nid}' in layers.json`);
            } else if (!kept.includes(nid)) {
              kept.push(nid);
            }
          }
          cleanedLayers.push({ ...layer, nodeIds: kept });
        }
        graph.layers = cleanedLayers;
      }
    } catch (err) {
      warnings.push(`Invalid JSON in layers.json: ${err.message}`);
    }
  }

  const tourPath = path.join(intermediateDir, "tour.json");
  if (fs.existsSync(tourPath)) {
    try {
      const tourData = JSON.parse(fs.readFileSync(tourPath, "utf8"));
      if (tourData && typeof tourData === "object" && Array.isArray(tourData.tour)) {
        const cleanedTour = [];
        for (const step of tourData.tour) {
          if (!step || typeof step !== "object" || Array.isArray(step)) {
            warnings.push("Ignored non-object step entry in tour.json");
            continue;
          }
          const kept = [];
          for (const rawId of step.nodeIds ?? []) {
            const nid = normalizeId(rawId);
            if (!validIds.has(nid)) {
              warnings.push(`Rejected unknown node ID '${nid}' in tour.json`);
            } else if (!kept.includes(nid)) {
              kept.push(nid);
            }
          }
          cleanedTour.push({ ...step, nodeIds: kept });
        }
        graph.tour = cleanedTour;
      }
    } catch (err) {
      warnings.push(`Invalid JSON in tour.json: ${err.message}`);
    }
  }

  // Link test files to source files via tested_by
  const fileNodes = [...nodesById.values()].filter(
    (n) => n.filePath && n.id.endsWith(`:${n.filePath}`)
  );
  const nonTestByStem = new Map();
  for (const fn of fileNodes) {
    if (!isTestFile(fn.filePath)) {
      const stem = path.posix
        .basename(fn.filePath, path.posix.extname(fn.filePath))
        .toLowerCase();
      const list = nonTestByStem.get(stem) ?? [];
      list.push(fn.id);
      nonTestByStem.set(stem, list);
    }
  }

  const testEdges = [];
  for (const fn of fileNodes) {
    if (isTestFile(fn.filePath)) {
      const stem = inferSourceStem(fn.filePath);
      for (const srcId of nonTestByStem.get(stem) ?? []) {
        testEdges.push({
          source: srcId,
          target: fn.id,
          type: "tested_by",
          direction: "forward",
          weight: DEFAULT_EDGE_WEIGHTS.tested_by ?? 0.5,
        });
      }
    }
  }

  // Preserve parser-derived edges first; agent edges cannot overwrite or delete them
  const edgeMap = new Map();
  function addEdge(rawEdge, fromParser) {
    const src = normalizeId(rawEdge?.source ?? "");
    const dst = normalizeId(rawEdge?.target ?? "");
    const etype = String(rawEdge?.type ?? "related");
    const direction = String(rawEdge?.direction ?? "forward");
    if (!validIds.has(src) || !validIds.has(dst) || src === dst) {
      if (!fromParser) {
        warnings.push(`Rejected dangling/invalid agent edge ${src} -> ${dst}`);
      }
      return;
    }
    const key = `${src}|${dst}|${etype}|${direction}`;
    if (edgeMap.has(key)) return;
    let weight = rawEdge?.weight;
    if (typeof weight !== "number" || !Number.isFinite(weight) || weight < 0 || weight > 1) {
      weight = DEFAULT_EDGE_WEIGHTS[etype] ?? 0.5;
    }
    const edgeObj = {
      source: src,
      target: dst,
      type: etype,
      direction,
      weight,
    };
    if (typeof rawEdge?.description === "string" && rawEdge.description.trim()) {
      edgeObj.description = rawEdge.description.trim();
    }
    edgeMap.set(key, edgeObj);
  }

  for (const parserEdge of graph.edges ?? []) {
    addEdge(parserEdge, true);
  }
  for (const agentEdge of extraEdges) {
    addEdge(agentEdge, false);
  }
  for (const testEdge of testEdges) {
    addEdge(testEdge, true);
  }

  graph.nodes = [...nodesById.values()].sort((a, b) => a.id.localeCompare(b.id));
  graph.edges = [...edgeMap.values()].sort(
    (a, b) =>
      a.source.localeCompare(b.source) ||
      a.target.localeCompare(b.target) ||
      a.type.localeCompare(b.type)
  );

  const outPath = path.join(intermediateDir, "merged-graph.json");
  writeJsonAtomic(outPath, graph);

  // Merge code-lessons.json if present (rejecting invented file paths)
  const lessonsSrc = path.join(intermediateDir, "code-lessons.json");
  if (fs.existsSync(lessonsSrc)) {
    const knownPaths = new Set(
      [...nodesById.values()].map((n) => n.filePath).filter((fp) => typeof fp === "string")
    );
    try {
      const rawLessons = JSON.parse(fs.readFileSync(lessonsSrc, "utf8"));
      if (rawLessons && typeof rawLessons === "object" && !Array.isArray(rawLessons)) {
        const existingLessonsPath = path.join(ucDir, "code-lessons.json");
        const mergedLessons = {};
        if (fs.existsSync(existingLessonsPath)) {
          const loaded = JSON.parse(fs.readFileSync(existingLessonsPath, "utf8"));
          if (loaded && typeof loaded === "object" && !Array.isArray(loaded)) {
            for (const [k, v] of Object.entries(loaded)) {
              const nk = normalizeId(k);
              if (knownPaths.has(nk)) {
                mergedLessons[nk] = String(v);
              }
            }
          }
        }
        for (const [fp, lesson] of Object.entries(rawLessons)) {
          const nfp = normalizeId(fp);
          if (!knownPaths.has(nfp)) {
            warnings.push(`Rejected unknown filePath '${fp}' in code-lessons.json`);
          } else if (typeof lesson === "string") {
            mergedLessons[nfp] = lesson;
          }
        }
        writeJsonAtomic(existingLessonsPath, mergedLessons);
      }
    } catch (err) {
      warnings.push(`Invalid JSON in code-lessons.json: ${err.message}`);
    }
  }

  writeJsonAtomic(path.join(intermediateDir, "merge-warnings.json"), { warnings });
  return outPath;
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const target = path.resolve(process.argv[2] ?? ".");
  const outPath = mergeGraph(target);
  console.log(`Merged graph written to ${outPath}`);
}
