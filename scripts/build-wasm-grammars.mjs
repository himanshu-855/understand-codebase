#!/usr/bin/env node
/**
 * Build Swift and Dart Tree-sitter WASM grammars from source into
 * plugin/packages/core/grammars/{tree-sitter-swift.wasm,tree-sitter-dart.wasm}.
 *
 * Requires either:
 *   1. `tree-sitter` CLI + Emscripten (`emcc`) on PATH, or
 *   2. Docker daemon running (uses `emscripten/emsdk` + `tree-sitter-cli`).
 */
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const GRAMMARS_OUT = path.join(REPO_ROOT, "plugin", "packages", "core", "grammars");

const GRAMMAR_REPOS = [
  {
    lang: "swift",
    wasmName: "tree-sitter-swift.wasm",
    repoUrl: "https://github.com/alex-pinkus/tree-sitter-swift.git",
  },
  {
    lang: "dart",
    wasmName: "tree-sitter-dart.wasm",
    repoUrl: "https://github.com/UserNobody14/tree-sitter-dart.git",
  },
];

function hasCommand(cmd) {
  const res = spawnSync(cmd, ["--version"], { stdio: "ignore" });
  return res.status === 0;
}

function isDockerDaemonRunning() {
  const res = spawnSync("docker", ["info"], { stdio: "ignore" });
  return res.status === 0;
}

function main() {
  const checkOnly = process.argv.includes("--check");
  fs.mkdirSync(GRAMMARS_OUT, { recursive: true });

  const useNative = hasCommand("tree-sitter") && hasCommand("emcc");
  const useDocker = !useNative && hasCommand("docker") && isDockerDaemonRunning();

  if (checkOnly) {
    console.log(
      JSON.stringify(
        {
          nativeToolchain: useNative,
          dockerToolchain: useDocker,
          outDir: GRAMMARS_OUT,
          built: GRAMMAR_REPOS.map((g) => ({
            lang: g.lang,
            exists: fs.existsSync(path.join(GRAMMARS_OUT, g.wasmName)),
          })),
        },
        null,
        2
      )
    );
    return;
  }

  if (!useNative && !useDocker) {
    console.error(
      "[build-wasm-grammars] Missing toolchain: install `tree-sitter` + `emcc` (Emscripten) or start Docker to compile Swift and Dart WASM grammars from source."
    );
    process.exit(1);
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-wasm-build-"));
  try {
    for (const item of GRAMMAR_REPOS) {
      const cloneDir = path.join(workDir, `tree-sitter-${item.lang}`);
      console.log(`[build-wasm-grammars] Cloning ${item.repoUrl}...`);
      execFileSync("git", ["clone", "--depth", "1", item.repoUrl, cloneDir], {
        stdio: "inherit",
      });

      const outWasm = path.join(GRAMMARS_OUT, item.wasmName);
      if (useNative) {
        execFileSync("tree-sitter", ["build", "--wasm", "-o", outWasm], {
          cwd: cloneDir,
          stdio: "inherit",
        });
      } else {
        execFileSync(
          "docker",
          [
            "run",
            "--rm",
            "-v",
            `${cloneDir}:/src`,
            "-w",
            "/src",
            "emscripten/emsdk:3.1.51",
            "bash",
            "-c",
            `npx --yes tree-sitter-cli build --wasm -o /src/${item.wasmName}`,
          ],
          { stdio: "inherit" }
        );
        fs.copyFileSync(path.join(cloneDir, item.wasmName), outWasm);
      }
      console.log(`[build-wasm-grammars] Built ${outWasm}`);
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main();
