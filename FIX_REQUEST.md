# Fix request: independent test of commit dbef891

Method: public `install.sh` one-liner into an empty home on Linux (Node 22), then the installed scripts on the trap project, with no repository clone available to them. A stand-in wrote the model's JSON files, so model quality and Antigravity itself were not tested.

Fix every item. Add an automated test for each that fails before the fix. Do not weaken or skip existing tests. Rebuild and commit `plugin/bundle/`. Report with real output.

## Blockers

**1. Old AI results are reused, so updates and `--full` never call the model.**
Reproduce: run `/codebase` to completion, add a function, run `preflight.mjs`, then `check-batches.mjs --mark-dispatched`. The batch is listed as `completed` before any model ran, because `.uc/intermediate/batch-003.json` from the last run is still there. After merge and validate the new function has an empty summary, and validation passes. With `--full`, every batch shows `completed`.
Required: a batch result counts only if it was produced for the current file contents (for example, store and compare a content hash). A run interrupted halfway must still resume. `--full` ignores all old results. `validate.mjs` must report nodes with empty summaries and exit non-zero.

**2. Install breaks when the home path has a space** (common on Windows: `C:\Users\John Smith`).
The installed SKILL.md has `node /home/.../John Smith/.../preflight.mjs` without quotes: `Cannot find module '.../John'`.
Required: quote every script path in every installed SKILL.md.

**3. The installer deletes the user's other MCP servers.**
If `mcp_config.json` cannot be parsed (for example it contains a `//` comment), it is replaced with only our entry.
Required: never overwrite a file that cannot be parsed. Leave it unchanged and print the entry to add by hand. Back up the file before any change.

## Major

**4. `--language`, `--auto-update` and `--no-auto-update` do nothing in `/codebase`.** `.uc/config.json` stays `{"autoUpdate": false, "outputLanguage": "en"}`. `--language` is also missing from the SKILL.md usage line. The README advertises these.
Required: persist them, and tell the agents to write in `outputLanguage`.

**5. Auto-update cannot work after install.** Hook scripts are copied but no installer registers them with any host.
Required: register them where the host supports hooks. Where it does not (check Antigravity's docs), say so in the README and in the command output.

**6. Agent definitions cannot be found.** The installed `codebase/SKILL.md` says they are in `plugin/agents/`, which does not exist. They are in `<bundle>/agents/`.
Required: rewrite to the real quoted path, and name each agent file at the step that uses it.

**7. `/codebase-dashboard` tells the user to run `pnpm build`.** Remove that step.

**8. macOS/Linux uninstall one-liner fails:** `BASH_SOURCE[0]: unbound variable`, then "Installer script not found". Nothing is removed. Test the exact README lines for update and uninstall on both systems.

**9. Claude Code marketplace install looks broken** (from reading the files; not run). `marketplace.json` points to `./plugin`, whose skills call `node plugin/skills/...` relative to the user's project and need a build. Point it at a self-contained folder, or remove the claim.

## Minor

10. With no graph, chat, explain, diff and onboard print a stack trace. Print "Run /codebase first."
11. Nothing stops `.uc/intermediate/` and `diff-overlay.json` being committed. Write `.uc/.gitignore`.
12. `/codebase-diff` lists `.uc/` files as changed code. Exclude them.
13. The dashboard logs one 404 in the browser console on load. Fix or handle it.
14. `/codebase-onboard` prints to the terminal only. PRD says it writes a Markdown guide.
15. The installer prints a large JSON dump. Print a short summary.

## What passed (do not regress)

Public one-line install and all nine skills; full first run on the trap project (35/35 checker); no-change and comment-only runs skip the model; deleted files are removed; `--exclude`; chat, explain, diff impact; dashboard and viewer require the token and refuse `../`, absolute paths and `.env`; no external requests; all six MCP tools listed and five exercised; wiki, Figma and domain scripts run, and invented node IDs are rejected.
