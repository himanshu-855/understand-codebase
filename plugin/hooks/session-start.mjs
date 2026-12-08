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
  const targetDir = path.resolve(
    payload?.cwd ?? payload?.workspacePaths?.[0] ?? fallbackDir
  );
  return checkGraphStaleness(targetDir);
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
  const report = runSessionStartHook(payload, fallbackDir);
  const warningMsg = `[understand-codebase] Warning: knowledge graph is stale (${report.reason ?? "changes detected"}). Run /codebase to update.`;

  if (host === "antigravity") {
    if (report.stale) {
      console.log(
        JSON.stringify({
          injectSteps: [{ systemMessage: { systemMessage: warningMsg } }],
        })
      );
    } else {
      console.log("{}");
    }
  } else if (report.stale) {
    console.log(warningMsg);
  }
}
