# Understand Codebase: Release Verification Report

**Status:** In Progress (Gates A and B completed; awaiting approval before Gates C–F)  
**Verdict so far:** **NOT READY** (Gate A1 test failures in fresh clone; Gate B gaps in standalone installer, PowerShell one-liner, update/uninstall, and prerequisite checks)

---

## Verification Plan

1. **Gate A (Repository):** Fresh clone -> `pnpm install`, `build`, `test`, `lint`; audit `PRD.md` boxes; scan for model clients/API keys; check `LICENSE` & `THIRD_PARTY_NOTICES.md`; scan for placeholders.
2. **Gate B (Installation):** Test `install.mjs` into an unrelated directory, test paths with spaces & non-English characters, check missing Node/Python/pnpm behavior, check README step count, check PowerShell one-liner and update/uninstall.
3. **Gate C (Trap Project):** Copy `verification/trap-project` to a path with spaces outside the repo, `git init` + commit, run `/codebase` + `node check.mjs "<copy>" --fixture`, verify `src/broken.ts` parse error, and run `check.mjs --compare`.
4. **Gate D (Every Command):** Run D1–D22 on the trap project and one real project (`../uc-demo` or similar), plus Playwright browser checks (`D11`) and `check.mjs --server` (`D10`).
5. **Gate E (Real Codebases):** Test across multiple real codebases (user project, Express, Flask, Gin, >500-file repo after asking), verify 10 random summaries against source, test mid-run recovery, and verify 3,000-node dashboard usability.
6. **Gate F (Parity):** Compare against Understand Anything's public README (`Have` / `Partial` / `Missing`) with evidence.

---

## What I Cannot Run Myself (User Action Required)

1. **Push to GitHub (`himanshu-855/understand-codebase`):** Blocked in this environment by `schannel: SEC_E_UNTRUSTED_ROOT (0x80090325)`. Run `git push -u origin main` from your terminal first so remote installs can be tested.
2. **B1 / B2 (Second Windows account / another computer + IDE restart):** Only you can run a clean-machine/second-account install and restart Antigravity to verify all 9 commands appear.
3. **B8 / D20 (External host tools & MCP clients):** Only you can test `/plugin marketplace add` in Claude Code and installation/MCP tools in Cursor, Copilot, Codex, Gemini CLI, OpenCode, Kiro, Trae, Cline, and Devin.
4. **D7 / D8 (Claude Code `hooks.json` firing on `git commit` and `SessionStart`):** Antigravity does not execute `.claude-plugin` / `hooks.json` hooks natively; verifying live hook execution requires Claude Code.
5. **D19 (Real Figma `.fig.json` / token, if testing a live Figma export):** Needs a real Figma export file or API token if you want beyond the fixture test.

---

## Gate A: The Repository

| ID | Result | Evidence |
| --- | --- | --- |
| **A1** | **FAIL** | Fresh `git clone "d:\understand-codebase" "$env:TEMP\uc-gate-a1"`, `pnpm install` (465 pkgs, 31.2s, exit 0), `pnpm build` (5/5 built, exit 0). **`pnpm test` FAILED (exit 1):** `29 passed | 2 failed (31 files)`, `81 passed | 1 failed (82 tests)`: (1) `plugin/installers/__tests__/install.test.ts` failed with `SyntaxError: Invalid or unexpected token` at `import ... from "../install.mjs"` (CRLF/shebang); (2) `plugin/skills/codebase/__tests__/scan.test.ts > extracts functions, classes, imports, contains, and calls for ts-sample deterministically` timed out at `5000ms` (`5435ms`). `pnpm lint` was not run after `pnpm test` exited 1. |
| **A2** | **FAIL** | Audited `PRD.md` Phases 1–8: 3 boxes remain `[ ]`: Phase 2 (`Swift and Dart deferred to Phase 8`), Phase 5 (`Post-commit auto-update hook and stale-graph check`), Phase 8 (`Build Swift and Dart Tree-sitter WASM grammars from source` — `node scripts/build-wasm-grammars.mjs --check` returned `nativeToolchain: false, dockerToolchain: false`). |
| **A3** | **PASS** | `Select-String` for `openai\|anthropic\|generativelanguage\|API_KEY` across `plugin/`, `homepage/src/`, `scripts/` (excluding `node_modules`, `dist`, `__tests__`) matched only `plugin/installers/manifests.json:22` (`"name": "OpenAI Codex CLI"`). No model client or API key exists. |
| **A4** | **PASS** | `LICENSE` (MIT) and `THIRD_PARTY_NOTICES.md` (containing `Copyright (c) 2026 Yuxiang Lin` and `Copyright (c) 2026 Infinite Universe, Inc.`) both exist. |
| **A5** | **PASS** | Case-sensitive search for `YOUR-GITHUB-USER\|TODO\|lorem` across `plugin/`, `homepage/src/`, `README.md`, `.claude-plugin/` returned 0 matches. |

---

## Gate B: Installation

| ID | Result | Evidence |
| --- | --- | --- |
| **B1** | **FAIL** | No Windows one-line PowerShell installer (`*.ps1` or `irm ... \| iex`) for Antigravity exists in `plugin/` (`Get-ChildItem -Recurse -Filter "*.ps1" plugin` returned 0 project files; only `node_modules` results). Clean-machine/second-account test is also **NOT RUN** (user required). |
| **B2** | **NOT RUN** | Requires restarting Antigravity / host IDE after installation and checking the 9 listed commands. |
| **B3** | **FAIL** | Ran `node plugin/installers/install.mjs --target claude-code --dir "$env:TEMP\uc-gate-b3"`. `Get-ChildItem -Recurse -Name` on `.claude\skills\codebase` showed only `SKILL.md`, and `.mcp.json` pointed back to `d:\understand-codebase\plugin\packages\mcp\dist\index.js`. Installed copy is not self-contained if the dev folder is renamed/removed. |
| **B4** | **FAIL** | `README.md` Option B requires 4 commands (`git clone`, `cd`, `pnpm install && pnpm build`, `node plugin/installers/install.mjs ...`) plus restart, exceeding "one install command, restart, `/codebase`". Option A (`/plugin marketplace add ...`) requires Claude Code. |
| **B5** | **FAIL** | Tested `PATH="C:\Program Files\nodejs"` -> `python --version` failed with PowerShell `CommandNotFoundException`. There is no wrapper/pre-check emitting a friendly "install Node 22 / Python 3 / pnpm" message without stack traces. (Note: `merge.py` can be replaced with Node.js to drop the Python 3 dependency completely.) |
| **B6** | **PASS** *(partial)* | `node plugin/skills/codebase/scan.mjs "$env:TEMP\uc test 日本語"` exited 0: `Analyzed 1 nodes and 0 edges for "uc test 日本語" -> C:\Users\himan\AppData\Local\Temp\uc test 日本語\.uc\knowledge-graph.json`. Full `/codebase` + `merge.py` on that path not yet run (covered in Gate C). |
| **B7** | **FAIL** | `plugin/installers/install.mjs` only supports `--target`, `--dir`, `--dry-run`; it has no `update` or `uninstall` subcommand or cleanup logic. |
| **B8** | **NOT RUN** | `README.md` claims 10 host tools (`claude-code`, `cursor`, `copilot`, `codex`, `gemini`, `opencode`, `kiro`, `trae`, `cline`, `devin`); none have been tested in their actual host runtimes. |
