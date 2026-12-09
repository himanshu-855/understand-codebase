# Installer: let the user choose, then say what to do next

Problem: `install.sh` / `install.ps1` install for every detected tool without asking, and the final message is generic. The user should pick which tools to install for, and be told exactly how to start using it in each one.

## 1. Choosing

When run with no `--target`:

1. Detect installed tools (as now) and show a numbered menu in the terminal:

```text
Understand Codebase: choose where to install

  [ ] 1. Claude Code          (found)
  [ ] 2. Codex                (found)
  [ ] 3. Gemini CLI           (found)
  [ ] 4. Antigravity          (found)
  [ ] 5. Cursor
  ...
  a. All detected     n. None     q. Quit

Type numbers separated by commas (for example 1,3), or a / q:
```

2. Tools found on the computer are listed first and marked "found". Tools not found are still listed, so the user can install for a tool whose config folder does not exist yet. Nothing is preselected.
3. Read the answer from the terminal, not from the piped script. Bash: read from `/dev/tty`. PowerShell: `Read-Host` (works under `irm | iex`). If there is no terminal at all (CI, no TTY), do not guess: print "No terminal found. Run again with --target codex,claude-code" and exit non-zero.
4. Invalid input: say what was wrong and ask again, up to three times, then exit.
5. Keep `--target a,b`, `--target all-detected` and `--yes` for scripts. `--yes` never asks.
6. Show what will happen and ask for confirmation: "Install for Claude Code and Codex? [Y/n]".
7. Update and uninstall: same menu, limited to the tools currently installed (read `installed-hosts.json`). `--target` still works.

## 2. What to say afterwards

After installing, print one block per chosen tool, using that tool's real start command (verify each against its documentation and record the URL in `docs/HOSTS.md`):

```text
Done. Next steps

Claude Code
  1. In Claude Code, run:  /plugin marketplace add himanshu-855/understand-codebase
                           /plugin install understand-codebase@understand-codebase
  2. Restart it. Start it with:  claude
  3. In your project, type:  /codebase
     then:                   /codebase-dashboard

Codex
  1. Start it with:  codex
  2. In your project, type:  $codebase
     then:                   $codebase-dashboard
```

Rules for this text:
- Command-line tools: show the command that starts the tool (for example `claude`, `codex`, `gemini`, `opencode`) as the first step. Desktop tools (Antigravity, Cursor, VS Code with Copilot, Cline, Trae, Kiro IDE): say "Restart X" then "Open your project".
- Codex uses `$`, every other tool uses `/`.
- Claude Code gets the marketplace lines, and says the commands are installed by the plugin and not by this script.
- Say once: "Run these inside the project you want to understand."
- Never print a start command that has not been verified. If unsure, print "Restart <tool>" only.
- If MCP or hooks could not be configured for a tool, say so in one line under that tool, with what to do by hand.
- Colour is optional; the text must read correctly without it. Keep it under 30 lines for three tools.

## 3. Tests

- Menu: feed answers through a fake terminal (`1,3`, `a`, `q`, `x` then `2`, empty, out-of-range) and check which tools were installed.
- Piped: `curl ... | bash` with a pseudo-terminal supplying the answer; and with no terminal, check the error and exit code.
- `--yes`, `--target a,b` and `--target all-detected` never prompt.
- Next-steps text: one snapshot test per tool; check the `$` for Codex, the marketplace lines for Claude Code, and that no unverified start command appears.
- Uninstall menu lists only installed tools.
- PowerShell: run the same cases with `Read-Host` input redirected.

Update `README.md`, `docs/HOSTS.md` and the landing page install steps ("Run one command, choose your tools") to match. Rebuild and commit `plugin/bundle/`. Do not push.
