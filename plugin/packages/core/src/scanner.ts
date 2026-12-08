import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createIgnoreFilter, toPosixRelativePath } from "./ignore.js";
import type {
  Complexity,
  FileCategory,
  GraphNode,
  KnowledgeGraph,
  ScannedFile,
} from "./types.js";

const EXTENSION_LANGUAGES: Record<string, string> = {
  ".ts": "TypeScript",
  ".tsx": "TypeScript",
  ".mts": "TypeScript",
  ".cts": "TypeScript",
  ".js": "JavaScript",
  ".jsx": "JavaScript",
  ".mjs": "JavaScript",
  ".cjs": "JavaScript",
  ".py": "Python",
  ".pyi": "Python",
  ".go": "Go",
  ".rs": "Rust",
  ".java": "Java",
  ".kt": "Kotlin",
  ".kts": "Kotlin",
  ".scala": "Scala",
  ".c": "C",
  ".h": "C",
  ".cpp": "C++",
  ".cc": "C++",
  ".cxx": "C++",
  ".hpp": "C++",
  ".cs": "C#",
  ".rb": "Ruby",
  ".php": "PHP",
  ".swift": "Swift",
  ".dart": "Dart",
  ".graphql": "GraphQL",
  ".gql": "GraphQL",
  ".json": "JSON",
  ".jsonc": "JSON",
  ".md": "Markdown",
  ".mdx": "Markdown",
  ".proto": "Protobuf",
  ".sh": "Shell",
  ".bash": "Shell",
  ".zsh": "Shell",
  ".sql": "SQL",
  ".tf": "Terraform",
  ".tfvars": "Terraform",
  ".toml": "TOML",
  ".yaml": "YAML",
  ".yml": "YAML",
  ".html": "HTML",
  ".htm": "HTML",
  ".css": "CSS",
  ".scss": "CSS",
  ".xml": "XML",
  ".csv": "CSV",
  ".lua": "Lua",
  ".ps1": "PowerShell",
  ".bat": "Batch",
  ".cmd": "Batch",
  ".txt": "Text",
  ".rst": "reStructuredText",
};

const CONFIG_LANGUAGES = new Set([
  "Dockerfile",
  "env",
  "JSON",
  "Makefile",
  "TOML",
  "YAML",
  "Terraform",
]);

const DOCUMENT_LANGUAGES = new Set(["Markdown", "Text", "reStructuredText"]);

const CODE_LANGUAGES = new Set([
  "TypeScript",
  "JavaScript",
  "Python",
  "Go",
  "Rust",
  "Java",
  "Kotlin",
  "Scala",
  "C",
  "C++",
  "C#",
  "Ruby",
  "PHP",
  "Swift",
  "Dart",
  "GraphQL",
  "Protobuf",
  "Shell",
  "SQL",
  "HTML",
  "CSS",
  "Lua",
  "PowerShell",
  "Batch",
]);

export function detectLanguage(relativePath: string): string {
  const baseName = path.posix.basename(relativePath);
  const lowerBase = baseName.toLowerCase();

  if (lowerBase === "dockerfile" || lowerBase.startsWith("dockerfile.")) {
    return "Dockerfile";
  }
  if (lowerBase === "makefile" || lowerBase === "gnumakefile") {
    return "Makefile";
  }
  if (lowerBase === "jenkinsfile") {
    return "Jenkinsfile";
  }
  if (lowerBase === ".env" || lowerBase.startsWith(".env.")) {
    return "env";
  }

  const ext = path.posix.extname(lowerBase);
  return EXTENSION_LANGUAGES[ext] ?? "Unknown";
}

export function classifyFile(relativePath: string, language: string): FileCategory {
  const lower = relativePath.toLowerCase();
  const baseName = path.posix.basename(lower);

  if (
    lower.includes("/__tests__/") ||
    lower.startsWith("__tests__/") ||
    lower.includes("/tests/") ||
    lower.startsWith("tests/") ||
    lower.includes("/test/") ||
    lower.startsWith("test/") ||
    /\.(test|spec)\.[^.]+$/.test(baseName) ||
    /^test_.*\.py$/.test(baseName) ||
    /_test\.(py|go)$/.test(baseName)
  ) {
    return "test";
  }

  if (
    CONFIG_LANGUAGES.has(language) ||
    /\.config\.[^.]+$/.test(baseName) ||
    baseName.startsWith("tsconfig")
  ) {
    return "config";
  }

  if (DOCUMENT_LANGUAGES.has(language)) {
    return "document";
  }

  if (CODE_LANGUAGES.has(language)) {
    return "code";
  }

  return "other";
}

export function computeLineComplexity(lineCount: number): Complexity {
  if (lineCount < 50) {
    return "simple";
  }
  if (lineCount <= 200) {
    return "moderate";
  }
  return "complex";
}

export function countLines(content: string): number {
  if (content.length === 0) {
    return 0;
  }
  return content.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n").length;
}

export function extractEnvKeys(content: string): string[] {
  const keys: string[] = [];
  for (const line of content.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (match?.[1]) {
      keys.push(match[1]);
    }
  }
  return keys.sort((a, b) => a.localeCompare(b, "en"));
}

export interface ScanOptions {
  exclude?: readonly string[];
}

export interface ScanResult {
  rootDir: string;
  projectName: string;
  files: ScannedFile[];
  languages: string[];
}

function isInsideRoot(rootRealPath: string, targetPath: string): boolean {
  const rel = path.relative(rootRealPath, targetPath);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function scanRepository(rootDir: string, options: ScanOptions = {}): ScanResult {
  const resolvedRoot = path.resolve(rootDir);
  const rootRealPath = fs.realpathSync(resolvedRoot);
  const filter = createIgnoreFilter(resolvedRoot, options.exclude);
  const files: ScannedFile[] = [];

  function walk(currentDir: string): void {
    const entries = fs
      .readdirSync(currentDir, { withFileTypes: true })
      .sort((a, b) => a.name.localeCompare(b.name, "en"));

    for (const entry of entries) {
      const fullPath = path.join(currentDir, entry.name);
      const relPath = toPosixRelativePath(path.relative(resolvedRoot, fullPath));

      if (entry.isSymbolicLink()) {
        try {
          const realTarget = fs.realpathSync(fullPath);
          if (!isInsideRoot(rootRealPath, realTarget)) {
            continue;
          }
          const stat = fs.statSync(realTarget);
          if (stat.isDirectory()) {
            if (!filter.isIgnored(relPath, true)) {
              walk(fullPath);
            }
            continue;
          }
        } catch {
          continue;
        }
      }

      if (entry.isDirectory()) {
        if (!filter.isIgnored(relPath, true)) {
          walk(fullPath);
        }
        continue;
      }

      if (!entry.isFile() || filter.isIgnored(relPath, false)) {
        continue;
      }

      const language = detectLanguage(relPath);
      const category = classifyFile(relPath, language);
      const content = fs.readFileSync(fullPath, "utf8");
      const lineCount = countLines(content);
      const complexity = computeLineComplexity(lineCount);

      const scanned: ScannedFile = {
        path: relPath,
        language,
        lineCount,
        category,
        complexity,
      };

      if (language === "env") {
        scanned.envKeys = extractEnvKeys(content);
      }

      files.push(scanned);
    }
  }

  walk(resolvedRoot);

  files.sort((a, b) => a.path.localeCompare(b.path, "en"));

  const languages = Array.from(
    new Set(
      files
        .map((f) => f.language)
        .filter((lang) => lang !== "Unknown")
    )
  ).sort((a, b) => a.localeCompare(b, "en"));

  return {
    rootDir: resolvedRoot,
    projectName: path.basename(resolvedRoot),
    files,
    languages,
  };
}

export function getGitCommitHash(rootDir: string): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      cwd: rootDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

export function buildFileGraph(
  scanResult: ScanResult,
  options: { analyzedAt?: string; gitCommitHash?: string } = {}
): KnowledgeGraph {
  const analyzedAt = options.analyzedAt ?? new Date().toISOString();
  const gitCommitHash =
    options.gitCommitHash ?? getGitCommitHash(scanResult.rootDir);

  const nodes: GraphNode[] = scanResult.files.map((file) => ({
    id: `file:${file.path}`,
    type: "file",
    name: path.posix.basename(file.path),
    filePath: file.path,
    lineRange: file.lineCount > 0 ? [1, file.lineCount] : [0, 0],
    summary: "",
    tags: [],
    complexity: file.complexity,
  }));

  return {
    version: "1.0.0",
    kind: "codebase",
    project: {
      name: scanResult.projectName,
      languages: scanResult.languages,
      frameworks: [],
      description: "",
      analyzedAt,
      gitCommitHash,
    },
    nodes,
    edges: [],
    layers: [],
    tour: [],
  };
}
