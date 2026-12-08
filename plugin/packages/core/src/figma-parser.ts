import fs from "node:fs";
import path from "node:path";
import { KnowledgeGraphSchema } from "./schema.js";
import type {
  GraphEdge,
  GraphLayer,
  GraphNode,
  KnowledgeGraph,
  NodeType,
  TourStep,
} from "./types.js";

export interface FigmaNodeInput {
  id: string;
  name: string;
  type: string;
  componentId?: string;
  styles?: Record<string, string>;
  boundVariables?: Record<string, unknown>;
  absoluteBoundingBox?: { width?: number; height?: number };
  children?: FigmaNodeInput[];
}

export interface FigmaStyleInput {
  name: string;
  styleType?: string;
  description?: string;
}

export interface FigmaDocumentInput {
  name?: string;
  document?: FigmaNodeInput;
  styles?: Record<string, FigmaStyleInput>;
  components?: Record<string, { name?: string; description?: string; componentSetId?: string }>;
}

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}

export function parseFigmaDesign(
  inputOrPath: string | FigmaDocumentInput,
  options?: { projectName?: string }
): KnowledgeGraph {
  const data: FigmaDocumentInput =
    typeof inputOrPath === "string"
      ? (JSON.parse(
          fs.readFileSync(path.resolve(inputOrPath), "utf8").replace(/^\uFEFF/, "")
        ) as FigmaDocumentInput)
      : inputOrPath;

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();
  const layers: GraphLayer[] = [];
  const figmaIdToGraphId = new Map<string, string>();
  const pendingInstanceLinks: Array<{ instanceGraphId: string; figmaComponentId: string }> = [];

  const addEdge = (edge: GraphEdge) => {
    const key = `${edge.source}|${edge.type}|${edge.target}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push(edge);
  };

  // 1. Register design tokens from styles
  const tokenIds: string[] = [];
  const stylesMap = data.styles ?? {};
  for (const [styleId, style] of Object.entries(stylesMap)) {
    const id = `token:${slugify(styleId)}`;
    tokenIds.push(id);
    figmaIdToGraphId.set(styleId, id);
    nodes.set(id, {
      id,
      type: "token",
      name: style.name || styleId,
      summary: style.description || `${style.styleType ?? "Design"} token`,
      tags: ["token", ...(style.styleType ? [style.styleType.toLowerCase()] : [])],
      complexity: "simple",
      metadata: {
        kind: "design",
        figmaId: styleId,
        styleType: style.styleType ?? "STYLE",
      },
    });
  }

  function mapNodeType(figmaType: string, depth: number): NodeType | null {
    if (figmaType === "CANVAS") return "page";
    if (figmaType === "COMPONENT_SET") return "componentSet";
    if (figmaType === "COMPONENT") return "component";
    if (figmaType === "INSTANCE") return "instance";
    if ((figmaType === "FRAME" || figmaType === "SECTION") && depth <= 2) return "screen";
    return null;
  }

  function visit(
    fNode: FigmaNodeInput,
    depth: number,
    parentGraphId: string | null,
    pageNodeIds: string[]
  ): void {
    const mapped = mapNodeType(fNode.type, depth);
    let currentGraphId = parentGraphId;

    if (mapped) {
      const baseGraphId = `${mapped}:${slugify(fNode.id)}`;
      let graphId = baseGraphId;
      let suffix = 2;
      while (nodes.has(graphId)) {
        graphId = `${baseGraphId}-${suffix++}`;
      }
      currentGraphId = graphId;
      figmaIdToGraphId.set(fNode.id, graphId);
      if (mapped !== "page") {
        pageNodeIds.push(graphId);
      }

      const childCount = fNode.children?.length ?? 0;
      nodes.set(graphId, {
        id: graphId,
        type: mapped,
        name: fNode.name || fNode.id,
        summary: `${fNode.type} node${childCount > 0 ? ` with ${childCount} children` : ""}.`,
        tags: [mapped, fNode.type.toLowerCase()],
        complexity: childCount > 12 ? "complex" : childCount > 4 ? "moderate" : "simple",
        metadata: {
          kind: "design",
          figmaId: fNode.id,
          figmaType: fNode.type,
          ...(fNode.absoluteBoundingBox ? { bounds: fNode.absoluteBoundingBox } : {}),
        },
      });

      if (parentGraphId) {
        const edgeType =
          nodes.get(parentGraphId)?.type === "componentSet" && mapped === "component"
            ? "variant_of"
            : "contains";
        addEdge({
          source: edgeType === "variant_of" ? graphId : parentGraphId,
          target: edgeType === "variant_of" ? parentGraphId : graphId,
          type: edgeType,
          direction: "forward",
          weight: edgeType === "variant_of" ? 0.8 : 1.0,
        });
      }

      if (mapped === "instance" && fNode.componentId) {
        pendingInstanceLinks.push({
          instanceGraphId: graphId,
          figmaComponentId: fNode.componentId,
        });
      }

      if (fNode.styles) {
        for (const styleRefId of Object.values(fNode.styles)) {
          const tokenGraphId = figmaIdToGraphId.get(styleRefId);
          if (tokenGraphId) {
            addEdge({
              source: graphId,
              target: tokenGraphId,
              type: "uses_token",
              direction: "forward",
              weight: 0.6,
            });
          }
        }
      }
    }

    for (const child of fNode.children ?? []) {
      visit(child, depth + 1, currentGraphId, pageNodeIds);
    }
  }

  const doc = data.document;
  const pages = doc?.children ?? [];
  for (const page of pages) {
    const pageNodeIds: string[] = [];
    visit(page, 1, null, pageNodeIds);
    const pageGraphId = figmaIdToGraphId.get(page.id);
    if (pageGraphId) {
      layers.push({
        id: `layer:${slugify(page.id)}`,
        name: page.name || page.id,
        description: `Figma page: ${page.name || page.id}`,
        nodeIds: [pageGraphId, ...pageNodeIds],
      });
    }
  }

  for (const link of pendingInstanceLinks) {
    const targetId = figmaIdToGraphId.get(link.figmaComponentId);
    if (targetId) {
      addEdge({
        source: link.instanceGraphId,
        target: targetId,
        type: "instance_of",
        direction: "forward",
        weight: 0.8,
      });
    }
  }

  if (tokenIds.length > 0) {
    layers.push({
      id: "layer:design-tokens",
      name: "Design Tokens",
      description: "Shared Figma styles and design tokens.",
      nodeIds: tokenIds.sort(),
    });
  }

  const tour: TourStep[] = layers.slice(0, 6).map((layer, idx) => ({
    order: idx + 1,
    title: layer.name,
    description: layer.description,
    nodeIds: layer.nodeIds.slice(0, 3),
  }));

  const projectName =
    options?.projectName ??
    (data.name?.trim() ||
      (typeof inputOrPath === "string"
        ? path.basename(inputOrPath, path.extname(inputOrPath))
        : "figma-design"));

  return KnowledgeGraphSchema.parse({
    version: "1.0.0",
    kind: "design",
    project: {
      name: projectName,
      languages: ["Figma"],
      frameworks: ["Design System"],
      description: `Figma design graph with ${nodes.size} design nodes across ${layers.length} layers.`,
      analyzedAt: new Date().toISOString(),
      gitCommitHash: "",
    },
    nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    edges: edges.sort((a, b) =>
      `${a.source}:${a.type}:${a.target}`.localeCompare(`${b.source}:${b.type}:${b.target}`)
    ),
    layers: layers.sort((a, b) => a.id.localeCompare(b.id)),
    tour,
  });
}
