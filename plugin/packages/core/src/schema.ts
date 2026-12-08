import { z } from "zod";
import {
  COMPLEXITY_LEVELS,
  EDGE_DIRECTIONS,
  EDGE_TYPES,
  GRAPH_KINDS,
  NODE_TYPES,
  OUTPUT_LANGUAGES,
  type EdgeType,
  type KnowledgeGraph,
} from "./types.js";

export const NodeTypeSchema = z.enum(NODE_TYPES);
export const EdgeTypeSchema = z.enum(EDGE_TYPES);
export const ComplexitySchema = z.enum(COMPLEXITY_LEVELS);
export const EdgeDirectionSchema = z.enum(EDGE_DIRECTIONS);
export const GraphKindSchema = z.enum(GRAPH_KINDS);
export const OutputLanguageSchema = z.enum(OUTPUT_LANGUAGES);

export const ProjectInfoSchema = z.object({
  name: z.string().min(1),
  languages: z.array(z.string()),
  frameworks: z.array(z.string()),
  description: z.string(),
  analyzedAt: z.string(),
  gitCommitHash: z.string(),
});

export const GraphNodeSchema = z.object({
  id: z.string().min(1),
  type: NodeTypeSchema,
  name: z.string().min(1),
  filePath: z.string().optional(),
  lineRange: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]).optional(),
  summary: z.string(),
  tags: z.array(z.string()),
  complexity: ComplexitySchema,
  languageNotes: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const GraphEdgeSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  type: EdgeTypeSchema,
  direction: EdgeDirectionSchema,
  weight: z.number().min(0).max(1),
  description: z.string().optional(),
});

export const GraphLayerSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  nodeIds: z.array(z.string()),
});

export const TourStepSchema = z.object({
  order: z.number().int().nonnegative(),
  title: z.string().min(1),
  description: z.string(),
  nodeIds: z.array(z.string()),
  languageLesson: z.string().optional(),
});

export const KnowledgeGraphSchema = z.object({
  version: z.string().min(1),
  kind: GraphKindSchema.optional(),
  project: ProjectInfoSchema,
  nodes: z.array(GraphNodeSchema),
  edges: z.array(GraphEdgeSchema),
  layers: z.array(GraphLayerSchema),
  tour: z.array(TourStepSchema),
});

export const MetaInfoSchema = z.object({
  analyzedAt: z.string(),
  gitCommitHash: z.string(),
  fileCount: z.number().int().nonnegative(),
});

export const ConfigInfoSchema = z.object({
  autoUpdate: z.boolean(),
  outputLanguage: OutputLanguageSchema,
});

export const DomainFlowStepSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().nonnegative(),
  title: z.string().min(1),
  description: z.string(),
  linkedNodeIds: z.array(z.string().min(1)),
});

export const DomainFlowSchema = z.object({
  id: z.string().min(1),
  domainId: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  steps: z.array(DomainFlowStepSchema),
});

export const DomainGroupSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string(),
  nodeIds: z.array(z.string().min(1)),
  flowIds: z.array(z.string().min(1)),
});

export const DomainGraphSchema = z.object({
  version: z.string().min(1),
  generatedAt: z.string(),
  project: ProjectInfoSchema,
  domains: z.array(DomainGroupSchema),
  flows: z.array(DomainFlowSchema),
  nodes: z.array(GraphNodeSchema),
  edges: z.array(GraphEdgeSchema),
});

const EDGE_WEIGHT_TABLE: Partial<Record<EdgeType, number>> = {
  contains: 1.0,
  inherits: 0.9,
  implements: 0.9,
  calls: 0.8,
  exports: 0.8,
  defines_schema: 0.8,
  imports: 0.7,
  deploys: 0.7,
  migrates: 0.7,
  depends_on: 0.6,
  configures: 0.6,
  triggers: 0.6,
};

export function getDefaultEdgeWeight(type: EdgeType): number {
  return EDGE_WEIGHT_TABLE[type] ?? 0.5;
}

export function validateKnowledgeGraph(input: unknown): KnowledgeGraph {
  return KnowledgeGraphSchema.parse(input);
}
