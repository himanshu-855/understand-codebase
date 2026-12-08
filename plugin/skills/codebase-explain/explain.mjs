import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  checkGraphStaleness,
  explainTarget,
  getUcDir,
  readJsonIfExists,
} from "../../packages/core/dist/index.js";

export function runExplainCli(targetPath = ".", targetItem = "") {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const graph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  if (!graph) {
    throw new Error(`Missing knowledge-graph.json in ${ucDir}. Run /codebase first.`);
  }
  const staleness = checkGraphStaleness(resolved);
  return { explanation: explainTarget(graph, targetItem), staleness };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const target = process.argv[2] ?? ".";
    const item = process.argv[3] ?? "";
    const { explanation, staleness } = runExplainCli(target, item);
    if (staleness.stale) {
      console.error(
        `[understand-codebase] Warning: knowledge graph is stale (${resOrReason(staleness)}). Run /codebase to update.`
      );
    }
    if (!explanation) {
      console.error(`No matching node found for "${item}".`);
      process.exit(1);
    }
    console.log(explanation.markdown);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}

function resOrReason(staleness) {
  return staleness.reason ?? "changes detected";
}
