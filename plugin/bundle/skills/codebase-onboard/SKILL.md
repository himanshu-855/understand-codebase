---
name: codebase-onboard
description: Generate a Markdown onboarding guide for new developers from the knowledge graph.
---

# /codebase-onboard

Usage: `/codebase-onboard [path] [--out <file>]`

Writes the Markdown onboarding guide to `.uc/onboarding.md` (or `--out <file>`) and prints it.

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-onboard/onboard.mjs" "<path>"
```
