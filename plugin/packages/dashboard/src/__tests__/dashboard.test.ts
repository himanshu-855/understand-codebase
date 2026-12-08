import { OUTPUT_LANGUAGES, type KnowledgeGraph } from "@understand-codebase/core/types";
import { describe, expect, it } from "vitest";
import { getDashboardStrings } from "../i18n/translations.js";
import { useGraphStore } from "../store/graph-store.js";
import { computeGraphLayout } from "../utils/layout.js";
import { computeProjectStats } from "../utils/stats.js";

const sampleGraph: KnowledgeGraph = {
  version: "1.0.0",
  kind: "codebase",
  project: {
    name: "demo",
    languages: ["TypeScript"],
    frameworks: ["React"],
    description: "Demo project",
    analyzedAt: "2026-12-07T00:00:00.000Z",
    gitCommitHash: "abcdef1234567",
  },
  nodes: [
    {
      id: "file:src/index.ts",
      type: "file",
      name: "index.ts",
      filePath: "src/index.ts",
      summary: "App entrypoint",
      tags: ["entry"],
      complexity: "simple",
    },
    {
      id: "file:src/service.ts",
      type: "file",
      name: "service.ts",
      filePath: "src/service.ts",
      summary: "Service logic",
      tags: ["service"],
      complexity: "moderate",
    },
    {
      id: "function:src/service.ts:run",
      type: "function",
      name: "run",
      filePath: "src/service.ts",
      lineRange: [1, 10],
      summary: "Runs service",
      tags: [],
      complexity: "simple",
    },
  ],
  edges: [
    {
      source: "file:src/index.ts",
      target: "file:src/service.ts",
      type: "imports",
      direction: "forward",
      weight: 0.7,
    },
    {
      source: "file:src/service.ts",
      target: "function:src/service.ts:run",
      type: "contains",
      direction: "forward",
      weight: 1.0,
    },
  ],
  layers: [
    {
      id: "layer:core",
      name: "Core",
      description: "Core files",
      nodeIds: ["file:src/index.ts", "file:src/service.ts"],
    },
  ],
  tour: [
    {
      order: 1,
      title: "Entry",
      description: "Start at index.ts",
      nodeIds: ["file:src/index.ts"],
    },
    {
      order: 2,
      title: "Service",
      description: "Service logic",
      nodeIds: ["file:src/service.ts"],
    },
  ],
};

describe("dashboard store, stats & 3,000-node layout", () => {
  it("computes project stats matching exact counts from JSON", () => {
    const stats = computeProjectStats(sampleGraph);
    expect(stats.totalNodes).toBe(3);
    expect(stats.totalEdges).toBe(2);
    expect(stats.totalLayers).toBe(1);
    expect(stats.distinctNodeTypes).toBe(2);
    expect(stats.complexityDistribution).toEqual({
      simple: 2,
      moderate: 1,
      complex: 0,
    });
    expect(stats.mostConnectedFiles[0]?.node.id).toBe("file:src/service.ts");
    expect(stats.mostConnectedFiles[0]?.degree).toBe(2);
    expect(stats.averageConnectionsPerNode).toBe(1.3);
  });

  it("handles invalid graph, drill-down, folder collapse, and guided tour", () => {
    const store = useGraphStore.getState();

    store.setGraphData({ bad: true });
    expect(useGraphStore.getState().error).toContain("Invalid knowledge graph");
    expect(useGraphStore.getState().graph).toBeNull();

    store.setGraphData(sampleGraph);
    expect(useGraphStore.getState().error).toBeNull();
    expect(useGraphStore.getState().drillLevel).toBe("layers");

    useGraphStore.getState().drillToLayer("layer:core");
    expect(useGraphStore.getState().drillLevel).toBe("layer");
    expect(useGraphStore.getState().selectedLayerId).toBe("layer:core");

    useGraphStore.getState().toggleFolder("src");
    expect(useGraphStore.getState().collapsedFolders["src"]).toBe(true);

    useGraphStore.getState().drillToFile("src/index.ts");
    expect(useGraphStore.getState().drillLevel).toBe("file");

    useGraphStore.getState().goBack();
    expect(useGraphStore.getState().drillLevel).toBe("layer");

    useGraphStore.getState().startTour();
    expect(useGraphStore.getState().tourActive).toBe(true);
    expect(useGraphStore.getState().tourStepIndex).toBe(0);
    expect(useGraphStore.getState().selectedNodeId).toBe("file:src/index.ts");

    useGraphStore.getState().nextTourStep();
    expect(useGraphStore.getState().tourStepIndex).toBe(1);
    expect(useGraphStore.getState().selectedNodeId).toBe("file:src/service.ts");

    useGraphStore.getState().prevTourStep();
    expect(useGraphStore.getState().tourStepIndex).toBe(0);

    useGraphStore.getState().exitTour();
    expect(useGraphStore.getState().tourActive).toBe(false);

    // Phase 6 extras: path finder, semantic search, personas, themes, filtered JSON export
    const pathNodes = useGraphStore
      .getState()
      .computePath("file:src/index.ts", "file:src/service.ts");
    expect(pathNodes).toEqual(["file:src/index.ts", "file:src/service.ts"]);

    useGraphStore.getState().setPersona("power");
    expect(useGraphStore.getState().persona).toBe("power");
    expect(useGraphStore.getState().showClasses).toBe(true);

    useGraphStore.getState().setTheme("midnight-slate");
    expect(useGraphStore.getState().theme).toBe("midnight-slate");

    useGraphStore.getState().toggleSemanticMode();
    expect(useGraphStore.getState().semanticMode).toBe(true);

    const exported = JSON.parse(useGraphStore.getState().exportFilteredJson()) as KnowledgeGraph;
    expect(exported.nodes.length).toBeGreaterThan(0);
  });

  it("lays out a 3,000-node graph quickly without blocking", () => {
    const nodes = Array.from({ length: 3000 }, (_, i) => ({
      id: `file:src/mod${i}.ts`,
      width: 230,
      height: 118,
    }));
    const edges = Array.from({ length: 2999 }, (_, i) => ({
      source: `file:src/mod${i}.ts`,
      target: `file:src/mod${i + 1}.ts`,
    }));

    const start = performance.now();
    const { positions } = computeGraphLayout(nodes, edges, "dagre");
    const elapsedMs = performance.now() - start;

    expect(Object.keys(positions)).toHaveLength(3000);
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("supports domain graph mode switching, jumpToCodeNode, and all 7 interface languages", () => {
    const store = useGraphStore.getState();
    store.setGraphData(sampleGraph);

    // Without domainGraph, switching to domain mode is a no-op
    store.setGraphMode("domain");
    expect(useGraphStore.getState().graphMode).toBe("structural");

    store.setDomainGraphData({
      version: "1.0.0",
      generatedAt: "2026-12-07T00:00:00.000Z",
      project: sampleGraph.project,
      domains: [
        {
          id: "domain:core",
          name: "Core",
          description: "Core domain",
          nodeIds: ["file:src/index.ts"],
          flowIds: ["flow:boot"],
        },
      ],
      flows: [
        {
          id: "flow:boot",
          domainId: "domain:core",
          name: "Bootstrap",
          description: "App startup",
          steps: [
            {
              id: "step:boot:1",
              order: 1,
              title: "Enter",
              description: "Entry",
              linkedNodeIds: ["file:src/index.ts"],
            },
          ],
        },
      ],
      nodes: [
        {
          id: "domain:core",
          type: "domain",
          name: "Core",
          summary: "Core domain",
          tags: ["domain"],
          complexity: "simple",
        },
      ],
      edges: [],
    });

    useGraphStore.getState().setGraphMode("domain");
    expect(useGraphStore.getState().graphMode).toBe("domain");

    useGraphStore.getState().jumpToCodeNode("file:src/index.ts");
    expect(useGraphStore.getState().graphMode).toBe("structural");
    expect(useGraphStore.getState().selectedNodeId).toBe("file:src/index.ts");

    const seenOverviews = new Set<string>();
    for (const lang of OUTPUT_LANGUAGES) {
      useGraphStore.getState().setUiLanguage(lang);
      expect(useGraphStore.getState().uiLanguage).toBe(lang);
      seenOverviews.add(getDashboardStrings(lang).overview);
    }
    expect(seenOverviews.size).toBe(7);
  });
});
