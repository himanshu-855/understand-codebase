#!/usr/bin/env node
import path from "node:path";
import {
  parseFigmaDesign,
  resolveOutputLanguage,
  saveKnowledgeGraph,
  saveMeta,
  writeJsonAtomic,
} from "../../packages/core/dist/index.js";

function parseArgs(argv) {
  let figmaFile = "";
  let outDir = process.cwd();
  let language = "en";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--out" && argv[i + 1]) {
      outDir = argv[++i];
    } else if (arg === "--language" && argv[i + 1]) {
      language = argv[++i];
    } else if (!arg.startsWith("-") && !figmaFile) {
      figmaFile = arg;
    }
  }
  if (!figmaFile) {
    console.error("Usage: scan-figma.mjs <figma-json-file> [--out <dir>] [--language <code>]");
    process.exit(1);
  }
  return {
    figmaFile: path.resolve(figmaFile),
    outDir: path.resolve(outDir),
    language: resolveOutputLanguage(language),
  };
}

function main() {
  const { figmaFile, outDir, language } = parseArgs(process.argv.slice(2));
  const graph = parseFigmaDesign(figmaFile);
  const outPath = saveKnowledgeGraph(outDir, graph);
  saveMeta(outDir, {
    analyzedAt: graph.project.analyzedAt,
    gitCommitHash: "",
    fileCount: 1,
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
