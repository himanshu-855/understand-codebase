import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startDashboardServer } from "../../codebase-dashboard/server.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const SCAN_MJS = path.join(REPO_ROOT, "plugin", "skills", "codebase", "scan.mjs");
const CHAT_MJS = path.join(REPO_ROOT, "plugin", "skills", "codebase-chat", "query.mjs");
const EXPLAIN_MJS = path.join(REPO_ROOT, "plugin", "skills", "codebase-explain", "explain.mjs");
const DIFF_MJS = path.join(REPO_ROOT, "plugin", "skills", "codebase-diff", "diff.mjs");
const ONBOARD_MJS = path.join(REPO_ROOT, "plugin", "skills", "codebase-onboard", "onboard.mjs");
const INSTALL_MJS = path.join(REPO_ROOT, "plugin", "installers", "install.mjs");
const TS_SAMPLE = path.join(REPO_ROOT, "tests", "fixtures", "ts-sample");

const tempDirs: string[] = [];
const openServers: Array<{ close: (cb: () => void) => void }> = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function copyDir(src: string, dest: string) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

afterEach(async () => {
  for (const srv of openServers.splice(0)) {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("FIX_REQUEST Minor items 10-15", () => {
  it("Item 10: chat, explain, diff, and onboard print 'Run /codebase first.' without a stack trace when no graph exists", () => {
    const emptyProj = makeTempDir("uc-m10-");
    const invocations: Array<[string, string[]]> = [
      [CHAT_MJS, [emptyProj, "hello"]],
      [EXPLAIN_MJS, [emptyProj, "src/index.ts"]],
      [DIFF_MJS, [emptyProj]],
      [ONBOARD_MJS, [emptyProj]],
    ];

    for (const [script, args] of invocations) {
      const res = spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
      expect(res.status).not.toBe(0);
      expect(res.stderr).toContain("Run /codebase first.");
      expect(res.stderr).not.toMatch(/^\s+at\s+/m);
    }
  });

  it("Item 11: writes .uc/.gitignore ignoring intermediate/ and diff-overlay.json", () => {
    const proj = makeTempDir("uc-m11-");
    copyDir(TS_SAMPLE, proj);
    execFileSync(process.execPath, [SCAN_MJS, proj], { encoding: "utf8" });

    const gitignorePath = path.join(proj, ".uc", ".gitignore");
    expect(fs.existsSync(gitignorePath)).toBe(true);
    const content = fs.readFileSync(gitignorePath, "utf8");
    expect(content).toContain("intermediate/");
    expect(content).toContain("diff-overlay.json");
  });

  it("Item 12: /codebase-diff excludes .uc/ files from changedFiles", () => {
    const proj = makeTempDir("uc-m12-");
    copyDir(TS_SAMPLE, proj);
    execFileSync("git", ["init"], { cwd: proj, stdio: "ignore" });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: proj, stdio: "ignore" });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: proj, stdio: "ignore" });
    execFileSync("git", ["add", "."], { cwd: proj, stdio: "ignore" });
    execFileSync("git", ["commit", "-m", "init"], { cwd: proj, stdio: "ignore" });

    execFileSync(process.execPath, [SCAN_MJS, proj], { encoding: "utf8" });
    // Modify a real source file AND leave .uc/ untracked/modified
    fs.appendFileSync(path.join(proj, "src", "index.ts"), "\nexport const changed = 1;\n");

    const diffRes = spawnSync(process.execPath, [DIFF_MJS, proj], { encoding: "utf8" });
    expect(diffRes.status).toBe(0);
    const parsed = JSON.parse(diffRes.stdout) as { changedFiles: string[] };
    expect(parsed.changedFiles).toContain("src/index.ts");
    expect(parsed.changedFiles.some((f) => f.startsWith(".uc/") || f === ".uc")).toBe(false);
  }, 15000);

  it("Item 13: dashboard server does not return 404 for optional JSON files fetched on load", async () => {
    const proj = makeTempDir("uc-m13-");
    copyDir(TS_SAMPLE, proj);
    execFileSync(process.execPath, [SCAN_MJS, proj], { encoding: "utf8" });

    const { server, token, port } = await startDashboardServer(proj);
    openServers.push(server);
    const base = `http://127.0.0.1:${port}`;

    for (const route of [
      "/knowledge-graph.json",
      "/staleness.json",
      "/code-lessons.json",
      "/diff-overlay.json",
      "/domain-graph.json",
      "/config.json",
    ]) {
      const res = await fetch(`${base}${route}?token=${encodeURIComponent(token)}`);
      expect(res.status).not.toBe(404);
    }
  });

  it("Item 14: /codebase-onboard writes a Markdown onboarding guide to .uc/onboarding.md", () => {
    const proj = makeTempDir("uc-m14-");
    copyDir(TS_SAMPLE, proj);
    execFileSync(process.execPath, [SCAN_MJS, proj], { encoding: "utf8" });

    const res = spawnSync(process.execPath, [ONBOARD_MJS, proj], { encoding: "utf8" });
    expect(res.status).toBe(0);
    const guidePath = path.join(proj, ".uc", "onboarding.md");
    expect(fs.existsSync(guidePath)).toBe(true);
    const guide = fs.readFileSync(guidePath, "utf8");
    expect(guide).toContain("Onboarding Guide");
  });

  it("Item 15: installer CLI prints a short summary instead of a large JSON dump", () => {
    const homeDir = makeTempDir("uc-m15-");
    const res = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "install", "--target", "antigravity", "--home", homeDir],
      { encoding: "utf8" }
    );
    expect(res.status).toBe(0);
    expect(res.stdout).not.toContain('"actions"');
    expect(res.stdout.length).toBeLessThan(600);
  });
});
