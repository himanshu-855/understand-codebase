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

1. Ensure the workspace packages (including `@understand-codebase/dashboard`) are built (`pnpm build`).
2. Start the local server (listens on `127.0.0.1` only with a random session token):

```bash
node plugin/skills/codebase-dashboard/server.mjs "<path>"
```

3. Print the tokenized `http://127.0.0.1:<port>/?token=<token>` URL for the user.
