import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  analyzeRepository,
  saveFingerprints,
  saveKnowledgeGraph,
  saveMeta,
} from "../../../packages/core/dist/index.js";
import { runDiffCli } from "../../codebase-diff/diff.mjs";
import { runExplainCli } from "../../codebase-explain/explain.mjs";
import { runOnboardCli } from "../../codebase-onboard/onboard.mjs";
import { runChatCli } from "../query.mjs";

const repoRoot = path.resolve(import.meta.dirname, "../../../..");
const chatScript = path.join(repoRoot, "plugin", "skills", "codebase-chat", "query.mjs");
const explainScript = path.join(repoRoot, "plugin", "skills", "codebase-explain", "explain.mjs");
const diffScript = path.join(repoRoot, "plugin", "skills", "codebase-diff", "diff.mjs");
const onboardScript = path.join(repoRoot, "plugin", "skills", "codebase-onboard", "onboard.mjs");
const tempDirs: string[] = [];

function copyFixtureToTemp(fixtureName: string): string {
  const srcDir = path.join(repoRoot, "tests", "fixtures", fixtureName);
  const dstDir = fs.mkdtempSync(path.join(os.tmpdir(), `uc-cmd-${fixtureName}-`));
  fs.cpSync(srcDir, dstDir, { recursive: true });
  tempDirs.push(dstDir);
  return dstDir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("Phase 6 CLI commands on ts-sample fixture", () => {
  it("runs chat, explain, diff, and onboard commands and warns when stale", async () => {
    const dir = copyFixtureToTemp("ts-sample");
    const { graph, fingerprints } = await analyzeRepository(dir);
    for (const n of graph.nodes) {
      n.summary = `Summary for ${n.name}`;
    }
    saveKnowledgeGraph(dir, graph);
    saveMeta(dir, {
      analyzedAt: graph.project.analyzedAt,
      gitCommitHash: "",
      fileCount: 4,
    });
    saveFingerprints(dir, fingerprints);

    const chat = runChatCli(dir, "greet");
    expect(chat.citedFiles).toContain("src/utils/greet.ts");
    expect(chat.answer).toContain("src/utils/greet.ts:1-9");

    const explained = runExplainCli(dir, "src/index.ts");
    expect(explained.explanation?.node.id).toBe("file:src/index.ts");

    const missingExplain = spawnSync(
      process.execPath,
      [explainScript, dir, "does-not-exist.ts"],
      { encoding: "utf8" }
    );
    expect(missingExplain.status).toBe(1);
    expect(missingExplain.stderr).toContain("No matching node found");

    const diff = runDiffCli(dir);
    expect(fs.existsSync(diff.savedPath)).toBe(true);

    const onboard = runOnboardCli(dir);
    expect(onboard.markdown).toContain("Onboarding Guide");

    // Modify a file so the graph becomes stale -> every command must warn on stderr
    fs.writeFileSync(
      path.join(dir, "src", "index.ts"),
      "// modified\nexport function main(): string { return 'x'; }\n"
    );

    for (const [script, args] of [
      [chatScript, [dir, "greet"]],
      [explainScript, [dir, "src/index.ts"]],
      [diffScript, [dir]],
      [onboardScript, [dir]],
    ] as const) {
      const proc = spawnSync(process.execPath, [script, ...args], {
        encoding: "utf8",
      });
      expect(proc.status).toBe(0);
      expect(proc.stderr).toContain("Warning: knowledge graph is stale");
    }
  }, 15000);
});
