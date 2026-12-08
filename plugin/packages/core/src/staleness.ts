import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { loadFingerprints } from "./fingerprints.js";
import { getUcDir, readJsonIfExists } from "./persistence.js";
import { getGitCommitHash, scanRepository } from "./scanner.js";
import type { MetaInfo } from "./types.js";

export interface StalenessReport {
  stale: boolean;
  reason?: string;
  recordedCommitHash: string;
  currentCommitHash: string;
  changedFiles: string[];
}

export function checkGraphStaleness(rootDir: string): StalenessReport {
  const resolved = path.resolve(rootDir);
  const ucDir = getUcDir(resolved);
  const meta = readJsonIfExists<MetaInfo>(path.join(ucDir, "meta.json"));
  const currentCommitHash = getGitCommitHash(resolved);
  const recordedCommitHash = meta?.gitCommitHash ?? "";

  if (!meta) {
    return {
      stale: false,
      reason: "No meta.json found.",
      recordedCommitHash: "",
      currentCommitHash,
      changedFiles: [],
    };
  }

  const changedFiles: string[] = [];
  const fingerprints = loadFingerprints(resolved);

  if (fingerprints) {
    const scan = scanRepository(resolved);
    const currentPaths = new Set(scan.files.map((f) => f.path));

    for (const file of scan.files) {
      const prev = fingerprints.files[file.path];
      if (!prev) {
        changedFiles.push(file.path);
        continue;
      }
      if (file.language !== "env") {
        const content = fs.readFileSync(path.join(resolved, file.path), "utf8");
        const hash = crypto.createHash("sha256").update(content, "utf8").digest("hex");
        if (hash !== prev.contentHash) {
          changedFiles.push(file.path);
        }
      }
    }

    for (const prevPath of Object.keys(fingerprints.files)) {
      if (!currentPaths.has(prevPath)) {
        changedFiles.push(prevPath);
      }
    }
  }

  const commitMismatch =
    currentCommitHash.length > 0 &&
    recordedCommitHash.length > 0 &&
    currentCommitHash !== recordedCommitHash;

  const stale = commitMismatch || changedFiles.length > 0;
  let reason: string | undefined;
  if (changedFiles.length > 0) {
    reason = `${changedFiles.length} file(s) changed since last analysis.`;
  } else if (commitMismatch) {
    reason = "Repository has new commits since last analysis.";
  }

  return {
    stale,
    reason,
    recordedCommitHash,
    currentCommitHash,
    changedFiles: changedFiles.sort((a, b) => a.localeCompare(b, "en")),
  };
}
