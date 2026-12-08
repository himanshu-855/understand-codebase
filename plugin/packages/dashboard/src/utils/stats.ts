import type { Complexity, GraphNode, KnowledgeGraph, NodeType } from "@understand-codebase/core/types";

export const FILE_LEVEL_TYPES = new Set<NodeType>([
  "file",
  "config",
  "document",
  "service",
  "pipeline",
  "schema",
  "resource",
]);

export interface ProjectStats {
  totalNodes: number;
  totalEdges: number;
  totalLayers: number;
  distinctNodeTypes: number;
  typeDistribution: Array<{ type: NodeType; count: number }>;
  complexityDistribution: Record<Complexity, number>;
  mostConnectedFiles: Array<{ node: GraphNode; degree: number }>;
  averageConnectionsPerNode: number;
}

export function computeProjectStats(graph: KnowledgeGraph): ProjectStats {
  const typeCounts = new Map<NodeType, number>();
  const complexityDistribution: Record<Complexity, number> = {
    simple: 0,
    moderate: 0,
    complex: 0,
  };
  const degreeMap = new Map<string, number>();

  for (const node of graph.nodes) {
    typeCounts.set(node.type, (typeCounts.get(node.type) ?? 0) + 1);
    complexityDistribution[node.complexity] =
      (complexityDistribution[node.complexity] ?? 0) + 1;
    degreeMap.set(node.id, 0);
  }

  for (const edge of graph.edges) {
    degreeMap.set(edge.source, (degreeMap.get(edge.source) ?? 0) + 1);
    degreeMap.set(edge.target, (degreeMap.get(edge.target) ?? 0) + 1);
  }

  const typeDistribution = Array.from(typeCounts.entries())
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type, "en"));

  const fileNodes = graph.nodes.filter(
    (n) => Boolean(n.filePath) && FILE_LEVEL_TYPES.has(n.type) && n.id.endsWith(`:${n.filePath}`)
  );

  const mostConnectedFiles = fileNodes
    .map((node) => ({ node, degree: degreeMap.get(node.id) ?? 0 }))
    .sort((a, b) => b.degree - a.degree || a.node.id.localeCompare(b.node.id, "en"))
    .slice(0, 5);

  const averageConnectionsPerNode =
    graph.nodes.length > 0
      ? Number(((graph.edges.length * 2) / graph.nodes.length).toFixed(1))
      : 0;

  return {
    totalNodes: graph.nodes.length,
    totalEdges: graph.edges.length,
    totalLayers: graph.layers.length,
    distinctNodeTypes: typeCounts.size,
    typeDistribution,
    complexityDistribution,
    mostConnectedFiles,
    averageConnectionsPerNode,
  };
}
