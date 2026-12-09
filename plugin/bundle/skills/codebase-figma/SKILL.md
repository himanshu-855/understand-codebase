---
name: codebase-figma
description: Graph a Figma design export JSON into .uc/knowledge-graph.json with kind "design".
---

# `/codebase-figma <file> [--out <dir>] [--language <code>]`

Parses a Figma JSON document into a design graph (`page`, `screen`, `component`, `componentSet`, `instance`, `token` nodes and `contains`, `variant_of`, `instance_of`, `uses_token` edges).

## Workflow

1. Run the deterministic Figma parser:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-figma/scan-figma.mjs" "<figma-json-file>" --out "<target-dir>" --language "<lang>"
   ```
2. Optionally enrich `summary` and `tour` descriptions in `.uc/knowledge-graph.json` in the configured `outputLanguage` (`en`, `zh`, `zh-TW`, `ja`, `ko`, `ru`, `vi`), preserving all structural IDs.
3. Launch `/codebase-dashboard "<target-dir>"` to inspect the design graph.
