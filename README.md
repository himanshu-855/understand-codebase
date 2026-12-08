<div align="center">

# Understand Codebase

**Turn any codebase, Markdown wiki, or Figma design into an interactive knowledge graph.**

Plain-language explanations, guided tours, smart search, and business flow views — powered by your own AI coding tool with zero extra API keys.

[Quick Start](#quick-start) · [Commands](#commands) · [How It Works](#how-it-works) · [MCP & Viewer](#mcp-server--read-only-viewer) · [Languages](#supported-languages--frameworks)

<br />

<img src="docs/images/dashboard-overview.png" alt="Understand Codebase interactive dashboard overview" width="100%" />

</div>

---

## Why Understand Codebase?

New developers joining a repository rarely know where to start. Existing architecture docs go stale immediately. **Understand Codebase** solves this locally:

- **Deterministic structure:** Tree-sitter and dedicated parsers extract exact files, symbols, imports, and call edges.
- **Plain-language meaning:** Your AI tool's active model adds summaries, architectural layers, guided tours, and code lessons—without ever inventing paths or altering structure.
- **Zero lock-in or extra keys:** No external model client, no database, and no hosted service. Everything lives in `.uc/` inside your repository.

---

## Quick Start

Requires **Node.js 22+** and **Git** (no `pnpm`, no Python, and no manual build step).

### 1. Install (one command)

**Windows (PowerShell — Antigravity global install):**

```powershell
irm https://raw.githubusercontent.com/himanshu-855/understand-codebase/main/install.ps1 | iex
```

**macOS / Linux (Bash — Antigravity global install):**

```bash
curl -fsSL https://raw.githubusercontent.com/himanshu-855/understand-codebase/main/install.sh | bash
```

### 2. Restart your IDE

Restart Antigravity so the 9 installed skills appear.

### 3. Run `/codebase`

Open any repository and run `/codebase`, then `/codebase-dashboard`.

<details>
<summary>Update, uninstall, and other host tools</summary>

- **Update (Windows):** `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/himanshu-855/understand-codebase/main/install.ps1))) -Action update`
- **Uninstall (Windows):** `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/himanshu-855/understand-codebase/main/install.ps1))) -Action uninstall`
- **Update / Uninstall (macOS & Linux):** `curl -fsSL https://raw.githubusercontent.com/himanshu-855/understand-codebase/main/install.sh | bash -s -- --action update` (or `--action uninstall`)
- **Host support status:**
  - **Antigravity:** `~/.gemini/antigravity/skills`, `~/.gemini/antigravity/mcp_config.json`, and `~/.gemini/config/hooks.json` (`SessionStart` + `PostToolUse` auto-update hooks)
  - **Other hosts (untested in their live runtimes):** `claude-code` *(untested; hooks in `.claude/settings.json`)*, `cursor` *(untested; no hook support)*, `copilot` *(untested; no hook support)*, `codex` *(untested; no hook support)*, `gemini` *(untested; no hook support)*, `opencode` *(untested; no hook support)*, `kiro` *(untested; no hook support)*, `trae` *(untested; no hook support)*, `cline` *(untested; no hook support)*, `devin` *(untested; no hook support)* — pass `-Target <host>` (PowerShell) or `--target <host>` (Bash) to install into a project directory. Only Antigravity and Claude Code *(untested)* register auto-update hooks; on other hosts, run `/codebase` manually to update.

</details>

---

## Commands

| Command | What it does |
| --- | --- |
| `/codebase [path]` | Build or incrementally update `.uc/knowledge-graph.json` (`--full`, `--auto-update`, `--review`, `--language <code>`) |
| `/codebase-dashboard [path]` | Launch the local authenticated dashboard on `127.0.0.1` |
| `/codebase-chat <question>` | Answer questions from the graph with `file:line` citations |
| `/codebase-explain <target>` | Deep explanation of a file, function, or class with relations |
| `/codebase-diff` | Show components impacted by staged, unstaged, and untracked git changes |
| `/codebase-onboard` | Generate a structured Markdown onboarding guide |
| `/codebase-domain` | Map business domains, flows, and ordered steps onto real code nodes |
| `/codebase-knowledge <wiki>` | Turn a Markdown wiki into a knowledge graph (`kind: "knowledge"`) |
| `/codebase-figma <file>` | Turn a Figma JSON export into a design-system graph (`kind: "design"`) |

---

## Visual Tour

<table>
  <tr>
    <td width="50%">
      <img src="docs/images/domain-flows.png" alt="Business domain flows view" />
      <p align="center"><strong>Business Domain Flows</strong> — Trace end-to-end user flows linked to real code.</p>
    </td>
    <td width="50%">
      <img src="docs/images/dashboard-light.png" alt="High contrast light theme" />
      <p align="center"><strong>3 Themes & Mobile Ready</strong> — Dark Gold, Midnight Slate, and High Contrast.</p>
    </td>
  </tr>
</table>

---

## How It Works

1. **Scan** — Discovers repository files while respecting `.gitignore`, `.ucignore`, and built-in exclusions (`.env` values are never read or stored).
2. **Parse** — Extracts functions, classes, imports, exports, and calls deterministically via `web-tree-sitter` and dedicated parsers.
3. **Explain** — Batches related files by import community and generates summaries, complexity, and lessons in your chosen language.
4. **Arrange** — Groups files into architectural layers and builds a dependency-ordered guided tour.
5. **Explore** — Serves an interactive React Flow dashboard bound strictly to `127.0.0.1` with per-session token authentication and path-traversal protection.

---

## Supported Languages & Frameworks

<details>
<summary>View all 13 AST languages, 12 dedicated parsers, 10 frameworks, and 7 UI/output languages</summary>

- **Tree-sitter AST (functions, classes, imports, calls):** TypeScript, JavaScript, Python, Go, Rust, Java, Kotlin, Scala, C, C++, C#, Ruby, PHP. **Swift and Dart are not supported yet.**
- **Dedicated parsers:** Dockerfile, YAML *(Docker Compose, GitHub Actions, Kubernetes, OpenAPI)*, JSON, SQL, Terraform, GraphQL, Protobuf, Markdown, TOML, Makefile, Shell, `.env` *(key names only)*
- **Frameworks:** React, Next.js, Vue, Express, Django, Flask, FastAPI, Spring, Rails, Gin
- **Interface & output languages:** English (`en`), 简体中文 (`zh`), 繁體中文 (`zh-TW`), 日本語 (`ja`), 한국어 (`ko`), Русский (`ru`), Tiếng Việt (`vi`)

</details>

---

## MCP Server & Read-Only Viewer

- **MCP Server (`@understand-codebase/mcp`):** Exposes `status`, `search`, `explain`, `diff`, `onboard`, and `dashboard` over stdio:
  ```bash
  node plugin/bundle/mcp/index.js
  ```
- **Read-Only Viewer (`@understand-codebase/viewer`):** Share and browse `.uc/` or exported graph JSON with zero AI model or git dependency:
  ```bash
  node plugin/bundle/viewer/index.js /path/to/project-or-graph.json
  ```

---

## Development

```bash
pnpm install
pnpm build       # Build packages + self-contained plugin/bundle
pnpm test        # Run all Vitest suites
pnpm lint        # ESLint across the workspace
pnpm --filter @understand-codebase/homepage dev   # Run the project website
```

---

## License & Credits

MIT License — see [LICENSE](LICENSE).
Dashboard design inspired by Understand Anything (MIT) — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
