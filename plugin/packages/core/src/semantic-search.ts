import type { GraphNode } from "./types.js";

const CONCEPT_SYNONYMS: Record<string, readonly string[]> = {
  auth: ["authentication", "login", "session", "token", "jwt", "password", "oauth"],
  authentication: ["auth", "login", "session", "token", "jwt", "credential"],
  login: ["auth", "authentication", "signin", "session"],
  database: ["store", "storage", "persistence", "sql", "table", "repository", "db"],
  persistence: ["store", "save", "database", "write", "atomic", "file"],
  store: ["persistence", "database", "save", "list", "repository", "crud"],
  api: ["route", "routes", "endpoint", "handler", "http", "server", "controller"],
  route: ["api", "endpoint", "handler", "http"],
  test: ["spec", "assert", "mock", "fixture", "vitest", "pytest"],
  error: ["exception", "diagnostic", "failure", "warning", "invalid"],
  config: ["configuration", "settings", "env", "tsconfig", "manifest"],
  ui: ["component", "dashboard", "view", "sidebar", "canvas", "modal"],
  graph: ["node", "edge", "layer", "tour", "knowledge"],
};

const VECTOR_DIM = 1024;

function fnv1aHash(token: string): number {
  let hash = 2166136261;
  for (let i = 0; i < token.length; i++) {
    hash ^= token.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function tokenizeAndExpand(text: string): string[] {
  const baseTokens = text
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  const expanded: string[] = [];
  for (const tok of baseTokens) {
    expanded.push(tok);
    // Character 3-grams for morphological similarity
    for (let i = 0; i <= tok.length - 3; i++) {
      expanded.push(`~${tok.slice(i, i + 3)}`);
    }
    const syns = CONCEPT_SYNONYMS[tok];
    if (syns) {
      for (const s of syns) {
        expanded.push(s);
      }
    }
  }
  return expanded;
}

function embedText(text: string): Float32Array {
  const vec = new Float32Array(VECTOR_DIM);
  const tokens = tokenizeAndExpand(text);
  for (const tok of tokens) {
    const idx = fnv1aHash(tok) % VECTOR_DIM;
    const weight = tok.startsWith("~") ? 0.45 : 1.0;
    vec[idx] = (vec[idx] ?? 0) + weight;
  }

  let norm = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    const v = vec[i] ?? 0;
    norm += v * v;
  }
  const mag = Math.sqrt(norm);
  if (mag > 0) {
    for (let i = 0; i < VECTOR_DIM; i++) {
      vec[i] = (vec[i] ?? 0) / mag;
    }
  }
  return vec;
}

function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    dot += (a[i] ?? 0) * (b[i] ?? 0);
  }
  return dot;
}

export interface SemanticHit {
  node: GraphNode;
  score: number;
}

export interface SemanticSearchIndex {
  search(query: string, limit?: number): SemanticHit[];
}

export function createSemanticSearchIndex(
  nodes: readonly GraphNode[]
): SemanticSearchIndex {
  const embedded = nodes.map((node) => {
    const doc = [
      node.name,
      node.type,
      node.filePath ?? "",
      node.summary,
      node.tags.join(" "),
      node.languageNotes ?? "",
    ].join(" ");
    return { node, vector: embedText(doc) };
  });

  return {
    search(query: string, limit = 15): SemanticHit[] {
      const trimmed = query.trim();
      if (!trimmed) return [];
      const qVec = embedText(trimmed);

      return embedded
        .map((entry) => ({
          node: entry.node,
          score: cosineSimilarity(qVec, entry.vector),
        }))
        .filter((hit) => hit.score >= 0.25)
        .sort((a, b) => b.score - a.score || a.node.id.localeCompare(b.node.id, "en"))
        .slice(0, limit);
    },
  };
}
