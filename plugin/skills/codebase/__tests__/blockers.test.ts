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

  it("Blocker 1 (SKILL.md order): preflight -> scan -> batch -> check-batches preserves 3/5 completed batches, redoes changed, and --full redoes all 5", () => {
    const preflightScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "preflight.mjs");
    const scanScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "scan.mjs");
    const batchScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "batch.mjs");

    const proj = makeTempDir("uc-b1-order-");
    fs.mkdirSync(path.join(proj, "src"), { recursive: true });
    // Create 5 disconnected 3-file groups = 5 batches
    for (let g = 0; g < 5; g++) {
      fs.writeFileSync(
        path.join(proj, "src", `g${g}a.ts`),
        `import { fn${g}b } from "./g${g}b";\nexport function fn${g}a() { return fn${g}b(); }\n`
      );
      fs.writeFileSync(
        path.join(proj, "src", `g${g}b.ts`),
        `import { fn${g}c } from "./g${g}c";\nexport function fn${g}b() { return fn${g}c(); }\n`
      );
      fs.writeFileSync(
        path.join(proj, "src", `g${g}c.ts`),
        `export function fn${g}c() { return ${g}; }\n`
      );
    }

    // Run 1: SKILL.md order: preflight -> scan -> batch -> check-batches --mark-dispatched
    execFileSync(process.execPath, [preflightScript, proj], { encoding: "utf8" });
    execFileSync(process.execPath, [scanScript, proj], { encoding: "utf8" });
    execFileSync(process.execPath, [batchScript, proj], { encoding: "utf8" });
    const chk1 = spawnSync(process.execPath, [checkBatchesScript, proj, "--mark-dispatched"], {
      encoding: "utf8",
    });
    expect(chk1.status).toBe(0);

    const batchesPlan = JSON.parse(
      fs.readFileSync(path.join(proj, ".uc", "intermediate", "batches.json"), "utf8")
    ) as { batches: Array<{ batchId: string; filePaths: string[]; nodeIds: string[] }> };
    expect(batchesPlan.batches.length).toBe(5);

    // Write results for 3 of 5 batches (interrupted before batches 4 & 5)
    for (let i = 0; i < 3; i++) {
      const b = batchesPlan.batches[i];
      fs.writeFileSync(
        path.join(proj, ".uc", "intermediate", `${b.batchId}.json`),
        JSON.stringify({
          batchId: b.batchId,
          nodeUpdates: b.nodeIds.map((id) => ({
            id,
            summary: `Summary for ${id}`,
            tags: ["core"],
            complexity: "simple",
          })),
        })
      );
    }

    // Run 2 (no changes, interrupted rerun): SKILL.md order again
    execFileSync(process.execPath, [preflightScript, proj], { encoding: "utf8" });
    execFileSync(process.execPath, [scanScript, proj], { encoding: "utf8" });
    execFileSync(process.execPath, [batchScript, proj], { encoding: "utf8" });
    const chk2 = spawnSync(process.execPath, [checkBatchesScript, proj, "--mark-dispatched"], {
      encoding: "utf8",
    });
    expect(chk2.status).toBe(0);
    const res2 = JSON.parse(chk2.stdout) as { completed: string[]; pending: string[] };
    expect(res2.completed).toEqual(batchesPlan.batches.slice(0, 3).map((b) => b.batchId));
    expect(res2.pending).toEqual(batchesPlan.batches.slice(3).map((b) => b.batchId));

    // Run 3: modify one file in batch 2 -> batch 2 must be redone, batches 1 & 3 kept
    const b2File = batchesPlan.batches[1].filePaths[0];
    fs.appendFileSync(path.join(proj, b2File), "\nexport function extraChanged() { return 99; }\n");
    execFileSync(process.execPath, [preflightScript, proj], { encoding: "utf8" });
    execFileSync(process.execPath, [scanScript, proj], { encoding: "utf8" });
    execFileSync(process.execPath, [batchScript, proj], { encoding: "utf8" });
    const chk3 = spawnSync(process.execPath, [checkBatchesScript, proj, "--mark-dispatched"], {
      encoding: "utf8",
    });
    expect(chk3.status).toBe(0);
    const res3 = JSON.parse(chk3.stdout) as { completed: string[]; pending: string[] };
    expect(res3.completed).toEqual([batchesPlan.batches[0].batchId, batchesPlan.batches[2].batchId]);
    expect(res3.pending).toContain(batchesPlan.batches[1].batchId);

    // Run 4: --full must redo all 5
    execFileSync(process.execPath, [preflightScript, proj, "--full"], { encoding: "utf8" });
    execFileSync(process.execPath, [scanScript, proj], { encoding: "utf8" });
    execFileSync(process.execPath, [batchScript, proj], { encoding: "utf8" });
    const chk4 = spawnSync(process.execPath, [checkBatchesScript, proj, "--mark-dispatched"], {
      encoding: "utf8",
    });
    expect(chk4.status).toBe(0);
    const res4 = JSON.parse(chk4.stdout) as { completed: string[]; pending: string[] };
    expect(res4.completed).toEqual([]);
    expect(res4.pending).toEqual(batchesPlan.batches.map((b) => b.batchId));
  }, 30000);
});
