import fs from "node:fs";
import path from "node:path";
import {
  computeRepositoryFingerprints,
  type FingerprintsFile,
} from "./fingerprints.js";
import { detectFrameworks } from "./frameworks.js";
import { createDefaultParserRegistry } from "./parsers/default-registry.js";
import type { ParserRegistry } from "./parsers/registry.js";
import type { ParseDiagnostic, ParseResult } from "./parsers/types.js";
import { buildSymbolAndEdgeGraph, loadTsConfigPaths } from "./resolver.js";
import {
  getGitCommitHash,
  scanRepository,
  type ScanOptions,
} from "./scanner.js";
import type { GraphNode, KnowledgeGraph, NodeType } from "./types.js";

export interface AnalyzeOptions extends ScanOptions {
  registry?: ParserRegistry;
  analyzedAt?: string;
  gitCommitHash?: string;
}

export interface AnalyzeResult {
  graph: KnowledgeGraph;
  diagnostics: ParseDiagnostic[];
  fingerprints: FingerprintsFile;
}

function resolveFileNodeType(parseResult?: ParseResult): NodeType {
  return parseResult?.fileNodeType ?? "file";
}

function makeFileNodeId(nodeType: NodeType, filePath: string): string {
  const prefix =
    nodeType === "config" ||
    nodeType === "document" ||
    nodeType === "service" ||
    nodeType === "pipeline" ||
    nodeType === "schema" ||
    nodeType === "resource"
      ? nodeType
      : "file";
  return `${prefix}:${filePath}`;
}

export async function analyzeRepository(
  rootDir: string,
  options: AnalyzeOptions = {}
): Promise<AnalyzeResult> {
  const scanResult = scanRepository(rootDir, options);
  const registry = options.registry ?? createDefaultParserRegistry();
  const tsConfig = loadTsConfigPaths(scanResult.rootDir);

  const parseResults = new Map<string, ParseResult>();
  const diagnostics: ParseDiagnostic[] = [];

  for (const file of scanResult.files) {
    const fullPath = path.join(scanResult.rootDir, file.path);
    const content = fs.readFileSync(fullPath, "utf8");
    const { result, diagnostic } = await registry.parseFile({
      filePath: file.path,
      language: file.language,
      content,
    });
    parseResults.set(file.path, result);
    if (diagnostic) {
      diagnostics.push(diagnostic);
    }
  }

  const fileNodeIds = new Map<string, string>();
  const fileNodes: GraphNode[] = scanResult.files.map((file) => {
    const parseResult = parseResults.get(file.path);
    const nodeType = resolveFileNodeType(parseResult);
    const id = makeFileNodeId(nodeType, file.path);
    fileNodeIds.set(file.path, id);

    return {
      id,
      type: nodeType,
      name: path.posix.basename(file.path),
      filePath: file.path,
      lineRange: file.lineCount > 0 ? [1, file.lineCount] : [0, 0],
      summary: "",
      tags: [],
      complexity: file.complexity,
    };
  });

  const { symbolNodes, edges } = buildSymbolAndEdgeGraph(
    parseResults,
    fileNodeIds,
    tsConfig
  );

  const allNodes = [...fileNodes, ...symbolNodes].sort((a, b) =>
    a.id.localeCompare(b.id, "en")
  );

  const frameworks = detectFrameworks(scanResult.rootDir, parseResults);
  const analyzedAt = options.analyzedAt ?? new Date().toISOString();
  const gitCommitHash =
    options.gitCommitHash ?? getGitCommitHash(scanResult.rootDir);

  const fingerprints = computeRepositoryFingerprints(
    scanResult.rootDir,
    scanResult.files,
    parseResults,
    analyzedAt
  );

  const graph: KnowledgeGraph = {
    version: "1.0.0",
    kind: "codebase",
    project: {
      name: scanResult.projectName,
      languages: scanResult.languages,
      frameworks,
      description: "",
      analyzedAt,
      gitCommitHash,
    },
    nodes: allNodes,
    edges,
    layers: [],
    tour: [],
  };

  return { graph, diagnostics, fingerprints };
}
