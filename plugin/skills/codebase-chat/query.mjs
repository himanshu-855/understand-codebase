import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  answerFromGraph,
  checkGraphStaleness,
  getUcDir,
  readJsonIfExists,
} from "../../packages/core/dist/index.js";

export function runChatCli(targetPath = ".", question = "") {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const graph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  if (!graph) {
    throw new Error(`Missing knowledge-graph.json in ${ucDir}. Run /codebase first.`);
  }
  const staleness = checkGraphStaleness(resolved);
  return { ...answerFromGraph(graph, question), staleness };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const target = process.argv[2] ?? ".";
    const question = process.argv.slice(3).join(" ");
    const res = runChatCli(target, question);
    if (res.staleness.stale) {
      console.error(
        `[understand-codebase] Warning: knowledge graph is stale (${res.staleness.reason ?? "changes detected"}). Run /codebase to update.`
      );
    }
    console.log(res.answer);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
