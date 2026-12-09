#!/usr/bin/env node
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { computePluginSourceHash } from "./check-bundle.mjs";

const require = createRequire(import.meta.url);
const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const PLUGIN_DIR = path.join(REPO_ROOT, "plugin");
const BUNDLE_DIR = path.join(PLUGIN_DIR, "bundle");
const CORE_DIR = path.join(PLUGIN_DIR, "packages", "core");
const DASHBOARD_DIR = path.join(PLUGIN_DIR, "packages", "dashboard");

const vitePkgDir = path.dirname(require.resolve("vite/package.json", { paths: [DASHBOARD_DIR] }));
const esbuild = require(require.resolve("esbuild", { paths: [vitePkgDir, DASHBOARD_DIR, REPO_ROOT] }));

const ESM_BANNER = `import { createRequire as __ucCreateRequire } from "node:module";
import { fileURLToPath as __ucFileURLToPath } from "node:url";
import { dirname as __ucDirname } from "node:path";
const require = __ucCreateRequire(import.meta.url);
const __filename = __ucFileURLToPath(import.meta.url);
const __dirname = __ucDirname(__filename);
`;

const SKILL_ENTRYPOINTS = [
  "skills/codebase/scan.mjs",
  "skills/codebase/preflight.mjs",
  "skills/codebase/batch.mjs",
  "skills/codebase/check-batches.mjs",
  "skills/codebase/merge.mjs",
  "skills/codebase/validate.mjs",
  "skills/codebase/update-fingerprints.mjs",
  "skills/codebase-dashboard/server.mjs",
  "skills/codebase-chat/query.mjs",
  "skills/codebase-explain/explain.mjs",
  "skills/codebase-diff/diff.mjs",
  "skills/codebase-onboard/onboard.mjs",
  "skills/codebase-domain/merge-domain.mjs",
  "skills/codebase-knowledge/scan-knowledge.mjs",
  "skills/codebase-figma/scan-figma.mjs",
  "hooks/post-commit.mjs",
  "hooks/session-start.mjs",
];

async function bundleFile(entryAbs, outAbs) {
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  await esbuild.build({
    entryPoints: [entryAbs],
    outfile: outAbs,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    banner: { js: ESM_BANNER },
    logLevel: "silent",
  });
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

function copyWasmFiles() {
  const wasmOut = path.join(BUNDLE_DIR, "wasm");
  fs.mkdirSync(wasmOut, { recursive: true });

  // 1. web-tree-sitter core runtime WASM (web-tree-sitter.wasm / tree-sitter.wasm)
  const webTsDir = path.dirname(require.resolve("web-tree-sitter", { paths: [CORE_DIR] }));
  for (const name of ["web-tree-sitter.wasm", "tree-sitter.wasm"]) {
    const coreWasm = path.join(webTsDir, name);
    if (fs.existsSync(coreWasm)) {
      fs.copyFileSync(coreWasm, path.join(wasmOut, name));
    }
  }

  // 2. @vscode/tree-sitter-wasm grammars
  const vscodeWasmDir = path.join(
    path.dirname(require.resolve("@vscode/tree-sitter-wasm/package.json", { paths: [CORE_DIR] })),
    "wasm"
  );
  if (fs.existsSync(vscodeWasmDir)) {
    for (const file of fs.readdirSync(vscodeWasmDir)) {
      if (file.endsWith(".wasm")) {
        fs.copyFileSync(path.join(vscodeWasmDir, file), path.join(wasmOut, file));
      }
    }
  }

  // 3. Kotlin and Scala grammars
  const extraGrammars = [
    ["@tree-sitter-grammars/tree-sitter-kotlin/tree-sitter-kotlin.wasm", "tree-sitter-kotlin.wasm"],
    ["tree-sitter-scala/tree-sitter-scala.wasm", "tree-sitter-scala.wasm"],
  ];
  for (const [pkgSpec, outName] of extraGrammars) {
    try {
      const resolved = require.resolve(pkgSpec, { paths: [CORE_DIR] });
      if (fs.existsSync(resolved)) {
        fs.copyFileSync(resolved, path.join(wasmOut, outName));
      }
    } catch {
      // Optional grammar not present
    }
  }
}

async function main() {
  if (fs.existsSync(BUNDLE_DIR)) {
    fs.rmSync(BUNDLE_DIR, { recursive: true, force: true });
  }
  fs.mkdirSync(BUNDLE_DIR, { recursive: true });

  for (const rel of SKILL_ENTRYPOINTS) {
    await bundleFile(path.join(PLUGIN_DIR, rel), path.join(BUNDLE_DIR, rel));
  }

  await bundleFile(
    path.join(PLUGIN_DIR, "packages", "mcp", "src", "index.ts"),
    path.join(BUNDLE_DIR, "mcp", "index.js")
  );
  await bundleFile(
    path.join(PLUGIN_DIR, "packages", "viewer", "src", "index.ts"),
    path.join(BUNDLE_DIR, "viewer", "index.js")
  );

  // Copy SKILL.md, agents, hooks.json, plugin.json
  const skillsDir = path.join(PLUGIN_DIR, "skills");
  for (const d of fs.readdirSync(skillsDir, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const skillMd = path.join(skillsDir, d.name, "SKILL.md");
    if (fs.existsSync(skillMd)) {
      const dest = path.join(BUNDLE_DIR, "skills", d.name, "SKILL.md");
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      const rawSkill = fs.readFileSync(skillMd, "utf8");
      const claudeSkill = rawSkill.replace(
        /"?(?:<plugin-root>|plugin)\/(skills|agents)\/([^\s"`)]*)"?/g,
        '"${CLAUDE_PLUGIN_ROOT}/$1/$2"'
      );
      fs.writeFileSync(dest, claudeSkill, "utf8");
    }
  }
  copyDirRecursive(path.join(PLUGIN_DIR, "agents"), path.join(BUNDLE_DIR, "agents"));
  fs.copyFileSync(
    path.join(PLUGIN_DIR, "hooks", "hooks.json"),
    path.join(BUNDLE_DIR, "hooks", "hooks.json")
  );
  copyDirRecursive(
    path.join(PLUGIN_DIR, ".claude-plugin"),
    path.join(BUNDLE_DIR, ".claude-plugin")
  );

  // Copy built dashboard & WASM files
  copyDirRecursive(
    path.join(PLUGIN_DIR, "packages", "dashboard", "dist"),
    path.join(BUNDLE_DIR, "dashboard")
  );
  copyWasmFiles();

  // Write deterministic sourceHash manifest for check-bundle.mjs
  fs.writeFileSync(
    path.join(BUNDLE_DIR, "bundle-manifest.json"),
    `${JSON.stringify({ sourceHash: computePluginSourceHash() }, null, 2)}\n`,
    "utf8"
  );

  console.log(`Self-contained plugin bundle written to ${BUNDLE_DIR}`);
}

main().catch((err) => {
  console.error("[build-bundle] Failed:", err);
  process.exit(1);
});
