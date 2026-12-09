# Supported AI Coding Hosts

Single source of truth: [`plugin/installers/hosts.json`](../plugin/installers/hosts.json).

All global installs clone this repository once into `~/.understand-codebase/` (updated via `git pull`), link skill folders on macOS/Linux (copy on Windows), and configure MCP/hooks only where the host's official documentation confirms the file path and format. Where MCP or skills could not be confirmed from official documentation, it is marked **unverified** and nothing is written for that part.

| Host ID | Name | Global Skills Dir | MCP Config & Format | Hooks | Start Command | Invocation | Detection Evidence (never shared `~/.vscode` or `~/.agents`) | Doc URL |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `antigravity` | Antigravity | `~/.gemini/antigravity/skills` | `~/.gemini/antigravity/mcp_config.json` (`mcpServers`, JSON) | `~/.gemini/config/hooks.json` | Restart Antigravity | `/codebase` | `~/.gemini/antigravity` or `antigravity`/`agy` on PATH | `https://antigravity.google/docs` |
| `claude-code` | Claude Code | Primary: `.claude-plugin/marketplace.json` (`./plugin/bundle`); Fallback: `~/.claude/skills` | `~/.claude.json` (`mcpServers`, JSON) | `~/.claude/settings.json` | `claude` | `/codebase` | `~/.claude` or `claude` on PATH | `https://docs.anthropic.com/en/docs/claude-code/skills` |
| `codex` | OpenAI Codex CLI | `~/.agents/skills` | `~/.codex/config.toml` (`[mcp_servers.understand-codebase]`, TOML) | None | `codex` | `$codebase` | `~/.codex` or `codex` on PATH | `https://developers.openai.com/codex/skills` |
| `gemini` | Gemini CLI | `~/.agents/skills` | `~/.gemini/settings.json` (`mcpServers`, JSON) | None | `gemini` | `/codebase` | `~/.gemini/settings.json` or `gemini` on PATH | `https://geminicli.com/docs/cli/skills/` |
| `opencode` | OpenCode | `~/.agents/skills` | `~/.config/opencode/opencode.json` (`mcp`, JSON) | None | `opencode` | `/codebase` | `~/.config/opencode` or `opencode` on PATH | `https://opencode.ai/docs/skills/` |
| `vscode` | GitHub Copilot (VS Code) | `~/.copilot/skills` | `~/.copilot/mcp-config.json` (`mcpServers`, JSON) | None | Restart GitHub Copilot (VS Code) | `/codebase` | `~/.copilot` (not `~/.vscode`) | `https://code.visualstudio.com/docs/copilot/customization/agent-skills` |
| `cursor` | Cursor | `~/.cursor/skills` | `~/.cursor/mcp.json` (`mcpServers`, JSON) | None | Restart Cursor | `/codebase` | `~/.cursor` or `cursor` on PATH | `https://docs.cursor.com/context/skills` |
| `kiro` | Kiro | `~/.kiro/skills` | `~/.kiro/settings/mcp.json` (`mcpServers`, JSON) | None | Restart Kiro | `/codebase` | `~/.kiro` or `kiro` on PATH | `https://kiro.dev/docs/skills/` |
| `cline` | Cline | `~/.cline/skills` | `~/.cline/data/settings/cline_mcp_settings.json` (`mcpServers`, JSON) | None | Restart Cline | `/codebase` | `~/.cline` or `cline` on PATH | `https://docs.cline.bot/features/mcp/configuring-mcp-servers` |
| `kimi` | Kimi Code CLI | `~/.agents/skills` | `~/.kimi-code/mcp.json` (`mcpServers`, JSON) | None | `kimi` | `/codebase` | `~/.kimi-code` / `~/.kimi` or `kimi` on PATH | `https://www.kimi.com/coding/docs/en/kimi-cli.html` |
| `trae` | Trae | `~/.trae/skills` | **unverified** (global MCP managed in UI; skipped) | None | Restart Trae | `/codebase` | `~/.trae` | `https://docs.trae.ai/ide/model-context-protocol` |
| `devin` | Devin | `~/.agents/skills` | **unverified** (global MCP config path/schema; skipped) | None | Restart Devin | `/codebase` | `~/.config/devin` / `~/.devin` | `https://docs.devin.ai/work-with-devin/skills` |
| `pi` | Pi Coding Agent | `~/.agents/skills` | **unverified** (skipped) | None | `pi` | `/codebase` | `~/.pi` or `pi` on PATH | `https://pi.dev/` |
| `vibe` | Mistral Vibe | `~/.vibe/skills` | **unverified** (global MCP format in `config.toml`; skipped) | None | Restart Mistral Vibe | `/codebase` | `~/.vibe` or `vibe` on PATH | `https://docs.mistral.ai/` |
| `openclaw` | OpenClaw | `~/.agents/skills` | **unverified** (skipped) | None | Restart OpenClaw | `/codebase` | `~/.openclaw` or `openclaw` on PATH | `https://docs.openclaw.ai/tools/skills` |
| `hermes` | Hermes Agent | **unverified** (not installed) | **unverified** (not installed) | None | — | — | unverified | — |
| `nanobot` | Nanobot | **unverified** (not installed) | **unverified** (not installed) | None | — | — | unverified | — |

## Shared Skills Directory (`~/.agents/skills`)

`codex`, `gemini`, `opencode`, `kimi`, `devin`, `pi`, and `openclaw` share `~/.agents/skills`. `~/.understand-codebase-state/installed-hosts.json` tracks active hosts so uninstalling one host leaves shared skill folders intact while another host still uses them.

## Claude Code Note

Use **either** the marketplace plugin (`/plugin marketplace add himanshu-855/understand-codebase` + `/plugin install understand-codebase@understand-codebase`) **or** `--target claude-code` (`~/.claude/skills`). Do not install both, or commands will appear twice.
