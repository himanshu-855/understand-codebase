import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  createBatches,
  getUcDir,
  readJsonIfExists,
  reconcileBatchArtifacts,
  writeJsonAtomic,
} from "../../packages/core/dist/index.js";

export function runBatchCli(targetPath = ".") {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const graphPath = path.join(ucDir, "knowledge-graph.json");
  const graph = readJsonIfExists(graphPath);
  if (!graph) {
    throw new Error(`Missing knowledge-graph.json at ${graphPath}. Run scan.mjs first.`);
  }

  const interDir = path.join(ucDir, "intermediate");
  const outPath = path.join(interDir, "batches.json");
  const prevBatches = readJsonIfExists(outPath);
  const plan = createBatches(graph, {
    rootDir: resolved,
    existingBatches: prevBatches?.batches,
  });
  const batches = reconcileBatchArtifacts(resolved, interDir, plan.batches);
  const finalPlan = { ...plan, batches };
  writeJsonAtomic(outPath, finalPlan);
  return { plan: finalPlan, outPath };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const target = process.argv[2] ?? ".";
    if (!fs.existsSync(target)) {
      throw new Error(`Target directory not found: ${target}`);
    }
    const { plan, outPath } = runBatchCli(target);
    console.log(`Created ${plan.batches.length} batches for ${plan.totalFiles} files -> ${outPath}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
