import { describe, expect, it } from "vitest";
import {
  ConfigInfoSchema,
  KnowledgeGraphSchema,
  MetaInfoSchema,
  getDefaultEdgeWeight,
  validateKnowledgeGraph,
} from "../schema.js";
import type { KnowledgeGraph } from "../types.js";

describe("schema", () => {
  const validGraph: KnowledgeGraph = {
    version: "1.0.0",
    kind: "codebase",
    project: {
      name: "sample-app",
      languages: ["TypeScript"],
      frameworks: [],
      description: "",
      analyzedAt: "2026-12-07T00:00:00.000Z",
      gitCommitHash: "",
    },
    nodes: [
      {
        id: "file:src/index.ts",
        type: "file",
        name: "index.ts",
        filePath: "src/index.ts",
        lineRange: [1, 20],
        summary: "",
        tags: [],
        complexity: "simple",
      },
    ],
    edges: [
      {
        source: "file:src/index.ts",
        target: "file:src/util.ts",
        type: "imports",
        direction: "forward",
        weight: 0.7,
      },
    ],
    layers: [],
    tour: [],
  };

  it("validates a conforming KnowledgeGraph", () => {
    expect(() => validateKnowledgeGraph(validGraph)).not.toThrow();
    expect(KnowledgeGraphSchema.safeParse(validGraph).success).toBe(true);
  });

  it("rejects out-of-range edge weights and unknown node types", () => {
    const badWeight = {
      ...validGraph,
      edges: [{ ...validGraph.edges[0], weight: 1.5 }],
    };
    expect(KnowledgeGraphSchema.safeParse(badWeight).success).toBe(false);

    const badNode = {
      ...validGraph,
      nodes: [{ ...validGraph.nodes[0], type: "unknown_type" }],
    };
    expect(KnowledgeGraphSchema.safeParse(badNode).success).toBe(false);
  });

  it("returns default edge weights per PRD section 5", () => {
    expect(getDefaultEdgeWeight("contains")).toBe(1.0);
    expect(getDefaultEdgeWeight("inherits")).toBe(0.9);
    expect(getDefaultEdgeWeight("implements")).toBe(0.9);
    expect(getDefaultEdgeWeight("calls")).toBe(0.8);
    expect(getDefaultEdgeWeight("exports")).toBe(0.8);
    expect(getDefaultEdgeWeight("defines_schema")).toBe(0.8);
    expect(getDefaultEdgeWeight("imports")).toBe(0.7);
    expect(getDefaultEdgeWeight("deploys")).toBe(0.7);
    expect(getDefaultEdgeWeight("migrates")).toBe(0.7);
    expect(getDefaultEdgeWeight("depends_on")).toBe(0.6);
    expect(getDefaultEdgeWeight("configures")).toBe(0.6);
    expect(getDefaultEdgeWeight("triggers")).toBe(0.6);
    expect(getDefaultEdgeWeight("related")).toBe(0.5);
  });

  it("validates MetaInfo and ConfigInfo schemas", () => {
    expect(
      MetaInfoSchema.safeParse({
        analyzedAt: "2026-12-07T00:00:00.000Z",
        gitCommitHash: "abc123",
        fileCount: 5,
      }).success
    ).toBe(true);

    expect(
      ConfigInfoSchema.safeParse({
        autoUpdate: false,
        outputLanguage: "en",
      }).success
    ).toBe(true);
  });
});
