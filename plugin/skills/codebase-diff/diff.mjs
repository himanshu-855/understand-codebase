import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  checkGraphStaleness,
  computeGitDiffOverlay,
  getUcDir,
  readJsonIfExists,
  saveDiffOverlay,
} from "../../packages/core/dist/index.js";

export function runDiffCli(targetPath = ".") {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const graph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  if (!graph) {
    throw new Error(`Missing knowledge-graph.json in ${ucDir}. Run /codebase first.`);
  }
  const staleness = checkGraphStaleness(resolved);
  const overlay = computeGitDiffOverlay(resolved, graph);
  const savedPath = saveDiffOverlay(resolved, overlay);
  return { overlay, savedPath, staleness };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const target = process.argv[2] ?? ".";
    const { overlay, savedPath, staleness } = runDiffCli(target);
    if (staleness.stale) {
      console.error(
        `[understand-codebase] Warning: knowledge graph is stale (${staleness.reason ?? "changes detected"}). Run /codebase to update.`
      );
    }
    console.log(JSON.stringify({ ...overlay, savedPath }, null, 2));
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
