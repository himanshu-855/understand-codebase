import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installForHost } from "../../../installers/install.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const PREFLIGHT_MJS = path.join(REPO_ROOT, "plugin", "skills", "codebase", "preflight.mjs");
const CODEBASE_SKILL = path.join(REPO_ROOT, "plugin", "skills", "codebase", "SKILL.md");
const DASHBOARD_SKILL = path.join(
  REPO_ROOT,
  "plugin",
  "skills",
  "codebase-dashboard",
  "SKILL.md"
);
const POST_COMMIT_MJS = path.join(REPO_ROOT, "plugin", "hooks", "post-commit.mjs");
const SESSION_START_MJS = path.join(REPO_ROOT, "plugin", "hooks", "session-start.mjs");
const INSTALL_SH = path.join(REPO_ROOT, "install.sh");
const TS_SAMPLE = path.join(REPO_ROOT, "tests", "fixtures", "ts-sample");

const tempDirs: string[] = [];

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

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("FIX_REQUEST Major items 4-9", () => {
  it("Item 4: persists --language, --auto-update, and --no-auto-update in .uc/config.json and documents them in SKILL.md", () => {
    const proj = makeTempDir("uc-m4-");
    copyDir(TS_SAMPLE, proj);

    execFileSync(
      process.execPath,
      [PREFLIGHT_MJS, proj, "--language", "ja", "--auto-update"],
      { encoding: "utf8" }
    );
    const cfg1 = JSON.parse(fs.readFileSync(path.join(proj, ".uc", "config.json"), "utf8"));
    expect(cfg1).toEqual({ autoUpdate: true, outputLanguage: "ja" });

    // Even when action === "skip" (no source changes), flags must still update config.json
    execFileSync(
      process.execPath,
      [PREFLIGHT_MJS, proj, "--language", "ko", "--no-auto-update"],
      { encoding: "utf8" }
    );
    const cfg2 = JSON.parse(fs.readFileSync(path.join(proj, ".uc", "config.json"), "utf8"));
    expect(cfg2).toEqual({ autoUpdate: false, outputLanguage: "ko" });

    const skillMd = fs.readFileSync(CODEBASE_SKILL, "utf8");
    expect(skillMd).toContain("--language");
    expect(skillMd).toContain("outputLanguage");
  }, 15000);

  it("Item 5: registers Antigravity hooks in ~/.gemini/config/hooks.json, handles Antigravity stdin/stdout, and marks unsupported hosts", () => {
    const homeDir = makeTempDir("uc-m5-home-");
    const res = installForHost("antigravity", { homeDir }) as Record<string, unknown>;
    expect(res.hooksSupported).toBe(true);

    const hooksJsonPath = path.join(homeDir, ".gemini", "config", "hooks.json");
    expect(fs.existsSync(hooksJsonPath)).toBe(true);
    const hooksCfg = JSON.parse(fs.readFileSync(hooksJsonPath, "utf8")) as Record<
      string,
      {
        SessionStart?: Array<{ command: string }>;
        PostToolUse?: Array<{ matcher: string; hooks: Array<{ command: string }> }>;
      }
    >;
    expect(hooksCfg["understand-codebase"]).toBeDefined();
    expect(hooksCfg["understand-codebase"]?.SessionStart?.[0]?.command).toContain(
      "session-start.mjs"
    );
    expect(hooksCfg["understand-codebase"]?.PostToolUse?.[0]?.matcher).toBe("run_command");
    expect(hooksCfg["understand-codebase"]?.PostToolUse?.[0]?.hooks?.[0]?.command).toContain(
      "post-commit.mjs"
    );

    // Antigravity PostToolUse payload uses toolCall.args.CommandLine and expects valid JSON ({})
    const proj = makeTempDir("uc-m5-proj-");
    copyDir(TS_SAMPLE, proj);
    fs.mkdirSync(path.join(proj, ".uc"), { recursive: true });
    fs.writeFileSync(
      path.join(proj, ".uc", "config.json"),
      JSON.stringify({ autoUpdate: true, outputLanguage: "en" })
    );
    const postRes = spawnSync(
      process.execPath,
      [POST_COMMIT_MJS, "--host", "antigravity"],
      {
        input: JSON.stringify({
          cwd: proj,
          hookEventName: "PostToolUse",
          toolCall: { name: "run_command", args: { CommandLine: "git commit -m test" } },
        }),
        encoding: "utf8",
      }
    );
    expect(postRes.status).toBe(0);
    expect(JSON.parse(postRes.stdout.trim())).toEqual({});

    // Antigravity SessionStart outputs injectSteps protojson when stale
    execFileSync(
      process.execPath,
      [PREFLIGHT_MJS, proj, "--auto-update"],
      { encoding: "utf8" }
    );
    execFileSync(
      process.execPath,
      [path.join(REPO_ROOT, "plugin", "skills", "codebase", "update-fingerprints.mjs"), proj],
      { encoding: "utf8" }
    );
    fs.appendFileSync(path.join(proj, "src", "index.ts"), "\nexport const addedForStale = 1;\n");
    const sessRes = spawnSync(
      process.execPath,
      [SESSION_START_MJS, "--host", "antigravity"],
      {
        input: JSON.stringify({ cwd: proj, hookEventName: "SessionStart" }),
        encoding: "utf8",
      }
    );
    expect(sessRes.status).toBe(0);
    const sessJson = JSON.parse(sessRes.stdout.trim()) as {
      injectSteps?: Array<{ systemMessage?: { systemMessage?: string } }>;
    };
    expect(sessJson.injectSteps?.[0]?.systemMessage?.systemMessage).toContain(
      "knowledge graph is stale"
    );

    // Unsupported host reports hooksSupported: false
    const cursorDir = makeTempDir("uc-m5-cursor-");
    const cursorRes = installForHost("cursor", { targetDir: cursorDir }) as Record<
      string,
      unknown
    >;
    expect(cursorRes.hooksSupported).toBe(false);

    // Uninstall removes Antigravity hooks.json entry
    installForHost("antigravity", { homeDir, action: "uninstall" });
    const afterUninstall = JSON.parse(fs.readFileSync(hooksJsonPath, "utf8")) as Record<
      string,
      unknown
    >;
    expect(afterUninstall["understand-codebase"]).toBeUndefined();
  }, 15000);

  it("Item 6: rewrites agent paths in installed codebase/SKILL.md to quoted bundle/agents/*.md and names each agent file", () => {
    const homeDir = makeTempDir("uc-m6 home-");
    installForHost("antigravity", { homeDir });
    const installedSkill = fs.readFileSync(
      path.join(homeDir, ".gemini", "antigravity", "skills", "codebase", "SKILL.md"),
      "utf8"
    );
    expect(installedSkill).not.toMatch(/(?<!understand-codebase\/)plugin\/agents\//);
    const expectedAgents = [
      "project-scanner.md",
      "file-analyzer.md",
      "architecture-analyzer.md",
      "tour-builder.md",
      "code-lesson-writer.md",
      "graph-reviewer.md",
    ];
    for (const agentFile of expectedAgents) {
      expect(installedSkill).toContain(`.understand-codebase/plugin/bundle/agents/${agentFile}"`);
    }
  });

  it("Item 7: /codebase-dashboard SKILL.md does not tell users to run pnpm build", () => {
    const content = fs.readFileSync(DASHBOARD_SKILL, "utf8");
    expect(content).not.toContain("pnpm build");
  });

  it("Item 8: piped install.sh uninstall removes installed files without BASH_SOURCE errors", () => {
    const gitBash = "C:\\Program Files\\Git\\bin\\bash.exe";
    if (!fs.existsSync(gitBash)) return;

    const homeDir = makeTempDir("uc-m8-home-");
    installForHost("antigravity", { homeDir });
    const bashHome = homeDir.replace(/\\/g, "/");
    const scriptBody = fs.readFileSync(INSTALL_SH, "utf8");

    const res = spawnSync(
      gitBash,
      ["-s", "--", "--action", "uninstall", "--home", bashHome],
      { input: scriptBody, encoding: "utf8" }
    );
    expect(res.status).toBe(0);
    expect(res.stderr).not.toContain("unbound variable");
    expect(fs.existsSync(path.join(homeDir, ".gemini", "antigravity", "skills", "codebase"))).toBe(
      false
    );
    expect(fs.existsSync(path.join(homeDir, ".gemini", "antigravity", "understand-codebase"))).toBe(
      false
    );
  });

  it("Item 9: removes broken Claude Code marketplace claim pointing to unbuilt ./plugin", () => {
    const marketplacePath = path.join(REPO_ROOT, ".claude-plugin", "marketplace.json");
    if (fs.existsSync(marketplacePath)) {
      const data = JSON.parse(fs.readFileSync(marketplacePath, "utf8")) as {
        plugins?: Array<{ source?: string }>;
      };
      for (const p of data.plugins ?? []) {
        expect(p.source).not.toBe("./plugin");
      }
    }
    const readme = fs.readFileSync(path.join(REPO_ROOT, "README.md"), "utf8");
    expect(readme).toContain("Claude Code");
    expect(readme).toContain("Untested");
  });
});
