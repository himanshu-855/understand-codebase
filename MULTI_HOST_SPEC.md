# Multi-host support specification

Goal: one command installs Understand Codebase for any supported AI coding tool, globally, so `/codebase` and the other eight commands work in every project. Today only Antigravity is tested. The other hosts install into the *current project folder* (for example `.claude/skills` under wherever the user ran the installer), which is wrong for a global tool.

Rules: no host-specific features in the skills; the host's own model does the AI steps; no API keys. Do not claim a host works until it has been tested in that host. Label it "untested" otherwise.

## 1. Host table (starting point, verify each against the host's own documentation)

These locations come from the public installer of the reference project (Understand Anything) and must be checked against each host's current docs before use. Record the doc URL you used for each row in `docs/HOSTS.md`.

| Host id | Skills folder (global) | Layout | Invocation |
| --- | --- | --- | --- |
| antigravity | `~/.gemini/antigravity/skills` | one folder per skill | `/codebase` |
| claude-code | plugin marketplace, or `~/.claude/skills` | per skill | `/codebase` |
| codex | `~/.agents/skills` | per skill | `$codebase` (Codex uses `$`) |
| gemini (Gemini CLI) | `~/.agents/skills` | per skill | `/codebase` |
| opencode | `~/.agents/skills` | per skill | `/codebase` |
| devin | `~/.agents/skills` | per skill | `/codebase` |
| pi | `~/.agents/skills` | per skill | `/codebase` |
| vscode (GitHub Copilot) | `~/.copilot/skills` | per skill | `/codebase` |
| cursor | check docs (global skills or project) | per skill | `/codebase` |
| kiro | `~/.kiro/skills` | per skill | `/codebase` |
| trae | `~/.trae/skills` | per skill | `/codebase` |
| cline | `~/.cline/skills` | per skill | `/codebase` |
| vibe | `~/.vibe/skills` | per skill | `/codebase` |
| openclaw, hermes, kimi, nanobot | check docs | check docs | check docs |

Hosts that share `~/.agents/skills` must install there once; uninstalling one host must not remove files another still needs (reference counting or a shared install with a marker file).

## 2. Requirements

1. **Global by default.** `--target <host>` installs for the user, not into the current folder. A separate `--project` flag may install into the current project.
2. **One bundle, many hosts.** Keep a single copy of the bundle (for example `~/.understand-codebase/`) and point every host's skills at it, instead of one 40 MB copy per host. Skill files keep quoted absolute paths.
3. **Auto-detect.** `install.sh` / `install.ps1` with no target detect which hosts are installed (their config folders exist) and offer them: "Found Antigravity, Claude Code. Install for both? [Y/n]". Also support `--target all-detected` and `--target <id>[,<id>]`. Non-interactive when piped: install for detected hosts.
4. **Per host: skills, MCP config, hooks.** Write each host's own MCP config format (note: some use `servers`, some `mcpServers`, OpenCode uses `mcp`, Codex uses TOML in `~/.codex/config.toml`: check the docs, never overwrite an unparseable file, back up first). Register hooks only where the host documents hooks; otherwise print that auto-update is unavailable there.
5. **Claude Code properly.** Provide a real plugin (`.claude-plugin/plugin.json` and a marketplace file pointing at a self-contained folder that needs no build), so `/plugin marketplace add himanshu-855/understand-codebase` and `/plugin install` work. Use `${CLAUDE_PLUGIN_ROOT}` in hooks and skill commands for this form. Test it in a real Claude Code, or label it untested.
6. **Rewrite instructions per host.** Where the invocation prefix differs (Codex `$`), the installed README text and the installer's final message must say so.
7. **Sub-agents.** If a host cannot run sub-agents, the SKILL.md must say to analyze batches one after another in the same session. Add that sentence once, generically.
8. **Update and uninstall for every host,** removing only our files and our entries, leaving everything else.
9. **A `doctor` command:** `install.sh --action doctor` prints, per host: installed or not, skills present, bundle present, MCP entry present, hooks registered, Node version. Exit non-zero if anything is broken.
10. **Status in README:** a table with each host, how to install, and one of: Tested (date, version of the host), Untested. Never "Supported" without a test.

## 3. Tests

- Automated: for every host id, install into a temporary home, check every expected file exists, no path outside that home, SKILL.md paths quoted and existing, MCP file valid in that host's format, existing entries untouched, update is idempotent, uninstall leaves the temporary home identical to before (compare file lists and contents).
- Shared-folder hosts: install codex and gemini, uninstall codex, confirm gemini still works; uninstall gemini, confirm the folder is clean.
- Auto-detect: fake home with only some host folders, confirm only those are offered.
- Manual test sheet `docs/HOST_TEST_SHEET.md`: for each host, the exact steps and the expected screen, with a column for date, host version and result, for the person to fill in.

## 4. Deliverables

`plugin/installers/hosts.json` (single source of truth, with doc URLs), updated installers (`install.mjs`, `install.sh`, `install.ps1`), `docs/HOSTS.md`, `docs/HOST_TEST_SHEET.md`, README status table, tests. Rebuild and commit `plugin/bundle/`. Do not push.
