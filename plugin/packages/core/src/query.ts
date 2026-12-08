import { execFileSync } from "node:child_process";
import path from "node:path";
import { ensureUcGitignore, getUcDir, writeJsonAtomic } from "./persistence.js";
import { createGraphSearchIndex } from "./search.js";
import { createSemanticSearchIndex } from "./semantic-search.js";
import type { GraphEdge, GraphNode, KnowledgeGraph } from "./types.js";

export interface ChatAnswer {
  question: string;
  answer: string;
  citedFiles: string[];
  matchedNodes: GraphNode[];
}

export function answerFromGraph(
  graph: KnowledgeGraph,
  question: string
): ChatAnswer {
  const semantic = createSemanticSearchIndex(graph.nodes);
  const fuzzy = createGraphSearchIndex(graph.nodes, graph.layers);

  const semHits = semantic.search(question, 6).map((h) => h.node);
  const fuzzyHits = fuzzy.search({ query: question }).slice(0, 6);

  const seen = new Set<string>();
  const matchedNodes: GraphNode[] = [];
  for (const n of [...fuzzyHits, ...semHits]) {
    if (!seen.has(n.id)) {
      seen.add(n.id);
      matchedNodes.push(n);
    }
  }

  const topNodes = matchedNodes.slice(0, 6);
  const citedFiles = Array.from(
    new Set(
      topNodes
        .map((n) => n.filePath)
        .filter((fp): fp is string => Boolean(fp))
    )
  ).sort((a, b) => a.localeCompare(b, "en"));

  if (topNodes.length === 0) {
    return {
      question,
      answer: `No matching components were found in "${graph.project.name}" for: ${question}`,
      citedFiles: [],
      matchedNodes: [],
    };
  }

  const lines = [
    `Based on the knowledge graph for **${graph.project.name}**:`,
    ...topNodes.map((n) => {
      const loc = n.filePath
        ? n.lineRange
          ? `\`${n.filePath}:${n.lineRange[0]}-${n.lineRange[1]}\``
          : `\`${n.filePath}\``
        : `\`${n.id}\``;
      return `- **${n.name}** (${n.type}, ${loc}): ${n.summary || "No summary available."}`;
    }),
  ];

  return {
    question,
    answer: lines.join("\n"),
    citedFiles,
    matchedNodes: topNodes,
  };
}

export interface ExplainResult {
  node: GraphNode;
  layerName?: string;
  incoming: GraphEdge[];
  outgoing: GraphEdge[];
  containedSymbols: GraphNode[];
  markdown: string;
}

export function explainTarget(
  graph: KnowledgeGraph,
  target: string
): ExplainResult | null {
  const normalized = target.replace(/\\/g, "/").trim();
  const node =
    graph.nodes.find((n) => n.id === normalized) ??
    graph.nodes.find((n) => n.filePath === normalized && n.id.endsWith(`:${n.filePath}`)) ??
    graph.nodes.find((n) => n.name.toLowerCase() === normalized.toLowerCase());

  if (!node) return null;

  const layer = graph.layers.find((l) => l.nodeIds.includes(node.id));
  const incoming = graph.edges.filter((e) => e.target === node.id);
  const outgoing = graph.edges.filter((e) => e.source === node.id);
  const containedSymbols =
    node.filePath && node.id.endsWith(`:${node.filePath}`)
      ? graph.nodes.filter(
          (n) =>
            n.filePath === node.filePath &&
            (n.type === "function" || n.type === "class")
        )
      : [];

  const lines = [
    `# ${node.name} (${node.type})`,
    "",
    node.filePath ? `- **Path:** \`${node.filePath}\`` : "",
    node.lineRange ? `- **Lines:** ${node.lineRange[0]}–${node.lineRange[1]}` : "",
    `- **Complexity:** ${node.complexity}`,
    layer ? `- **Layer:** ${layer.name}` : "",
    "",
    `## Summary`,
    node.summary || "No summary available.",
  ].filter(Boolean);

  if (containedSymbols.length > 0) {
    lines.push("", "## Symbols");
    for (const sym of containedSymbols) {
      lines.push(`- \`${sym.name}\` (${sym.type}): ${sym.summary || "—"}`);
    }
  }

  if (outgoing.length > 0) {
    lines.push("", "## Outgoing Relations");
    for (const e of outgoing) {
      lines.push(`- ${e.type} → \`${e.target}\``);
    }
  }

  if (incoming.length > 0) {
    lines.push("", "## Incoming Relations");
    for (const e of incoming) {
      lines.push(`- \`${e.source}\` → ${e.type}`);
    }
  }

  return {
    node,
    layerName: layer?.name,
    incoming,
    outgoing,
    containedSymbols,
    markdown: lines.join("\n"),
  };
}

export interface DiffOverlay {
  generatedAt: string;
  changedFiles: string[];
  directlyAffectedNodeIds: string[];
  impactedNodeIds: string[];
}

export function getGitChangedFiles(rootDir: string): string[] {
  try {
    const statusOut = execFileSync("git", ["status", "--porcelain", "-uall"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    const files = new Set<string>();
    for (const rawLine of statusOut.split(/\r?\n/)) {
      if (rawLine.length < 4) continue;
      const entry = rawLine.slice(3).trim();
      const arrowIdx = entry.indexOf(" -> ");
      const file = arrowIdx >= 0 ? entry.slice(arrowIdx + 4) : entry;
      if (file) {
        const normalized = file.replace(/\\/g, "/").replace(/^"|"$/g, "");
        if (normalized !== ".uc" && !normalized.startsWith(".uc/")) {
          files.add(normalized);
        }
      }
    }
    return Array.from(files).sort((a, b) => a.localeCompare(b, "en"));
  } catch {
    return [];
  }
}

export function computeGitDiffOverlay(
  rootDir: string,
  graph: KnowledgeGraph,
  changedFilesOverride?: readonly string[]
): DiffOverlay {
  const changedFiles = (
    changedFilesOverride
      ? [...changedFilesOverride].map((f) => f.replace(/\\/g, "/")).sort()
      : getGitChangedFiles(rootDir)
  ).filter((f) => f !== ".uc" && !f.startsWith(".uc/"));

  const changedSet = new Set(changedFiles);
  const directIds = graph.nodes
    .filter((n) => n.filePath && changedSet.has(n.filePath))
    .map((n) => n.id)
    .sort((a, b) => a.localeCompare(b, "en"));

  const directSet = new Set(directIds);
  const impactedSet = new Set<string>(directIds);

  // 1-hop blast radius: callers / importers / tests of changed nodes
  for (const edge of graph.edges) {
    if (directSet.has(edge.target)) {
      impactedSet.add(edge.source);
    }
    if (directSet.has(edge.source)) {
      impactedSet.add(edge.target);
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    changedFiles,
    directlyAffectedNodeIds: directIds,
    impactedNodeIds: Array.from(impactedSet).sort((a, b) => a.localeCompare(b, "en")),
  };
}

export function saveDiffOverlay(rootDir: string, overlay: DiffOverlay): string {
  ensureUcGitignore(rootDir);
  const target = path.join(getUcDir(rootDir), "diff-overlay.json");
  writeJsonAtomic(target, overlay);
  return target;
}

export function generateOnboardingGuide(graph: KnowledgeGraph): string {
  const lines: string[] = [
    `# ${graph.project.name} — Onboarding Guide`,
    "",
    graph.project.description || "Overview generated from the project knowledge graph.",
    "",
    "## Tech Stack",
    `- **Languages:** ${graph.project.languages.join(", ") || "Unknown"}`,
    `- **Frameworks:** ${graph.project.frameworks.join(", ") || "None detected"}`,
    "",
  ];

  if (graph.layers.length > 0) {
    lines.push("## Architecture Layers");
    for (const layer of graph.layers) {
      lines.push(`- **${layer.name}** (${layer.nodeIds.length} files): ${layer.description}`);
    }
    lines.push("");
  }

  if (graph.tour.length > 0) {
    lines.push("## Guided Reading Order");
    for (const step of [...graph.tour].sort((a, b) => a.order - b.order)) {
      lines.push(`${step.order}. **${step.title}** — ${step.description}`);
    }
    lines.push("");
  }

  const fileNodes = graph.nodes
    .filter((n) => n.filePath && n.id.endsWith(`:${n.filePath}`))
    .slice(0, 20);

  if (fileNodes.length > 0) {
    lines.push("## Key Files");
    for (const f of fileNodes) {
      lines.push(`- \`${f.filePath}\`: ${f.summary || "—"}`);
    }
  }

  return `${lines.join("\n")}\n`;
}
