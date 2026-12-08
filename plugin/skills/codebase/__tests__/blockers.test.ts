import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installForHost } from "../../../installers/install.mjs";
import { runPreflight } from "../preflight.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const checkBatchesScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "check-batches.mjs");
const mergeScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "merge.mjs");
const validateScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "validate.mjs");

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe("FIX_REQUEST Blockers", () => {
  it("Blocker 1: invalidates stale batch-*.json on code change and --full, and validate.mjs fails on empty summaries", async () => {
    const dir = makeTempDir("uc-b1-");
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "a.ts"), "export function alpha() { return 1; }\n");

    // 1. Initial full run
    await runPreflight(dir, { full: true });
    const interDir = path.join(dir, ".uc", "intermediate");
    const batches1 = JSON.parse(fs.readFileSync(path.join(interDir, "batches.json"), "utf8")) as {
      batches: Array<{ batchId: string; nodeIds: string[] }>;
    };
    const b1 = batches1.batches[0]!;
    fs.writeFileSync(
      path.join(interDir, `${b1.batchId}.json`),
      JSON.stringify({
        batchId: b1.batchId,
        nodeUpdates: b1.nodeIds.map((id) => ({ id, summary: "Summary for " + id, tags: [] })),
      })
    );
    execFileSync(process.execPath, [mergeScript, dir], { encoding: "utf8" });
    execFileSync(process.execPath, [validateScript, dir], { encoding: "utf8" });

    // Save fingerprints like end of /codebase
    const updateFpScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "update-fingerprints.mjs");
    execFileSync(process.execPath, [updateFpScript, dir], { encoding: "utf8" });

    // 2. Add a new function to src/a.ts and run partial preflight
    fs.writeFileSync(
      path.join(dir, "src", "a.ts"),
      "export function alpha() { return 1; }\nexport function beta() { return 2; }\n"
    );
    await runPreflight(dir);

    // check-batches must NOT treat the old batch-001.json as completed!
    const chk = spawnSync(process.execPath, [checkBatchesScript, dir, "--mark-dispatched"], {
      encoding: "utf8",
    });
    const progress = JSON.parse(chk.stdout) as {
      completed: Array<{ batchId: string }>;
      pending: Array<{ batchId: string }>;
    };
    expect(progress.completed).toHaveLength(0);
    expect(progress.pending.length).toBeGreaterThan(0);

    // 3. Merging without summarizing beta must cause validate.mjs to fail non-zero and name beta
    execFileSync(process.execPath, [mergeScript, dir], { encoding: "utf8" });
    const valFail = spawnSync(process.execPath, [validateScript, dir], { encoding: "utf8" });
    expect(valFail.status).not.toBe(0);
    expect(`${valFail.stdout}\n${valFail.stderr}`).toContain("function:src/a.ts:beta");

    // 4. --full must also ignore all old batch outputs
    fs.writeFileSync(
      path.join(interDir, `${b1.batchId}.json`),
      JSON.stringify({
        batchId: b1.batchId,
        nodeUpdates: b1.nodeIds.map((id) => ({ id, summary: "Old summary", tags: [] })),
      })
    );
    await runPreflight(dir, { full: true });
    const fullChk = spawnSync(process.execPath, [checkBatchesScript, dir, "--mark-dispatched"], {
      encoding: "utf8",
    });
    const fullProgress = JSON.parse(fullChk.stdout) as {
      completed: Array<{ batchId: string }>;
      pending: Array<{ batchId: string }>;
    };
    expect(fullProgress.completed).toHaveLength(0);
    expect(fullProgress.pending.length).toBeGreaterThan(0);

    // 5. Interrupted run resumes when batch-*.json matches current batchHash
    const curBatches = JSON.parse(fs.readFileSync(path.join(interDir, "batches.json"), "utf8")) as {
      batches: Array<{ batchId: string; nodeIds: string[]; batchHash: string }>;
    };
    const curB1 = curBatches.batches[0]!;
    fs.writeFileSync(
      path.join(interDir, `${curB1.batchId}.json`),
      JSON.stringify({
        batchId: curB1.batchId,
        nodeUpdates: curB1.nodeIds.map((id) => ({ id, summary: "Fresh summary", tags: [] })),
      })
    );
    const resumeChk = spawnSync(process.execPath, [checkBatchesScript, dir, "--mark-dispatched"], {
      encoding: "utf8",
    });
    const resumeProgress = JSON.parse(resumeChk.stdout) as {
      completed: string[];
    };
    expect(resumeProgress.completed).toEqual([curB1.batchId]);
  }, 15000);

  it("Blocker 2: quotes every script path in installed SKILL.md when home path has a space", () => {
    const base = makeTempDir("uc-b2-");
    const homeWithSpace = path.join(base, "John Smith");
    fs.mkdirSync(homeWithSpace, { recursive: true });

    const res = installForHost("antigravity", { homeDir: homeWithSpace });
    const skillsDir = path.join(homeWithSpace, ".gemini", "antigravity", "skills");

    for (const skill of res.skillsInstalled) {
      const md = fs.readFileSync(path.join(skillsDir, skill, "SKILL.md"), "utf8");
      // Every `node ...` invocation referencing John Smith must wrap the script path in quotes
      const lines = md.split(/\r?\n/).filter((l) => l.includes("John Smith"));
      for (const line of lines) {
        expect(line).toMatch(/"[^"]*John Smith[^"]*(?:\.(mjs|js|md)|\/agents\/)"/);
      }
    }
  });

  it("Blocker 3: never overwrites unparseable mcp_config.json and backs up valid config before editing", () => {
    const home1 = makeTempDir("uc-b3-comment-");
    const cfgDir1 = path.join(home1, ".gemini", "antigravity");
    fs.mkdirSync(cfgDir1, { recursive: true });
    const commentCfg = '{\n  // user comment\n  "mcpServers": { "other": { "command": "echo" } }\n}\n';
    const cfgPath1 = path.join(cfgDir1, "mcp_config.json");
    fs.writeFileSync(cfgPath1, commentCfg, "utf8");

    const res1 = installForHost("antigravity", { homeDir: home1 });
    // File must remain untouched
    expect(fs.readFileSync(cfgPath1, "utf8")).toBe(commentCfg);
    expect(res1.mcpManualEntry).toBeDefined();

    // Valid config: backup created and existing servers preserved
    const home2 = makeTempDir("uc-b3-valid-");
    const cfgDir2 = path.join(home2, ".gemini", "antigravity");
    fs.mkdirSync(cfgDir2, { recursive: true });
    const validCfg = JSON.stringify({ mcpServers: { other: { command: "echo" } } }, null, 2);
    const cfgPath2 = path.join(cfgDir2, "mcp_config.json");
    fs.writeFileSync(cfgPath2, validCfg, "utf8");

    installForHost("antigravity", { homeDir: home2 });
    expect(fs.existsSync(`${cfgPath2}.bak`)).toBe(true);
    expect(fs.readFileSync(`${cfgPath2}.bak`, "utf8")).toBe(validCfg);
    const updated = JSON.parse(fs.readFileSync(cfgPath2, "utf8")) as {
      mcpServers: Record<string, unknown>;
    };
    expect(updated.mcpServers.other).toBeDefined();
    expect(updated.mcpServers["understand-codebase"]).toBeDefined();
  });
});
