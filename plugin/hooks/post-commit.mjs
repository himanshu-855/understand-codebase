import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { getUcDir, readJsonIfExists } from "../packages/core/dist/index.js";
import { runPreflight } from "../skills/codebase/preflight.mjs";

export function isGitCommitCommand(command) {
  return typeof command === "string" && /\bgit\s+commit\b/.test(command);
}

export function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, "utf8").trim();
    return raw.length > 0 ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export async function runPostToolUseHook(payload = {}, fallbackDir = ".") {
  const command = payload?.tool_input?.command ?? "";
  if (!isGitCommitCommand(command)) {
    return { action: "ignored", reason: "Not a git commit command." };
  }

  const targetDir = path.resolve(payload?.cwd ?? fallbackDir);
  const ucDir = getUcDir(targetDir);
  const config = readJsonIfExists(path.join(ucDir, "config.json"));

  if (!config || config.autoUpdate !== true) {
    return { action: "disabled", reason: "autoUpdate is false or not configured." };
  }

  const { plan } = await runPreflight(targetDir);
  return {
    action: plan.action,
    stale: plan.action !== "skip",
    reason: plan.reason,
    affectedFiles: plan.affectedFiles,
  };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const payload = readStdinJson();
  const fallbackDir = process.argv[2] ?? ".";
  runPostToolUseHook(payload, fallbackDir)
    .then((res) => {
      if (res.action === "ignored" || res.action === "disabled" || res.action === "skip") {
        // Cosmetic/skip updates metadata silently and says nothing
        return;
      }
      const filesCount = res.affectedFiles?.length ?? 0;
      const hookOutput = {
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          additionalContext: `[understand-codebase] ${filesCount} file(s) changed (${res.action}). Run /codebase to update the knowledge graph.`,
        },
      };
      console.log(JSON.stringify(hookOutput));
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
