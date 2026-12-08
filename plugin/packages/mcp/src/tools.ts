import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  checkGraphStaleness,
  computeGitDiffOverlay,
  createGraphSearchIndex,
  createSemanticSearchIndex,
  explainTarget,
  generateOnboardingGuide,
  getUcDir,
  readJsonIfExists,
  type ConfigInfo,
  type DomainGraph,
  type KnowledgeGraph,
  type MetaInfo,
} from "@understand-codebase/core";

export interface McpToolHandlers {
  status: (input?: { path?: string }) => Record<string, unknown>;
  search: (input: {
    path?: string;
    query: string;
    mode?: "fuzzy" | "smart";
    limit?: number;
  }) => Record<string, unknown>;
  explain: (input: { path?: string; target: string }) => Record<string, unknown>;
  diff: (input?: { path?: string }) => Record<string, unknown>;
  onboard: (input?: { path?: string }) => Record<string, unknown>;
  dashboard: (input?: { path?: string; port?: number }) => Promise<Record<string, unknown>>;
  closeAllDashboards: () => Promise<void>;
}

function loadGraphOrThrow(targetDir: string): KnowledgeGraph {
  const ucDir = getUcDir(targetDir);
  const graph = readJsonIfExists<KnowledgeGraph>(path.join(ucDir, "knowledge-graph.json"));
  if (!graph) {
    throw new Error(`No .uc/knowledge-graph.json found in ${targetDir}. Run /codebase first.`);
  }
  return graph;
}

export function createMcpHandlers(defaultRootDir = process.cwd()): McpToolHandlers {
  const activeServers: http.Server[] = [];

  function resolveRoot(inputPath?: string): string {
    return path.resolve(inputPath || defaultRootDir);
  }

  return {
    status(input) {
      const targetDir = resolveRoot(input?.path);
      const ucDir = getUcDir(targetDir);
      const graph = readJsonIfExists<KnowledgeGraph>(path.join(ucDir, "knowledge-graph.json"));
      if (!graph) {
        return { hasGraph: false, targetDir };
      }
      const meta = readJsonIfExists<MetaInfo>(path.join(ucDir, "meta.json"));
      const config = readJsonIfExists<ConfigInfo>(path.join(ucDir, "config.json"));
      const domain = readJsonIfExists<DomainGraph>(path.join(ucDir, "domain-graph.json"));
      const staleness = checkGraphStaleness(targetDir);
      return {
        hasGraph: true,
        targetDir,
        stale: staleness.stale,
        staleReason: staleness.reason ?? null,
        project: graph.project,
        counts: {
          nodes: graph.nodes.length,
          edges: graph.edges.length,
          layers: graph.layers.length,
          tourSteps: graph.tour.length,
          domains: domain?.domains.length ?? 0,
        },
        meta,
        config,
      };
    },

    search(input) {
      const targetDir = resolveRoot(input.path);
      const graph = loadGraphOrThrow(targetDir);
      const limit = Math.max(1, Math.min(50, input.limit ?? 10));
      const mode = input.mode ?? "fuzzy";
      const nodes =
        mode === "smart"
          ? createSemanticSearchIndex(graph.nodes)
              .search(input.query)
              .slice(0, limit)
              .map((r) => r.node)
          : createGraphSearchIndex(graph.nodes).search({ query: input.query }).slice(0, limit);
      return {
        query: input.query,
        mode,
        count: nodes.length,
        results: nodes.map((n) => ({
          id: n.id,
          type: n.type,
          name: n.name,
          filePath: n.filePath,
          lineRange: n.lineRange,
          summary: n.summary,
        })),
      };
    },

    explain(input) {
      const targetDir = resolveRoot(input.path);
      const graph = loadGraphOrThrow(targetDir);
      const result = explainTarget(graph, input.target);
      if (!result) {
        return { found: false, target: input.target };
      }
      return {
        found: true,
        ...result,
      };
    },

    diff(input) {
      const targetDir = resolveRoot(input?.path);
      const graph = loadGraphOrThrow(targetDir);
      return { ...computeGitDiffOverlay(targetDir, graph) };
    },

    onboard(input) {
      const targetDir = resolveRoot(input?.path);
      const graph = loadGraphOrThrow(targetDir);
      return {
        markdown: generateOnboardingGuide(graph),
      };
    },

    async dashboard(input) {
      const targetDir = resolveRoot(input?.path);
      loadGraphOrThrow(targetDir);
      const serverModCandidates = [
        path.resolve(import.meta.dirname, "../skills/codebase-dashboard/server.mjs"),
        path.resolve(import.meta.dirname, "../../../skills/codebase-dashboard/server.mjs"),
      ];
      const serverModPath =
        serverModCandidates.find((p) => fs.existsSync(p)) ?? serverModCandidates[1]!;
      const mod = (await import(pathToFileURL(serverModPath).href)) as {
        startDashboardServer: (
          dir: string,
          opts?: { port?: number }
        ) => Promise<{ server: http.Server; url: string; port: number; token: string }>;
      };
      const started = await mod.startDashboardServer(targetDir, { port: input?.port });
      activeServers.push(started.server);
      return {
        url: started.url,
        port: started.port,
        token: started.token,
      };
    },

    async closeAllDashboards() {
      await Promise.all(
        activeServers.splice(0).map(
          (srv) =>
            new Promise<void>((resolve) => {
              srv.close(() => resolve());
            })
        )
      );
    },
  };
}
