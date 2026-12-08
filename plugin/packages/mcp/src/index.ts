#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { createMcpHandlers } from "./tools.js";

function asTextResult(payload: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(payload, null, 2) }],
  };
}

export function createUnderstandCodebaseMcpServer(defaultRootDir = process.cwd()) {
  const server = new McpServer({
    name: "understand-codebase",
    version: "0.1.0",
  });
  const handlers = createMcpHandlers(defaultRootDir);

  server.tool(
    "status",
    "Get knowledge graph status, node/edge counts, and staleness for a repository.",
    { path: z.string().optional().describe("Target repository path (defaults to cwd)") },
    async (args) => asTextResult(handlers.status(args))
  );

  server.tool(
    "search",
    "Search the knowledge graph using fuzzy or smart (n-gram + synonym) search.",
    {
      path: z.string().optional(),
      query: z.string().min(1),
      mode: z.enum(["fuzzy", "smart"]).optional(),
      limit: z.number().int().min(1).max(50).optional(),
    },
    async (args) => asTextResult(handlers.search(args))
  );

  server.tool(
    "explain",
    "Explain a file, function, class, or node from the knowledge graph with relationships.",
    {
      path: z.string().optional(),
      target: z.string().min(1),
    },
    async (args) => asTextResult(handlers.explain(args))
  );

  server.tool(
    "diff",
    "Identify graph nodes affected by staged, unstaged, and untracked git changes.",
    { path: z.string().optional() },
    async (args) => asTextResult(handlers.diff(args))
  );

  server.tool(
    "onboard",
    "Generate a Markdown onboarding guide from the knowledge graph.",
    { path: z.string().optional() },
    async (args) => asTextResult(handlers.onboard(args))
  );

  server.tool(
    "dashboard",
    "Start the local authenticated dashboard server and return its URL.",
    {
      path: z.string().optional(),
      port: z.number().int().positive().optional(),
    },
    async (args) => asTextResult(await handlers.dashboard(args))
  );

  return { server, handlers };
}

async function main() {
  const { server } = createUnderstandCodebaseMcpServer(process.cwd());
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

const isMain = process.argv[1]?.endsWith("index.js") || process.argv[1]?.endsWith("index.ts");
if (isMain) {
  main().catch((err) => {
    console.error("[understand-codebase-mcp] Fatal error:", err);
    process.exit(1);
  });
}
