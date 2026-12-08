declare module "graphology-communities-louvain" {
  import type { AbstractGraph } from "graphology-types";
  function louvain(graph: AbstractGraph): Record<string, number>;
  export default louvain;
}
