import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createBatches } from "../batcher.js";
import type { KnowledgeGraph } from "../types.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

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

  it("targets 10-15 files per batch so a 120-file project needs 8-12 batches", () => {
    const graph = makeGraph(120);
    const plan = createBatches(graph);

    expect(plan.totalFiles).toBe(120);
    expect(plan.batches.length).toBeGreaterThanOrEqual(8);
    expect(plan.batches.length).toBeLessThanOrEqual(12);
    for (const batch of plan.batches) {
      expect(batch.filePaths.length).toBeLessThanOrEqual(15);
    }
  });

  it("caps batches by estimated total tokens when rootDir has large files", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-batch-tok-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });

    const graph = makeGraph(12);
    for (let i = 0; i < 12; i++) {
      const fp = `src/f${String(i).padStart(2, "0")}.ts`;
      // ~16KB = ~4000 tokens per file (except file 0 which is 48KB = ~12000 tokens alone)
      const size = i === 0 ? 48_000 : 16_000;
      fs.writeFileSync(path.join(dir, fp), "x".repeat(size), "utf8");
    }

    const plan = createBatches(graph, { rootDir: dir, maxBatchTokens: 10_000 });
    expect(plan.totalFiles).toBe(12);
    expect(plan.batches.length).toBeGreaterThanOrEqual(6);
    // File 0 alone exceeds maxBatchTokens -> gets a 1-file batch without stalling
    expect(plan.batches[0]!.filePaths).toEqual(["src/f00.ts"]);
    for (const batch of plan.batches.slice(1)) {
      expect(batch.filePaths.length).toBeLessThanOrEqual(2);
    }
  });
});
