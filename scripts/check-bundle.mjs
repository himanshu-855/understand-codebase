import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const PLUGIN_DIR = path.join(REPO_ROOT, "plugin");
const BUNDLE_DIR = path.join(PLUGIN_DIR, "bundle");
const MANIFEST_PATH = path.join(BUNDLE_DIR, "bundle-manifest.json");

const SOURCE_ROOTS = [
  "packages/core/src",
  "packages/dashboard/src",
  "packages/mcp/src",
  "packages/viewer/src",
  "skills",
  "hooks",
  "agents",
  ".claude-plugin",
];

function collectFiles(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "__tests__") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectFiles(full, out);
    } else {
      out.push(full);
    }
  }
}

export function computePluginSourceHash() {
  const files = [];
  for (const rel of SOURCE_ROOTS) {
    collectFiles(path.join(PLUGIN_DIR, rel), files);
  }
  files.sort();
  const hash = crypto.createHash("sha256");
  for (const f of files) {
    hash.update(path.relative(PLUGIN_DIR, f).replace(/\\/g, "/"));
    hash.update("\0");
    // Normalize CRLF -> LF so hash matches across OS line-ending configs
    hash.update(fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n"));
    hash.update("\0");
  }
  return hash.digest("hex");
}

export function checkBundleFreshness() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    return {
      fresh: false,
      reason: `Missing ${MANIFEST_PATH}. Run \`pnpm build\` to regenerate plugin/bundle.`,
    };
  }
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const currentHash = computePluginSourceHash();
  if (manifest.sourceHash !== currentHash) {
    return {
      fresh: false,
      reason: `plugin/bundle is out of date (manifest=${manifest.sourceHash}, current=${currentHash}). Run \`pnpm build\` to update it.`,
    };
  }
  return { fresh: true, sourceHash: currentHash };
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isMain) {
  const res = checkBundleFreshness();
  if (!res.fresh) {
    console.error(`[check-bundle] FAIL: ${res.reason}`);
    process.exit(1);
  }
  console.log(`[check-bundle] OK (sourceHash=${res.sourceHash})`);
}
