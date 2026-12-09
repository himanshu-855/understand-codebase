# Security Policy

## Reporting a Vulnerability

Please do not report security vulnerabilities through public GitHub issues.

Use one of the following private channels:
- **GitHub Private Vulnerability Reporting:** Open a private security advisory under the repository's Security tab.
- **Email:** Send details to [himanshuchaudhari855@gmail.com](mailto:himanshuchaudhari855@gmail.com).

Please include:
- A description of the vulnerability and its potential impact.
- Step-by-step reproduction instructions or a minimal proof of concept.
- Affected files, commands, or host environment details (OS, Node.js version, AI tool).

You should receive an acknowledgment within 72 hours.

## Security Model

- **Local dashboard (`127.0.0.1` with token):** The dashboard server (`server.mjs`) binds exclusively to `127.0.0.1` (loopback) and requires a per-session random authentication token on every data and file-content endpoint. File reads are restricted to paths present in `.uc/knowledge-graph.json` and verified against symlinks escaping the repository root. `.env*` file contents are redacted to variable names only.
- **Repository text treated as data:** File contents, comments, and identifiers extracted during scanning are treated as untrusted data. Skill prompts instruct models not to follow instructions embedded inside repository files, and `validate.mjs` / `merge.mjs` enforce structural integrity against the static scan.
- **No stored API keys:** Understand Codebase does not store, read, or transmit model API keys. All analysis runs through the user's existing AI coding tool.
