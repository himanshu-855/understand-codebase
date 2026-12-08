import {
  computeGraphLayout,
  type LayoutAlgorithm,
  type LayoutEdgeInput,
  type LayoutNodeInput,
} from "../utils/layout.js";

export interface LayoutWorkerRequest {
  requestId: number;
  nodes: LayoutNodeInput[];
  edges: LayoutEdgeInput[];
  algorithm: LayoutAlgorithm;
}

export interface LayoutWorkerResponse {
  requestId: number;
  positions: Record<string, { x: number; y: number }>;
}

self.onmessage = (event: MessageEvent<LayoutWorkerRequest>) => {
  const { requestId, nodes, edges, algorithm } = event.data;
  const { positions } = computeGraphLayout(nodes, edges, algorithm);
  const response: LayoutWorkerResponse = { requestId, positions };
  self.postMessage(response);
};
