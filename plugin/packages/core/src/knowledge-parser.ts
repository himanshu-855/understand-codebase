import fs from "node:fs";
import path from "node:path";
import YAML from "yaml";
import { KnowledgeGraphSchema } from "./schema.js";
import type {
  GraphEdge,
  GraphLayer,
  GraphNode,
  KnowledgeGraph,
  TourStep,
} from "./types.js";

const IGNORED_DIRS = new Set([".git", ".uc", "node_modules", ".obsidian"]);

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "item"
  );
}

function isInsideRoot(rootRealPath: string, candidateRealPath: string): boolean {
  const rel = path.relative(rootRealPath, candidateRealPath);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function collectMarkdownFiles(
  rootDir: string,
  rootRealPath: string,
  currentDir: string,
  out: string[]
): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (IGNORED_DIRS.has(entry.name)) continue;
    const full = path.join(currentDir, entry.name);
    if (entry.isSymbolicLink()) {
      try {
        const real = fs.realpathSync(full);
        if (!isInsideRoot(rootRealPath, real)) continue;
        const stat = fs.statSync(real);
        if (stat.isDirectory()) {
          collectMarkdownFiles(rootDir, rootRealPath, full, out);
        } else if (/\.(md|markdown|mdx)$/i.test(entry.name)) {
          out.push(path.relative(rootDir, full).replace(/\\/g, "/"));
        }
      } catch {
        continue;
      }
      continue;
    }
    if (entry.isDirectory()) {
      collectMarkdownFiles(rootDir, rootRealPath, full, out);
    } else if (/\.(md|markdown|mdx)$/i.test(entry.name)) {
      out.push(path.relative(rootDir, full).replace(/\\/g, "/"));
    }
  }
}

function parseFrontmatter(content: string): {
  data: Record<string, unknown>;
  body: string;
} {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(content);
  if (!match) return { data: {}, body: content };
  try {
    const parsed = YAML.parse(match[1]!);
    return {
      data: parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {},
      body: match[2] ?? "",
    };
  } catch {
    return { data: {}, body: content };
  }
}

function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === "string" && v.trim().length > 0).map((v) => v.trim());
  }
  if (typeof value === "string" && value.trim()) {
    return value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [];
}

export function parseKnowledgeWiki(
  wikiDir: string,
  options?: { projectName?: string }
): KnowledgeGraph {
  const resolved = path.resolve(wikiDir);
  const rootRealPath = fs.realpathSync(resolved);
  const relFiles: string[] = [];
  collectMarkdownFiles(resolved, rootRealPath, resolved, relFiles);
  relFiles.sort();

  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeKeys = new Set<string>();
  const articleByBasename = new Map<string, string>();
  const articleByRelNoExt = new Map<string, string>();
  const parsedArticles: Array<{
    id: string;
    relPath: string;
    title: string;
    body: string;
    tags: string[];
    author?: string;
    sources: string[];
    claims: string[];
    folder: string;
  }> = [];

  for (const relPath of relFiles) {
    const absPath = path.join(resolved, relPath);
    const raw = fs.readFileSync(absPath, "utf8").replace(/^\uFEFF/, "");
    const { data, body } = parseFrontmatter(raw);
    const headingMatch = /^#\s+(.+)$/m.exec(body);
    const baseName = path.basename(relPath, path.extname(relPath));
    const title =
      (typeof data.title === "string" && data.title.trim()) ||
      (headingMatch?.[1]?.trim()) ||
      baseName;

    const tags = [...new Set([...toStringList(data.tags), ...toStringList(data.topics)])].sort();
    const sources = toStringList(data.sources);
    const claims = toStringList(data.claims);
    const author = typeof data.author === "string" && data.author.trim() ? data.author.trim() : undefined;

    const firstParagraph = body
      .split(/\r?\n\r?\n/)
      .map((p) => p.replace(/^#.*$/gm, "").trim())
      .find((p) => p.length > 0);
    const summary =
      (typeof data.summary === "string" && data.summary.trim()) ||
      (firstParagraph ? firstParagraph.slice(0, 180) : `Wiki article: ${title}`);

    const lineCount = raw.split(/\r?\n/).length;
    const id = `article:${relPath}`;
    const folderDir = path.posix.dirname(relPath);
    const folder = folderDir === "." ? "General" : folderDir.split("/")[0]!;

    nodes.set(id, {
      id,
      type: "article",
      name: title,
      filePath: relPath,
      lineRange: [1, Math.max(1, lineCount)],
      summary,
      tags,
      complexity: lineCount > 250 ? "complex" : lineCount > 80 ? "moderate" : "simple",
      metadata: {
        kind: "knowledge",
        folder,
        ...(author ? { author } : {}),
      },
    });

    articleByBasename.set(baseName.toLowerCase(), id);
    articleByRelNoExt.set(relPath.replace(/\.(md|markdown|mdx)$/i, "").toLowerCase(), id);
    parsedArticles.push({ id, relPath, title, body, tags, author, sources, claims, folder });
  }

  const addEdge = (edge: GraphEdge) => {
    const key = `${edge.source}|${edge.type}|${edge.target}`;
    if (edgeKeys.has(key)) return;
    edgeKeys.add(key);
    edges.push(edge);
  };

  const layerNodeIds = new Map<string, string[]>();

  for (const article of parsedArticles) {
    const bucket = layerNodeIds.get(article.folder) ?? [];
    bucket.push(article.id);
    layerNodeIds.set(article.folder, bucket);

    for (const tag of article.tags) {
      const topicId = `topic:${slugify(tag)}`;
      if (!nodes.has(topicId)) {
        nodes.set(topicId, {
          id: topicId,
          type: "topic",
          name: tag,
          summary: `Topic grouping articles tagged with "${tag}".`,
          tags: [tag],
          complexity: "simple",
          metadata: { kind: "knowledge" },
        });
      }
      addEdge({
        source: article.id,
        target: topicId,
        type: "categorized_under",
        direction: "forward",
        weight: 0.6,
      });
    }

    for (const src of article.sources) {
      const sourceId = `source:${slugify(src)}`;
      if (!nodes.has(sourceId)) {
        nodes.set(sourceId, {
          id: sourceId,
          type: "source",
          name: src,
          summary: `Referenced source: ${src}`,
          tags: ["source"],
          complexity: "simple",
          metadata: { url: src },
        });
      }
      addEdge({
        source: article.id,
        target: sourceId,
        type: "cites",
        direction: "forward",
        weight: 0.6,
      });
    }

    for (let i = 0; i < article.claims.length; i++) {
      const claimText = article.claims[i]!;
      const claimId = `claim:${slugify(article.relPath)}:${i + 1}`;
      nodes.set(claimId, {
        id: claimId,
        type: "claim",
        name: claimText.slice(0, 64),
        filePath: article.relPath,
        summary: claimText,
        tags: ["claim"],
        complexity: "simple",
        metadata: { articleId: article.id },
      });
      addEdge({
        source: article.id,
        target: claimId,
        type: "exemplifies",
        direction: "forward",
        weight: 0.6,
      });
    }

    // Wikilinks [[Target]] or [[Target|Alias]]
    const wikiMatches = article.body.matchAll(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|[^\]]+)?\]\]/g);
    for (const match of wikiMatches) {
      const targetName = match[1]!.trim().toLowerCase();
      const targetId = articleByRelNoExt.get(targetName) ?? articleByBasename.get(targetName);
      if (targetId && targetId !== article.id) {
        addEdge({
          source: article.id,
          target: targetId,
          type: "builds_on",
          direction: "forward",
          weight: 0.7,
        });
      }
    }

    // Markdown links [text](relative.md) or [text](https://...)
    const mdMatches = article.body.matchAll(/\[[^\]]+\]\(([^)]+)\)/g);
    for (const match of mdMatches) {
      const rawTarget = match[1]!.trim();
      if (/^https?:\/\//i.test(rawTarget)) {
        const sourceId = `source:${slugify(rawTarget)}`;
        if (!nodes.has(sourceId)) {
          nodes.set(sourceId, {
            id: sourceId,
            type: "source",
            name: rawTarget,
            summary: `External reference: ${rawTarget}`,
            tags: ["source"],
            complexity: "simple",
            metadata: { url: rawTarget },
          });
        }
        addEdge({
          source: article.id,
          target: sourceId,
          type: "cites",
          direction: "forward",
          weight: 0.5,
        });
      } else {
        const cleanTarget = rawTarget.split("#")[0]!.replace(/\.(md|markdown|mdx)$/i, "");
        const resolvedRel = path.posix
          .normalize(path.posix.join(path.posix.dirname(article.relPath), cleanTarget))
          .toLowerCase();
        const targetId =
          articleByRelNoExt.get(resolvedRel) ??
          articleByBasename.get(path.posix.basename(resolvedRel));
        if (targetId && targetId !== article.id) {
          addEdge({
            source: article.id,
            target: targetId,
            type: "cites",
            direction: "forward",
            weight: 0.7,
          });
        }
      }
    }
  }

  const layers: GraphLayer[] = [...layerNodeIds.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([folder, nodeIds]) => ({
      id: `layer:${slugify(folder)}`,
      name: folder,
      description: `Wiki section: ${folder}`,
      nodeIds: [...nodeIds].sort(),
    }));

  const tour: TourStep[] = parsedArticles.slice(0, 6).map((article, idx) => ({
    order: idx + 1,
    title: article.title,
    description: `Read ${article.relPath} to explore ${article.title}.`,
    nodeIds: [article.id],
  }));

  return KnowledgeGraphSchema.parse({
    version: "1.0.0",
    kind: "knowledge",
    project: {
      name: options?.projectName ?? path.basename(resolved),
      languages: ["Markdown"],
      frameworks: ["Wiki"],
      description: `Knowledge graph of ${parsedArticles.length} wiki articles.`,
      analyzedAt: new Date().toISOString(),
      gitCommitHash: "",
    },
    nodes: [...nodes.values()].sort((a, b) => a.id.localeCompare(b.id)),
    edges: edges.sort((a, b) =>
      `${a.source}:${a.type}:${a.target}`.localeCompare(`${b.source}:${b.type}:${b.target}`)
    ),
    layers,
    tour,
  });
}
