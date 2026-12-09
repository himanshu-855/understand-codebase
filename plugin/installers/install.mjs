import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PLUGIN_ROOT = path.resolve(import.meta.dirname, "..");
const BUNDLE_ROOT = path.join(PLUGIN_ROOT, "bundle");
const HOSTS_PATH = path.join(import.meta.dirname, "hosts.json");

export function loadHostManifests() {
  return JSON.parse(fs.readFileSync(HOSTS_PATH, "utf8")).hosts;
}

export function listSupportedHosts() {
  return Object.keys(loadHostManifests());
}

export function detectInstalledHosts(homeDir = os.homedir()) {
  const resolvedHome = path.resolve(homeDir);
  const hosts = loadHostManifests();
  const detected = [];
  for (const [hostId, host] of Object.entries(hosts)) {
    const dirs = Array.isArray(host.detectDirs) ? host.detectDirs : [];
    if (dirs.some((rel) => fs.existsSync(path.join(resolvedHome, rel)))) {
      detected.push(hostId);
    }
  }
  return detected;
}

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name);
    const d = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(s, d);
    } else {
      fs.copyFileSync(s, d);
    }
  }
}

function removePathSafe(targetPath) {
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink() || stat.isFile()) {
      fs.unlinkSync(targetPath);
    } else if (stat.isDirectory()) {
      fs.rmSync(targetPath, { recursive: true, force: true });
    }
  } catch {
    // Already absent
  }
}

function rewriteSkillPaths(content, installedBundleDir, invocationPrefix = "/") {
  const normalizedBundle = installedBundleDir.replace(/\\/g, "/");
  let out = content.replace(
    /"?(?:<plugin-root>|plugin|\$\{CLAUDE_PLUGIN_ROOT\})\/(skills|agents)\/([^\s"`)]*)"?/g,
    `"${normalizedBundle}/$1/$2"`
  );
  if (invocationPrefix === "$") {
    out = out.replace(/(^|[\s`(])\/codebase(-[a-z-]+)?\b/gm, "$1$$codebase$2");
  }
  return out;
}

function safeUpdateJsonFile(filePath, mutator) {
  let existing = {};
  if (fs.existsSync(filePath)) {
    const rawCfg = fs.readFileSync(filePath, "utf8");
    try {
      const parsed = JSON.parse(rawCfg);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        existing = parsed;
      } else {
        return { parseFailed: true };
      }
    } catch {
      return { parseFailed: true };
    }
    fs.copyFileSync(filePath, `${filePath}.bak`);
  }
  const updated = mutator(existing);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  return { parseFailed: false };
}

function isBasicValidToml(raw) {
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[")) {
      if (!/^\[+[^\]]+\]+(?:\s*#.*)?$/.test(line)) return false;
      continue;
    }
    if (!/^[A-Za-z0-9_.-]+\s*=/.test(line)) return false;
  }
  return true;
}

function stripTomlSection(raw, sectionHeader) {
  const lines = raw.split(/\r?\n/);
  const out = [];
  let skipping = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith("[")) {
      if (trimmed === `[${sectionHeader}]`) {
        skipping = true;
        continue;
      }
      skipping = false;
    }
    if (!skipping) {
      out.push(line);
    }
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trimEnd();
}

function safeUpdateTomlMcp(filePath, mcpServerEntry, action) {
  let existing = "";
  if (fs.existsSync(filePath)) {
    existing = fs.readFileSync(filePath, "utf8");
    if (!isBasicValidToml(existing)) {
      return { parseFailed: true };
    }
    fs.copyFileSync(filePath, `${filePath}.bak`);
  }

  const section = "mcp_servers.understand-codebase";
  const cleaned = stripTomlSection(existing, section);
  if (action === "uninstall") {
    if (fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, cleaned ? `${cleaned}\n` : "", "utf8");
    }
    return { parseFailed: false };
  }

  const normalizedEntry = mcpServerEntry.replace(/\\/g, "/");
  const block = `[${section}]\ncommand = "node"\nargs = ["${normalizedEntry}"]\n`;
  const next = cleaned ? `${cleaned}\n\n${block}` : block;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, next, "utf8");
  return { parseFailed: false };
}

function buildAntigravityHooksEntry(bundleDest) {
  const sessionStart = path.join(bundleDest, "hooks", "session-start.mjs").replace(/\\/g, "/");
  const postCommit = path.join(bundleDest, "hooks", "post-commit.mjs").replace(/\\/g, "/");
  return {
    SessionStart: [
      {
        type: "command",
        command: `node "${sessionStart}" --host antigravity`,
      },
    ],
    PostToolUse: [
      {
        matcher: "run_command",
        hooks: [
          {
            type: "command",
            command: `node "${postCommit}" --host antigravity`,
          },
        ],
      },
    ],
  };
}

function filterClaudeHookGroups(groups, marker) {
  if (!Array.isArray(groups)) return [];
  return groups.filter(
    (g) =>
      !Array.isArray(g?.hooks) ||
      !g.hooks.some((h) => typeof h?.command === "string" && h.command.includes(marker))
  );
}

function registerHooksForHost(hostId, host, baseDir, bundleDest, action) {
  if (hostId === "antigravity") {
    const hooksPath = path.join(baseDir, ".gemini", "config", "hooks.json");
    if (action === "uninstall") {
      if (fs.existsSync(hooksPath)) {
        safeUpdateJsonFile(hooksPath, (existing) => {
          delete existing["understand-codebase"];
          return existing;
        });
      }
      return { hooksSupported: true, hooksConfigPath: hooksPath };
    }
    const entry = buildAntigravityHooksEntry(bundleDest);
    const res = safeUpdateJsonFile(hooksPath, (existing) => {
      existing["understand-codebase"] = entry;
      return existing;
    });
    if (res.parseFailed) {
      console.error(
        `[understand-codebase] Left existing ${hooksPath} untouched because it could not be parsed as strict JSON. Add "understand-codebase" manually:\n${JSON.stringify({ "understand-codebase": entry }, null, 2)}`
      );
    }
    return { hooksSupported: true, hooksConfigPath: hooksPath };
  }

  if (hostId === "claude-code") {
    const settingsPath = path.join(baseDir, ".claude", "settings.json");
    const sessionStart = path.join(bundleDest, "hooks", "session-start.mjs").replace(/\\/g, "/");
    const postCommit = path.join(bundleDest, "hooks", "post-commit.mjs").replace(/\\/g, "/");
    const marker = "hooks/";
    if (action === "uninstall") {
      if (fs.existsSync(settingsPath)) {
        safeUpdateJsonFile(settingsPath, (existing) => {
          if (existing.hooks && typeof existing.hooks === "object") {
            existing.hooks.SessionStart = filterClaudeHookGroups(existing.hooks.SessionStart, marker);
            existing.hooks.PostToolUse = filterClaudeHookGroups(existing.hooks.PostToolUse, marker);
          }
          return existing;
        });
      }
      return { hooksSupported: true, hooksConfigPath: settingsPath };
    }
    const res = safeUpdateJsonFile(settingsPath, (existing) => {
      const hooks = existing.hooks && typeof existing.hooks === "object" ? existing.hooks : {};
      const ss = filterClaudeHookGroups(hooks.SessionStart, marker);
      const pt = filterClaudeHookGroups(hooks.PostToolUse, marker);
      ss.push({ hooks: [{ type: "command", command: `node "${sessionStart}"` }] });
      pt.push({ matcher: "Bash", hooks: [{ type: "command", command: `node "${postCommit}"` }] });
      hooks.SessionStart = ss;
      hooks.PostToolUse = pt;
      existing.hooks = hooks;
      return existing;
    });
    if (res.parseFailed) {
      console.error(
        `[understand-codebase] Left existing ${settingsPath} untouched because it could not be parsed as strict JSON.`
      );
    }
    return { hooksSupported: true, hooksConfigPath: settingsPath };
  }

  console.error(
    `[understand-codebase] Note: ${host.name} does not have registered auto-update hook support; run ${host.invocationPrefix ?? "/"}codebase manually to update.`
  );
  return { hooksSupported: false, hooksConfigPath: null };
}

function readInstalledState(statePath) {
  if (!fs.existsSync(statePath)) return { hosts: {} };
  try {
    const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
    return parsed && typeof parsed.hosts === "object" ? parsed : { hosts: {} };
  } catch {
    return { hosts: {} };
  }
}

function writeInstalledState(statePath, state) {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  fs.writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`, "utf8");
}

export function installForHost(hostId, options = {}) {
  const hosts = loadHostManifests();
  const host = hosts[hostId];
  if (!host) {
    throw new Error(
      `Unknown host "${hostId}". Supported hosts: ${Object.keys(hosts).join(", ")}`
    );
  }

  const isProject = Boolean(options.project);
  const baseDir = isProject
    ? path.resolve(options.targetDir ?? process.cwd())
    : path.resolve(options.homeDir ?? os.homedir());
  const dryRun = Boolean(options.dryRun);
  const action = options.action ?? "install";

  const sourceRoot = fs.existsSync(BUNDLE_ROOT) ? BUNDLE_ROOT : PLUGIN_ROOT;
  const ucHome = path.join(baseDir, ".understand-codebase");
  const bundleDest = path.join(ucHome, "plugin", "bundle");
  const statePath = path.join(ucHome, "installed-hosts.json");

  const skillsRel = isProject && host.projectSkillsDir ? host.projectSkillsDir : host.skillsDir;
  const skillsDest = path.join(baseDir, skillsRel);
  const mcpRel = isProject ? host.projectMcpConfigFile : host.mcpConfigFile;
  const mcpPath = mcpRel ? path.join(baseDir, mcpRel) : null;
  const mcpServerEntry = path.join(bundleDest, "mcp", "index.js");

  const skillsSrc = path.join(sourceRoot, "skills");
  const skillDirs = fs
    .readdirSync(skillsSrc, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const renderGroup = `${skillsRel.replace(/[^a-zA-Z0-9_-]+/g, "_")}__${host.invocationPrefix === "$" ? "dollar" : "slash"}`;
  const renderedGroupDir = path.join(ucHome, ".rendered", renderGroup);

  if (action === "uninstall") {
    const removed = [];
    const state = readInstalledState(statePath);
    delete state.hosts[hostId];
    const remainingHosts = Object.values(state.hosts);
    const skillsDirStillUsed = remainingHosts.some((h) => h.skillsDir === skillsRel);

    if (!skillsDirStillUsed) {
      for (const skill of skillDirs) {
        const destDir = path.join(skillsDest, skill);
        if (fs.existsSync(destDir)) {
          removed.push(destDir);
          if (!dryRun) removePathSafe(destDir);
        }
      }
    }

    if (mcpPath && !dryRun) {
      if (host.mcpFormat === "toml") {
        safeUpdateTomlMcp(mcpPath, mcpServerEntry, "uninstall");
      } else if (host.mcpFormat === "json" || host.mcpFormat === "opencode") {
        if (fs.existsSync(mcpPath)) {
          try {
            const existing = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
            if (existing[host.mcpKey] && existing[host.mcpKey]["understand-codebase"]) {
              delete existing[host.mcpKey]["understand-codebase"];
              fs.writeFileSync(mcpPath, `${JSON.stringify(existing, null, 2)}\n`, "utf8");
            }
          } catch {
            // Ignore malformed external config
          }
        }
      }
    }

    const hookInfo = dryRun
      ? { hooksSupported: Boolean(host.hooksSupported), hooksConfigPath: null }
      : registerHooksForHost(hostId, host, baseDir, bundleDest, "uninstall");

    if (!dryRun) {
      if (remainingHosts.length === 0) {
        if (fs.existsSync(ucHome)) {
          removed.push(ucHome);
          fs.rmSync(ucHome, { recursive: true, force: true });
        }
      } else {
        writeInstalledState(statePath, state);
      }
    }

    return {
      hostId,
      hostName: host.name,
      action,
      dryRun,
      removed,
      invocationPrefix: host.invocationPrefix ?? "/",
      ...hookInfo,
    };
  }

  const actions = [];

  actions.push({ type: "ensure-bundle", src: sourceRoot, dest: bundleDest });
  if (!dryRun) {
    if (path.resolve(sourceRoot) !== path.resolve(bundleDest)) {
      if (fs.existsSync(bundleDest)) {
        fs.rmSync(bundleDest, { recursive: true, force: true });
      }
      copyDirRecursive(sourceRoot, bundleDest);
    }
  }

  for (const skill of skillDirs) {
    const src = path.join(skillsSrc, skill, "SKILL.md");
    const renderedSkillDir = path.join(renderedGroupDir, skill);
    const renderedSkillMd = path.join(renderedSkillDir, "SKILL.md");
    const destSkillDir = path.join(skillsDest, skill);
    if (!fs.existsSync(src)) continue;
    actions.push({ type: "install-skill", skill, src, dest: destSkillDir });
    if (!dryRun) {
      fs.mkdirSync(renderedSkillDir, { recursive: true });
      const raw = fs.readFileSync(src, "utf8");
      fs.writeFileSync(
        renderedSkillMd,
        rewriteSkillPaths(raw, bundleDest, host.invocationPrefix ?? "/"),
        "utf8"
      );
      fs.mkdirSync(skillsDest, { recursive: true });
      removePathSafe(destSkillDir);
      if (process.platform === "win32") {
        copyDirRecursive(renderedSkillDir, destSkillDir);
      } else {
        fs.symlinkSync(renderedSkillDir, destSkillDir, "dir");
      }
    }
  }

  let mcpManualEntry;
  if (mcpPath && (host.mcpFormat === "json" || host.mcpFormat === "opencode" || host.mcpFormat === "toml")) {
    actions.push({ type: "write-mcp-config", path: mcpPath, key: host.mcpKey });
    if (!dryRun) {
      if (host.mcpFormat === "toml") {
        const res = safeUpdateTomlMcp(mcpPath, mcpServerEntry, action);
        if (res.parseFailed) {
          const normalized = mcpServerEntry.replace(/\\/g, "/");
          mcpManualEntry = {
            path: mcpPath,
            format: "toml",
            entry: `[mcp_servers.understand-codebase]\ncommand = "node"\nargs = ["${normalized}"]`,
          };
          console.error(
            `[understand-codebase] Left existing ${mcpPath} untouched because it could not be parsed cleanly as TOML. Add manually:\n${mcpManualEntry.entry}`
          );
        }
      } else {
        const serverEntry =
          host.mcpFormat === "opencode"
            ? { type: "local", command: ["node", mcpServerEntry], enabled: true }
            : { command: "node", args: [mcpServerEntry] };
        const res = safeUpdateJsonFile(mcpPath, (existing) => {
          const bucket =
            existing[host.mcpKey] && typeof existing[host.mcpKey] === "object"
              ? existing[host.mcpKey]
              : {};
          bucket["understand-codebase"] = serverEntry;
          existing[host.mcpKey] = bucket;
          return existing;
        });
        if (res.parseFailed) {
          mcpManualEntry = {
            path: mcpPath,
            key: host.mcpKey,
            entry: { "understand-codebase": serverEntry },
          };
          console.error(
            `[understand-codebase] Left existing ${mcpPath} untouched because it could not be parsed as strict JSON. Add this under "${host.mcpKey}":\n${JSON.stringify(mcpManualEntry.entry, null, 2)}`
          );
        }
      }
    }
  }

  const hookInfo = dryRun
    ? { hooksSupported: Boolean(host.hooksSupported), hooksConfigPath: null }
    : registerHooksForHost(hostId, host, baseDir, bundleDest, action);

  if (!dryRun) {
    const state = readInstalledState(statePath);
    state.hosts[hostId] = {
      skillsDir: skillsRel,
      renderedGroup: renderGroup,
      mcpConfigFile: mcpRel,
      hooksConfigPath: hookInfo.hooksConfigPath ? path.relative(baseDir, hookInfo.hooksConfigPath) : null,
    };
    writeInstalledState(statePath, state);
  }

  return {
    hostId,
    hostName: host.name,
    action,
    targetDir: baseDir,
    bundleDest,
    dryRun,
    skillsInstalled: skillDirs,
    mcpConfigPath: mcpPath,
    mcpManualEntry,
    invocationPrefix: host.invocationPrefix ?? "/",
    marketplaceFallback: Boolean(host.marketplaceFallback),
    ...hookInfo,
    actions,
  };
}

export function runDoctor(options = {}) {
  const isProject = Boolean(options.project);
  const baseDir = isProject
    ? path.resolve(options.targetDir ?? process.cwd())
    : path.resolve(options.homeDir ?? os.homedir());
  const ucHome = path.join(baseDir, ".understand-codebase");
  const bundleDest = path.join(ucHome, "plugin", "bundle");
  const statePath = path.join(ucHome, "installed-hosts.json");
  const state = readInstalledState(statePath);
  const hosts = loadHostManifests();

  const nodeMajor = Number.parseInt(process.versions.node.split(".")[0] ?? "0", 10);
  const nodeOk = nodeMajor >= 22;
  const bundlePresent = fs.existsSync(path.join(bundleDest, "mcp", "index.js"));

  const sourceSkillsDir = fs.existsSync(bundleDest)
    ? path.join(bundleDest, "skills")
    : path.join(PLUGIN_ROOT, "skills");
  const expectedSkills = fs.existsSync(sourceSkillsDir)
    ? fs
        .readdirSync(sourceSkillsDir, { withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
    : [];

  const hostReports = [];
  let allOk = nodeOk;
  const installedIds = Object.keys(state.hosts);

  for (const [hostId, host] of Object.entries(hosts)) {
    const installed = Boolean(state.hosts[hostId]);
    if (!installed) {
      hostReports.push({ hostId, name: host.name, installed: false, ok: true });
      continue;
    }

    const skillsRel = isProject && host.projectSkillsDir ? host.projectSkillsDir : host.skillsDir;
    const skillsDest = path.join(baseDir, skillsRel);
    const missingSkills = expectedSkills.filter(
      (s) => !fs.existsSync(path.join(skillsDest, s, "SKILL.md"))
    );
    const skillsPresent = missingSkills.length === 0;

    let mcpPresent = true;
    const mcpRel = isProject ? host.projectMcpConfigFile : host.mcpConfigFile;
    if (mcpRel && host.mcpFormat !== "unverified") {
      const mcpPath = path.join(baseDir, mcpRel);
      if (!fs.existsSync(mcpPath)) {
        mcpPresent = false;
      } else if (host.mcpFormat === "toml") {
        mcpPresent = fs.readFileSync(mcpPath, "utf8").includes("[mcp_servers.understand-codebase]");
      } else {
        try {
          const parsed = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
          mcpPresent = Boolean(parsed?.[host.mcpKey]?.["understand-codebase"]);
        } catch {
          mcpPresent = false;
        }
      }
    }

    let hooksPresent = true;
    if (host.hooksSupported) {
      if (hostId === "antigravity") {
        const hp = path.join(baseDir, ".gemini", "config", "hooks.json");
        try {
          hooksPresent = Boolean(JSON.parse(fs.readFileSync(hp, "utf8"))?.["understand-codebase"]);
        } catch {
          hooksPresent = false;
        }
      } else if (hostId === "claude-code") {
        const sp = path.join(baseDir, ".claude", "settings.json");
        hooksPresent = fs.existsSync(sp) && fs.readFileSync(sp, "utf8").includes("hooks/session-start.mjs");
      }
    }

    const hostOk = bundlePresent && skillsPresent && mcpPresent && hooksPresent;
    if (!hostOk) allOk = false;
    hostReports.push({
      hostId,
      name: host.name,
      installed: true,
      bundlePresent,
      skillsPresent,
      missingSkills,
      mcpPresent,
      hooksPresent,
      ok: hostOk,
    });
  }

  if (installedIds.length === 0 && !bundlePresent) {
    allOk = false;
  }

  return {
    ok: allOk,
    nodeVersion: process.versions.node,
    nodeOk,
    bundlePresent,
    hosts: hostReports,
  };
}

function parseCliArgs(argv) {
  let target = "antigravity";
  let targetDir = process.cwd();
  let homeDir = os.homedir();
  let action = "install";
  let dryRun = false;
  let json = false;
  let project = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--target" && argv[i + 1]) {
      target = argv[++i];
    } else if (arg === "--dir" && argv[i + 1]) {
      targetDir = argv[++i];
    } else if (arg === "--home" && argv[i + 1]) {
      homeDir = argv[++i];
    } else if (arg === "--action" && argv[i + 1]) {
      action = argv[++i];
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--json") {
      json = true;
    } else if (arg === "--project") {
      project = true;
    }
  }
  return { target, targetDir, homeDir, action, dryRun, json, project };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const { target, targetDir, homeDir, action, dryRun, json, project } = parseCliArgs(
    process.argv.slice(2)
  );

  if (action === "doctor") {
    const report = runDoctor({ homeDir, targetDir, project });
    if (json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(
        `[understand-codebase] doctor: Node v${report.nodeVersion} (${report.nodeOk ? "ok" : "need >=22"}), bundle=${report.bundlePresent ? "ok" : "missing"}`
      );
      for (const h of report.hosts) {
        if (!h.installed) continue;
        console.log(
          `  - ${h.hostId}: skills=${h.skillsPresent ? "ok" : "missing"}, mcp=${h.mcpPresent ? "ok" : "missing"}, hooks=${h.hooksPresent ? "ok" : "missing"} -> ${h.ok ? "OK" : "BROKEN"}`
        );
      }
    }
    if (!report.ok) process.exit(1);
    process.exit(0);
  }

  let targets;
  if (target === "all") {
    targets = listSupportedHosts();
  } else if (target === "all-detected") {
    targets = detectInstalledHosts(homeDir);
    if (targets.length === 0) targets = ["antigravity"];
  } else {
    targets = target.split(",").map((s) => s.trim()).filter(Boolean);
  }

  const results = targets.map((h) =>
    installForHost(h, { targetDir, homeDir, action, dryRun, project })
  );
  if (json) {
    console.log(JSON.stringify(results, null, 2));
  } else {
    for (const r of results) {
      if (r.action === "uninstall") {
        console.log(
          `[understand-codebase] ${r.hostName}: removed ${r.removed?.length ?? 0} item(s).`
        );
      } else {
        const hooksLabel = r.hooksSupported ? r.hooksConfigPath : "not supported";
        const cmd = `${r.invocationPrefix}codebase`;
        console.log(
          `[understand-codebase] ${r.hostName} (${r.action}): ${r.skillsInstalled.length} skills -> ${r.bundleDest} | MCP: ${r.mcpConfigPath ?? "unverified (skipped)"} | Hooks: ${hooksLabel} | Run: ${cmd}`
        );
        if (r.marketplaceFallback) {
          console.log(
            `[understand-codebase] Note: Claude Code primary install is via marketplace (/plugin marketplace add himanshu-855/understand-codebase). Do not install both or commands will appear twice.`
          );
        }
      }
    }
  }
}
