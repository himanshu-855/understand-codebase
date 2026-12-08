import type { GraphEdge } from "./types.js";

export interface PathResult {
  found: boolean;
  nodeIds: string[];
  edges: GraphEdge[];
}

export function findShortestPath(
  edges: readonly GraphEdge[],
  sourceId: string,
  targetId: string,
  directed = false
): PathResult {
  if (sourceId === targetId) {
    return { found: true, nodeIds: [sourceId], edges: [] };
  }

  const adj = new Map<string, Array<{ next: string; edge: GraphEdge }>>();
  for (const edge of edges) {
    const fwd = adj.get(edge.source) ?? [];
    fwd.push({ next: edge.target, edge });
    adj.set(edge.source, fwd);

    if (!directed || edge.direction === "bidirectional") {
      const rev = adj.get(edge.target) ?? [];
      rev.push({ next: edge.source, edge });
      adj.set(edge.target, rev);
    }
  }

  const visited = new Set<string>([sourceId]);
  const parent = new Map<string, { prev: string; edge: GraphEdge }>();
  const queue: string[] = [sourceId];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr === targetId) {
      const nodeIds: string[] = [targetId];
      const pathEdges: GraphEdge[] = [];
      let walker = targetId;
      while (walker !== sourceId) {
        const step = parent.get(walker)!;
        pathEdges.unshift(step.edge);
        nodeIds.unshift(step.prev);
        walker = step.prev;
      }
      return { found: true, nodeIds, edges: pathEdges };
    }

    for (const neighbor of adj.get(curr) ?? []) {
      if (!visited.has(neighbor.next)) {
        visited.add(neighbor.next);
        parent.set(neighbor.next, { prev: curr, edge: neighbor.edge });
        queue.push(neighbor.next);
      }
    }
  }

  return { found: false, nodeIds: [], edges: [] };
}
