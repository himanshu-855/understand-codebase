#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const PLUGIN_ROOT = path.resolve(import.meta.dirname, "..");
const MANIFESTS_PATH = path.join(import.meta.dirname, "manifests.json");

export function loadHostManifests() {
  return JSON.parse(fs.readFileSync(MANIFESTS_PATH, "utf8")).hosts;
}

export function listSupportedHosts() {
  return Object.keys(loadHostManifests());
}

export function installForHost(hostId, options = {}) {
  const hosts = loadHostManifests();
  const host = hosts[hostId];
  if (!host) {
    throw new Error(
      `Unknown host "${hostId}". Supported hosts: ${Object.keys(hosts).join(", ")}`
    );
  }

  const targetDir = path.resolve(options.targetDir ?? process.cwd());
  const dryRun = Boolean(options.dryRun);
  const skillsSrc = path.join(PLUGIN_ROOT, "skills");
  const skillsDest = path.join(targetDir, host.skillsDir);
  const mcpPath = path.join(targetDir, host.mcpConfigFile);
  const mcpServerEntry = path.join(PLUGIN_ROOT, "packages", "mcp", "dist", "index.js");

  const skillDirs = fs
    .readdirSync(skillsSrc, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  const actions = [];

  for (const skill of skillDirs) {
    const src = path.join(skillsSrc, skill, "SKILL.md");
    const dest = path.join(skillsDest, skill, "SKILL.md");
    if (!fs.existsSync(src)) continue;
    actions.push({ type: "copy-skill", skill, src, dest });
    if (!dryRun) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.copyFileSync(src, dest);
    }
  }

  actions.push({ type: "write-mcp-config", path: mcpPath, key: host.mcpKey });
  if (!dryRun) {
    let existing = {};
    if (fs.existsSync(mcpPath)) {
      try {
        existing = JSON.parse(fs.readFileSync(mcpPath, "utf8"));
      } catch {
        existing = {};
      }
    }
    const bucket =
      existing[host.mcpKey] && typeof existing[host.mcpKey] === "object"
        ? existing[host.mcpKey]
        : {};
    bucket["understand-codebase"] = {
      command: "node",
      args: [mcpServerEntry],
    };
    existing[host.mcpKey] = bucket;
    fs.mkdirSync(path.dirname(mcpPath), { recursive: true });
    fs.writeFileSync(mcpPath, `${JSON.stringify(existing, null, 2)}\n`, "utf8");
  }

  return {
    hostId,
    hostName: host.name,
    targetDir,
    dryRun,
    skillsInstalled: skillDirs,
    mcpConfigPath: mcpPath,
    actions,
  };
}

function parseCliArgs(argv) {
  let target = "claude-code";
  let targetDir = process.cwd();
  let dryRun = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--target" && argv[i + 1]) {
      target = argv[++i];
    } else if (arg === "--dir" && argv[i + 1]) {
      targetDir = argv[++i];
    } else if (arg === "--dry-run") {
      dryRun = true;
    }
  }
  return { target, targetDir, dryRun };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const { target, targetDir, dryRun } = parseCliArgs(process.argv.slice(2));
  const targets = target === "all" ? listSupportedHosts() : [target];
  const results = targets.map((h) => installForHost(h, { targetDir, dryRun }));
  console.log(JSON.stringify(results, null, 2));
}
