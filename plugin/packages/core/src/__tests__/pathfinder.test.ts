import { describe, expect, it } from "vitest";
import { findShortestPath } from "../pathfinder.js";
import type { GraphEdge } from "../types.js";

describe("pathfinder", () => {
  const edges: GraphEdge[] = [
    { source: "a", target: "b", type: "imports", direction: "forward", weight: 0.7 },
    { source: "b", target: "c", type: "calls", direction: "forward", weight: 0.8 },
    { source: "c", target: "d", type: "imports", direction: "forward", weight: 0.7 },
    { source: "a", target: "d", type: "related", direction: "forward", weight: 0.5 },
  ];

  it("finds shortest path between connected nodes", () => {
    const res = findShortestPath(edges, "a", "d");
    expect(res.found).toBe(true);
    expect(res.nodeIds).toEqual(["a", "d"]);
    expect(res.edges).toHaveLength(1);
  });

  it("returns found: false for disconnected nodes", () => {
    const res = findShortestPath(edges, "a", "z");
    expect(res.found).toBe(false);
    expect(res.nodeIds).toEqual([]);
  });
});
