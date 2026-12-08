import { describe, expect, it } from "vitest";
import { createBatches } from "../batcher.js";
import type { KnowledgeGraph } from "../types.js";

function makeGraph(fileCount: number): KnowledgeGraph {
  const nodes = Array.from({ length: fileCount }, (_, i) => ({
    id: `file:src/f${String(i).padStart(2, "0")}.ts`,
    type: "file" as const,
    name: `f${i}.ts`,
    filePath: `src/f${String(i).padStart(2, "0")}.ts`,
    summary: "",
    tags: [],
    complexity: "simple" as const,
  }));

  const edges = [];
  for (let i = 0; i < fileCount - 1; i++) {
    if (i % 5 !== 4) {
      edges.push({
        source: nodes[i]!.id,
        target: nodes[i + 1]!.id,
        type: "imports" as const,
        direction: "forward" as const,
        weight: 0.7,
      });
    }
  }

  return {
    version: "1.0.0",
    kind: "codebase",
    project: {
      name: "batch-test",
      languages: ["TypeScript"],
      frameworks: [],
      description: "",
      analyzedAt: "2026-12-07T00:00:00.000Z",
      gitCommitHash: "",
    },
    nodes,
    edges,
    layers: [],
    tour: [],
  };
}

describe("batcher", () => {
  it("groups files into deterministic batches respecting 3..35 bounds", () => {
    const graph = makeGraph(42);
    const planA = createBatches(graph);
    const planB = createBatches(graph);

    expect(planA).toEqual(planB);
    expect(planA.totalFiles).toBe(42);
    expect(planA.batches.length).toBeGreaterThanOrEqual(2);
    for (const batch of planA.batches) {
      expect(batch.filePaths.length).toBeGreaterThanOrEqual(3);
      expect(batch.filePaths.length).toBeLessThanOrEqual(35);
    }

    const allFiles = planA.batches.flatMap((b) => b.filePaths).sort();
    expect(allFiles).toHaveLength(42);
  });
});
