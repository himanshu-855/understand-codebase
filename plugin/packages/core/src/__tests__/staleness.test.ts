import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeRepository } from "../analyzer.js";
import { saveFingerprints } from "../fingerprints.js";
import { saveMeta } from "../persistence.js";
import { checkGraphStaleness } from "../staleness.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-stale-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("staleness", () => {
  it("detects when a tracked file changes after fingerprints are saved", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "index.ts"), "export const x = 1;\n");

    const { graph, fingerprints } = await analyzeRepository(dir);
    saveMeta(dir, {
      analyzedAt: graph.project.analyzedAt,
      gitCommitHash: "",
      fileCount: 1,
    });
    saveFingerprints(dir, fingerprints);

    expect(checkGraphStaleness(dir).stale).toBe(false);

    fs.writeFileSync(path.join(dir, "src", "index.ts"), "export const x = 2;\n");
    const report = checkGraphStaleness(dir);
    expect(report.stale).toBe(true);
    expect(report.changedFiles).toEqual(["src/index.ts"]);
  });
});
