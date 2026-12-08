import { describe, expect, it } from "vitest";
import { validateAndRepairGraph } from "../validator.js";

describe("validator", () => {
  it("removes dangling edges, unknown layer/tour nodeIds, and assigns uncovered files to Other", () => {
    const raw = {
      version: "1.0.0",
      kind: "codebase",
      project: {
        name: "val-test",
        languages: ["TypeScript"],
        frameworks: [],
        description: "Test project",
        analyzedAt: "2026-12-07T00:00:00.000Z",
        gitCommitHash: "",
      },
      nodes: [
        {
          id: "file:src/a.ts",
          type: "file",
          name: "a.ts",
          filePath: "src/a.ts",
          summary: "Entry",
          tags: ["entry"],
          complexity: "simple",
        },
        {
          id: "file:src/b.ts",
          type: "file",
          name: "b.ts",
          filePath: "src/b.ts",
          summary: "Helper",
          tags: ["util"],
          complexity: "simple",
        },
      ],
      edges: [
        {
          source: "file:src/a.ts",
          target: "file:src/missing.ts",
          type: "imports",
          direction: "forward",
          weight: 0.7,
        },
      ],
      layers: [
        {
          id: "layer:core",
          name: "Core",
          description: "Core files",
          nodeIds: ["file:src/a.ts", "file:src/ghost.ts"],
        },
      ],
      tour: [
        {
          order: 1,
          title: "Start",
          description: "Start here",
          nodeIds: ["file:src/a.ts", "file:src/ghost.ts"],
        },
      ],
    };

    const res = validateAndRepairGraph(raw);
    expect(res.valid).toBe(true);
    expect(res.graph.edges).toEqual([]);
    expect(res.graph.layers).toHaveLength(2);
    expect(res.graph.layers.find((l) => l.id === "layer:other")?.nodeIds).toEqual([
      "file:src/b.ts",
    ]);
    expect(res.graph.tour[0]?.nodeIds).toEqual(["file:src/a.ts"]);
    expect(res.repairs.length).toBeGreaterThanOrEqual(3);
  });

  it("reports schema errors on malformed graph", () => {
    const res = validateAndRepairGraph({ version: "" });
    expect(res.valid).toBe(false);
    expect(res.errors.length).toBeGreaterThan(0);
  });
});
