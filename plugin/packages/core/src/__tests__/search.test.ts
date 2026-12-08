import { describe, expect, it } from "vitest";
import { createGraphSearchIndex } from "../search.js";
import type { GraphLayer, GraphNode } from "../types.js";

describe("search", () => {
  const nodes: GraphNode[] = [
    {
      id: "file:src/routes/todo.ts",
      type: "file",
      name: "todo.ts",
      filePath: "src/routes/todo.ts",
      summary: "HTTP route handlers for creating and listing todos.",
      tags: ["api", "routes"],
      complexity: "simple",
    },
    {
      id: "function:src/services/todo-service.ts:createTodo",
      type: "function",
      name: "createTodo",
      filePath: "src/services/todo-service.ts",
      summary: "Validates and persists a new todo item.",
      tags: ["service", "mutation"],
      complexity: "moderate",
    },
  ];

  const layers: GraphLayer[] = [
    {
      id: "layer:api",
      name: "API",
      description: "Routes",
      nodeIds: ["file:src/routes/todo.ts"],
    },
    {
      id: "layer:service",
      name: "Service",
      description: "Business logic",
      nodeIds: ["function:src/services/todo-service.ts:createTodo"],
    },
  ];

  it("supports fuzzy search over name, tags, and summary", () => {
    const idx = createGraphSearchIndex(nodes, layers);
    expect(idx.search({ query: "persists" }).map((n) => n.id)).toEqual([
      "function:src/services/todo-service.ts:createTodo",
    ]);
    expect(idx.search({ query: "routes" }).map((n) => n.id)).toEqual([
      "file:src/routes/todo.ts",
    ]);
  });

  it("filters by type, complexity, and layer", () => {
    const idx = createGraphSearchIndex(nodes, layers);
    expect(idx.search({ types: ["function"] }).map((n) => n.id)).toEqual([
      "function:src/services/todo-service.ts:createTodo",
    ]);
    expect(idx.search({ complexities: ["simple"] }).map((n) => n.id)).toEqual([
      "file:src/routes/todo.ts",
    ]);
    expect(idx.search({ layerIds: ["layer:api"] }).map((n) => n.id)).toEqual([
      "file:src/routes/todo.ts",
    ]);
  });
});
