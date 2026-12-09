import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { installForHost, listSupportedHosts } from "../install.mjs";

const tempDirs: string[] = [];

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe("host tool installers", () => {
  it("supports all PRD host tools and installs/uninstalls skills, bundle, and MCP config", () => {
    const hosts = listSupportedHosts();
    expect(hosts).toEqual(
      expect.arrayContaining([
        "antigravity",
        "claude-code",
        "cursor",
        "vscode",
        "codex",
        "gemini",
        "opencode",
        "kiro",
        "trae",
        "cline",
        "devin",
      ])
    );

    const targetDir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-install-"));
    tempDirs.push(targetDir);

    const dry = installForHost("cursor", { targetDir, project: true, dryRun: true });
    expect(dry.dryRun).toBe(true);
    expect(fs.existsSync(dry.mcpConfigPath)).toBe(false);

    const real = installForHost("cursor", { targetDir, project: true, dryRun: false });
    expect(real.skillsInstalled.length).toBeGreaterThanOrEqual(9);
    expect(fs.existsSync(path.join(targetDir, ".cursor", "skills", "codebase", "SKILL.md"))).toBe(true);
    expect(fs.existsSync(real.mcpConfigPath)).toBe(true);
    const mcpJson = JSON.parse(fs.readFileSync(real.mcpConfigPath, "utf8")) as {
      mcpServers: { "understand-codebase"?: { args: string[] } };
    };
    expect(mcpJson.mcpServers["understand-codebase"]).toBeDefined();
    expect(mcpJson.mcpServers["understand-codebase"]?.args[0]).toContain(targetDir);

    const uninstalled = installForHost("cursor", { targetDir, project: true, action: "uninstall" });
    expect(uninstalled.removed.length).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(targetDir, ".cursor", "skills", "codebase"))).toBe(false);
    expect(fs.existsSync(path.join(targetDir, ".cursor", "understand-codebase"))).toBe(false);
  });
});
