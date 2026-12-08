# Understand Codebase: Release Verification Report

**Status:** Gates A and B re-run after fixes; awaiting approval to run Gates C–F  
**Verdict so far:** Gates A & B automated checks pass; manual clean-machine/restart/external-host checks remain **NOT RUN** until executed by the user.

---

## Gate A: The Repository (Re-run)

| ID | Result | Evidence |
| --- | --- | --- |
| **A1** | **PASS** | Fresh `git clone "d:\understand-codebase" "$env:TEMP\uc-gate-a1"`, `pnpm install` (465 pkgs, 7.2s), `pnpm build` (5 workspaces + `build-bundle.mjs`, exit 0), `pnpm test` (**32 passed (32) test files, 84 passed (84) tests, 0 skipped**, exit 0), `pnpm lint` (exit 0). |
| **A2** | **PASS** *(honest gaps noted)* | `PRD.md` Phases 1–8 audited: Phase 2/8 Swift & Dart WASM (`[ ]`, README states not supported yet), Phase 5 live hook (`[ ]`, kept unticked until D7/D8). All ticked boxes have test/runtime backing. |
| **A3** | **PASS** | `Select-String` for `openai\|anthropic\|generativelanguage\|API_KEY` across `plugin/`, `homepage/src/`, `scripts/` matched only `plugin/installers/manifests.json` (`"name": "OpenAI Codex CLI"`). |
| **A4** | **PASS** | `LICENSE` (MIT) and `THIRD_PARTY_NOTICES.md` (Understand Anything MIT copyright) present and unchanged. |
| **A5** | **PASS** | Case-sensitive search for `YOUR-GITHUB-USER\|TODO\|lorem` across `plugin/`, `homepage/src/`, `README.md`, `.claude-plugin/` returned 0 matches. |

---

## Gate B: Installation (Re-run)

| ID | Result | Evidence |
| --- | --- | --- |
| **B1** | **NOT RUN** *(clean GitHub install pending)* | `install.ps1` and `install.sh` created and tested locally with `-SourceDir`; **NOT RUN** on a clean Windows account/PC from GitHub until `main` is pushed. |
| **B2** | **NOT RUN** | Requires restarting Antigravity after install to confirm all 9 commands appear in the IDE. |
| **B3** | **PASS** | `plugin/installers/__tests__/self-contained.test.ts` installed into a temp home, verified 0 references to the dev folder in `SKILL.md` / `mcp_config.json`, and ran bundled `scan.mjs`, `batch.mjs`, `merge.mjs`, `validate.mjs`, `onboard.mjs` with `cwd` = temp trap-project copy. |
| **B4** | **PASS** | `README.md` Quick Start has 3 steps: (1) one install command (`irm ... \| iex` or `curl ... \| bash`), (2) restart IDE, (3) `/codebase`. |
| **B5** | **PASS** | Tested `install.ps1` without Node (`[understand-codebase] Node.js 22 or newer is required...`, exit 1, no stack trace) and without Git (`[understand-codebase] Git is required...`, exit 1, no stack trace). `merge.py` rewritten as `merge.mjs` — Python 3 and `pnpm` are no longer required. |
| **B6** | **PASS** | `self-contained.test.ts` ran installed `scan.mjs`, `batch.mjs`, `merge.mjs`, `validate.mjs`, and `onboard.mjs` on `trap-project` copied to `...\uc trap 日本語 ...\app project`. |
| **B7** | **PASS** | `install.ps1 -Action update` and `-Action uninstall` ran cleanly; after `uninstall`, both `.gemini\antigravity\understand-codebase` and `.gemini\antigravity\skills\codebase` returned `False`. |
| **B8** | **NOT RUN** *(labelled in README)* | `README.md` now labels `claude-code`, `cursor`, `copilot`, `codex`, `gemini`, `opencode`, `kiro`, `trae`, `cline`, `devin` as **untested** in their live runtimes. |
