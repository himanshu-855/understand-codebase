# Understand Codebase

Turn any codebase, Markdown wiki, or Figma design into an interactive knowledge graph with plain-language explanations, smart search, guided tours, and domain flow views—powered by your existing AI coding tool with no extra API keys.

## Quick Start

### 1. Build from source

```bash
pnpm install
pnpm build
```

### 2. Install into your AI coding tool

Install skills and MCP configuration for your host tool:

```bash
node plugin/installers/install.mjs --target claude-code --dir /path/to/your/project
```

Supported `--target` values:
`claude-code`, `cursor`, `copilot`, `codex`, `gemini`, `opencode`, `kiro`, `trae`, `cline`, `devin`, or `all` (pass `--dry-run` to preview changes).

### 3. Analyze & explore

Inside your AI coding tool:
- `/codebase [path] [--full] [--auto-update] [--review] [--language <code>]` — Build or incrementally update `.uc/knowledge-graph.json`.
- `/codebase-dashboard [path]` — Launch the authenticated local dashboard on `127.0.0.1`.
- `/codebase-chat <question>` — Ask questions from the graph with file & line citations.
- `/codebase-explain <file or symbol>` — Deep explanation with incoming/outgoing relations.
- `/codebase-diff` — Show components impacted by staged, unstaged, and untracked git changes.
- `/codebase-onboard` — Generate a Markdown onboarding guide.
- `/codebase-domain` — Generate `.uc/domain-graph.json` (business domains, flows, steps).
- `/codebase-knowledge <wiki path>` — Graph a Markdown wiki (`kind: "knowledge"`).
- `/codebase-figma <file>` — Graph a Figma JSON export (`kind: "design"`).

Supported output & dashboard interface languages: `en`, `zh`, `zh-TW`, `ja`, `ko`, `ru`, `vi`.

## MCP Server (`@understand-codebase/mcp`)

Runs over stdio and exposes `status`, `search`, `explain`, `diff`, `onboard`, and `dashboard`:

```bash
node plugin/packages/mcp/dist/index.js
```

## Read-Only Viewer (`@understand-codebase/viewer`)

Inspect an analyzed `.uc/` directory or an exported graph JSON file with zero AI model or git dependency:

```bash
node plugin/packages/viewer/dist/index.js /path/to/project-or-graph.json
```

## Optional: Swift & Dart Tree-sitter WASM Grammars

If `tree-sitter` + `emcc` (Emscripten) or a running Docker daemon is available, build the Swift and Dart WASM grammars from source:

```bash
node scripts/build-wasm-grammars.mjs
```

## Development & Verification

```bash
pnpm build
pnpm test
pnpm lint
```

## License & Credits

MIT License — see [LICENSE](LICENSE).
Dashboard design based on Understand Anything (MIT) — see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
