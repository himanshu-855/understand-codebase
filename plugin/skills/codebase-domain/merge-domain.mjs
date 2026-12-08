#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  checkGraphStaleness,
  mergeDomainGraph,
  readJsonIfExists,
  writeJsonAtomic,
} from "../../packages/core/dist/index.js";

function parseArgs(argv) {
  let targetDir = process.cwd();
  let rawPath = "";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--raw" && argv[i + 1]) {
      rawPath = argv[++i];
    } else if (!arg.startsWith("-")) {
      targetDir = arg;
    }
  }
  return { targetDir: path.resolve(targetDir), rawPath };
}

function main() {
  const { targetDir, rawPath } = parseArgs(process.argv.slice(2));
  const ucDir = path.join(targetDir, ".uc");
  const graph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  if (!graph) {
    console.error(`[understand-codebase] No .uc/knowledge-graph.json found in ${targetDir}. Run /codebase first.`);
    process.exit(1);
  }

  const staleness = checkGraphStaleness(targetDir);
  if (staleness.stale) {
    console.error(`[understand-codebase] Warning: knowledge graph is stale (${staleness.reason}). Consider re-running /codebase.`);
  }

  const resolvedRawPath = rawPath
    ? path.resolve(rawPath)
    : path.join(ucDir, "intermediate", "domain-raw.json");
  if (!fs.existsSync(resolvedRawPath)) {
    console.error(`[understand-codebase] Raw domain input not found: ${resolvedRawPath}`);
    process.exit(1);
  }

  const rawInput = JSON.parse(fs.readFileSync(resolvedRawPath, "utf8"));
  const result = mergeDomainGraph(graph, rawInput);
  const outPath = path.join(ucDir, "domain-graph.json");
  writeJsonAtomic(outPath, result.domainGraph);

  console.log(
    JSON.stringify(
      {
        outputPath: outPath,
        domainCount: result.domainGraph.domains.length,
        flowCount: result.domainGraph.flows.length,
        stepCount: result.domainGraph.flows.reduce((sum, f) => sum + f.steps.length, 0),
        rejectedNodeIds: result.rejectedNodeIds,
        droppedSteps: result.droppedSteps,
        droppedFlows: result.droppedFlows,
        droppedDomains: result.droppedDomains,
      },
      null,
      2
    )
  );
}

main();
