# Manual Host Verification Sheet

Use this sheet when testing Understand Codebase inside each live AI coding tool. Do not mark a host **Tested** in `README.md` until all steps below pass in that host's real runtime.

## Standard Verification Steps (per host)

1. Install for the host (`--target <host-id>`, or `/plugin marketplace add himanshu-855/understand-codebase` for Claude Code).
2. Run `install.sh --action doctor` (or `install.ps1 -Action doctor`) and confirm exit code `0`.
3. Restart the AI tool and open a sample repository (e.g., `tests/fixtures/ts-sample`).
4. Run `/codebase` (or `$codebase` in Codex) and verify `.uc/knowledge-graph.json` is created with non-empty summaries.
5. Run `/codebase-dashboard` and confirm the local `127.0.0.1` dashboard loads with zero browser console 404s.
6. Run `/codebase-chat`, `/codebase-explain`, `/codebase-diff`, and `/codebase-onboard` (confirm `.uc/onboarding.md` is written).
7. Uninstall (`--action uninstall --target <host-id>`) and confirm pre-existing skills and MCP entries remain untouched.

## Test Results Log

| Host ID | Install Command | Expected Screen / Behavior | Date | Host Version | Result |
| --- | --- | --- | --- | --- | --- |
| `antigravity` | `install.ps1 -Target antigravity` / `install.sh --target antigravity` | 9 skills appear; `/codebase` + `/codebase-dashboard` + hooks active | | | |
| `claude-code` | `/plugin marketplace add himanshu-855/understand-codebase` | Plugin installs without build; `/codebase` + MCP tools + hooks active | | | |
| `codex` | `--target codex` | `$codebase` appears; `~/.codex/config.toml` has `[mcp_servers.understand-codebase]` | | | |
| `gemini` | `--target gemini` | `/codebase` appears in `/skills list`; `/mcp` lists `understand-codebase` | | | |
| `opencode` | `--target opencode` | `codebase` skill + `mcp.understand-codebase` active | | | |
| `vscode` | `--target vscode` | Agent skills in `~/.copilot/skills` + MCP server active | | | |
| `cursor` | `--target cursor` | Skills in `~/.cursor/skills` + MCP server in Settings -> Tools & MCP | | | |
| `kiro` | `--target kiro` | Skills in `~/.kiro/skills` + MCP server in `~/.kiro/settings/mcp.json` | | | |
| `cline` | `--target cline` | Skills in `~/.cline/skills` + MCP server in `cline_mcp_settings.json` | | | |
| `kimi` | `--target kimi` | Skills in `~/.agents/skills` + MCP server in `~/.kimi-code/mcp.json` | | | |
| `trae` | `--target trae` | Skills in `~/.trae/skills` (MCP configured manually in UI) | | | |
| `devin` | `--target devin` | Skills in `~/.agents/skills` | | | |
| `pi` | `--target pi` | Skills in `~/.agents/skills` | | | |
| `vibe` | `--target vibe` | Skills in `~/.vibe/skills` | | | |
| `openclaw` | `--target openclaw` | Skills in `~/.agents/skills` | | | |
