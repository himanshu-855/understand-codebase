import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PLUGIN_ROOT = path.resolve(import.meta.dirname, "..");
const BUNDLE_ROOT = path.join(PLUGIN_ROOT, "bundle");
const MANIFESTS_PATH = path.join(import.meta.dirname, "manifests.json");

export function loadHostManifests() {
  return JSON.parse(fs.readFileSync(MANIFESTS_PATH, "utf8")).hosts;
}

export function listSupportedHosts() {
  return Object.keys(loadHostManifests());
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

function rewriteSkillPaths(content, installedBundleDir) {
  const normalizedBundle = installedBundleDir.replace(/\\/g, "/");
  return content.replace(
    /"?(?:<plugin-root>|plugin)\/(skills|agents)\/([^\s"`)]*)"?/g,
    `"${normalizedBundle}/$1/$2"`
  );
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
    const marker = "understand-codebase/hooks/";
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
    `[understand-codebase] Note: ${host.name} does not have registered auto-update hook support; run /codebase manually to update.`
  );
  return { hooksSupported: false, hooksConfigPath: null };
}

export function installForHost(hostId, options = {}) {
  const hosts = loadHostManifests();
  const host = hosts[hostId];
  if (!host) {
    throw new Error(
      `Unknown host "${hostId}". Supported hosts: ${Object.keys(hosts).join(", ")}`
    );
  }

  const baseDir = host.global
    ? path.resolve(options.homeDir ?? os.homedir())
    : path.resolve(options.targetDir ?? process.cwd());
  const dryRun = Boolean(options.dryRun);
  const action = options.action ?? "install";

  const sourceRoot = fs.existsSync(BUNDLE_ROOT) ? BUNDLE_ROOT : PLUGIN_ROOT;
  const skillsSrc = path.join(sourceRoot, "skills");
  const skillsDest = path.join(baseDir, host.skillsDir);
  const bundleDest = path.join(baseDir, host.bundleDir);
  const mcpPath = path.join(baseDir, host.mcpConfigFile);
  const mcpServerEntry = path.join(bundleDest, "mcp", "index.js");

  const skillDirs = fs
    .readdirSync(skillsSrc, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  if (action === "uninstall") {
    const removed = [];
    for (const skill of skillDirs) {
      const destDir = path.join(skillsDest, skill);
      if (fs.existsSync(destDir)) {
        removed.push(destDir);
        if (!dryRun) fs.rmSync(destDir, { recursive: true, force: true });
      }
    }
    if (fs.existsSync(bundleDest)) {
      removed.push(bundleDest);
      if (!dryRun) fs.rmSync(bundleDest, { recursive: true, force: true });
    }
    if (fs.existsSync(mcpPath) && !dryRun) {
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
    const hookInfo = dryRun
      ? { hooksSupported: hostId === "antigravity" || hostId === "claude-code", hooksConfigPath: null }
      : registerHooksForHost(hostId, host, baseDir, bundleDest, "uninstall");
    return {
      hostId,
      hostName: host.name,
      action,
      dryRun,
      removed,
      ...hookInfo,
    };
  }

  const actions = [];

  // Copy self-contained runtime bundle (skills scripts, hooks, mcp, viewer, dashboard, wasm, agents)
  actions.push({ type: "copy-bundle", src: sourceRoot, dest: bundleDest });
  if (!dryRun) {
    if (fs.existsSync(bundleDest)) {
      fs.rmSync(bundleDest, { recursive: true, force: true });
    }
    copyDirRecursive(sourceRoot, bundleDest);
  }

  for (const skill of skillDirs) {
    const src = path.join(skillsSrc, skill, "SKILL.md");
    const dest = path.join(skillsDest, skill, "SKILL.md");
    if (!fs.existsSync(src)) continue;
    actions.push({ type: "copy-skill", skill, src, dest });
    if (!dryRun) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const raw = fs.readFileSync(src, "utf8");
      fs.writeFileSync(dest, rewriteSkillPaths(raw, bundleDest), "utf8");
    }
  }

  actions.push({ type: "write-mcp-config", path: mcpPath, key: host.mcpKey });
  let mcpManualEntry;
  if (!dryRun) {
    const serverEntry = {
      command: "node",
      args: [mcpServerEntry],
    };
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

  const hookInfo = dryRun
    ? { hooksSupported: hostId === "antigravity" || hostId === "claude-code", hooksConfigPath: null }
    : registerHooksForHost(hostId, host, baseDir, bundleDest, action);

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
    ...hookInfo,
    actions,
  };
}

function parseCliArgs(argv) {
  let target = "antigravity";
  let targetDir = process.cwd();
  let homeDir = os.homedir();
  let action = "install";
  let dryRun = false;
  let json = false;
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
    }
  }
  return { target, targetDir, homeDir, action, dryRun, json };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const { target, targetDir, homeDir, action, dryRun, json } = parseCliArgs(
    process.argv.slice(2)
  );
  const targets = target === "all" ? listSupportedHosts() : [target];
  const results = targets.map((h) =>
    installForHost(h, { targetDir, homeDir, action, dryRun })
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
        console.log(
          `[understand-codebase] ${r.hostName} (${r.action}): ${r.skillsInstalled.length} skills -> ${r.bundleDest} | MCP: ${r.mcpConfigPath} | Hooks: ${hooksLabel}`
        );
      }
    }
  }
}
