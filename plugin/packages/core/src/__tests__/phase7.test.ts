import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { mergeDomainGraph } from "../domain-merge.js";
import { parseFigmaDesign } from "../figma-parser.js";
import {
  getLanguageInstruction,
  LANGUAGE_OPTIONS,
  resolveOutputLanguage,
} from "../i18n.js";
import { parseKnowledgeWiki } from "../knowledge-parser.js";
import { DomainGraphSchema, KnowledgeGraphSchema } from "../schema.js";
import { OUTPUT_LANGUAGES, type KnowledgeGraph } from "../types.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-p7-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("Phase 7: domain, knowledge, figma, and 7 languages", () => {
  it("mergeDomainGraph links valid nodes, rejects invented node IDs, and drops empty steps", () => {
    const codeGraph: KnowledgeGraph = {
      version: "1.0.0",
      kind: "codebase",
      project: {
        name: "demo",
        languages: ["TypeScript"],
        frameworks: [],
        description: "Demo",
        analyzedAt: "2026-12-07T00:00:00.000Z",
        gitCommitHash: "abc123",
      },
      nodes: [
        {
          id: "file:src/api.ts",
          type: "file",
          name: "api.ts",
          filePath: "src/api.ts",
          summary: "API",
          tags: [],
          complexity: "simple",
        },
        {
          id: "function:src/service.ts:createTodo",
          type: "function",
          name: "createTodo",
          filePath: "src/service.ts",
          summary: "Creates a todo",
          tags: [],
          complexity: "simple",
        },
      ],
      edges: [
        {
          source: "file:src/api.ts",
          target: "function:src/service.ts:createTodo",
          type: "calls",
          direction: "forward",
          weight: 0.8,
        },
      ],
      layers: [],
      tour: [],
    };

    const fakeAgentOutput = {
      domains: [
        {
          id: "domain:api",
          name: "API Entry",
          description: "Inbound HTTP",
          nodeIds: ["file:src/api.ts", "file:src/invented.ts"],
        },
        {
          id: "domain:todos",
          name: "Todo Domain",
          description: "Core todo operations",
          nodeIds: ["function:src/service.ts:createTodo"],
        },
      ],
      flows: [
        {
          id: "flow:create-todo",
          domainId: "domain:todos",
          name: "Create Todo",
          description: "End-to-end todo creation",
          steps: [
            {
              order: 1,
              title: "Handle request",
              description: "Receive POST /todos",
              linkedNodeIds: ["file:src/api.ts", "function:src/ghost.ts:nope"],
            },
            {
              order: 2,
              title: "Invented step",
              description: "Should be dropped because no real nodes remain",
              linkedNodeIds: ["file:src/invented-only.ts"],
            },
            {
              order: 3,
              title: "Persist todo",
              description: "Call createTodo",
              linkedNodeIds: ["function:src/service.ts:createTodo"],
            },
          ],
        },
      ],
    };

    const result = mergeDomainGraph(codeGraph, fakeAgentOutput);
    expect(result.rejectedNodeIds).toEqual([
      "file:src/invented-only.ts",
      "file:src/invented.ts",
      "function:src/ghost.ts:nope",
    ]);
    expect(result.droppedSteps).toBe(1);
    expect(result.domainGraph.flows[0]!.steps).toHaveLength(2);
    expect(result.domainGraph.edges.some((e) => e.type === "cross_domain")).toBe(true);
    expect(() => DomainGraphSchema.parse(result.domainGraph)).not.toThrow();
  });

  it("parseKnowledgeWiki extracts articles, topics, claims, sources, and wikilinks", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "guides"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "index.md"),
      [
        "---",
        "title: Architecture Overview",
        "tags: [architecture, overview]",
        "sources: [https://example.com/spec]",
        "claims: [All writes go through the service layer]",
        "---",
        "# Architecture Overview",
        "",
        "See [[getting-started]] and [Storage](guides/storage.md).",
      ].join("\n"),
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "getting-started.md"),
      "# Getting Started\n\nIntro guide.\n",
      "utf8"
    );
    fs.writeFileSync(
      path.join(dir, "guides", "storage.md"),
      "# Storage Engine\n\nDetails on storage.\n",
      "utf8"
    );

    const graph = parseKnowledgeWiki(dir, { projectName: "sample-wiki" });
    expect(graph.kind).toBe("knowledge");
    expect(graph.nodes.some((n) => n.type === "article" && n.id === "article:index.md")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "topic" && n.name === "architecture")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "source")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "claim")).toBe(true);
    expect(graph.edges.some((e) => e.type === "builds_on")).toBe(true);
    expect(graph.edges.some((e) => e.type === "cites")).toBe(true);
    expect(() => KnowledgeGraphSchema.parse(graph)).not.toThrow();
  });

  it("parseFigmaDesign extracts pages, screens, componentSets, components, instances, and tokens", () => {
    const graph = parseFigmaDesign(
      {
        name: "App UI Kit",
        styles: {
          "S:1": { name: "color/accent", styleType: "FILL", description: "Primary accent" },
        },
        document: {
          id: "0:0",
          name: "Document",
          type: "DOCUMENT",
          children: [
            {
              id: "1:1",
              name: "Mobile App",
              type: "CANVAS",
              children: [
                {
                  id: "2:1",
                  name: "Home Screen",
                  type: "FRAME",
                  styles: { fill: "S:1" },
                  children: [
                    {
                      id: "3:1",
                      name: "ButtonSet",
                      type: "COMPONENT_SET",
                      children: [
                        { id: "3:2", name: "Button/Primary", type: "COMPONENT" },
                      ],
                    },
                    {
                      id: "4:1",
                      name: "SubmitButton",
                      type: "INSTANCE",
                      componentId: "3:2",
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
      { projectName: "figma-sample" }
    );

    expect(graph.kind).toBe("design");
    expect(graph.nodes.some((n) => n.type === "page")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "screen")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "componentSet")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "component")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "instance")).toBe(true);
    expect(graph.nodes.some((n) => n.type === "token")).toBe(true);
    expect(graph.edges.some((e) => e.type === "variant_of")).toBe(true);
    expect(graph.edges.some((e) => e.type === "instance_of")).toBe(true);
    expect(graph.edges.some((e) => e.type === "uses_token")).toBe(true);
    expect(() => KnowledgeGraphSchema.parse(graph)).not.toThrow();
  });

  it("supports all 7 output and interface languages", () => {
    expect(LANGUAGE_OPTIONS.map((o) => o.code)).toEqual([...OUTPUT_LANGUAGES]);
    for (const code of OUTPUT_LANGUAGES) {
      expect(resolveOutputLanguage(code)).toBe(code);
      expect(getLanguageInstruction(code).length).toBeGreaterThan(10);
    }
    expect(resolveOutputLanguage("zh-tw")).toBe("zh-TW");
    expect(resolveOutputLanguage("unknown")).toBe("en");
  });
});
