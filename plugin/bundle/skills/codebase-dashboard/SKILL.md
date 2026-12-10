---
name: codebase-dashboard
description: Start the local interactive knowledge graph dashboard for a repository and print its tokenized URL.
---

# /codebase-dashboard

Usage:

```text
/codebase-dashboard [path] [--port <port>] [--foreground] [--stop]
```

## Steps

1. Start the local server (starts in background on `127.0.0.1` with a random session token, prints the URL, and exits 0):

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-dashboard/server.mjs" "<path>"
```

   If your host's command runner terminates detached child processes when a command exits (for example, Windows Job Object sandboxes), run it with `--foreground` as a background/daemon task instead:

```bash
node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-dashboard/server.mjs" "<path>" --foreground
```

2. Print the tokenized `http://127.0.0.1:<port>/?token=<token>` URL for the user.
