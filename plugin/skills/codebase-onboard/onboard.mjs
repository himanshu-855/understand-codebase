import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  checkGraphStaleness,
  generateOnboardingGuide,
  getUcDir,
  readJsonIfExists,
} from "../../packages/core/dist/index.js";

export function runOnboardCli(targetPath = ".") {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const graph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  if (!graph) {
    throw new Error(`Missing knowledge-graph.json in ${ucDir}`);
  }
  const staleness = checkGraphStaleness(resolved);
  return { markdown: generateOnboardingGuide(graph), staleness };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const target = process.argv[2] ?? ".";
  const { markdown, staleness } = runOnboardCli(target);
  if (staleness.stale) {
    console.error(
      `[understand-codebase] Warning: knowledge graph is stale (${staleness.reason ?? "changes detected"}). Run /codebase to update.`
    );
  }
  console.log(markdown);
}
