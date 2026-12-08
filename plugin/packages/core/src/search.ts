import Fuse from "fuse.js";
import type { Complexity, GraphLayer, GraphNode, NodeType } from "./types.js";

export interface NodeFilterOptions {
  query?: string;
  types?: readonly NodeType[];
  complexities?: readonly Complexity[];
  layerIds?: readonly string[];
}

export interface SearchableGraphIndex {
  search(options: NodeFilterOptions): GraphNode[];
}

export function createGraphSearchIndex(
  nodes: readonly GraphNode[],
  layers: readonly GraphLayer[] = []
): SearchableGraphIndex {
  const nodeToLayers = new Map<string, Set<string>>();
  for (const layer of layers) {
    for (const nodeId of layer.nodeIds) {
      let set = nodeToLayers.get(nodeId);
      if (!set) {
        set = new Set<string>();
        nodeToLayers.set(nodeId, set);
      }
      set.add(layer.id);
    }
  }

  const fuse = new Fuse(nodes, {
    keys: [
      { name: "name", weight: 2 },
      { name: "tags", weight: 1.5 },
      { name: "summary", weight: 1 },
      { name: "filePath", weight: 0.8 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
  });

  return {
    search(options: NodeFilterOptions): GraphNode[] {
      const trimmed = options.query?.trim() ?? "";
      let candidates: readonly GraphNode[] =
        trimmed.length > 0 ? fuse.search(trimmed).map((r) => r.item) : nodes;

      if (options.types && options.types.length > 0) {
        const typeSet = new Set(options.types);
        candidates = candidates.filter((n) => typeSet.has(n.type));
      }

      if (options.complexities && options.complexities.length > 0) {
        const compSet = new Set(options.complexities);
        candidates = candidates.filter((n) => compSet.has(n.complexity));
      }

      if (options.layerIds && options.layerIds.length > 0) {
        const layerSet = new Set(options.layerIds);
        candidates = candidates.filter((n) => {
          const memberLayers = nodeToLayers.get(n.id);
          if (!memberLayers) {
            return false;
          }
          for (const lid of memberLayers) {
            if (layerSet.has(lid)) {
              return true;
            }
          }
          return false;
        });
      }

      return [...candidates];
    },
  };
}
