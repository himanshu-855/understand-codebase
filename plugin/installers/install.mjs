import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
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

function commandExistsOnPath(cmd, pathEnv = process.env.PATH ?? "") {
  if (!cmd || !pathEnv) return false;
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean)
      : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const candidate = path.join(dir, `${cmd}${ext}`);
      try {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
          return true;
        }
      } catch {
        // ignore inaccessible PATH entry
      }
    }
  }
  return false;
}

export function detectInstalledHosts(homeDir = os.homedir(), options = {}) {
  const resolvedHome = path.resolve(homeDir);
  const checkPath =
    options.checkPath !== undefined
      ? Boolean(options.checkPath)
      : process.env.UC_DISABLE_PATH_DETECT !== "1";
  const pathEnv = options.pathEnv ?? process.env.PATH ?? "";
  const hosts = loadHostManifests();
  const detected = [];
  for (const [hostId, host] of Object.entries(hosts)) {
    const dirs = Array.isArray(host.detectDirs) ? host.detectDirs : [];
    const dirFound = dirs.some((rel) => fs.existsSync(path.join(resolvedHome, rel)));
    const cmds = Array.isArray(host.detectCommands) ? host.detectCommands : [];
    const cmdFound = checkPath && cmds.some((c) => commandExistsOnPath(c, pathEnv));
    if (dirFound || cmdFound) {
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
  // Inject Codex invocation hint near the top of every installed SKILL.md
  if (!out.includes("In Codex, type $codebase")) {
    const fmMatch = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(out);
    const hint = "\n> In Codex, type $codebase.\n";
    if (fmMatch) {
      out = fmMatch[0] + hint + out.slice(fmMatch[0].length);
    } else {
      out = hint.trimStart() + out;
    }
  }
  return out;
}

function safeUpdateJsonFile(filePath, mutator, options = {}) {
  const isCreatedByUs = Boolean(options.isCreatedByUs);
  let existing = {};
  const existedBefore = fs.existsSync(filePath);
  if (existedBefore) {
    const rawCfg = fs.readFileSync(filePath, "utf8");
    try {
      const parsed = JSON.parse(rawCfg);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        existing = parsed;
      } else {
        return { parseFailed: true, createdNow: false };
      }
    } catch {
      return { parseFailed: true, createdNow: false };
    }
    if (!isCreatedByUs && !options.skipBackup && !fs.existsSync(`${filePath}.bak`)) {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    }
  }
  const updated = mutator(existing);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(updated, null, 2)}\n`, "utf8");
  return { parseFailed: false, createdNow: !existedBefore };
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

function safeUpdateTomlMcp(filePath, mcpServerEntry, action, options = {}) {
  const isCreatedByUs = Boolean(options.isCreatedByUs);
  let existing = "";
  const existedBefore = fs.existsSync(filePath);
  if (existedBefore) {
    existing = fs.readFileSync(filePath, "utf8");
    if (!isBasicValidToml(existing)) {
      return { parseFailed: true, createdNow: false };
    }
    if (!isCreatedByUs && action !== "uninstall" && !fs.existsSync(`${filePath}.bak`)) {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    }
  }

  const section = "mcp_servers.understand-codebase";
  const cleaned = stripTomlSection(existing, section);
  if (action === "uninstall") {
    if (existedBefore) {
      fs.writeFileSync(filePath, cleaned ? `${cleaned}\n` : "", "utf8");
    }
    return { parseFailed: false, createdNow: false };
  }

  const normalizedEntry = mcpServerEntry.replace(/\\/g, "/");
  const block = `[${section}]\ncommand = "node"\nargs = ["${normalizedEntry}"]\n`;
  const next = cleaned ? `${cleaned}\n\n${block}` : block;
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, next, "utf8");
  return { parseFailed: false, createdNow: !existedBefore };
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

function registerHooksForHost(hostId, host, baseDir, bundleDest, action, createdSet) {
  if (hostId === "antigravity") {
    const rel = ".gemini/config/hooks.json";
    const hooksPath = path.join(baseDir, rel);
    if (action === "uninstall") {
      if (createdSet.has(rel)) {
        removePathSafe(hooksPath);
        removePathSafe(`${hooksPath}.bak`);
      } else if (fs.existsSync(hooksPath)) {
        safeUpdateJsonFile(
          hooksPath,
          (existing) => {
            delete existing["understand-codebase"];
            return existing;
          },
          { skipBackup: true }
        );
      }
      return { hooksSupported: true, hooksConfigPath: hooksPath, createdHookRel: null };
    }
    const entry = buildAntigravityHooksEntry(bundleDest);
    const res = safeUpdateJsonFile(
      hooksPath,
      (existing) => {
        existing["understand-codebase"] = entry;
        return existing;
      },
      { isCreatedByUs: createdSet.has(rel) }
    );
    if (res.parseFailed) {
      console.error(
        `[understand-codebase] Left existing ${hooksPath} untouched because it could not be parsed as strict JSON. Add "understand-codebase" manually:\n${JSON.stringify({ "understand-codebase": entry }, null, 2)}`
      );
    }
    return {
      hooksSupported: true,
      hooksConfigPath: hooksPath,
      createdHookRel: res.createdNow ? rel : null,
    };
  }

  if (hostId === "claude-code") {
    const rel = ".claude/settings.json";
    const settingsPath = path.join(baseDir, rel);
    const sessionStart = path.join(bundleDest, "hooks", "session-start.mjs").replace(/\\/g, "/");
    const postCommit = path.join(bundleDest, "hooks", "post-commit.mjs").replace(/\\/g, "/");
    const marker = "hooks/";
    if (action === "uninstall") {
      if (createdSet.has(rel)) {
        removePathSafe(settingsPath);
        removePathSafe(`${settingsPath}.bak`);
      } else if (fs.existsSync(settingsPath)) {
        safeUpdateJsonFile(
          settingsPath,
          (existing) => {
            if (existing.hooks && typeof existing.hooks === "object") {
              const ss = filterClaudeHookGroups(existing.hooks.SessionStart, marker);
              const pt = filterClaudeHookGroups(existing.hooks.PostToolUse, marker);
              if (ss.length > 0) existing.hooks.SessionStart = ss;
              else delete existing.hooks.SessionStart;
              if (pt.length > 0) existing.hooks.PostToolUse = pt;
              else delete existing.hooks.PostToolUse;
              if (Object.keys(existing.hooks).length === 0) {
                delete existing.hooks;
              }
            }
            return existing;
          },
          { skipBackup: true }
        );
      }
      return { hooksSupported: true, hooksConfigPath: settingsPath, createdHookRel: null };
    }
    const res = safeUpdateJsonFile(
      settingsPath,
      (existing) => {
        const hooks = existing.hooks && typeof existing.hooks === "object" ? existing.hooks : {};
        const ss = filterClaudeHookGroups(hooks.SessionStart, marker);
        const pt = filterClaudeHookGroups(hooks.PostToolUse, marker);
        ss.push({ hooks: [{ type: "command", command: `node "${sessionStart}"` }] });
        pt.push({ matcher: "Bash", hooks: [{ type: "command", command: `node "${postCommit}"` }] });
        hooks.SessionStart = ss;
        hooks.PostToolUse = pt;
        existing.hooks = hooks;
        return existing;
      },
      { isCreatedByUs: createdSet.has(rel) }
    );
    if (res.parseFailed) {
      console.error(
        `[understand-codebase] Left existing ${settingsPath} untouched because it could not be parsed as strict JSON.`
      );
    }
    return {
      hooksSupported: true,
      hooksConfigPath: settingsPath,
      createdHookRel: res.createdNow ? rel : null,
    };
  }

  console.error(
    `[understand-codebase] Note: ${host.name} does not have registered auto-update hook support; run ${host.invocationPrefix ?? "/"}codebase manually to update.`
  );
  return { hooksSupported: false, hooksConfigPath: null, createdHookRel: null };
}

function getStateDir(baseDir) {
  return path.join(baseDir, ".understand-codebase-state");
}

function getStatePath(baseDir) {
  return path.join(getStateDir(baseDir), "installed-hosts.json");
}

function readInstalledState(baseDir) {
  const statePath = getStatePath(baseDir);
  const legacyPath = path.join(baseDir, ".understand-codebase", "installed-hosts.json");
  let state = { hosts: {} };
  if (fs.existsSync(statePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
      if (parsed && typeof parsed.hosts === "object") {
        state = parsed;
      }
    } catch {
      state = { hosts: {} };
    }
  }
  if (fs.existsSync(legacyPath)) {
    try {
      const legacy = JSON.parse(fs.readFileSync(legacyPath, "utf8"));
      if (legacy && typeof legacy.hosts === "object") {
        state.hosts = { ...legacy.hosts, ...state.hosts };
        writeInstalledState(statePath, state);
      }
      fs.rmSync(legacyPath, { force: true });
    } catch {
      // ignore malformed legacy state
    }
  }
  return state;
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
  const ucStateDir = getStateDir(baseDir);
  const bundleDest = path.join(ucHome, "plugin", "bundle");
  const statePath = getStatePath(baseDir);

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
  const renderedGroupDir = path.join(ucStateDir, ".rendered", renderGroup);

  const prevState = readInstalledState(baseDir);
  const prevCreated = new Set(prevState.hosts[hostId]?.createdFiles ?? []);

  if (action === "uninstall") {
    const removed = [];
    delete prevState.hosts[hostId];
    const remainingHosts = Object.values(prevState.hosts);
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
      const mcpStillUsed = remainingHosts.some((h) => h.mcpConfigFile === mcpRel);
      if (prevCreated.has(mcpRel) && !mcpStillUsed) {
        removePathSafe(mcpPath);
        removePathSafe(`${mcpPath}.bak`);
        removed.push(mcpPath);
      } else if (host.mcpFormat === "toml") {
        safeUpdateTomlMcp(mcpPath, mcpServerEntry, "uninstall", { isCreatedByUs: false });
      } else if (host.mcpFormat === "json" || host.mcpFormat === "opencode") {
        if (fs.existsSync(mcpPath)) {
          safeUpdateJsonFile(
            mcpPath,
            (existing) => {
              if (existing[host.mcpKey] && existing[host.mcpKey]["understand-codebase"]) {
                delete existing[host.mcpKey]["understand-codebase"];
              }
              return existing;
            },
            { skipBackup: true }
          );
        }
      }
    }

    const hookInfo = dryRun
      ? { hooksSupported: Boolean(host.hooksSupported), hooksConfigPath: null }
      : registerHooksForHost(hostId, host, baseDir, bundleDest, "uninstall", prevCreated);

    if (!dryRun) {
      if (remainingHosts.length === 0) {
        if (fs.existsSync(ucHome)) {
          removed.push(ucHome);
          fs.rmSync(ucHome, { recursive: true, force: true });
        }
        if (fs.existsSync(ucStateDir)) {
          removed.push(ucStateDir);
          fs.rmSync(ucStateDir, { recursive: true, force: true });
        }
      } else {
        writeInstalledState(statePath, prevState);
      }
    }

    return {
      hostId,
      hostName: host.name,
      action,
      dryRun,
      removed,
      invocationPrefix: host.invocationPrefix ?? "/",
      hooksSupported: hookInfo.hooksSupported,
      hooksConfigPath: hookInfo.hooksConfigPath,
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
        const res = safeUpdateTomlMcp(mcpPath, mcpServerEntry, action, {
          isCreatedByUs: prevCreated.has(mcpRel),
        });
        if (res.createdNow) prevCreated.add(mcpRel);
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
        const res = safeUpdateJsonFile(
          mcpPath,
          (existing) => {
            const bucket =
              existing[host.mcpKey] && typeof existing[host.mcpKey] === "object"
                ? existing[host.mcpKey]
                : {};
            bucket["understand-codebase"] = serverEntry;
            existing[host.mcpKey] = bucket;
            return existing;
          },
          { isCreatedByUs: prevCreated.has(mcpRel) }
        );
        if (res.createdNow) prevCreated.add(mcpRel);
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
    ? { hooksSupported: Boolean(host.hooksSupported), hooksConfigPath: null, createdHookRel: null }
    : registerHooksForHost(hostId, host, baseDir, bundleDest, action, prevCreated);
  if (hookInfo.createdHookRel) prevCreated.add(hookInfo.createdHookRel);

  if (!dryRun) {
    prevState.hosts[hostId] = {
      skillsDir: skillsRel,
      renderedGroup: renderGroup,
      mcpConfigFile: mcpRel,
      hooksConfigPath: hookInfo.hooksConfigPath ? path.relative(baseDir, hookInfo.hooksConfigPath) : null,
      createdFiles: Array.from(prevCreated),
    };
    writeInstalledState(statePath, prevState);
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
    hooksSupported: hookInfo.hooksSupported,
    hooksConfigPath: hookInfo.hooksConfigPath,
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
  const state = readInstalledState(baseDir);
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

export function formatNextSteps(entries = []) {
  const hosts = loadHostManifests();
  const lines = [
    "Done. Next steps",
    "Run these inside the project you want to understand.",
  ];

  for (const entry of entries) {
    const hostId = entry.hostId;
    const host = hosts[hostId];
    if (!host) continue;
    const prefix = host.invocationPrefix ?? "/";
    lines.push("", host.name);

    if (hostId === "claude-code") {
      lines.push(
        "  1. In Claude Code, run:  /plugin marketplace add himanshu-855/understand-codebase",
        "                           /plugin install understand-codebase@understand-codebase",
        `  2. Restart it. Start it with:  ${host.startCommand ?? "claude"}`,
        `  3. In your project, type:  ${prefix}codebase   then:  ${prefix}codebase-dashboard`,
        "  (Commands are installed by the plugin, not by this script.)"
      );
    } else if (host.kind === "cli" && host.startCommand) {
      lines.push(
        `  1. Start it with:  ${host.startCommand}`,
        `  2. In your project, type:  ${prefix}codebase   then:  ${prefix}codebase-dashboard`
      );
    } else {
      lines.push(
        `  1. Restart ${host.name}, then open your project`,
        `  2. In your project, type:  ${prefix}codebase   then:  ${prefix}codebase-dashboard`
      );
    }

    if (entry.mcpSkipped || host.mcpFormat === "unverified") {
      lines.push(
        `  Note: MCP config for ${host.name} is unverified; add "${host.mcpKey ?? "mcpServers"}" manually if needed.`
      );
    } else if (!host.hooksSupported) {
      lines.push(
        `  Note: Auto-update hooks are unavailable in ${host.name}; run ${prefix}codebase manually to update.`
      );
    }
  }

  return lines.join("\n");
}

function createLineReader() {
  if (process.env.UC_FORCE_NO_TTY === "1") {
    return null;
  }
  let inputStream = null;
  let fdToClose = null;
  if (process.stdin.isTTY || process.env.UC_ALLOW_REDIRECTED_INPUT === "1") {
    inputStream = process.stdin;
  } else if (process.platform !== "win32") {
    try {
      fdToClose = fs.openSync("/dev/tty", "r");
      inputStream = fs.createReadStream(null, { fd: fdToClose, autoClose: true });
    } catch {
      return null;
    }
  } else {
    return null;
  }

  const rl = readline.createInterface({
    input: inputStream,
    output: process.stdout,
    terminal: Boolean(inputStream.isTTY),
  });
  const queue = [];
  let closed = false;
  const waiters = [];

  rl.on("line", (line) => {
    if (waiters.length > 0) {
      const resolve = waiters.shift();
      resolve(line);
    } else {
      queue.push(line);
    }
  });
  rl.on("close", () => {
    closed = true;
    while (waiters.length > 0) {
      const resolve = waiters.shift();
      resolve(null);
    }
  });

  return {
    ask(question) {
      process.stdout.write(question);
      if (queue.length > 0) {
        return Promise.resolve(queue.shift());
      }
      if (closed) {
        return Promise.resolve(null);
      }
      return new Promise((resolve) => waiters.push(resolve));
    },
    close() {
      rl.close();
      if (fdToClose !== null) {
        try {
          fs.closeSync(fdToClose);
        } catch {
          // ignore
        }
      }
    },
  };
}

export function runCheckboxSelector(items, options = {}) {
  const input = options.input ?? process.stdin;
  const output = options.output ?? process.stdout;
  const title = options.title ?? "Understand Codebase: choose where to install";

  return new Promise((resolve) => {
    const ticked = new Set();
    let cursor = 0;
    let scrollOffset = 0;
    let lastLineCount = 0;
    let cursorHidden = false;

    const showCursor = () => {
      if (cursorHidden) {
        output.write("\x1B[?25h");
        cursorHidden = false;
      }
    };

    const onProcessExit = () => {
      showCursor();
    };
    process.once("exit", onProcessExit);

    const clearRendered = () => {
      if (lastLineCount > 0) {
        output.write(`\x1B[${lastLineCount}A\r\x1B[0J`);
        lastLineCount = 0;
      }
    };

    const render = () => {
      const rows = typeof output.rows === "number" && output.rows > 0 ? output.rows : 24;
      const maxVisible = Math.max(3, rows - 6);
      if (cursor < scrollOffset) scrollOffset = cursor;
      if (cursor >= scrollOffset + maxVisible) {
        scrollOffset = cursor - maxVisible + 1;
      }
      const end = Math.min(items.length, scrollOffset + maxVisible);

      const lines = [title, ""];
      if (scrollOffset > 0) {
        lines.push(`  ... ${scrollOffset} more above`);
      }
      for (let idx = scrollOffset; idx < end; idx++) {
        const item = items[idx];
        const pointer = idx === cursor ? ">" : " ";
        const mark = ticked.has(item.id) ? "[x]" : "[ ]";
        const foundTag = item.found ? " (found)" : "";
        lines.push(`${pointer} ${mark} ${idx + 1}. ${item.name}${foundTag}`);
      }
      if (end < items.length) {
        lines.push(`  ... ${items.length - end} more below`);
      }
      lines.push("", "Up/Down move, Space select, Enter confirm (A toggle found, Q quit)");

      const frame = `${lines.join("\n")}\n`;
      if (lastLineCount > 0) {
        output.write(`\x1B[${lastLineCount}A\r\x1B[0J${frame}`);
      } else {
        output.write(frame);
      }
      lastLineCount = lines.length;
    };

    readline.emitKeypressEvents(input);
    const prevRaw = Boolean(input.isRaw);
    if (typeof input.setRawMode === "function") {
      input.setRawMode(true);
    }
    if (typeof input.resume === "function") {
      input.resume();
    }

    const cleanup = () => {
      process.removeListener("exit", onProcessExit);
      input.removeListener("keypress", onKeypress);
      if (typeof input.setRawMode === "function") {
        input.setRawMode(prevRaw);
      }
      if (typeof input.pause === "function") {
        input.pause();
      }
      showCursor();
    };

    const onKeypress = (_str, key = {}) => {
      if (key.ctrl && key.name === "c") {
        clearRendered();
        cleanup();
        if (typeof options.onInterrupt === "function") {
          options.onInterrupt(130);
          resolve(null);
          return;
        }
        process.exit(130);
      }
      if (key.name === "up" || key.name === "k") {
        cursor = (cursor - 1 + items.length) % items.length;
        render();
      } else if (key.name === "down" || key.name === "j") {
        cursor = (cursor + 1) % items.length;
        render();
      } else if (key.name === "space") {
        const cur = items[cursor];
        if (cur) {
          if (ticked.has(cur.id)) ticked.delete(cur.id);
          else ticked.add(cur.id);
        }
        render();
      } else if (key.name === "a") {
        const foundItems = items.filter((i) => i.found);
        const pool = foundItems.length > 0 ? foundItems : items;
        const allTicked = pool.every((i) => ticked.has(i.id));
        if (allTicked) {
          for (const i of pool) ticked.delete(i.id);
        } else {
          for (const i of pool) ticked.add(i.id);
        }
        render();
      } else if (key.name === "q" || key.name === "escape") {
        clearRendered();
        cleanup();
        resolve(null);
      } else if (key.name === "return" || key.name === "enter") {
        clearRendered();
        const pickedItems = items.filter((i) => ticked.has(i.id));
        const summary =
          pickedItems.length > 0 ? pickedItems.map((i) => i.name).join(", ") : "(none)";
        output.write(`Selected: ${summary}\n`);
        cleanup();
        resolve(pickedItems.map((i) => i.id));
      }
    };

    input.on("keypress", onKeypress);
    output.write("\x1B[?25l");
    cursorHidden = true;
    render();
  });
}

async function promptHostSelection(action, baseDir, options = {}) {
  const hosts = loadHostManifests();
  const state = readInstalledState(baseDir);
  const detectedSet = new Set(options.isProject ? [] : detectInstalledHosts(baseDir));

  let candidateIds;
  if (action === "update" || action === "uninstall") {
    candidateIds = Object.keys(state.hosts).filter((id) => Boolean(hosts[id]));
    if (candidateIds.length === 0) {
      console.log(`[understand-codebase] No installed hosts found to ${action}.`);
      return [];
    }
  } else {
    const allIds = Object.keys(hosts);
    const foundFirst = allIds.filter((id) => detectedSet.has(id));
    const rest = allIds.filter((id) => !detectedSet.has(id));
    candidateIds = [...foundFirst, ...rest];
  }

  const verb = action === "uninstall" ? "uninstall" : action === "update" ? "update" : "install";
  const canUseRawCheckbox =
    process.env.UC_FORCE_NO_TTY !== "1" &&
    process.env.UC_ALLOW_REDIRECTED_INPUT !== "1" &&
    process.env.TERM !== "dumb" &&
    Boolean(process.stdin.isTTY) &&
    Boolean(process.stdout.isTTY) &&
    typeof process.stdin.setRawMode === "function";

  let chosenIds = null;
  if (canUseRawCheckbox) {
    const items = candidateIds.map((id) => ({
      id,
      name: hosts[id].name,
      found: action === "install" && detectedSet.has(id),
    }));
    const picked = await runCheckboxSelector(items, {
      title: `Understand Codebase: choose where to ${verb}`,
    });
    if (!picked || picked.length === 0) {
      console.log("Cancelled.");
      process.exit(0);
    }
    chosenIds = picked;
  }

  const reader = createLineReader();
  if (!reader) {
    console.error("No terminal found. Run again with --target codex,claude-code");
    process.exit(1);
  }

  try {
    if (!chosenIds) {
      console.log(`\nUnderstand Codebase: choose where to ${verb}\n`);
      candidateIds.forEach((id, idx) => {
        const label = hosts[id].name.padEnd(24, " ");
        const foundTag = action === "install" && detectedSet.has(id) ? "(found)" : "";
        console.log(`  [ ] ${idx + 1}. ${label} ${foundTag}`.trimEnd());
      });
      const allLabel = action === "install" ? "a. All detected" : "a. All installed";
      console.log(`  ${allLabel}     n. None     q. Quit\n`);

      for (let attempt = 0; attempt < 3; attempt++) {
        console.log("Type numbers separated by commas (for example 1,3), or a / q:");
        const answer = await reader.ask("> ");
        if (answer === null) {
          console.error("No terminal found. Run again with --target codex,claude-code");
          process.exit(1);
        }
        const trimmed = answer.trim().toLowerCase();
        if (trimmed === "q" || trimmed === "n") {
          console.log("Cancelled.");
          process.exit(0);
        }
        if (trimmed === "a") {
          const allPool =
            action === "install"
              ? candidateIds.filter((id) => detectedSet.has(id))
              : candidateIds;
          if (allPool.length === 0) {
            console.log("No detected tools found. Choose numbers from the list, or q to quit.");
            continue;
          }
          chosenIds = allPool;
          break;
        }
        if (!trimmed) {
          console.log("Empty input. Enter numbers separated by commas, or a / n / q.");
          continue;
        }
        const parts = trimmed.split(",").map((p) => p.trim()).filter(Boolean);
        const invalid = parts.some((p) => !/^\d+$/.test(p));
        if (invalid || parts.length === 0) {
          console.log(`Invalid input "${answer.trim()}". Enter numbers 1-${candidateIds.length}, or a / n / q.`);
          continue;
        }
        const nums = parts.map((p) => Number.parseInt(p, 10));
        const outOfRange = nums.find((n) => n < 1 || n > candidateIds.length);
        if (outOfRange !== undefined) {
          console.log(`Number ${outOfRange} is out of range (1-${candidateIds.length}).`);
          continue;
        }
        chosenIds = [...new Set(nums.map((n) => candidateIds[n - 1]))];
        break;
      }

      if (!chosenIds) {
        console.error("Too many invalid attempts.");
        process.exit(1);
      }
    }

    const chosenNames = chosenIds.map((id) => hosts[id].name).join(" and ");
    const actionCap = verb.charAt(0).toUpperCase() + verb.slice(1);
    const confirm = await reader.ask(`${actionCap} for ${chosenNames}? [Y/n] `);
    if (confirm !== null && confirm.trim().toLowerCase() === "n") {
      console.log("Cancelled.");
      process.exit(0);
    }
    return chosenIds;
  } finally {
    reader.close();
  }
}

function parseCliArgs(argv) {
  let target = "";
  let targetDir = process.cwd();
  let homeDir = os.homedir();
  let action = "install";
  let dryRun = false;
  let json = false;
  let project = false;
  let yes = false;
  let interactive = false;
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
    } else if (arg === "--yes" || arg === "-y") {
      yes = true;
    } else if (arg === "--interactive") {
      interactive = true;
    }
  }
  return { target, targetDir, homeDir, action, dryRun, json, project, yes, interactive };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const { target, targetDir, homeDir, action, dryRun, json, project, yes, interactive } =
    parseCliArgs(process.argv.slice(2));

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

  const baseDir = project ? path.resolve(targetDir) : path.resolve(homeDir);
  let targets;
  let claudeMarketplaceOnly = false;
  const effectiveTarget = target || (yes ? "all-detected" : interactive ? "" : "all-detected");

  if (!effectiveTarget) {
    const picked = await promptHostSelection(action, baseDir, { isProject: project });
    if (action === "install" && picked.includes("claude-code")) {
      claudeMarketplaceOnly = true;
      targets = picked.filter((id) => id !== "claude-code");
    } else {
      targets = picked;
    }
  } else if (effectiveTarget === "all") {
    targets = listSupportedHosts();
  } else if (effectiveTarget === "all-detected") {
    const detected = detectInstalledHosts(homeDir);
    if (detected.includes("claude-code")) {
      claudeMarketplaceOnly = true;
      console.log(
        "[understand-codebase] Detected Claude Code: install via marketplace instead of ~/.claude/skills fallback:\n  /plugin marketplace add himanshu-855/understand-codebase\n  /plugin install understand-codebase@understand-codebase"
      );
    }
    targets = detected.filter((id) => id !== "claude-code");
    if (targets.length === 0 && !detected.includes("claude-code")) {
      targets = ["antigravity"];
    }
  } else {
    targets = effectiveTarget.split(",").map((s) => s.trim()).filter(Boolean);
  }

  const results = targets.map((h) =>
    installForHost(h, { targetDir, homeDir, action, dryRun, project })
  );
  if (json) {
    console.log(JSON.stringify(results, null, 2));
  } else if (action === "uninstall") {
    for (const r of results) {
      console.log(
        `[understand-codebase] ${r.hostName}: removed ${r.removed?.length ?? 0} item(s).`
      );
    }
  } else {
    const hosts = loadHostManifests();
    const nextEntries = results.map((r) => ({
      hostId: r.hostId,
      mcpSkipped: hosts[r.hostId]?.mcpFormat === "unverified",
      hooksSupported: r.hooksSupported,
    }));
    if (claudeMarketplaceOnly) {
      nextEntries.unshift({
        hostId: "claude-code",
        mcpSkipped: false,
        hooksSupported: true,
      });
    }
    if (nextEntries.length > 0) {
      console.log("");
      console.log(formatNextSteps(nextEntries));
    }
  }
}
