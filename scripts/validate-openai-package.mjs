#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";

function readZipEntries(zipPath) {
  const buf = fs.readFileSync(zipPath);
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error(`Invalid ZIP archive (missing EOCD): ${zipPath}`);
  }
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const entries = new Map();

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Invalid ZIP central directory header at offset ${pos}`);
    }
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const localOffset = buf.readUInt32LE(pos + 42);
    const name = buf.subarray(pos + 46, pos + 46 + nameLen).toString("utf8");
    pos += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    const localNameLen = buf.readUInt16LE(localOffset + 26);
    const localExtraLen = buf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compData = buf.subarray(dataStart, dataStart + compSize);
    const data = method === 0 ? compData : zlib.inflateRawSync(compData);
    entries.set(name, data);
  }
  return entries;
}

function checkImage(refPath, buf, errors) {
  if (buf.length > 5 * 1024 * 1024) {
    errors.push(`Icon ${refPath} exceeds 5 MiB (${buf.length} bytes).`);
  }
  const ext = path.posix.extname(refPath).toLowerCase();
  if (ext === ".png") {
    const pngSig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (buf.length < 24 || !buf.subarray(0, 8).equals(pngSig)) {
      errors.push(`Icon ${refPath} is not a valid PNG.`);
      return;
    }
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    if (width !== height || width < 48 || width > 4096) {
      errors.push(`Icon ${refPath} must be square 48..4096 px (got ${width}x${height}).`);
    }
  } else if (ext === ".svg") {
    const svgText = buf.toString("utf8");
    const vbMatch = /viewBox\s*=\s*["']\s*0\s+0\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*["']/i.exec(svgText);
    if (vbMatch) {
      const w = Number(vbMatch[1]);
      const h = Number(vbMatch[2]);
      if (w !== h || w < 48) {
        errors.push(`SVG icon ${refPath} viewBox must be square >= 48 (got ${w}x${h}).`);
      }
    } else {
      errors.push(`SVG icon ${refPath} is missing square numeric viewBox.`);
    }
  } else if (![".jpg", ".jpeg", ".webp"].includes(ext)) {
    errors.push(`Icon ${refPath} has unsupported format ${ext}.`);
  }
}

export function validateOpenAiPackage(zipPath, expectedFormat = "auto") {
  const errors = [];
  if (!fs.existsSync(zipPath)) {
    throw new Error(`ZIP file not found: ${zipPath}`);
  }
  const totalBytes = fs.statSync(zipPath).size;
  const entries = readZipEntries(zipPath);

  // Forbidden paths & patterns
  for (const name of entries.keys()) {
    if (name.includes("\\") || name.includes("..") || /^[A-Za-z]:/.test(name) || name.startsWith("/")) {
      errors.push(`Unsafe entry path in ZIP: ${name}`);
    }
    if (
      name.startsWith("hooks/") ||
      name === "hooks.json" ||
      name === ".app.json" ||
      name.endsWith("/.app.json") ||
      name === "mcp.json" ||
      name === ".mcp.json" ||
      name.startsWith("mcp/") ||
      name.startsWith(".claude-plugin/") ||
      name.startsWith(".uc/") ||
      name.includes("node_modules/") ||
      name.includes("__tests__/") ||
      name.endsWith(".map")
    ) {
      errors.push(`Forbidden file or directory in OpenAI ZIP: ${name}`);
    }
  }

  const hasRootManifest = entries.has("plugin.json");
  const hasCodexManifest = entries.has(".codex-plugin/plugin.json");
  let format = expectedFormat;
  if (format === "auto") {
    if (hasRootManifest && !hasCodexManifest) format = "agent";
    else if (hasCodexManifest && !hasRootManifest) format = "codex";
    else {
      errors.push("Unable to determine manifest format (expected plugin.json OR .codex-plugin/plugin.json).");
      return { ok: false, errors, totalBytes, format: "unknown" };
    }
  }

  const manifestKey = format === "codex" ? ".codex-plugin/plugin.json" : "plugin.json";
  if (!entries.has(manifestKey)) {
    errors.push(`Missing manifest at ${manifestKey}.`);
    return { ok: false, errors, totalBytes, format };
  }

  let manifest;
  try {
    manifest = JSON.parse(entries.get(manifestKey).toString("utf8"));
  } catch (err) {
    errors.push(`Invalid JSON in ${manifestKey}: ${err instanceof Error ? err.message : String(err)}`);
    return { ok: false, errors, totalBytes, format };
  }

  if (format === "agent" && !manifest.$schema) {
    errors.push("Agent Plugins manifest must include $schema.");
  }
  if (format === "codex" && manifest.$schema) {
    errors.push("Codex manifest must omit $schema.");
  }
  if (manifest.mcpServers) {
    errors.push("Skills-only plugin manifest must omit mcpServers.");
  }

  if (typeof manifest.name !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(manifest.name) || manifest.name.length > 64) {
    errors.push(`Invalid manifest name: ${String(manifest.name)}`);
  }
  if (manifest.license !== "MIT") {
    errors.push(`Expected license "MIT", got ${String(manifest.license)}`);
  }
  if (typeof manifest.description === "string" && manifest.description.length > 4000) {
    errors.push("description exceeds 4000 characters.");
  }
  if (Array.isArray(manifest.keywords) && manifest.keywords.length > 25) {
    errors.push(`keywords exceeds 25 entries (${manifest.keywords.length}).`);
  }

  const openaiExt = manifest.extensions?.["com.openai"] ?? {};
  const iface = format === "codex" ? manifest.interface : openaiExt.interface;
  if (!iface) {
    errors.push("Missing OpenAI interface metadata.");
  } else {
    if (typeof iface.displayName !== "string" || iface.displayName.length === 0 || iface.displayName.length > 30) {
      errors.push(`displayName must be 1..30 chars (got ${iface.displayName?.length ?? 0}).`);
    }
    if (typeof iface.shortDescription !== "string" || iface.shortDescription.length === 0 || iface.shortDescription.length > 30) {
      errors.push(`shortDescription must be 1..30 chars (got ${iface.shortDescription?.length ?? 0}).`);
    }
    if (typeof iface.longDescription !== "string" || iface.longDescription.length === 0 || iface.longDescription.length > 4000) {
      errors.push("longDescription must be 1..4000 chars.");
    }
    if (typeof iface.developerName !== "string" || iface.developerName.length === 0 || iface.developerName.length > 80) {
      errors.push("developerName must be 1..80 chars.");
    }
    if (Array.isArray(iface.defaultPrompt)) {
      if (iface.defaultPrompt.length > 3) {
        errors.push(`defaultPrompt allows at most 3 prompts (got ${iface.defaultPrompt.length}).`);
      }
      for (const p of iface.defaultPrompt) {
        if (typeof p !== "string" || p.length > 128) {
          errors.push(`defaultPrompt item exceeds 128 chars: ${String(p)}`);
        }
      }
    }

    for (const iconField of ["logo", "composerIcon", "logoDark", "composerIconDark"]) {
      const val = iface[iconField];
      if (val === undefined) {
        if (iconField === "logo" || (format === "codex" && iconField === "composerIcon")) {
          errors.push(`Missing required icon field: ${iconField}`);
        }
        continue;
      }
      if (typeof val !== "string" || !val.startsWith("./")) {
        errors.push(`Icon path ${iconField} must start with "./" (got ${String(val)}).`);
        continue;
      }
      const key = val.slice(2);
      if (!entries.has(key)) {
        errors.push(`Referenced icon missing from ZIP: ${val}`);
      } else {
        checkImage(val, entries.get(key), errors);
      }
    }
  }

  if (openaiExt.onboardingSkill !== undefined) {
    if (typeof openaiExt.onboardingSkill !== "string" || !openaiExt.onboardingSkill.startsWith("./")) {
      errors.push(`onboardingSkill must start with "./" (got ${String(openaiExt.onboardingSkill)}).`);
    } else if (!entries.has(openaiExt.onboardingSkill.slice(2))) {
      errors.push(`Referenced onboardingSkill missing from ZIP: ${openaiExt.onboardingSkill}`);
    }
  }

  if (format === "codex") {
    if (manifest.requires_local_executor !== true) {
      errors.push("Codex skills-only local plugin must set top-level requires_local_executor: true.");
    }
    if (typeof manifest.skills !== "string" || !manifest.skills.startsWith("./")) {
      errors.push("Codex manifest must set skills starting with ./");
    }
  } else if (openaiExt.requires_local_executor !== true) {
    errors.push("Agent Plugins local skill plugin must set extensions['com.openai'].requires_local_executor: true.");
  }

  // Check every SKILL.md
  const skillMdKeys = Array.from(entries.keys()).filter((k) => /^skills\/[^/]+\/SKILL\.md$/.test(k));
  if (skillMdKeys.length !== 9) {
    errors.push(`Expected 9 skills/*/SKILL.md files, found ${skillMdKeys.length}.`);
  }
  for (const key of skillMdKeys) {
    const content = entries.get(key).toString("utf8");
    const fmMatch = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
    if (!fmMatch) {
      errors.push(`${key} is missing YAML frontmatter.`);
      continue;
    }
    if (!/^name:\s*\S+/m.test(fmMatch[1]) || !/^description:\s*\S+/m.test(fmMatch[1])) {
      errors.push(`${key} YAML frontmatter must include name and description.`);
    }
    if (!content.includes("## Locate this skill") || !content.includes("<SKILL_DIR>")) {
      errors.push(`${key} must include the 'Locate this skill' section with <SKILL_DIR>.`);
    }
    if (/\.\/[^\s"`)]+\.mjs\b|\.\/agents\//.test(content)) {
      errors.push(`${key} contains bare relative './*.mjs' or './agents/' path; must use <SKILL_DIR>.`);
    }
    if (/[A-Za-z]:\\|\/Users\/|\/home\/|\.\.\/(?!(?:codebase|wasm|dashboard))/.test(content)) {
      errors.push(`${key} contains forbidden absolute path or invalid .. traversal.`);
    }
  }

  return { ok: errors.length === 0, errors, totalBytes, format, entryCount: entries.size };
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = process.argv.slice(2);
  let format = "auto";
  let zipPath = "";
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--format" && i + 1 < args.length) {
      format = args[++i];
    } else if (!arg.startsWith("-")) {
      zipPath = arg;
    }
  }
  if (!zipPath) {
    console.error("Usage: validate-openai-package.mjs <zipPath> [--format agent|codex|auto]");
    process.exit(1);
  }
  const result = validateOpenAiPackage(path.resolve(zipPath), format);
  if (!result.ok) {
    console.error(`[validate:openai] FAILED (${result.format}, ${result.totalBytes} bytes):`);
    for (const e of result.errors) {
      console.error(`  - ${e}`);
    }
    process.exit(1);
  }
  console.log(
    `[validate:openai] OK (${result.format}, ${result.entryCount} entries, ${(result.totalBytes / (1024 * 1024)).toFixed(2)} MiB / ${result.totalBytes} bytes)`
  );
}
