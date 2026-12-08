import fs from "node:fs";
import type http from "node:http";
import os from "node:os";
import path from "node:path";
import type { KnowledgeGraph } from "@understand-codebase/core";
import { afterEach, describe, expect, it } from "vitest";
import { startReadOnlyViewer } from "../index.js";

const tempFiles: string[] = [];
const servers: http.Server[] = [];

afterEach(async () => {
  for (const s of servers.splice(0)) {
    await new Promise<void>((resolve) => s.close(() => resolve()));
  }
  for (const f of tempFiles.splice(0)) {
    fs.rmSync(f, { recursive: true, force: true });
  }
});

describe("@understand-codebase/viewer", () => {
  it("serves an exported graph JSON read-only with token auth and no model", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-viewer-"));
    tempFiles.push(dir);
    const graphPath = path.join(dir, "graph.json");
    const graph: KnowledgeGraph = {
      version: "1.0.0",
      kind: "codebase",
      project: {
        name: "viewer-demo",
        languages: ["TypeScript"],
        frameworks: [],
        description: "Demo",
        analyzedAt: "2026-12-07T00:00:00.000Z",
        gitCommitHash: "",
      },
      nodes: [],
      edges: [],
      layers: [],
      tour: [],
    };
    fs.writeFileSync(graphPath, JSON.stringify(graph), "utf8");

    const { server, port, token } = await startReadOnlyViewer(graphPath);
    servers.push(server);

    const noTok = await fetch(`http://127.0.0.1:${port}/knowledge-graph.json`);
    expect(noTok.status).toBe(403);

    const ok = await fetch(`http://127.0.0.1:${port}/knowledge-graph.json?token=${token}`);
    expect(ok.status).toBe(200);
    const body = (await ok.json()) as { project: { name: string } };
    expect(body.project.name).toBe("viewer-demo");
  });
});
