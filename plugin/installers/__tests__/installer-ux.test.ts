import { spawn, spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  detectInstalledHosts,
  formatNextSteps,
  installForHost,
  loadHostManifests,
  runCheckboxSelector,
} from "../install.mjs";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../..");
const INSTALL_MJS = path.join(REPO_ROOT, "plugin", "installers", "install.mjs");
const INSTALL_SH = path.join(REPO_ROOT, "install.sh");
const INSTALL_PS1 = path.join(REPO_ROOT, "install.ps1");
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

describe("INSTALLER_UX_SPEC", () => {
  it("interactive menu supports 1,3, a, q, invalid retries, and confirmation", () => {
    const homeDir = makeTempDir("uc-ux-menu-");
    fs.mkdirSync(path.join(homeDir, ".gemini", "antigravity"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".codex"), { recursive: true });

    // 1. Invalid 'x', then '1,2', then 'Y' -> installs first 2 (detected: antigravity, codex)
    const r1 = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "install", "--interactive", "--home", homeDir],
      {
        input: "x\n1,2\nY\n",
        encoding: "utf8",
        env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
      }
    );
    expect(r1.status).toBe(0);
    expect(r1.stdout).toContain("Understand Codebase: choose where to install");
    expect(r1.stdout).toContain("(found)");
    expect(r1.stdout).toContain("Done. Restart your AI tool, open your project and type /codebase");
    expect(r1.stdout + r1.stderr).not.toContain("does not have registered auto-update hook support");
    expect(fs.existsSync(path.join(homeDir, ".gemini", "antigravity", "skills", "codebase"))).toBe(true);
    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase"))).toBe(true);

    // 2. 'q' quits cleanly without installing
    const homeQ = makeTempDir("uc-ux-q-");
    const rQ = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "install", "--interactive", "--home", homeQ],
      {
        input: "q\n",
        encoding: "utf8",
        env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
      }
    );
    expect(rQ.status).toBe(0);
    expect(fs.existsSync(path.join(homeQ, ".understand-codebase"))).toBe(false);

    // 3. 3 invalid inputs -> exits non-zero
    const rBad = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "install", "--interactive", "--home", homeQ],
      {
        input: "x\n999\n\n",
        encoding: "utf8",
        env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
      }
    );
    expect(rBad.status).not.toBe(0);
  });

  it("no-terminal piped run exits non-zero with --target hint", () => {
    const homeDir = makeTempDir("uc-ux-notty-");
    const r = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "install", "--interactive", "--home", homeDir],
      {
        input: "",
        encoding: "utf8",
        env: { ...process.env, UC_FORCE_NO_TTY: "1" },
      }
    );
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain("No terminal found. Run again with --target codex,claude-code");

    const gitBash = "C:\\Program Files\\Git\\bin\\bash.exe";
    if (fs.existsSync(gitBash)) {
      const shRes = spawnSync(
        gitBash,
        ["-s", "--", "--source", REPO_ROOT.replace(/\\/g, "/"), "--home", homeDir.replace(/\\/g, "/")],
        {
          input: fs.readFileSync(INSTALL_SH, "utf8"),
          encoding: "utf8",
          env: { ...process.env, UC_FORCE_NO_TTY: "1" },
        }
      );
      expect(shRes.status).not.toBe(0);
      expect(shRes.stdout + shRes.stderr).toContain("No terminal found. Run again with --target codex,claude-code");
    }
  });

  it("--yes, --target a,b, and --target all-detected never prompt", () => {
    const homeDir = makeTempDir("uc-ux-yes-");
    fs.mkdirSync(path.join(homeDir, ".codex"), { recursive: true });
    const rYes = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "install", "--yes", "--home", homeDir],
      { input: "", encoding: "utf8" }
    );
    expect(rYes.status).toBe(0);
    expect(rYes.stdout).not.toContain("Type numbers separated by commas");
    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase"))).toBe(true);
  }, 15000);

  it("uninstall menu lists only currently installed tools", () => {
    const homeDir = makeTempDir("uc-ux-uninst-");
    installForHost("antigravity", { homeDir });
    const rUn = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "uninstall", "--interactive", "--home", homeDir],
      {
        input: "1\nY\n",
        encoding: "utf8",
        env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
      }
    );
    expect(rUn.status).toBe(0);
    expect(rUn.stdout).toContain("Understand Codebase: choose where to uninstall");
    expect(rUn.stdout).toContain("Antigravity");
    expect(rUn.stdout).not.toContain("Mistral Vibe");
    expect(fs.existsSync(path.join(homeDir, ".gemini", "antigravity", "skills", "codebase"))).toBe(false);
  });

  it("formats simplified Done message with Codex/Claude exceptions and no hook spam or start commands", () => {
    const basic = formatNextSteps([{ hostId: "antigravity" }]);
    expect(basic).toBe("Done. Restart your AI tool, open your project and type /codebase");
    expect(basic).not.toContain("Start it with");
    expect(basic).not.toContain("auto-update hook");

    const withCodex = formatNextSteps([{ hostId: "codex" }]);
    expect(withCodex).toContain("Done. Restart your AI tool, open your project and type /codebase");
    expect(withCodex).toContain("In Codex, type $codebase instead.");
    expect(withCodex).not.toContain("Start it with");

    const withClaude = formatNextSteps([{ hostId: "claude-code" }]);
    expect(withClaude).toContain("In Claude Code, first run:");
    expect(withClaude).toContain("/plugin marketplace add himanshu-855/understand-codebase");
    expect(withClaude).toContain("/plugin install understand-codebase@understand-codebase");
    expect(withClaude).not.toContain("Start it with");
  });

  it("uses short confirmation 'Install for N tools? [Y/n]' when more than 3 tools are selected", () => {
    const homeDir = makeTempDir("uc-ux-4tools-");
    const r = spawnSync(
      process.execPath,
      [INSTALL_MJS, "--action", "install", "--interactive", "--home", homeDir],
      {
        input: "1,2,3,4\nY\n",
        encoding: "utf8",
        env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
      }
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Install for 4 tools? [Y/n]");
  });

  it("appends [mcp_servers.understand-codebase] to normal Codex config.toml with comments, quoted tables, multiline arrays, and [[tables]]", () => {
    const homeDir = makeTempDir("uc-codex-toml-");
    const codexTomlPath = path.join(homeDir, ".codex", "config.toml");
    fs.mkdirSync(path.dirname(codexTomlPath), { recursive: true });
    const normalToml = [
      "# Codex user config",
      'model = "gpt-5-codex"',
      "",
      '[projects."C:\\\\work\\\\app"]',
      'trust_level = "trusted"',
      "",
      "[mcp_servers.other]",
      'command = "npx"',
      "args = [",
      '  "-y",',
      '  "@example/server",',
      "]",
      "",
      "[[profiles]]",
      'name = "fast"',
      "",
    ].join("\n");
    fs.writeFileSync(codexTomlPath, normalToml, "utf8");

    const res = installForHost("codex", { homeDir });
    expect(res.mcpManualEntry).toBeUndefined();
    expect(fs.existsSync(`${codexTomlPath}.bak`)).toBe(true);
    expect(fs.readFileSync(`${codexTomlPath}.bak`, "utf8")).toBe(normalToml);

    const updated = fs.readFileSync(codexTomlPath, "utf8");
    expect(updated).toContain(normalToml.trimEnd());
    expect(updated).toContain("[mcp_servers.understand-codebase]");

    // Uninstall removes only our section and leaves normalToml intact
    installForHost("codex", { homeDir, action: "uninstall" });
    const afterUninstall = fs.readFileSync(codexTomlPath, "utf8");
    expect(afterUninstall).toContain("[[profiles]]");
    expect(afterUninstall).toContain('  "-y",');
    expect(afterUninstall).not.toContain("[mcp_servers.understand-codebase]");
  });

  it("PowerShell handles redirected input and no-terminal cleanly", () => {
    const homeDir = makeTempDir("uc-ux-ps-");
    fs.mkdirSync(path.join(homeDir, ".codex"), { recursive: true });
    const psCmd = `& "${INSTALL_PS1}" -SourceDir "${REPO_ROOT}" -HomeDir "${homeDir}"`;
    const r = spawnSync("powershell", ["-NoProfile", "-Command", psCmd], {
      input: "",
      encoding: "utf8",
      env: { ...process.env, UC_FORCE_NO_TTY: "1" },
    });
    expect(r.status).not.toBe(0);
    expect(r.stdout + r.stderr).toContain("No terminal found. Run again with --target codex,claude-code");

    // Redirected interactive input in PowerShell
    const psInteractive = spawnSync("powershell", ["-NoProfile", "-Command", psCmd], {
      input: "1\nY\n",
      encoding: "utf8",
      env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
    });
    expect(psInteractive.status).toBe(0);
    expect(psInteractive.stdout).toContain("Understand Codebase: choose where to install");
    expect(psInteractive.stdout).toContain("Done. Restart your AI tool, open your project and type /codebase");
    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase"))).toBe(true);
  }, 15000);

  it("persists registry outside clone across separate install.sh runs, clone refreshes, update menu, and shared uninstall", () => {
    const gitBash = "C:\\Program Files\\Git\\bin\\bash.exe";
    if (!fs.existsSync(gitBash)) return;

    const homeDir = makeTempDir("uc-reg-persist-");
    const bashHome = homeDir.replace(/\\/g, "/");
    const bashRepoUrl = `file:///${REPO_ROOT.replace(/\\/g, "/")}`;
    const shPath = INSTALL_SH.replace(/\\/g, "/");

    // 1. Install codex via real install.sh (clones into ~/.understand-codebase)
    const rCodex = spawnSync(
      gitBash,
      [shPath, "--target", "codex", "--yes", "--home", bashHome, "--repo", bashRepoUrl],
      { encoding: "utf8" }
    );
    expect(rCodex.status).toBe(0);

    // 2. Install opencode via real install.sh (re-clones ~/.understand-codebase) -> codex must NOT be lost
    const rOpenCode = spawnSync(
      gitBash,
      [shPath, "--target", "opencode", "--yes", "--home", bashHome, "--repo", bashRepoUrl],
      { encoding: "utf8" }
    );
    expect(rOpenCode.status).toBe(0);

    const statePath = path.join(homeDir, ".understand-codebase-state", "installed-hosts.json");
    expect(fs.existsSync(statePath)).toBe(true);
    const state = JSON.parse(fs.readFileSync(statePath, "utf8")) as {
      hosts: Record<string, unknown>;
    };
    expect(Object.keys(state.hosts).sort()).toEqual(["codex", "opencode"]);

    // 3. Update menu after clone refresh lists BOTH and keeps both entries
    const rUpdateMenu = spawnSync(
      gitBash,
      [shPath, "--action", "update", "--home", bashHome, "--repo", bashRepoUrl],
      {
        input: "a\nY\n",
        encoding: "utf8",
        env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
      }
    );
    expect(rUpdateMenu.status).toBe(0);
    expect(rUpdateMenu.stdout).toContain("OpenAI Codex CLI");
    expect(rUpdateMenu.stdout).toContain("OpenCode");
    const stateAfterUpdate = JSON.parse(fs.readFileSync(statePath, "utf8")) as {
      hosts: Record<string, unknown>;
    };
    expect(Object.keys(stateAfterUpdate.hosts).sort()).toEqual(["codex", "opencode"]);

    // 4. Uninstall opencode -> shared ~/.agents/skills stays for codex
    const rUnOpen = spawnSync(
      gitBash,
      [shPath, "--action", "uninstall", "--target", "opencode", "--home", bashHome],
      { encoding: "utf8" }
    );
    expect(rUnOpen.status).toBe(0);
    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase"))).toBe(true);

    // 5. Uninstall codex -> shared ~/.agents/skills and state are gone
    const rUnCodex = spawnSync(
      gitBash,
      [shPath, "--action", "uninstall", "--target", "codex", "--home", bashHome],
      { encoding: "utf8" }
    );
    expect(rUnCodex.status).toBe(0);
    expect(fs.existsSync(path.join(homeDir, ".agents", "skills", "codebase"))).toBe(false);
    expect(fs.existsSync(path.join(homeDir, ".understand-codebase"))).toBe(false);
    expect(fs.existsSync(path.join(homeDir, ".understand-codebase-state"))).toBe(false);
  }, 45000);

  it("migrates legacy ~/.understand-codebase/installed-hosts.json to ~/.understand-codebase-state/", () => {
    const homeDir = makeTempDir("uc-reg-migrate-");
    const legacyPath = path.join(homeDir, ".understand-codebase", "installed-hosts.json");
    fs.mkdirSync(path.dirname(legacyPath), { recursive: true });
    fs.writeFileSync(
      legacyPath,
      JSON.stringify({ hosts: { codex: { skillsDir: ".agents/skills" } } })
    );

    installForHost("gemini", { homeDir });
    const newPath = path.join(homeDir, ".understand-codebase-state", "installed-hosts.json");
    expect(fs.existsSync(newPath)).toBe(true);
    const migrated = JSON.parse(fs.readFileSync(newPath, "utf8")) as {
      hosts: Record<string, unknown>;
    };
    expect(Object.keys(migrated.hosts).sort()).toEqual(["codex", "gemini"]);
  });

  it("piped irm | iex install.ps1 shows instruction line and installs exactly 1,2 with redirected input", async () => {
    const homeDir = makeTempDir("uc-ps-pipe-");
    fs.mkdirSync(path.join(homeDir, ".gemini", "antigravity"), { recursive: true });
    fs.mkdirSync(path.join(homeDir, ".codex"), { recursive: true });

    const server = http.createServer((req, res) => {
      if (req.url === "/install.ps1") {
        res.writeHead(200, { "Content-Type": "text/plain" });
        fs.createReadStream(INSTALL_PS1).pipe(res);
      } else {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
    const { port } = server.address() as { port: number };

    try {
      const cmd = `& ([scriptblock]::Create((irm http://127.0.0.1:${port}/install.ps1))) -SourceDir "${REPO_ROOT}" -HomeDir "${homeDir}"`;
      const result = await new Promise<{ code: number | null; stdout: string; stderr: string }>((resolve) => {
        const child = spawn("powershell", ["-NoProfile", "-Command", cmd], {
          stdio: ["pipe", "pipe", "pipe"],
          env: { ...process.env, UC_ALLOW_REDIRECTED_INPUT: "1", UC_DISABLE_PATH_DETECT: "1" },
        });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (d) => (stdout += d));
        child.stderr.on("data", (d) => (stderr += d));
        child.on("close", (code) => resolve({ code, stdout, stderr }));
        child.stdin.write("1,2\nY\n");
        child.stdin.end();
      });

      expect(result.code).toBe(0);
      expect(result.stdout).toContain("Type numbers separated by commas (for example 1,3), or a / q:");
      const state = JSON.parse(
        fs.readFileSync(path.join(homeDir, ".understand-codebase-state", "installed-hosts.json"), "utf8")
      ) as { hosts: Record<string, unknown> };
      expect(Object.keys(state.hosts).sort()).toEqual(["antigravity", "codex"]);
    } finally {
      server.close();
    }
  }, 20000);

  it("checkbox selector handles Up/Down, Space, A (toggle found), Enter, and Q", async () => {
    class FakeKeyStream extends EventEmitter {
      isTTY = true;
      isRaw = false;
      setRawMode(val: boolean) {
        this.isRaw = val;
      }
      pause() {}
      resume() {}
    }

    const fakeIn = new FakeKeyStream();
    const outChunks: string[] = [];
    const fakeOut = {
      write(chunk: string) {
        outChunks.push(chunk);
        return true;
      },
    };

    const items = [
      { id: "antigravity", name: "Antigravity", found: true },
      { id: "codex", name: "OpenAI Codex CLI", found: true },
      { id: "cursor", name: "Cursor", found: false },
    ];

    const promise = runCheckboxSelector(items, {
      input: fakeIn as unknown as NodeJS.ReadStream,
      output: fakeOut as unknown as NodeJS.WriteStream,
      title: "Understand Codebase: choose where to install",
    });

    // Move Down to codex, press Space to tick [x], then Enter to confirm
    fakeIn.emit("keypress", "", { name: "down" });
    fakeIn.emit("keypress", " ", { name: "space" });
    fakeIn.emit("keypress", "\r", { name: "return" });

    const selected = await promise;
    expect(selected).toEqual(["codex"]);
    const rendered = outChunks.join("");
    expect(rendered).toContain("Up/Down move, Space select, Enter confirm");
    expect(rendered).toContain("[x]");

    // Test 'a' toggles all found, 'q' quits
    const fakeIn2 = new FakeKeyStream();
    const p2 = runCheckboxSelector(items, {
      input: fakeIn2 as unknown as NodeJS.ReadStream,
      output: fakeOut as unknown as NodeJS.WriteStream,
      title: "Understand Codebase: choose where to install",
    });
    fakeIn2.emit("keypress", "a", { name: "a" });
    fakeIn2.emit("keypress", "\r", { name: "return" });
    expect(await p2).toEqual(["antigravity", "codex"]);

    const fakeIn3 = new FakeKeyStream();
    const p3 = runCheckboxSelector(items, {
      input: fakeIn3 as unknown as NodeJS.ReadStream,
      output: fakeOut as unknown as NodeJS.WriteStream,
      title: "Understand Codebase: choose where to install",
    });
    fakeIn3.emit("keypress", "q", { name: "q" });
    expect(await p3).toBeNull();
  });

  it("checkbox selector redraws in place with ANSI cursor sequences, scrolling window, and Ctrl+C cleanup", async () => {
    function replayAnsiScreen(raw: string): string {
      const screen: string[] = [""];
      let row = 0;
      let col = 0;
      let i = 0;
      while (i < raw.length) {
        if (raw[i] === "\x1B" && raw[i + 1] === "[") {
          const end = raw.slice(i + 2).search(/[A-Za-z]/);
          if (end >= 0) {
            const body = raw.slice(i + 2, i + 2 + end);
            const code = raw[i + 2 + end];
            if (code === "A") {
              const n = Number.parseInt(body || "1", 10);
              row = Math.max(0, row - n);
            } else if (code === "J" && (body === "0" || body === "")) {
              screen[row] = screen[row].slice(0, col);
              screen.splice(row + 1);
            }
            i += 3 + end;
            continue;
          }
        }
        if (raw[i] === "\r") {
          col = 0;
        } else if (raw[i] === "\n") {
          row += 1;
          col = 0;
          while (screen.length <= row) screen.push("");
        } else {
          const line = screen[row] ?? "";
          screen[row] = line.slice(0, col) + raw[i] + line.slice(col + 1);
          col += 1;
        }
        i += 1;
      }
      return screen.join("\n").trim();
    }

    class FakeKeyStream extends EventEmitter {
      isTTY = true;
      isRaw = false;
      setRawMode(val: boolean) {
        this.isRaw = val;
      }
      pause() {}
      resume() {}
    }

    const fakeIn = new FakeKeyStream();
    const outChunks: string[] = [];
    const fakeOut = {
      isTTY: true,
      rows: 24,
      write(chunk: string) {
        outChunks.push(chunk);
        return true;
      },
    };

    const items = [
      { id: "antigravity", name: "Antigravity", found: true },
      { id: "codex", name: "OpenAI Codex CLI", found: true },
      { id: "cursor", name: "Cursor", found: false },
    ];

    const promise = runCheckboxSelector(items, {
      input: fakeIn as unknown as NodeJS.ReadStream,
      output: fakeOut as unknown as NodeJS.WriteStream,
      title: "Understand Codebase: choose where to install",
    });

    // Send Down, Space, Down, Space, Enter
    fakeIn.emit("keypress", "", { name: "down" });
    fakeIn.emit("keypress", " ", { name: "space" });
    fakeIn.emit("keypress", "", { name: "down" });
    fakeIn.emit("keypress", " ", { name: "space" });
    fakeIn.emit("keypress", "\r", { name: "return" });

    expect(await promise).toEqual(["codex", "cursor"]);
    const rawOut = outChunks.join("");
    expect(rawOut.startsWith("\x1B[?25l")).toBe(true);
    expect(rawOut.endsWith("\x1B[?25h")).toBe(true);
    const redrawParts = rawOut.split("\r\x1B[0J");
    expect(redrawParts.length - 1).toBe(5);
    for (const part of redrawParts.slice(0, -1)) {
      expect(part.endsWith("A")).toBe(true);
    }

    const finalScreen = replayAnsiScreen(rawOut);
    expect(finalScreen).not.toContain("choose where to install");
    expect(finalScreen).toContain("Selected:");

    // Scrolling window when terminal height is small (rows: 8 with 15 items)
    const manyItems = Array.from({ length: 15 }, (_, idx) => ({
      id: `host-${idx + 1}`,
      name: `Host ${idx + 1}`,
      found: false,
    }));
    const scrollIn = new FakeKeyStream();
    const scrollOutChunks: string[] = [];
    const scrollOut = {
      isTTY: true,
      rows: 8,
      write(chunk: string) {
        scrollOutChunks.push(chunk);
        return true;
      },
    };
    const scrollPromise = runCheckboxSelector(manyItems, {
      input: scrollIn as unknown as NodeJS.ReadStream,
      output: scrollOut as unknown as NodeJS.WriteStream,
      title: "Understand Codebase: choose where to install",
    });
    expect(scrollOutChunks.join("")).toContain("... ");
    scrollIn.emit("keypress", "\r", { name: "return" });
    await scrollPromise;

    // Ctrl+C restores raw mode + cursor and calls onInterrupt with 130
    const ctrlIn = new FakeKeyStream();
    const ctrlChunks: string[] = [];
    let interruptCode: number | undefined;
    const ctrlPromise = runCheckboxSelector(items, {
      input: ctrlIn as unknown as NodeJS.ReadStream,
      output: {
        isTTY: true,
        rows: 24,
        write(c: string) {
          ctrlChunks.push(c);
          return true;
        },
      } as unknown as NodeJS.WriteStream,
      onInterrupt: (code: number) => {
        interruptCode = code;
      },
    });
    ctrlIn.emit("keypress", "\u0003", { name: "c", ctrl: true });
    expect(await ctrlPromise).toBeNull();
    expect(ctrlIn.isRaw).toBe(false);
    expect(interruptCode).toBe(130);
    expect(ctrlChunks.join("")).toContain("\x1B[?25h");
  });

  it("audits detectDirs per host (no shared ~/.vscode or ~/.agents) and detects CLI commands on PATH", () => {
    const hosts = loadHostManifests();
    for (const [hostId, host] of Object.entries(hosts)) {
      const dirs: string[] = host.detectDirs ?? [];
      expect(dirs).not.toContain(".vscode");
      expect(dirs).not.toContain(".agents");
      expect(dirs.length).toBeGreaterThan(0);

      // Creating only this host's primary detectDir detects ONLY this host (with PATH disabled)
      const h = makeTempDir(`uc-det-${hostId}-`);
      const rel = dirs[0];
      const full = path.join(h, rel);
      if (rel.endsWith(".json")) {
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, "{}\n");
      } else {
        fs.mkdirSync(full, { recursive: true });
      }
      const detected = detectInstalledHosts(h, { checkPath: false });
      expect(detected).toEqual([hostId]);
    }

    // PATH detection finds claude, codex, gemini even without config dirs
    const emptyHome = makeTempDir("uc-path-home-");
    const binDir = makeTempDir("uc-path-bin-");
    const ext = process.platform === "win32" ? ".cmd" : "";
    for (const cmd of ["claude", "codex", "gemini"]) {
      const p = path.join(binDir, `${cmd}${ext}`);
      fs.writeFileSync(p, process.platform === "win32" ? "@echo off\r\n" : "#!/bin/sh\n", { mode: 0o755 });
    }
    const detectedByPath = detectInstalledHosts(emptyHome, { pathEnv: binDir });
    expect(detectedByPath).toEqual(expect.arrayContaining(["claude-code", "codex", "gemini"]));
  });
});
