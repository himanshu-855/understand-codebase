import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  checkGraphStaleness,
  generateOnboardingGuide,
  getUcDir,
  readJsonIfExists,
} from "../../packages/core/dist/index.js";

export function runOnboardCli(targetPath = ".", outPathOverride) {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const graph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  if (!graph) {
    throw new Error(`Missing knowledge-graph.json in ${ucDir}. Run /codebase first.`);
  }
  const staleness = checkGraphStaleness(resolved);
  const markdown = generateOnboardingGuide(graph);
  const outPath = outPathOverride
    ? path.resolve(outPathOverride)
    : path.join(ucDir, "onboarding.md");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, `${markdown}\n`, "utf8");
  return { markdown, outPath, staleness };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const args = process.argv.slice(2);
    let target = ".";
    let outOverride;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--out" && args[i + 1]) {
        outOverride = args[++i];
      } else if (!args[i].startsWith("-")) {
        target = args[i];
      }
    }
    const { markdown, outPath, staleness } = runOnboardCli(target, outOverride);
    if (staleness.stale) {
      console.error(
        `[understand-codebase] Warning: knowledge graph is stale (${staleness.reason ?? "changes detected"}). Run /codebase to update.`
      );
    }
    console.log(markdown);
    console.error(`[understand-codebase] Onboarding guide written to ${outPath}`);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
