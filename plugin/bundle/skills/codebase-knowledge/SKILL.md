---
name: codebase-knowledge
description: Graph a Markdown wiki or documentation folder into .uc/knowledge-graph.json with kind "knowledge".
---

# `/codebase-knowledge <wiki path> [--language <code>]`

Parses a Markdown wiki into a knowledge graph (`article`, `topic`, `claim`, `source` nodes and `cites`, `builds_on`, `categorized_under`, `exemplifies` edges).

## Workflow

1. Run the deterministic wiki scanner:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-knowledge/scan-knowledge.mjs" "<wiki-path>" --language "<lang>"
   ```
2. Optionally enrich article `summary`, `claims`, and `tour` descriptions in `.uc/knowledge-graph.json` using the host model in the configured `outputLanguage` (`en`, `zh`, `zh-TW`, `ja`, `ko`, `ru`, `vi`), without altering structural `id`s or `filePath`s.
3. Launch `/codebase-dashboard "<wiki-path>"` to inspect the knowledge graph.
