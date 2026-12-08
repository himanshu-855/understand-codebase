import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ensureConfig,
  getUcDir,
  readJsonIfExists,
  saveKnowledgeGraph,
  saveMeta,
} from "../persistence.js";
import type { KnowledgeGraph } from "../types.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-persist-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("persistence", () => {
  it("writes knowledge-graph.json, meta.json, and config.json atomically without leaving temp files", () => {
    const dir = makeTempDir();
    const graph: KnowledgeGraph = {
      version: "1.0.0",
      kind: "codebase",
      project: {
        name: "demo",
        languages: ["TypeScript"],
        frameworks: [],
        description: "",
        analyzedAt: "2026-12-07T00:00:00.000Z",
        gitCommitHash: "",
      },
      nodes: [],
      edges: [],
      layers: [],
      tour: [],
    };

    const graphPath = saveKnowledgeGraph(dir, graph);
    const metaPath = saveMeta(dir, {
      analyzedAt: graph.project.analyzedAt,
      gitCommitHash: "",
      fileCount: 0,
    });
    const configPath = ensureConfig(dir);

    expect(fs.existsSync(graphPath)).toBe(true);
    expect(fs.existsSync(metaPath)).toBe(true);
    expect(fs.existsSync(configPath)).toBe(true);

    const ucEntries = fs.readdirSync(getUcDir(dir));
    expect(ucEntries.some((name) => name.endsWith(".tmp"))).toBe(false);
    expect(readJsonIfExists<KnowledgeGraph>(graphPath)).toEqual(graph);
  });
});
