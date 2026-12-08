import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ensureConfig, saveKnowledgeGraph, saveMeta, type KnowledgeGraph } from "@understand-codebase/core";
import { afterEach, describe, expect, it } from "vitest";
import { createMcpHandlers } from "../tools.js";

const tempDirs: string[] = [];

function makeTempProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-mcp-"));
  tempDirs.push(dir);
  const graph: KnowledgeGraph = {
    version: "1.0.0",
    kind: "codebase",
    project: {
      name: "mcp-demo",
      languages: ["TypeScript"],
      frameworks: [],
      description: "MCP test project",
      analyzedAt: "2026-12-07T00:00:00.000Z",
      gitCommitHash: "",
    },
    nodes: [
      {
        id: "file:src/app.ts",
        type: "file",
        name: "app.ts",
        filePath: "src/app.ts",
        lineRange: [1, 10],
        summary: "Main application entry.",
        tags: ["entry"],
        complexity: "simple",
      },
    ],
    edges: [],
    layers: [{ id: "layer:core", name: "Core", description: "Core", nodeIds: ["file:src/app.ts"] }],
    tour: [],
  };
  saveKnowledgeGraph(dir, graph);
  saveMeta(dir, { analyzedAt: graph.project.analyzedAt, gitCommitHash: "", fileCount: 1 });
  ensureConfig(dir);
  return dir;
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe("@understand-codebase/mcp tools", () => {
  it("supports status, search, explain, diff, onboard, and dashboard tools", async () => {
    const dir = makeTempProject();
    const handlers = createMcpHandlers(dir);

    const status = handlers.status({ path: dir }) as { hasGraph: boolean; counts: { nodes: number } };
    expect(status.hasGraph).toBe(true);
    expect(status.counts.nodes).toBe(1);

    const search = handlers.search({ path: dir, query: "app", mode: "fuzzy" }) as { count: number };
    expect(search.count).toBe(1);

    const explain = handlers.explain({ path: dir, target: "app.ts" }) as { found: boolean };
    expect(explain.found).toBe(true);

    const diff = handlers.diff({ path: dir }) as { changedFiles: string[] };
    expect(Array.isArray(diff.changedFiles)).toBe(true);

    const onboard = handlers.onboard({ path: dir }) as { markdown: string };
    expect(onboard.markdown).toContain("mcp-demo");

    const dash = (await handlers.dashboard({ path: dir })) as { url: string; token: string };
    try {
      const res = await fetch(`${dash.url.split("/?")[0]}/knowledge-graph.json?token=${dash.token}`);
      expect(res.status).toBe(200);
    } finally {
      await handlers.closeAllDashboards();
    }
  });
});
