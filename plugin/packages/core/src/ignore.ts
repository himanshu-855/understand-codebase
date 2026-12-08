import fs from "node:fs";
import path from "node:path";
import ignore, { type Ignore } from "ignore";

export const DEFAULT_IGNORE_PATTERNS: readonly string[] = [
  // Version control & tool state
  ".git/",
  ".uc/",

  // Dependency folders
  "node_modules/",
  "vendor/",
  ".venv/",
  "venv/",
  "__pycache__/",
  ".pytest_cache/",
  ".mypy_cache/",
  ".ruff_cache/",

  // Build outputs
  "dist/",
  "build/",
  "target/",
  ".next/",
  ".nuxt/",
  "out/",
  "coverage/",
  ".turbo/",

  // Lock files
  "package-lock.json",
  "pnpm-lock.yaml",
  "yarn.lock",
  "bun.lockb",
  "bun.lock",
  "Cargo.lock",
  "poetry.lock",
  "Pipfile.lock",
  "Gemfile.lock",
  "composer.lock",
  "go.sum",

  // Editor & OS folders
  ".idea/",
  ".vscode/",
  ".DS_Store",
  "Thumbs.db",

  // Logs & temp
  "*.log",
  "*.tmp",
  "*.tsbuildinfo",

  // Minified & generated
  "*.min.js",
  "*.min.css",
  "*.map",

  // Binaries & media
  "*.png",
  "*.jpg",
  "*.jpeg",
  "*.gif",
  "*.webp",
  "*.ico",
  "*.svg",
  "*.pdf",
  "*.zip",
  "*.tar",
  "*.gz",
  "*.tgz",
  "*.7z",
  "*.exe",
  "*.dll",
  "*.so",
  "*.dylib",
  "*.wasm",
  "*.woff",
  "*.woff2",
  "*.ttf",
  "*.eot",
  "*.mp3",
  "*.mp4",
  "*.mov",
  "*.avi",
  "*.pyc",
  "*.pyo",
  "*.class",
  "*.jar",
  "*.o",
  "*.a",
];

export function toPosixRelativePath(filePath: string): string {
  return filePath
    .split(path.sep)
    .join("/")
    .replace(/^\.\//, "")
    .replace(/^\/+/, "");
}

function readIgnoreFileLines(filePath: string): string[] {
  if (!fs.existsSync(filePath)) {
    return [];
  }
  const content = fs.readFileSync(filePath, "utf8");
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
}

export interface IgnoreFilter {
  isIgnored(relativePath: string, isDirectory?: boolean): boolean;
}

export function createIgnoreFilter(
  rootDir: string,
  extraExcludes: readonly string[] = []
): IgnoreFilter {
  const ig: Ignore = ignore();

  // Order, later wins: built-in defaults, .gitignore, .uc/.ucignore, .ucignore, --exclude
  ig.add([...DEFAULT_IGNORE_PATTERNS]);
  ig.add(readIgnoreFileLines(path.join(rootDir, ".gitignore")));
  ig.add(readIgnoreFileLines(path.join(rootDir, ".uc", ".ucignore")));
  ig.add(readIgnoreFileLines(path.join(rootDir, ".ucignore")));

  const cleanedExcludes = extraExcludes
    .map((pattern) => pattern.trim())
    .filter((pattern) => pattern.length > 0);
  if (cleanedExcludes.length > 0) {
    ig.add(cleanedExcludes);
  }

  return {
    isIgnored(relativePath: string, isDirectory = false): boolean {
      const normalized = toPosixRelativePath(relativePath);
      if (normalized.length === 0) {
        return false;
      }
      const target = isDirectory && !normalized.endsWith("/")
        ? `${normalized}/`
        : normalized;
      return ig.ignores(target);
    },
  };
}
