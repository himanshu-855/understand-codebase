import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ConfigInfoSchema, MetaInfoSchema, validateKnowledgeGraph } from "./schema.js";
import type { ConfigInfo, KnowledgeGraph, MetaInfo } from "./types.js";

export const UC_DIR_NAME = ".uc";

export function getUcDir(rootDir: string): string {
  return path.join(path.resolve(rootDir), UC_DIR_NAME);
}

export function writeJsonAtomic(filePath: string, data: unknown): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });

  const suffix = crypto.randomBytes(6).toString("hex");
  const tempPath = path.join(dir, `.${path.basename(filePath)}.${process.pid}.${suffix}.tmp`);
  const serialized = `${JSON.stringify(data, null, 2)}\n`;

  try {
    fs.writeFileSync(tempPath, serialized, "utf8");
    fs.renameSync(tempPath, filePath);
  } catch (error) {
    if (fs.existsSync(tempPath)) {
      fs.rmSync(tempPath, { force: true });
    }
    throw error;
  }
}

export function readJsonIfExists<T>(filePath: string): T | null {
  if (!fs.existsSync(filePath)) {
    return null;
  }
  const raw = fs.readFileSync(filePath, "utf8");
  return JSON.parse(raw) as T;
}

export function ensureUcGitignore(rootDir: string): string {
  const ucDir = getUcDir(rootDir);
  fs.mkdirSync(ucDir, { recursive: true });
  const gitignorePath = path.join(ucDir, ".gitignore");
  const required = ["intermediate/", "diff-overlay.json", "server.json"];
  let existing = "";
  if (fs.existsSync(gitignorePath)) {
    existing = fs.readFileSync(gitignorePath, "utf8");
  }
  const lines = existing
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  let changed = !fs.existsSync(gitignorePath);
  for (const entry of required) {
    if (!lines.includes(entry)) {
      lines.push(entry);
      changed = true;
    }
  }
  if (changed) {
    fs.writeFileSync(gitignorePath, `${lines.join("\n")}\n`, "utf8");
  }
  return gitignorePath;
}

export function saveKnowledgeGraph(rootDir: string, graph: KnowledgeGraph): string {
  const validated = validateKnowledgeGraph(graph);
  ensureUcGitignore(rootDir);
  const targetPath = path.join(getUcDir(rootDir), "knowledge-graph.json");
  writeJsonAtomic(targetPath, validated);
  return targetPath;
}

export function saveMeta(rootDir: string, meta: MetaInfo): string {
  const validated = MetaInfoSchema.parse(meta);
  const targetPath = path.join(getUcDir(rootDir), "meta.json");
  writeJsonAtomic(targetPath, validated);
  return targetPath;
}

export function ensureConfig(
  rootDir: string,
  defaults: Partial<ConfigInfo> = {}
): string {
  ensureUcGitignore(rootDir);
  const targetPath = path.join(getUcDir(rootDir), "config.json");
  if (!fs.existsSync(targetPath)) {
    const config = ConfigInfoSchema.parse({
      autoUpdate: defaults.autoUpdate ?? false,
      outputLanguage: defaults.outputLanguage ?? "en",
    });
    writeJsonAtomic(targetPath, config);
  }
  return targetPath;
}

export function updateConfig(
  rootDir: string,
  updates: Partial<ConfigInfo> = {}
): ConfigInfo {
  ensureUcGitignore(rootDir);
  const targetPath = path.join(getUcDir(rootDir), "config.json");
  const existing = readJsonIfExists<Partial<ConfigInfo>>(targetPath) ?? {};
  const merged = ConfigInfoSchema.parse({
    autoUpdate: updates.autoUpdate ?? existing.autoUpdate ?? false,
    outputLanguage: updates.outputLanguage ?? existing.outputLanguage ?? "en",
  });
  writeJsonAtomic(targetPath, merged);
  return merged;
}
