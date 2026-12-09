import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  analyzeRepository,
  classifyIncrementalChange,
  getUcDir,
  loadFingerprints,
  readJsonIfExists,
  saveFingerprints,
  saveMeta,
} from "../packages/core/dist/index.js";

export function isGitCommitCommand(command) {
  if (typeof command !== "string") return false;
  const segments = command.split(/(?:\r?\n|&&|\|\||[;|])/);
  return segments.some((seg) => {
    const trimmed = seg.trim();
    if (!trimmed || /\b--dry-run\b/.test(trimmed)) return false;
    return /^git(?:\s+(?:-[A-Za-z](?:\s+\S+)?|--[A-Za-z-]+(?:=\S+)?))*\s+commit(?:\s|$)/.test(
      trimmed
    );
  });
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
  if (payload?.error || payload?.tool_response?.is_error) {
    return { action: "ignored", reason: "Command failed." };
  }

  const command =
    payload?.tool_input?.command ?? payload?.toolCall?.args?.CommandLine ?? "";
  if (!isGitCommitCommand(command)) {
    return { action: "ignored", reason: "Not a git commit command." };
  }

  const targetDir = path.resolve(
    payload?.cwd ?? payload?.workspacePaths?.[0] ?? fallbackDir
  );
  const ucDir = getUcDir(targetDir);
  const existingGraph = readJsonIfExists(path.join(ucDir, "knowledge-graph.json"));
  if (!existingGraph) {
    return { action: "ignored", reason: "No knowledge graph found." };
  }

  const config = readJsonIfExists(path.join(ucDir, "config.json"));
  if (!config || config.autoUpdate !== true) {
    return { action: "disabled", reason: "autoUpdate is false or not configured." };
  }

  // Never rewrite knowledge-graph.json from a hook: only check staleness and update meta/fingerprints on cosmetic skip.
  const { graph, fingerprints } = await analyzeRepository(targetDir);
  const prevFingerprints = loadFingerprints(targetDir);
  const plan = classifyIncrementalChange(prevFingerprints, fingerprints);

  if (plan.action === "skip") {
    const fileCount = graph.nodes.filter(
      (n) => n.filePath && n.id.endsWith(`:${n.filePath}`)
    ).length;
    saveMeta(targetDir, {
      analyzedAt: graph.project.analyzedAt,
      gitCommitHash: graph.project.gitCommitHash,
      fileCount,
    });
    saveFingerprints(targetDir, fingerprints);
  }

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
  const args = process.argv.slice(2);
  let host = "default";
  let fallbackDir = ".";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--host" && args[i + 1]) {
      host = args[++i];
    } else if (!args[i].startsWith("-")) {
      fallbackDir = args[i];
    }
  }

  const payload = readStdinJson();
  runPostToolUseHook(payload, fallbackDir)
    .then((res) => {
      if (host === "antigravity") {
        // Antigravity PostToolUse expects {} (overwriteResult replaces tool output)
        console.log("{}");
        return;
      }
      if (res.action === "ignored" || res.action === "disabled" || res.action === "skip") {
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
