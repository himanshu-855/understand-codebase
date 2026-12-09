declare module "graphology-communities-louvain" {
  import type { AbstractGraph } from "graphology-types";
  export interface LouvainOptions {
    rng?: () => number;
    randomWalk?: boolean;
    resolution?: number;
  }
  function louvain(graph: AbstractGraph, options?: LouvainOptions): Record<string, number>;
  export default louvain;
}
