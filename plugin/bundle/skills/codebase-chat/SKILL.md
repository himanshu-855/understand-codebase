---
name: codebase-chat
description: Answer a question about the codebase using the knowledge graph, citing relevant file paths.
---

# /codebase-chat

Usage: `/codebase-chat <question>`

1. Retrieve relevant nodes, summaries, and relations from `.uc/knowledge-graph.json`:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-chat/query.mjs" "<path>" "<question>"
   ```
2. Use the returned context and cited `filePath`s to answer the user's question clearly, always citing file paths.
