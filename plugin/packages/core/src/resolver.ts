import fs from "node:fs";
import path from "node:path";
import type { ParseResult } from "./parsers/types.js";
import { getDefaultEdgeWeight } from "./schema.js";
import type { GraphEdge, GraphNode } from "./types.js";

export interface TsConfigPaths {
  baseUrl: string;
  paths: Record<string, string[]>;
}

const CODE_EXTENSIONS = [
  "",
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
  ".py",
  ".go",
  ".rs",
  ".rb",
  ".php",
  ".java",
  ".kt",
  ".scala",
  ".c",
  ".cpp",
  ".cs",
];

function stripJsonComments(raw: string): string {
  return raw
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

export function loadTsConfigPaths(rootDir: string): TsConfigPaths | undefined {
  const tsconfigPath = path.join(rootDir, "tsconfig.json");
  if (!fs.existsSync(tsconfigPath)) {
    return undefined;
  }
  try {
    const raw = fs.readFileSync(tsconfigPath, "utf8");
    const parsed = JSON.parse(stripJsonComments(raw)) as {
      compilerOptions?: {
        baseUrl?: string;
        paths?: Record<string, string[]>;
      };
    };
    const baseUrl = (parsed.compilerOptions?.baseUrl ?? ".")
      .replace(/^\.\//, "")
      .replace(/\/+$/, "");
    const paths = parsed.compilerOptions?.paths ?? {};
    return { baseUrl: baseUrl === "." ? "" : baseUrl, paths };
  } catch {
    return undefined;
  }
}

function tryResolveCandidate(
  candidatePosix: string,
  knownFiles: Set<string>
): string | undefined {
  const normalized = path.posix.normalize(candidatePosix).replace(/^\.\//, "");

  if (knownFiles.has(normalized)) {
    return normalized;
  }

  // Strip .js/.jsx/.mjs/.cjs (ESM TypeScript imports often use .js for .ts sources)
  const withoutJsExt = normalized.replace(/\.(jsx?|mjs|cjs)$/, "");
  for (const ext of CODE_EXTENSIONS) {
    const withExt = `${withoutJsExt}${ext}`;
    if (knownFiles.has(withExt)) {
      return withExt;
    }
  }

  for (const indexFile of [
    "index.ts",
    "index.tsx",
    "index.js",
    "index.jsx",
    "__init__.py",
  ]) {
    const indexPath = `${withoutJsExt}/${indexFile}`;
    if (knownFiles.has(indexPath)) {
      return indexPath;
    }
  }

  return undefined;
}

export function resolveImportTarget(
  fromFile: string,
  specifier: string,
  knownFiles: Set<string>,
  tsConfig?: TsConfigPaths
): string | undefined {
  const fromDir = path.posix.dirname(fromFile);

  // 1. Explicit relative paths (./ or ../)
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    const joined = fromDir === "." ? specifier : `${fromDir}/${specifier}`;
    return tryResolveCandidate(joined, knownFiles);
  }

  // 2. tsconfig.json path aliases
  if (tsConfig) {
    for (const [pattern, targets] of Object.entries(tsConfig.paths)) {
      if (pattern.includes("*")) {
        const [prefix, suffix] = pattern.split("*");
        if (
          prefix !== undefined &&
          suffix !== undefined &&
          specifier.startsWith(prefix) &&
          specifier.endsWith(suffix)
        ) {
          const wildcard = specifier.slice(
            prefix.length,
            specifier.length - suffix.length
          );
          for (const targetPattern of targets) {
            const mapped = targetPattern.replace("*", wildcard);
            const joined = tsConfig.baseUrl
              ? `${tsConfig.baseUrl}/${mapped}`
              : mapped;
            const resolved = tryResolveCandidate(joined, knownFiles);
            if (resolved) {
              return resolved;
            }
          }
        }
      } else if (specifier === pattern) {
        for (const target of targets) {
          const joined = tsConfig.baseUrl
            ? `${tsConfig.baseUrl}/${target}`
            : target;
          const resolved = tryResolveCandidate(joined, knownFiles);
          if (resolved) {
            return resolved;
          }
        }
      }
    }
  }

  // 3. Python relative imports (e.g. ".helper" or "..utils")
  if (specifier.startsWith(".")) {
    const match = /^(\.+)(.*)$/.exec(specifier);
    if (match) {
      const dots = match[1]?.length ?? 1;
      const rest = (match[2] ?? "").replace(/\./g, "/");
      let base = fromDir;
      for (let i = 1; i < dots; i++) {
        base = path.posix.dirname(base);
      }
      const joined = rest
        ? base === "."
          ? rest
          : `${base}/${rest}`
        : base;
      const resolved = tryResolveCandidate(joined, knownFiles);
      if (resolved) {
        return resolved;
      }
    }
  }

  // 4. Dotted module path (Python: "app.helper" -> "app/helper.py")
  if (specifier.includes(".") && !specifier.includes("/")) {
    const asPath = specifier.replace(/\./g, "/");
    const resolved = tryResolveCandidate(asPath, knownFiles);
    if (resolved) {
      return resolved;
    }
  }

  // 5. Direct relative to file directory or repo root (e.g. Markdown links, Protobuf)
  const fromDirJoined = fromDir === "." ? specifier : `${fromDir}/${specifier}`;
  return (
    tryResolveCandidate(fromDirJoined, knownFiles) ??
    tryResolveCandidate(specifier, knownFiles)
  );
}

export interface SymbolIndexEntry {
  nodeId: string;
  filePath: string;
  name: string;
  owner?: string;
}

export function buildSymbolAndEdgeGraph(
  fileResults: ReadonlyMap<string, ParseResult>,
  fileNodeIds: ReadonlyMap<string, string>,
  tsConfig?: TsConfigPaths
): { symbolNodes: GraphNode[]; edges: GraphEdge[] } {
  const knownFiles = new Set(fileResults.keys());
  const symbolNodes: GraphNode[] = [];
  const symbolsByFile = new Map<string, SymbolIndexEntry[]>();
  const resolvedImportsByFile = new Map<string, string[]>();
  const edges: GraphEdge[] = [];
  const seenNodeIds = new Set<string>(fileNodeIds.values());

  // 1. Emit symbol nodes and `contains` edges
  const sortedFiles = Array.from(fileResults.keys()).sort((a, b) =>
    a.localeCompare(b, "en")
  );

  for (const filePath of sortedFiles) {
    const parseResult = fileResults.get(filePath);
    const parentNodeId = fileNodeIds.get(filePath);
    if (!parseResult || !parentNodeId) {
      continue;
    }

    const fileSymbols: SymbolIndexEntry[] = [];
    const sortedSymbols = [...parseResult.symbols].sort((a, b) => {
      const nameA = a.owner ? `${a.owner}.${a.name}` : a.name;
      const nameB = b.owner ? `${b.owner}.${b.name}` : b.name;
      return nameA.localeCompare(nameB, "en") || a.lineRange[0] - b.lineRange[0];
    });

    for (const sym of sortedSymbols) {
      const qualifiedName = sym.owner ? `${sym.owner}.${sym.name}` : sym.name;
      const nodeId = `${sym.kind}:${filePath}:${qualifiedName}`;
      if (seenNodeIds.has(nodeId)) {
        continue;
      }
      seenNodeIds.add(nodeId);

      symbolNodes.push({
        id: nodeId,
        type: sym.kind,
        name: qualifiedName,
        filePath,
        lineRange: sym.lineRange,
        summary: "",
        tags: [],
        complexity: "simple",
      });

      fileSymbols.push({
        nodeId,
        filePath,
        name: sym.name,
        owner: sym.owner,
      });

      edges.push({
        source: parentNodeId,
        target: nodeId,
        type: "contains",
        direction: "forward",
        weight: getDefaultEdgeWeight("contains"),
      });
    }

    symbolsByFile.set(filePath, fileSymbols);
  }

  // 2. Resolve imports and re-exports -> `imports` / `exports` edges
  const aliasesByFile = new Map<string, Map<string, string>>();
  for (const filePath of sortedFiles) {
    const parseResult = fileResults.get(filePath);
    const sourceNodeId = fileNodeIds.get(filePath);
    if (!parseResult || !sourceNodeId) {
      continue;
    }

    const importedFiles: string[] = [];
    const fileAliases = new Map<string, string>();
    for (const imp of parseResult.imports) {
      if (imp.aliases) {
        for (const [alias, original] of Object.entries(imp.aliases)) {
          fileAliases.set(alias, original);
        }
      }
      const targetFile = resolveImportTarget(
        filePath,
        imp.source,
        knownFiles,
        tsConfig
      );
      if (targetFile && targetFile !== filePath) {
        const targetNodeId = fileNodeIds.get(targetFile);
        if (targetNodeId) {
          importedFiles.push(targetFile);
          edges.push({
            source: sourceNodeId,
            target: targetNodeId,
            type: "imports",
            direction: "forward",
            weight: getDefaultEdgeWeight("imports"),
          });
        }
      }
    }

    for (const exp of parseResult.exports) {
      if (!exp.source) {
        continue;
      }
      const targetFile = resolveImportTarget(
        filePath,
        exp.source,
        knownFiles,
        tsConfig
      );
      if (targetFile && targetFile !== filePath) {
        const targetNodeId = fileNodeIds.get(targetFile);
        if (targetNodeId) {
          importedFiles.push(targetFile);
          edges.push({
            source: sourceNodeId,
            target: targetNodeId,
            type: "exports",
            direction: "forward",
            weight: getDefaultEdgeWeight("exports"),
          });
        }
      }
    }

    aliasesByFile.set(filePath, fileAliases);
    resolvedImportsByFile.set(filePath, Array.from(new Set(importedFiles)));
  }

  // 3. Resolve calls -> `calls` edges
  for (const filePath of sortedFiles) {
    const parseResult = fileResults.get(filePath);
    const fileNodeId = fileNodeIds.get(filePath);
    if (!parseResult || !fileNodeId) {
      continue;
    }

    const localSymbols = symbolsByFile.get(filePath) ?? [];
    const importedFiles = resolvedImportsByFile.get(filePath) ?? [];
    const fileAliases = aliasesByFile.get(filePath);

    for (const call of parseResult.calls) {
      const callerEntry = call.caller
        ? localSymbols.find(
            (s) =>
              (s.owner ? `${s.owner}.${s.name}` : s.name) === call.caller
          )
        : undefined;
      const callerNodeId = callerEntry?.nodeId ?? fileNodeId;

      const aliasedCallee = fileAliases?.get(call.callee) ?? call.callee;
      const simpleCallee = aliasedCallee.includes(".")
        ? aliasedCallee.split(".").at(-1) ?? aliasedCallee
        : aliasedCallee;

      let targetEntry = localSymbols.find(
        (s) =>
          s.name === aliasedCallee ||
          s.name === simpleCallee ||
          (s.owner ? `${s.owner}.${s.name}` : s.name) === aliasedCallee
      );

      if (!targetEntry) {
        for (const impFile of importedFiles) {
          const impSymbols = symbolsByFile.get(impFile) ?? [];
          targetEntry = impSymbols.find(
            (s) =>
              s.name === aliasedCallee ||
              s.name === simpleCallee ||
              (s.owner ? `${s.owner}.${s.name}` : s.name) === aliasedCallee
          );
          if (targetEntry) {
            break;
          }
        }
      }

      if (targetEntry && targetEntry.nodeId !== callerNodeId) {
        edges.push({
          source: callerNodeId,
          target: targetEntry.nodeId,
          type: "calls",
          direction: "forward",
          weight: getDefaultEdgeWeight("calls"),
        });
      }
    }
  }

  // Deduplicate and sort edges deterministically
  const edgeMap = new Map<string, GraphEdge>();
  for (const edge of edges) {
    const key = `${edge.source}|${edge.target}|${edge.type}|${edge.direction}`;
    if (!edgeMap.has(key)) {
      edgeMap.set(key, edge);
    }
  }

  const dedupedEdges = Array.from(edgeMap.values()).sort((a, b) =>
    `${a.source}|${a.target}|${a.type}`.localeCompare(
      `${b.source}|${b.target}|${b.type}`,
      "en"
    )
  );

  symbolNodes.sort((a, b) => a.id.localeCompare(b.id, "en"));

  return { symbolNodes, edges: dedupedEdges };
}
