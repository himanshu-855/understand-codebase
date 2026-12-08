import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { checkGraphStaleness } from "../packages/core/dist/index.js";

function readStdinJson() {
  try {
    const raw = fs.readFileSync(0, "utf8").trim();
    return raw.length > 0 ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function runSessionStartHook(payload = {}, fallbackDir = ".") {
  const targetDir = path.resolve(payload?.cwd ?? fallbackDir);
  return checkGraphStaleness(targetDir);
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const payload = readStdinJson();
  const fallbackDir = process.argv[2] ?? ".";
  const report = runSessionStartHook(payload, fallbackDir);
  if (report.stale) {
    console.log(
      `[understand-codebase] Warning: knowledge graph is stale (${report.reason ?? "changes detected"}). Run /codebase to update.`
    );
  }
}
