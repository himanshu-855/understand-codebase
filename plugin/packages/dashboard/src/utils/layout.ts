import dagre from "@dagrejs/dagre";
import { forceCenter, forceCollide, forceLink, forceManyBody, forceSimulation } from "d3-force";

export type LayoutAlgorithm = "dagre" | "force";

export interface LayoutNodeInput {
  id: string;
  width: number;
  height: number;
}

export interface LayoutEdgeInput {
  source: string;
  target: string;
}

export interface LayoutResult {
  positions: Record<string, { x: number; y: number }>;
}

export function computeGraphLayout(
  nodes: readonly LayoutNodeInput[],
  edges: readonly LayoutEdgeInput[],
  algorithm: LayoutAlgorithm = "dagre"
): LayoutResult {
  if (nodes.length === 0) {
    return { positions: {} };
  }

  // For very large graphs (> 600 nodes) or explicit force layout, use fast grid/force placement
  if (algorithm === "force" || nodes.length > 800) {
    const positions: Record<string, { x: number; y: number }> = {};
    if (nodes.length > 800) {
      // Deterministic, O(N) grid-clustered layout for 3,000-node responsiveness
      const cols = Math.ceil(Math.sqrt(nodes.length));
      const cellW = 240;
      const cellH = 110;
      for (let i = 0; i < nodes.length; i++) {
        const col = i % cols;
        const row = Math.floor(i / cols);
        positions[nodes[i]!.id] = { x: col * cellW, y: row * cellH };
      }
      return { positions };
    }

    const simNodes = nodes.map((n, idx) => ({
      id: n.id,
      x: (idx % 10) * 180,
      y: Math.floor(idx / 10) * 120,
    }));
    const nodeIds = new Set(nodes.map((n) => n.id));
    const simLinks = edges
      .filter((e) => nodeIds.has(e.source) && nodeIds.has(e.target))
      .map((e) => ({ source: e.source, target: e.target }));

    const sim = forceSimulation(simNodes)
      .force("link", forceLink(simLinks).id((d) => (d as { id: string }).id).distance(140))
      .force("charge", forceManyBody().strength(-260))
      .force("center", forceCenter(0, 0))
      .force("collide", forceCollide(80))
      .stop();

    for (let i = 0; i < 80; i++) {
      sim.tick();
    }

    for (const sn of simNodes) {
      positions[sn.id] = { x: Math.round(sn.x), y: Math.round(sn.y) };
    }
    return { positions };
  }

  // Dagre hierarchical layout
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: "LR", nodesep: 30, ranksep: 64 });

  for (const n of nodes) {
    g.setNode(n.id, { width: n.width, height: n.height });
  }
  const nodeIds = new Set(nodes.map((n) => n.id));
  for (const e of edges) {
    if (nodeIds.has(e.source) && nodeIds.has(e.target)) {
      g.setEdge(e.source, e.target);
    }
  }

  dagre.layout(g);

  const positions: Record<string, { x: number; y: number }> = {};
  for (const n of nodes) {
    const pos = g.node(n.id);
    positions[n.id] = pos
      ? { x: Math.round(pos.x - n.width / 2), y: Math.round(pos.y - n.height / 2) }
      : { x: 0, y: 0 };
  }

  return { positions };
}
