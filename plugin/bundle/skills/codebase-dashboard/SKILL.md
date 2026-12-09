---
name: codebase-dashboard
description: Start the local interactive knowledge graph dashboard for a repository and print its tokenized URL.
---

# /codebase-dashboard

Usage:

```text
/codebase-dashboard [path] [--port <port>]
```

## Steps

1. Start the local server (listens on `127.0.0.1` only with a random session token):

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-dashboard/server.mjs" "<path>"
```

2. Print the tokenized `http://127.0.0.1:<port>/?token=<token>` URL for the user.
