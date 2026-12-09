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
} from "../../packages/core/dist/index.js";

const hooksDir = path.resolve(import.meta.dirname, "..");
const postCommitScript = path.join(hooksDir, "post-commit.mjs");
const sessionStartScript = path.join(hooksDir, "session-start.mjs");
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-hook-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("Claude Code hooks", () => {
  it("configures PostToolUse (Bash) and SessionStart in hooks.json", () => {
    const hooksJson = JSON.parse(
      fs.readFileSync(path.join(hooksDir, "hooks.json"), "utf8")
    );
    expect(hooksJson.hooks.PostCommit).toBeUndefined();
    expect(hooksJson.hooks.PostToolUse[0].matcher).toBe("Bash");
    expect(hooksJson.hooks.SessionStart).toHaveLength(1);
  });

  it("post-commit.mjs returns hookSpecificOutput when AI analysis is needed and says nothing on cosmetic changes", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, ".uc"), { recursive: true });
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "a.ts"), "export function a() { return 1; }\n");

    const { graph, fingerprints } = await analyzeRepository(dir);
    saveKnowledgeGraph(dir, graph);
    saveMeta(dir, {
      analyzedAt: "2020-01-01T00:00:00.000Z",
      gitCommitHash: "",
      fileCount: 1,
    });
    saveFingerprints(dir, fingerprints);
    fs.writeFileSync(
      path.join(dir, ".uc", "config.json"),
      JSON.stringify({ autoUpdate: true, outputLanguage: "en" })
    );

    // 1. Non-commit Bash command -> ignored (no output)
    const nonCommit = spawnSync(process.execPath, [postCommitScript], {
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: "git status" },
        cwd: dir,
      }),
      encoding: "utf8",
    });
    expect(nonCommit.status).toBe(0);
    expect(nonCommit.stdout.trim()).toBe("");

    // 2. Cosmetic change -> updates metadata and says nothing
    fs.writeFileSync(
      path.join(dir, "src", "a.ts"),
      "// cosmetic comment\nexport function a() { return 1; }\n"
    );
    const cosmetic = spawnSync(process.execPath, [postCommitScript], {
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: 'git commit -m "comment"' },
        cwd: dir,
      }),
      encoding: "utf8",
    });
    expect(cosmetic.status).toBe(0);
    expect(cosmetic.stdout.trim()).toBe("");
    const updatedMeta = JSON.parse(
      fs.readFileSync(path.join(dir, ".uc", "meta.json"), "utf8")
    );
    expect(updatedMeta.analyzedAt).not.toBe("2020-01-01T00:00:00.000Z");

    // 3. Structural change -> outputs hookSpecificOutput telling host agent to run /codebase
    fs.writeFileSync(
      path.join(dir, "src", "a.ts"),
      "export function a() { return 1; }\nexport function b() { return 2; }\n"
    );
    const structural = spawnSync(process.execPath, [postCommitScript], {
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: 'git commit -m "feat: add b"' },
        cwd: dir,
      }),
      encoding: "utf8",
    });
    expect(structural.status).toBe(0);
    const parsedOut = JSON.parse(structural.stdout);
    expect(parsedOut.hookSpecificOutput.hookEventName).toBe("PostToolUse");
    expect(parsedOut.hookSpecificOutput.additionalContext).toContain("/codebase");
  }, 15000);

  it("session-start.mjs reads stdin JSON and warns when the graph is stale", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "a.ts"), "export const a = 1;\n");

    const { graph, fingerprints } = await analyzeRepository(dir);
    saveMeta(dir, {
      analyzedAt: graph.project.analyzedAt,
      gitCommitHash: "",
      fileCount: 1,
    });
    saveFingerprints(dir, fingerprints);

    const fresh = spawnSync(process.execPath, [sessionStartScript], {
      input: JSON.stringify({ cwd: dir }),
      encoding: "utf8",
    });
    expect(fresh.status).toBe(0);
    expect(fresh.stdout.trim()).toBe("");

    fs.writeFileSync(path.join(dir, "src", "a.ts"), "export const a = 2;\n");
    const stale = spawnSync(process.execPath, [sessionStartScript], {
      input: JSON.stringify({ cwd: dir }),
      encoding: "utf8",
    });
    expect(stale.status).toBe(0);
    expect(stale.stdout).toContain("Warning: knowledge graph is stale");
  });

  it("post-commit.mjs never rewrites knowledge-graph.json and ignores non-commit / failed / uninitialized commands", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "a.ts"), "export function a() { return 1; }\n");

    // 1. Repo without .uc/knowledge-graph.json -> must not create .uc/
    const noGraph = spawnSync(process.execPath, [postCommitScript], {
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: 'git commit -m "init"' },
        cwd: dir,
      }),
      encoding: "utf8",
    });
    expect(noGraph.status).toBe(0);
    expect(fs.existsSync(path.join(dir, ".uc"))).toBe(false);

    // Initialize graph with rich summaries
    const { graph, fingerprints } = await analyzeRepository(dir);
    for (const node of graph.nodes) {
      node.summary = `Rich summary for ${node.id}`;
    }
    const graphPath = saveKnowledgeGraph(dir, graph);
    const originalGraphRaw = fs.readFileSync(graphPath, "utf8");
    saveMeta(dir, {
      analyzedAt: graph.project.analyzedAt,
      gitCommitHash: "",
      fileCount: 1,
    });
    saveFingerprints(dir, fingerprints);
    fs.writeFileSync(
      path.join(dir, ".uc", "config.json"),
      JSON.stringify({ autoUpdate: true, outputLanguage: "en" })
    );

    // 2. echo "git commit" and failed Antigravity command -> ignored
    const echoCmd = spawnSync(process.execPath, [postCommitScript], {
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: 'echo "git commit"' },
        cwd: dir,
      }),
      encoding: "utf8",
    });
    expect(echoCmd.status).toBe(0);
    expect(echoCmd.stdout.trim()).toBe("");

    fs.writeFileSync(
      path.join(dir, "src", "a.ts"),
      "export function a() { return 1; }\nexport function b() { return 2; }\n"
    );

    const failedAgy = spawnSync(process.execPath, [postCommitScript, "--host", "antigravity"], {
      input: JSON.stringify({
        cwd: dir,
        hookEventName: "PostToolUse",
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: 'git commit -m "wip"' } },
      }),
      encoding: "utf8",
    });
    expect(failedAgy.status).toBe(0);
    expect(fs.readFileSync(graphPath, "utf8")).toBe(originalGraphRaw);

    // 3. Real structural commit (Claude Code + Antigravity) -> NEVER rewrites knowledge-graph.json!
    const structuralCc = spawnSync(process.execPath, [postCommitScript], {
      input: JSON.stringify({
        tool_name: "Bash",
        tool_input: { command: 'git commit -m "feat: add b"' },
        cwd: dir,
      }),
      encoding: "utf8",
    });
    expect(structuralCc.status).toBe(0);
    expect(JSON.parse(structuralCc.stdout).hookSpecificOutput.additionalContext).toContain("/codebase");
    expect(fs.readFileSync(graphPath, "utf8")).toBe(originalGraphRaw);
    expect(fs.existsSync(path.join(dir, ".uc", "intermediate", "batches.json"))).toBe(false);

    const structuralAgy = spawnSync(process.execPath, [postCommitScript, "--host", "antigravity"], {
      input: JSON.stringify({
        cwd: dir,
        hookEventName: "PostToolUse",
        toolCall: { name: "run_command", args: { CommandLine: 'git commit -m "feat: add b"' } },
      }),
      encoding: "utf8",
    });
    expect(structuralAgy.status).toBe(0);
    expect(JSON.parse(structuralAgy.stdout.trim())).toEqual({});
    expect(fs.readFileSync(graphPath, "utf8")).toBe(originalGraphRaw);
  }, 15000);
});
