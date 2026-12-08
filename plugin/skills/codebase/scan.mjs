import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  analyzeRepository,
  ensureConfig,
  saveKnowledgeGraph,
  saveMeta,
} from "../../packages/core/dist/index.js";

function parseArgs(argv) {
  let targetPath = ".";
  const excludes = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--exclude" && i + 1 < argv.length) {
      const value = argv[++i];
      for (const item of value.split(",")) {
        const trimmed = item.trim();
        if (trimmed.length > 0) {
          excludes.push(trimmed);
        }
      }
    } else if (!arg.startsWith("-")) {
      targetPath = arg;
    }
  }

  return { targetPath, excludes };
}

export async function runScanCli(argv) {
  const { targetPath, excludes } = parseArgs(argv);
  const resolvedTarget = path.resolve(targetPath);

  if (!fs.existsSync(resolvedTarget) || !fs.statSync(resolvedTarget).isDirectory()) {
    throw new Error(`Target path is not an existing directory: ${resolvedTarget}`);
  }

  const { graph, diagnostics } = await analyzeRepository(resolvedTarget, {
    exclude: excludes,
  });

  for (const diag of diagnostics) {
    console.error(`[parse-warning] ${diag.filePath} (${diag.parserId}): ${diag.message}`);
  }

  const graphPath = saveKnowledgeGraph(resolvedTarget, graph);
  const fileCount = graph.nodes.filter((n) => Boolean(n.filePath && n.id.endsWith(`:${n.filePath}`))).length;

  saveMeta(resolvedTarget, {
    analyzedAt: graph.project.analyzedAt,
    gitCommitHash: graph.project.gitCommitHash,
    fileCount,
  });
  ensureConfig(resolvedTarget);

  return { graph, graphPath, diagnostics };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  runScanCli(process.argv.slice(2))
    .then(({ graph, graphPath }) => {
      console.log(
        `Analyzed ${graph.nodes.length} nodes and ${graph.edges.length} edges for "${graph.project.name}" -> ${graphPath}`
      );
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    });
}
