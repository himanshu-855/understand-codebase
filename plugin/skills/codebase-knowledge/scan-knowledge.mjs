#!/usr/bin/env node
import path from "node:path";
import {
  parseKnowledgeWiki,
  resolveOutputLanguage,
  saveKnowledgeGraph,
  saveMeta,
  writeJsonAtomic,
} from "../../packages/core/dist/index.js";

function parseArgs(argv) {
  let wikiDir = process.cwd();
  let outDir = "";
  let language = "en";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out" && argv[i + 1]) {
      outDir = argv[++i];
    } else if (arg === "--language" && argv[i + 1]) {
      language = argv[++i];
    } else if (!arg.startsWith("-")) {
      wikiDir = arg;
    }
  }
  const resolvedWiki = path.resolve(wikiDir);
  const resolvedOut = outDir ? path.resolve(outDir) : resolvedWiki;
  return { wikiDir: resolvedWiki, outDir: resolvedOut, language: resolveOutputLanguage(language) };
}

function main() {
  const { wikiDir, outDir, language } = parseArgs(process.argv.slice(2));
  const graph = parseKnowledgeWiki(wikiDir);
  const outPath = saveKnowledgeGraph(outDir, graph);
  saveMeta(outDir, {
    analyzedAt: graph.project.analyzedAt,
    gitCommitHash: "",
    fileCount: graph.nodes.filter((n) => n.type === "article").length,
  });
  writeJsonAtomic(path.join(outDir, ".uc", "config.json"), {
    autoUpdate: false,
    outputLanguage: language,
  });
  console.log(
    JSON.stringify(
      {
        kind: graph.kind,
        nodeCount: graph.nodes.length,
        edgeCount: graph.edges.length,
        layerCount: graph.layers.length,
        outputPath: outPath,
      },
      null,
      2
    )
  );
}

main();
