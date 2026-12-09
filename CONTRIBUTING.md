# Contributing

Thank you for contributing to Understand Codebase.

## Development Setup

Prerequisites:
- Node.js 22 or newer
- pnpm 10
- Git

Clone the repository and install dependencies:

```bash
git clone https://github.com/himanshu-855/understand-codebase.git
cd understand-codebase
pnpm install
```

Build, test, and lint:

```bash
pnpm build
pnpm test
pnpm lint
pnpm run check:bundle
```

`pnpm build` compiles all workspace packages and runs `node scripts/build-bundle.mjs` to regenerate `plugin/bundle/`.

## Rebuilding `plugin/bundle`

The self-contained bundle in `plugin/bundle/` is committed to the repository so end users can install without Node build tools or `pnpm`.

Whenever you change any file under `plugin/` (packages, skills, agents, hooks, or `.claude-plugin/`), you must rebuild and commit `plugin/bundle/`:

```bash
pnpm build
pnpm run check:bundle
```

CI runs `pnpm run check:bundle` and will fail if `plugin/bundle/` is out of date with its sources.

## Adding a Host Tool

Host definitions live in `plugin/installers/hosts.json` and installer logic lives in `plugin/installers/install.mjs`.

1. Add or update the host entry in `plugin/installers/hosts.json` (skills directory, MCP config path and format, detection rules, and documentation URL).
2. Document the verified paths and test status in `docs/HOSTS.md`.
3. Add automated tests in `plugin/installers/__tests__/multi-host.test.ts` and `plugin/installers/__tests__/installer-ux.test.ts`.
4. Run `pnpm build`, `pnpm test`, `pnpm lint`, and `pnpm run check:bundle`.

## Pull Requests

- Keep changes focused and include tests for bug fixes or new behavior.
- Ensure `pnpm build`, `pnpm test`, `pnpm lint`, and `pnpm run check:bundle` all pass before opening a pull request.
- Please follow the [Code of Conduct](CODE_OF_CONDUCT.md).
