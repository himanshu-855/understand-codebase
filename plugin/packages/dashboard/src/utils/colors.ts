import type { Complexity, NodeType } from "@understand-codebase/core/types";

export const NODE_TYPE_COLORS: Record<NodeType, string> = {
  file: "#4a7c9b",
  function: "#5a9e6f",
  class: "#8b6fb0",
  module: "#c9a06c",
  concept: "#b07a8a",
  config: "#5eead4",
  document: "#7dd3fc",
  service: "#a78bfa",
  table: "#6ee7b7",
  endpoint: "#fdba74",
  pipeline: "#fda4af",
  schema: "#fcd34d",
  resource: "#a5b4fc",
  domain: "#d4a574",
  flow: "#c9a96e",
  step: "#e8c49a",
  article: "#7dd3fc",
  entity: "#8b6fb0",
  topic: "#c9a06c",
  claim: "#fda4af",
  source: "#5eead4",
  page: "#7dd3fc",
  screen: "#a78bfa",
  component: "#5a9e6f",
  componentSet: "#8b6fb0",
  instance: "#fdba74",
  token: "#fcd34d",
};

export function getNodeTypeColor(type: NodeType): string {
  return NODE_TYPE_COLORS[type] ?? "#d4a574";
}

export const COMPLEXITY_BADGE_STYLES: Record<
  Complexity,
  { color: string; bg: string }
> = {
  simple: { color: "#6ee7b7", bg: "rgba(90, 158, 111, 0.16)" },
  moderate: { color: "#e8c49a", bg: "rgba(212, 165, 116, 0.18)" },
  complex: { color: "#fda4af", bg: "rgba(244, 63, 94, 0.18)" },
};

const LAYER_PALETTE = [
  "#d4a574",
  "#4a7c9b",
  "#5a9e6f",
  "#8b6fb0",
  "#5eead4",
  "#fdba74",
  "#7dd3fc",
  "#fda4af",
] as const;

export function getLayerColor(index: number): string {
  return LAYER_PALETTE[index % LAYER_PALETTE.length] ?? "#d4a574";
}
