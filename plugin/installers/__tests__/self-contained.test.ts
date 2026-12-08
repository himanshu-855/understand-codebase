import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installForHost } from "../install.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
const TRAP_SRC = path.join(REPO_ROOT, "verification", "trap-project");
const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

function copyDir(src: string, dst: string): void {
  fs.mkdirSync(dst, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dst, entry.name);
    if (entry.isDirectory()) {
      copyDir(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

describe("self-contained Antigravity installation", () => {
  it("installs into a temporary home and runs on trap-project with spaces + Japanese characters without dev folder references", () => {
    const tempHome = fs.mkdtempSync(path.join(os.tmpdir(), "uc-home-"));
    const trapBase = fs.mkdtempSync(path.join(os.tmpdir(), "uc trap 日本語 "));
    tempDirs.push(tempHome, trapBase);

    const trapCopy = path.join(trapBase, "app project");
    copyDir(TRAP_SRC, trapCopy);

    const res = installForHost("antigravity", { homeDir: tempHome });
    expect(res.skillsInstalled).toHaveLength(9);

    const installedSkillsDir = path.join(tempHome, ".gemini", "antigravity", "skills");
    const installedBundleDir = path.join(tempHome, ".gemini", "antigravity", "understand-codebase");
    expect(fs.existsSync(path.join(installedSkillsDir, "codebase", "SKILL.md"))).toBe(true);
    expect(fs.existsSync(path.join(installedBundleDir, "dashboard", "index.html"))).toBe(true);
    expect(fs.existsSync(path.join(installedBundleDir, "wasm", "web-tree-sitter.wasm"))).toBe(true);

    // Ensure no installed SKILL.md or mcp_config.json references the dev folder
    const repoForward = REPO_ROOT.replace(/\\/g, "/");
    for (const skill of res.skillsInstalled) {
      const md = fs.readFileSync(path.join(installedSkillsDir, skill, "SKILL.md"), "utf8");
      expect(md).not.toContain(REPO_ROOT);
      expect(md).not.toContain(repoForward);
    }
    const mcpCfg = fs.readFileSync(
      path.join(tempHome, ".gemini", "antigravity", "mcp_config.json"),
      "utf8"
    );
    expect(mcpCfg).not.toContain(REPO_ROOT);
    expect(mcpCfg).not.toContain(repoForward);

    // Run installed bundled scripts directly on the trap-project copy with cwd = trapCopy
    const scanOut = execFileSync(
      process.execPath,
      [path.join(installedBundleDir, "skills", "codebase", "scan.mjs"), trapCopy],
      { cwd: trapCopy, encoding: "utf8" }
    );
    expect(scanOut).toContain("knowledge-graph.json");

    execFileSync(
      process.execPath,
      [path.join(installedBundleDir, "skills", "codebase", "batch.mjs"), trapCopy],
      { cwd: trapCopy, encoding: "utf8" }
    );

    // Populate summaries for each batch (simulating the AI analyzer step) before merge + validate
    const interDir = path.join(trapCopy, ".uc", "intermediate");
    const batches = JSON.parse(fs.readFileSync(path.join(interDir, "batches.json"), "utf8")) as {
      batches: Array<{ batchId: string; nodeIds: string[] }>;
    };
    const graphJson = JSON.parse(
      fs.readFileSync(path.join(trapCopy, ".uc", "knowledge-graph.json"), "utf8")
    ) as { nodes: Array<{ id: string }> };
    const allNodeIds = new Set(graphJson.nodes.map((n) => n.id));
    const covered = new Set<string>();
    for (const b of batches.batches) {
      const nodeUpdates = b.nodeIds.map((id) => {
        covered.add(id);
        return { id, summary: `Summary for ${id}`, tags: ["trap"], complexity: "simple" };
      });
      // Ensure symbol nodes inside batch files also get summaries
      if (b === batches.batches[0]) {
        for (const nid of allNodeIds) {
          if (!covered.has(nid)) {
            nodeUpdates.push({ id: nid, summary: `Summary for ${nid}`, tags: ["trap"], complexity: "simple" });
            covered.add(nid);
          }
        }
      }
      fs.writeFileSync(
        path.join(interDir, `${b.batchId}.json`),
        JSON.stringify({ batchId: b.batchId, nodeUpdates })
      );
    }

    execFileSync(
      process.execPath,
      [path.join(installedBundleDir, "skills", "codebase", "merge.mjs"), trapCopy],
      { cwd: trapCopy, encoding: "utf8" }
    );
    const valOut = execFileSync(
      process.execPath,
      [path.join(installedBundleDir, "skills", "codebase", "validate.mjs"), trapCopy],
      { cwd: trapCopy, encoding: "utf8" }
    );
    expect(valOut).toContain("Validated and saved graph");

    const onboardOut = execFileSync(
      process.execPath,
      [path.join(installedBundleDir, "skills", "codebase-onboard", "onboard.mjs"), trapCopy],
      { cwd: trapCopy, encoding: "utf8" }
    );
    expect(onboardOut).toContain("Onboarding");

    // Uninstall leaves no links or bundle behind
    installForHost("antigravity", { homeDir: tempHome, action: "uninstall" });
    expect(fs.existsSync(installedBundleDir)).toBe(false);
    expect(fs.existsSync(path.join(installedSkillsDir, "codebase"))).toBe(false);
  }, 20000);
});
