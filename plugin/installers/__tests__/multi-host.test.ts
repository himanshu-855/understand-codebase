import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectInstalledHosts,
  installForHost,
  loadHostManifests,
  runDoctor,
} from "../install.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
const INSTALL_MJS = path.join(REPO_ROOT, "plugin", "installers", "install.mjs");
const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("MULTI_HOST_SPEC requirements", () => {
  it("loads hosts.json as single source of truth with docUrl for every host", () => {
    const hostsJsonPath = path.join(REPO_ROOT, "plugin", "installers", "hosts.json");
    expect(fs.existsSync(hostsJsonPath)).toBe(true);
    const hosts = loadHostManifests();
    expect(hosts.antigravity).toBeDefined();
    expect(hosts["claude-code"]).toBeDefined();
    expect(hosts.codex).toBeDefined();
    for (const [id, host] of Object.entries(hosts)) {
      expect(host.docUrl, `${id} missing docUrl`).toBeTruthy();
      expect(host.skillsDir, `${id} missing skillsDir`).toBeTruthy();
    }
  });

  it("installs into shared ~/.understand-codebase/ for every host, preserves existing configs, and uninstalls cleanly", () => {
    const hosts = loadHostManifests();
    for (const [hostId, host] of Object.entries(hosts)) {
      const homeDir = makeTempDir(`uc-mh-${hostId}-`);
      // Pre-existing unrelated skill in the same skillsDir must survive uninstall
      const unrelatedSkillDir = path.join(homeDir, host.skillsDir, "unrelated-user-skill");
      fs.mkdirSync(unrelatedSkillDir, { recursive: true });
      fs.writeFileSync(path.join(unrelatedSkillDir, "SKILL.md"), "# keep me\n", "utf8");

      // Pre-existing MCP entry must survive install, update, and uninstall
      if (host.mcpConfigFile && host.mcpFormat === "json") {
        const mcpAbs = path.join(homeDir, host.mcpConfigFile);
        fs.mkdirSync(path.dirname(mcpAbs), { recursive: true });
        fs.writeFileSync(
          mcpAbs,
          JSON.stringify({ [host.mcpKey]: { existingTool: { command: "echo" } } }, null, 2)
        );
      } else if (host.mcpConfigFile && host.mcpFormat === "toml") {
        const mcpAbs = path.join(homeDir, host.mcpConfigFile);
        fs.mkdirSync(path.dirname(mcpAbs), { recursive: true });
        fs.writeFileSync(
          mcpAbs,
          'model = "gpt-5"\n\n[mcp_servers.existingTool]\ncommand = "echo"\n'
        );
      }

      const res = installForHost(hostId, { homeDir });
      expect(res.bundleDest).toBe(path.join(homeDir, ".understand-codebase", "plugin", "bundle"));

      // Verify every skill SKILL.md exists, has quoted paths inside homeDir, and all referenced scripts exist
      for (const skill of res.skillsInstalled) {
        const skillMdPath = path.join(homeDir, host.skillsDir, skill, "SKILL.md");
        expect(fs.existsSync(skillMdPath), `${hostId}/${skill} missing`).toBe(true);
        const md = fs.readFileSync(skillMdPath, "utf8");
        const matches = [...md.matchAll(/"([^"\n]+\.understand-codebase\/plugin\/bundle\/[^"\n]+)"/g)];
        for (const m of matches) {
          expect(m[1].startsWith(homeDir.replace(/\\/g, "/"))).toBe(true);
          expect(fs.existsSync(m[1]), `${hostId}/${skill} broken path: ${m[1]}`).toBe(true);
        }
      }

      // Codex uses $ invocation prefix; skill must also mention sequential fallback
      const codebaseMd = fs.readFileSync(
        path.join(homeDir, host.skillsDir, "codebase", "SKILL.md"),
        "utf8"
      );
      expect(codebaseMd).toContain("one after another in the same session");
      if (hostId === "codex") {
        expect(codebaseMd).toContain("$codebase");
      }

      // Verify MCP config validity & preservation
      if (host.mcpConfigFile && host.mcpFormat === "json") {
        const parsed = JSON.parse(
          fs.readFileSync(path.join(homeDir, host.mcpConfigFile), "utf8")
        ) as Record<string, Record<string, unknown>>;
        expect(parsed[host.mcpKey].existingTool).toBeDefined();
        expect(parsed[host.mcpKey]["understand-codebase"]).toBeDefined();
      } else if (host.mcpConfigFile && host.mcpFormat === "toml") {
        const toml = fs.readFileSync(path.join(homeDir, host.mcpConfigFile), "utf8");
        expect(toml).toContain("[mcp_servers.existingTool]");
        expect(toml).toContain("[mcp_servers.understand-codebase]");
      }

      // Update is idempotent
      installForHost(hostId, { homeDir, action: "update" });
      expect(fs.existsSync(path.join(homeDir, host.skillsDir, "codebase", "SKILL.md"))).toBe(true);

      // Uninstall removes only our files and preserves unrelated skill & MCP
      installForHost(hostId, { homeDir, action: "uninstall" });
      expect(fs.existsSync(path.join(homeDir, host.skillsDir, "codebase"))).toBe(false);
      expect(fs.existsSync(path.join(unrelatedSkillDir, "SKILL.md"))).toBe(true);
      expect(fs.existsSync(path.join(homeDir, ".understand-codebase"))).toBe(false);
      if (host.mcpConfigFile && host.mcpFormat === "json") {
        const afterMcp = JSON.parse(
          fs.readFileSync(path.join(homeDir, host.mcpConfigFile), "utf8")
        ) as Record<string, Record<string, unknown>>;
        expect(afterMcp[host.mcpKey].existingTool).toBeDefined();
        expect(afterMcp[host.mcpKey]["understand-codebase"]).toBeUndefined();
      } else if (host.mcpConfigFile && host.mcpFormat === "toml") {
        const afterToml = fs.readFileSync(path.join(homeDir, host.mcpConfigFile), "utf8");
        expect(afterToml).toContain("[mcp_servers.existingTool]");
        expect(afterToml).not.toContain("[mcp_servers.understand-codebase]");
      }
    }
  }, 30000);

  it("reference-counts shared ~/.agents/skills across codex and gemini", () => {
    const homeDir = makeTempDir("uc-shared-");
    installForHost("codex", { homeDir });
    installForHost("gemini", { homeDir });

    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase", "SKILL.md"))).toBe(true);

    // Uninstall codex -> gemini still needs ~/.agents/skills and ~/.understand-codebase
    installForHost("codex", { homeDir, action: "uninstall" });
    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase", "SKILL.md"))).toBe(true);
    expect(fs.existsSync(path.join(homeDir, ".understand-codebase"))).toBe(true);

    // Uninstall gemini -> now shared skills and ~/.understand-codebase are removed
    installForHost("gemini", { homeDir, action: "uninstall" });
    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase"))).toBe(false);
    expect(fs.existsSync(path.join(homeDir, ".understand-codebase"))).toBe(false);
  });

  it("auto-detects only hosts whose config directories exist in home", () => {
    const homeDir = makeTempDir("uc-detect-");
    fs.mkdirSync(path.join(homeDir, ".gemini", "antigravity"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".codex"), { recursive: true });

    const detected = detectInstalledHosts(homeDir);
    expect(detected).toContain("antigravity");
    expect(detected).toContain("codex");
    expect(detected).not.toContain("cursor");
    expect(detected).not.toContain("kiro");
  });

  it("doctor reports status per host and exits non-zero when an installation is broken", () => {
    const homeDir = makeTempDir("uc-doctor-");
    installForHost("antigravity", { homeDir });
    const okReport = runDoctor({ homeDir });
    expect(okReport.ok).toBe(true);

    // Break installation by deleting one skill
    fs.rmSync(path.join(homeDir, ".gemini", "antigravity", "skills", "codebase"), {
      recursive: true,
      force: true,
    });
    const badRes = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "doctor", "--home", homeDir],
      { encoding: "utf8" }
    );
    expect(badRes.status).not.toBe(0);
    expect(badRes.stdout + badRes.stderr).toContain("antigravity");
  });

  it("provides self-contained .claude-plugin/marketplace.json pointing at ./plugin/bundle", () => {
    const marketplacePath = path.join(REPO_ROOT, ".claude-plugin", "marketplace.json");
    expect(fs.existsSync(marketplacePath)).toBe(true);
    const data = JSON.parse(fs.readFileSync(marketplacePath, "utf8")) as {
      plugins: Array<{ source: string }>;
    };
    expect(data.plugins[0].source).toBe("./plugin/bundle");
  });
});
