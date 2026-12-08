import { describe, expect, it } from "vitest";
import { createSemanticSearchIndex } from "../semantic-search.js";
import type { GraphNode } from "../types.js";

describe("semantic-search", () => {
  const nodes: GraphNode[] = [
    {
      id: "file:src/auth/login.ts",
      type: "file",
      name: "login.ts",
      filePath: "src/auth/login.ts",
      summary: "Verifies user session credentials and issues JWT tokens.",
      tags: ["security"],
      complexity: "moderate",
    },
    {
      id: "file:src/store/todo-store.ts",
      type: "file",
      name: "todo-store.ts",
      filePath: "src/store/todo-store.ts",
      summary: "In-memory storage repository for saving and listing todo items.",
      tags: ["crud"],
      complexity: "simple",
    },
  ];

  it("matches conceptually related nodes using local embeddings and synonym expansion", () => {
    const idx = createSemanticSearchIndex(nodes);

    const authHits = idx.search("authentication");
    expect(authHits[0]?.node.id).toBe("file:src/auth/login.ts");

    const dbHits = idx.search("database persistence");
    expect(dbHits[0]?.node.id).toBe("file:src/store/todo-store.ts");
  });
});
