import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { ParseResult } from "./parsers/types.js";
import { getUcDir, readJsonIfExists, writeJsonAtomic } from "./persistence.js";
import type { ScannedFile } from "./types.js";

export interface FileFingerprint {
  contentHash: string;
  structureHash: string;
  functions: string[];
  classes: string[];
  imports: string[];
  exports: string[];
}

export interface FingerprintsFile {
  version: string;
  generatedAt: string;
  files: Record<string, FileFingerprint>;
}

export type IncrementalAction = "skip" | "partial" | "architecture" | "full";

export interface IncrementalPlan {
  action: IncrementalAction;
  reason: string;
  addedFiles: string[];
  removedFiles: string[];
  structuralFiles: string[];
  cosmeticFiles: string[];
  affectedFiles: string[];
  foldersChanged: boolean;
}

function sha256(text: string): string {
  return crypto.createHash("sha256").update(text, "utf8").digest("hex");
}

export function buildFileFingerprint(
  content: string,
  parseResult?: ParseResult
): FileFingerprint {
  const functions = (parseResult?.symbols ?? [])
    .filter((s) => s.kind === "function")
    .map((s) => (s.owner ? `${s.owner}.${s.name}` : s.name))
    .sort((a, b) => a.localeCompare(b, "en"));

  const classes = (parseResult?.symbols ?? [])
    .filter((s) => s.kind === "class")
    .map((s) => (s.owner ? `${s.owner}.${s.name}` : s.name))
    .sort((a, b) => a.localeCompare(b, "en"));

  const imports = (parseResult?.imports ?? [])
    .map((i) => `${i.source}:${[...i.specifiers].sort().join(",")}`)
    .sort((a, b) => a.localeCompare(b, "en"));

  const exports = (parseResult?.exports ?? [])
    .map((e) => `${e.name}:${e.source ?? ""}`)
    .sort((a, b) => a.localeCompare(b, "en"));

  const structureHash = sha256(
    JSON.stringify({ functions, classes, imports, exports })
  );

  return {
    contentHash: sha256(content),
    structureHash,
    functions,
    classes,
    imports,
    exports,
  };
}

export function computeRepositoryFingerprints(
  rootDir: string,
  files: readonly ScannedFile[],
  parseResults: ReadonlyMap<string, ParseResult>,
  generatedAt = new Date().toISOString()
): FingerprintsFile {
  const result: Record<string, FileFingerprint> = {};
  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path, "en"));

  for (const file of sorted) {
    const fullPath = path.join(rootDir, file.path);
    const content = file.language === "env" ? "" : fs.readFileSync(fullPath, "utf8");
    result[file.path] = buildFileFingerprint(content, parseResults.get(file.path));
  }

  return {
    version: "1.0.0",
    generatedAt,
    files: result,
  };
}

function getFolderSet(filePaths: readonly string[]): Set<string> {
  const folders = new Set<string>();
  for (const fp of filePaths) {
    const dir = path.posix.dirname(fp);
    if (dir !== ".") {
      folders.add(dir);
    }
  }
  return folders;
}

export function classifyIncrementalChange(
  previous: FingerprintsFile | null,
  current: FingerprintsFile
): IncrementalPlan {
  const currentPaths = Object.keys(current.files).sort((a, b) => a.localeCompare(b, "en"));

  if (!previous) {
    return {
      action: "full",
      reason: "No prior fingerprints.json found.",
      addedFiles: currentPaths,
      removedFiles: [],
      structuralFiles: [],
      cosmeticFiles: [],
      affectedFiles: currentPaths,
      foldersChanged: true,
    };
  }

  const prevPaths = Object.keys(previous.files).sort((a, b) => a.localeCompare(b, "en"));
  const prevSet = new Set(prevPaths);
  const currSet = new Set(currentPaths);

  const addedFiles = currentPaths.filter((p) => !prevSet.has(p));
  const removedFiles = prevPaths.filter((p) => !currSet.has(p));
  const structuralFiles: string[] = [];
  const cosmeticFiles: string[] = [];

  for (const fp of currentPaths) {
    const prevFp = previous.files[fp];
    const currFp = current.files[fp]!;
    if (!prevFp) continue;

    if (prevFp.contentHash === currFp.contentHash) {
      continue;
    }
    if (prevFp.structureHash === currFp.structureHash) {
      cosmeticFiles.push(fp);
    } else {
      structuralFiles.push(fp);
    }
  }

  const prevFolders = getFolderSet(prevPaths);
  const currFolders = getFolderSet(currentPaths);
  let foldersChanged = false;
  for (const f of currFolders) {
    if (!prevFolders.has(f)) {
      foldersChanged = true;
      break;
    }
  }
  if (!foldersChanged) {
    for (const f of prevFolders) {
      if (!currFolders.has(f)) {
        foldersChanged = true;
        break;
      }
    }
  }

  const affectedFiles = [...addedFiles, ...structuralFiles].sort((a, b) =>
    a.localeCompare(b, "en")
  );
  const totalStructuralChanges =
    addedFiles.length + removedFiles.length + structuralFiles.length;

  if (totalStructuralChanges === 0) {
    return {
      action: "skip",
      reason:
        cosmeticFiles.length > 0
          ? `Only cosmetic/comment changes in ${cosmeticFiles.length} file(s); no model calls needed.`
          : "No changes detected.",
      addedFiles,
      removedFiles,
      structuralFiles,
      cosmeticFiles,
      affectedFiles: [],
      foldersChanged: false,
    };
  }

  if (
    totalStructuralChanges > 30 ||
    (currentPaths.length > 0 && totalStructuralChanges > currentPaths.length / 2)
  ) {
    return {
      action: "full",
      reason: `${totalStructuralChanges} structural changes exceed incremental threshold (> 30 or > 50% of files).`,
      addedFiles,
      removedFiles,
      structuralFiles,
      cosmeticFiles,
      affectedFiles,
      foldersChanged,
    };
  }

  if (totalStructuralChanges > 10 || foldersChanged) {
    return {
      action: "architecture",
      reason: foldersChanged
        ? "Folders added or removed; re-analyze affected files and rebuild layers/tour."
        : `${totalStructuralChanges} structural changes (> 10); rebuild layers and tour.`,
      addedFiles,
      removedFiles,
      structuralFiles,
      cosmeticFiles,
      affectedFiles,
      foldersChanged,
    };
  }

  return {
    action: "partial",
    reason: `${totalStructuralChanges} structural change(s); re-analyze affected files only.`,
    addedFiles,
    removedFiles,
    structuralFiles,
    cosmeticFiles,
    affectedFiles,
    foldersChanged: false,
  };
}

export function loadFingerprints(rootDir: string): FingerprintsFile | null {
  return readJsonIfExists<FingerprintsFile>(path.join(getUcDir(rootDir), "fingerprints.json"));
}

export function saveFingerprints(rootDir: string, data: FingerprintsFile): string {
  const target = path.join(getUcDir(rootDir), "fingerprints.json");
  writeJsonAtomic(target, data);
  return target;
}
