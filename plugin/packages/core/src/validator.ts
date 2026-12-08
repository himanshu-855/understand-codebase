import { KnowledgeGraphSchema } from "./schema.js";
import type { GraphEdge, GraphLayer, GraphNode, KnowledgeGraph, TourStep } from "./types.js";

export interface ValidationResult {
  valid: boolean;
  graph: KnowledgeGraph;
  repairs: string[];
  errors: string[];
}

export function validateAndRepairGraph(input: unknown): ValidationResult {
  const repairs: string[] = [];
  const errors: string[] = [];

  const parsed = KnowledgeGraphSchema.safeParse(input);
  if (!parsed.success) {
    return {
      valid: false,
      graph: input as KnowledgeGraph,
      repairs,
      errors: parsed.error.issues.map(
        (issue) => `${issue.path.join(".") || "<root>"}: ${issue.message}`
      ),
    };
  }

  const raw = parsed.data;

  // 1. Deduplicate nodes deterministically
  const nodeMap = new Map<string, GraphNode>();
  for (const node of raw.nodes) {
    if (nodeMap.has(node.id)) {
      repairs.push(`Removed duplicate node "${node.id}"`);
      continue;
    }
    nodeMap.set(node.id, { ...node });
  }
  const nodes = Array.from(nodeMap.values()).sort((a, b) =>
    a.id.localeCompare(b.id, "en")
  );
  const validNodeIds = new Set(nodes.map((n) => n.id));

  // 2. Remove dangling & duplicate edges
  const edgeMap = new Map<string, GraphEdge>();
  for (const edge of raw.edges) {
    if (!validNodeIds.has(edge.source) || !validNodeIds.has(edge.target)) {
      repairs.push(
        `Removed dangling edge ${edge.source} -[${edge.type}]-> ${edge.target}`
      );
      continue;
    }
    const key = `${edge.source}|${edge.target}|${edge.type}|${edge.direction}`;
    if (edgeMap.has(key)) {
      repairs.push(`Removed duplicate edge ${key}`);
      continue;
    }
    edgeMap.set(key, { ...edge });
  }
  const edges = Array.from(edgeMap.values()).sort((a, b) =>
    `${a.source}|${a.target}|${a.type}`.localeCompare(
      `${b.source}|${b.target}|${b.type}`,
      "en"
    )
  );

  // 3. Clean layer nodeIds and ensure every file node belongs to at least one layer
  const coveredNodes = new Set<string>();
  const layers: GraphLayer[] = raw.layers.map((layer) => {
    const kept: string[] = [];
    for (const id of layer.nodeIds) {
      if (!validNodeIds.has(id)) {
        repairs.push(`Removed unknown nodeId "${id}" from layer "${layer.id}"`);
        continue;
      }
      if (!kept.includes(id)) {
        kept.push(id);
        coveredNodes.add(id);
      }
    }
    return { ...layer, nodeIds: kept.sort((a, b) => a.localeCompare(b, "en")) };
  });

  const fileNodeIds = nodes
    .filter((n) => n.filePath && n.id === `${n.type === "file" ? "file" : n.type}:${n.filePath}`)
    .map((n) => n.id);
  const uncoveredFiles = fileNodeIds.filter((id) => !coveredNodes.has(id));

  if (uncoveredFiles.length > 0 && layers.length > 0) {
    const existingOther = layers.find((l) => l.id === "layer:other");
    if (existingOther) {
      existingOther.nodeIds = Array.from(
        new Set([...existingOther.nodeIds, ...uncoveredFiles])
      ).sort((a, b) => a.localeCompare(b, "en"));
    } else {
      layers.push({
        id: "layer:other",
        name: "Other",
        description: "Files not assigned to another architectural layer.",
        nodeIds: uncoveredFiles,
      });
    }
    repairs.push(
      `Assigned ${uncoveredFiles.length} uncovered file node(s) to layer "Other"`
    );
  }

  // 4. Clean tour nodeIds
  const tour: TourStep[] = raw.tour
    .map((step) => {
      const kept = step.nodeIds.filter((id) => {
        if (!validNodeIds.has(id)) {
          repairs.push(`Removed unknown nodeId "${id}" from tour step ${step.order}`);
          return false;
        }
        return true;
      });
      return { ...step, nodeIds: kept };
    })
    .sort((a, b) => a.order - b.order);

  const repairedGraph: KnowledgeGraph = {
    ...raw,
    nodes,
    edges,
    layers,
    tour,
  };

  return {
    valid: errors.length === 0,
    graph: repairedGraph,
    repairs,
    errors,
  };
}
