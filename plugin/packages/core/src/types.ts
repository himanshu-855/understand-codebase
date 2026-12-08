export const NODE_TYPES = [
  // Code
  "file",
  "function",
  "class",
  "module",
  "concept",
  // Non-code
  "config",
  "document",
  "service",
  "table",
  "endpoint",
  "pipeline",
  "schema",
  "resource",
  // Domain
  "domain",
  "flow",
  "step",
  // Knowledge
  "article",
  "entity",
  "topic",
  "claim",
  "source",
  // Design
  "page",
  "screen",
  "component",
  "componentSet",
  "instance",
  "token",
] as const;

export type NodeType = (typeof NODE_TYPES)[number];

export const EDGE_TYPES = [
  // Structural
  "imports",
  "exports",
  "contains",
  "inherits",
  "implements",
  // Behavioural
  "calls",
  "subscribes",
  "publishes",
  "middleware",
  // Data flow
  "reads_from",
  "writes_to",
  "transforms",
  "validates",
  // Dependencies
  "depends_on",
  "tested_by",
  "configures",
  // Semantic
  "related",
  "similar_to",
  // Infrastructure
  "deploys",
  "serves",
  "provisions",
  "triggers",
  // Schema
  "migrates",
  "documents",
  "routes",
  "defines_schema",
  // Domain
  "contains_flow",
  "flow_step",
  "cross_domain",
  // Knowledge
  "cites",
  "contradicts",
  "builds_on",
  "exemplifies",
  "categorized_under",
  "authored_by",
  // Design
  "instance_of",
  "variant_of",
  "uses_token",
] as const;

export type EdgeType = (typeof EDGE_TYPES)[number];

export const COMPLEXITY_LEVELS = ["simple", "moderate", "complex"] as const;
export type Complexity = (typeof COMPLEXITY_LEVELS)[number];

export const EDGE_DIRECTIONS = ["forward", "backward", "bidirectional"] as const;
export type EdgeDirection = (typeof EDGE_DIRECTIONS)[number];

export const GRAPH_KINDS = ["codebase", "knowledge", "design"] as const;
export type GraphKind = (typeof GRAPH_KINDS)[number];

export const OUTPUT_LANGUAGES = ["en", "zh", "zh-TW", "ja", "ko", "ru", "vi"] as const;
export type OutputLanguage = (typeof OUTPUT_LANGUAGES)[number];

export interface ProjectInfo {
  name: string;
  languages: string[];
  frameworks: string[];
  description: string;
  analyzedAt: string;
  gitCommitHash: string;
}

export interface GraphNode {
  id: string;
  type: NodeType;
  name: string;
  filePath?: string;
  lineRange?: [number, number];
  summary: string;
  tags: string[];
  complexity: Complexity;
  languageNotes?: string;
  metadata?: Record<string, unknown>;
}

export interface DomainFlowStep {
  id: string;
  order: number;
  title: string;
  description: string;
  linkedNodeIds: string[];
}

export interface DomainFlow {
  id: string;
  domainId: string;
  name: string;
  description: string;
  steps: DomainFlowStep[];
}

export interface DomainGroup {
  id: string;
  name: string;
  description: string;
  nodeIds: string[];
  flowIds: string[];
}

export interface DomainGraph {
  version: string;
  generatedAt: string;
  project: ProjectInfo;
  domains: DomainGroup[];
  flows: DomainFlow[];
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphEdge {
  source: string;
  target: string;
  type: EdgeType;
  direction: EdgeDirection;
  weight: number;
  description?: string;
}

export interface GraphLayer {
  id: string;
  name: string;
  description: string;
  nodeIds: string[];
}

export interface TourStep {
  order: number;
  title: string;
  description: string;
  nodeIds: string[];
  languageLesson?: string;
}

export interface KnowledgeGraph {
  version: string;
  kind?: GraphKind;
  project: ProjectInfo;
  nodes: GraphNode[];
  edges: GraphEdge[];
  layers: GraphLayer[];
  tour: TourStep[];
}

export interface MetaInfo {
  analyzedAt: string;
  gitCommitHash: string;
  fileCount: number;
}

export interface ConfigInfo {
  autoUpdate: boolean;
  outputLanguage: OutputLanguage;
}

export type FileCategory = "code" | "config" | "document" | "test" | "other";

export interface ScannedFile {
  path: string;
  language: string;
  lineCount: number;
  category: FileCategory;
  complexity: Complexity;
  envKeys?: string[];
}
