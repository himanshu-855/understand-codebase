import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  getUcDir,
  readJsonIfExists,
  saveKnowledgeGraph,
  validateAndRepairGraph,
} from "../../packages/core/dist/index.js";

export function runValidateCli(targetPath = ".") {
  const resolved = path.resolve(targetPath);
  const ucDir = getUcDir(resolved);
  const mergedPath = path.join(ucDir, "intermediate", "merged-graph.json");
  const fallbackPath = path.join(ucDir, "knowledge-graph.json");
  const sourcePath = fs.existsSync(mergedPath) ? mergedPath : fallbackPath;

  const raw = readJsonIfExists(sourcePath);
  if (!raw) {
    throw new Error(`No graph found at ${sourcePath}`);
  }

  const result = validateAndRepairGraph(raw);
  if (!result.valid) {
    throw new Error(`Graph validation failed:\n${result.errors.join("\n")}`);
  }

  const emptySummaryNodes = result.graph.nodes
    .filter((n) => !n.summary || n.summary.trim().length === 0)
    .map((n) => n.id);
  if (emptySummaryNodes.length > 0) {
    throw new Error(
      `Validation failed: ${emptySummaryNodes.length} node(s) have empty summaries:\n${emptySummaryNodes.join("\n")}`
    );
  }

  const savedPath = saveKnowledgeGraph(resolved, result.graph);
  return { ...result, savedPath };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const { repairs, savedPath } = runValidateCli(process.argv[2] ?? ".");
    for (const repair of repairs) {
      console.log(`[repair] ${repair}`);
    }
    console.log(`Validated and saved graph -> ${savedPath}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
