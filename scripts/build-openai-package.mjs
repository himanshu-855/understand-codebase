#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import zlib from "node:zlib";

const REPO_ROOT = path.resolve(import.meta.dirname, "..");
const BUNDLE_DIR = path.join(REPO_ROOT, "plugin", "bundle");

// --- Pure-Node CRC32 + ZIP writer (forward slashes, DEFLATE) ---
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeZip(entries, outPath) {
  // Sort entries deterministically by forward-slash name
  const sorted = [...entries].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of sorted) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = entry.data;
    const crc = crc32(raw);
    const compressed = zlib.deflateRawSync(raw);
    const useDeflate = compressed.length < raw.length;
    const method = useDeflate ? 8 : 0;
    const payload = useDeflate ? compressed : raw;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0x5421, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, payload);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralBuf = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(sorted.length, 8);
  eocd.writeUInt16LE(sorted.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.concat([...localParts, centralBuf, eocd]));
}

// --- Pure-Node 512x512 RGBA PNG renderer matching homepage/public/logo.svg ---
function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function blendPixel(rgba, idx, r, g, b, alpha) {
  if (alpha <= 0) return;
  const a = Math.min(1, Math.max(0, alpha));
  const inv = 1 - a;
  rgba[idx] = Math.round(r * a + rgba[idx] * inv);
  rgba[idx + 1] = Math.round(g * a + rgba[idx + 1] * inv);
  rgba[idx + 2] = Math.round(b * a + rgba[idx + 2] * inv);
  rgba[idx + 3] = Math.round(255 * Math.min(1, a + (rgba[idx + 3] / 255) * inv));
}

function sdRoundedBox(px, py, cx, cy, halfW, halfH, r) {
  const qx = Math.abs(px - cx) - halfW + r;
  const qy = Math.abs(py - cy) - halfH + r;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inside = Math.min(Math.max(qx, qy), 0);
  return out + inside - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const pax = px - ax;
  const pay = py - ay;
  const bax = bx - ax;
  const bay = by - ay;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay) / (bax * bax + bay * bay)));
  return Math.hypot(pax - bax * h, pay - bay * h);
}

function renderLogoPng(size = 512) {
  const scale = size / 48;
  const rgba = Buffer.alloc(size * size * 4);
  const aa = 0.08; // SVG-space anti-alias width

  for (let y = 0; y < size; y++) {
    const sy = (y + 0.5) / scale;
    for (let x = 0; x < size; x++) {
      const sx = (x + 0.5) / scale;
      const idx = (y * size + x) * 4;

      // 1. Rounded rect background: width=48, height=48, rx=12, fill=#252019
      const dBg = sdRoundedBox(sx, sy, 24, 24, 24, 24, 12);
      if (dBg < aa) {
        blendPixel(rgba, idx, 0x25, 0x20, 0x19, Math.min(1, (aa - dBg) / (2 * aa)));
      }

      // 2. U-path: M14 13v13a10 10 0 0 0 20 0V13, stroke=#dca968, stroke-width=4 (r=2)
      const dLeft = sdSegment(sx, sy, 14, 13, 14, 26);
      const dRight = sdSegment(sx, sy, 34, 13, 34, 26);
      let dArc = Infinity;
      if (sy >= 26) {
        dArc = Math.abs(Math.hypot(sx - 24, sy - 26) - 10);
      } else {
        dArc = Math.min(Math.hypot(sx - 14, sy - 26), Math.hypot(sx - 34, sy - 26));
      }
      const dU = Math.min(dLeft, dRight, dArc) - 2;
      if (dU < aa) {
        blendPixel(rgba, idx, 0xdc, 0xa9, 0x68, Math.min(1, (aa - dU) / (2 * aa)));
      }

      // 3. Three circles: r=5
      const circles = [
        [14, 13, 0x6e, 0xa8, 0xcf],
        [34, 13, 0x7d, 0xbb, 0x8e],
        [24, 36, 0xb1, 0x96, 0xd6],
      ];
      for (const [cx, cy, cr, cg, cb] of circles) {
        const dC = Math.hypot(sx - cx, sy - cy) - 5;
        if (dC < aa) {
          blendPixel(rgba, idx, cr, cg, cb, Math.min(1, (aa - dC) / (2 * aa)));
        }
      }
    }
  }

  const stride = size * 4 + 1;
  const rawScanlines = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    rawScanlines[y * stride] = 0; // filter type 0
    rgba.copy(rawScanlines, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(rawScanlines)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function rewriteSkillForOpenAi(rawMd, skillName) {
  let text = rawMd;
  // Replace absolute/plugin-root/CLAUDE_PLUGIN_ROOT script refs for THIS skill with "<SKILL_DIR>/<script>"
  const skillScriptPattern = new RegExp(
    `"?(?:\\$\\{CLAUDE_PLUGIN_ROOT\\}|<plugin-root>|plugin)/skills/${skillName}/([^\\s"\`)]+)"?`,
    "g"
  );
  text = text.replace(skillScriptPattern, '"<SKILL_DIR>/$1"');
  // Replace agent definition paths with "<SKILL_DIR>/agents/<name>.md" inside skills/codebase
  text = text.replace(
    /"?(?:\$\{CLAUDE_PLUGIN_ROOT\}|<plugin-root>|plugin)\/agents\/([^\s"`)]+)"?/g,
    '"<SKILL_DIR>/agents/$1"'
  );
  // Replace any remaining cross-skill refs with "<SKILL_DIR>/../<skill>/<file>"
  text = text.replace(
    /"?(?:\$\{CLAUDE_PLUGIN_ROOT\}|<plugin-root>|plugin)\/skills\/([^\s"`)]+)"?/g,
    '"<SKILL_DIR>/../$1"'
  );
  // Replace any remaining generic <plugin-root>
  text = text.replace(/\$\{CLAUDE_PLUGIN_ROOT\}\//g, "<SKILL_DIR>/");

  // Ensure path arguments like <path> are quoted inside bash/code blocks
  text = text.replace(/(?<!")<path>(?!")/g, '"<path>"');

  // Insert "Locate this skill" right after YAML frontmatter
  const locateSection = [
    "",
    "## Locate this skill",
    "",
    "The folder that contains this `SKILL.md` file is `<SKILL_DIR>`. Before running any command below, resolve `<SKILL_DIR>` to its absolute path on disk and replace `<SKILL_DIR>` with that absolute path in every command and file read. Always quote path arguments so folders containing spaces work.",
    "",
  ].join("\n");

  const fmMatch = /^(---\r?\n[\s\S]*?\r?\n---\r?\n)/.exec(text);
  if (fmMatch) {
    text = `${fmMatch[1]}${locateSection}${text.slice(fmMatch[1].length)}`;
  } else {
    text = `${locateSection}${text}`;
  }
  return text;
}

function collectFiles(dirAbs, zipPrefix, entries, filterFn = () => true) {
  if (!fs.existsSync(dirAbs)) return;
  for (const entry of fs.readdirSync(dirAbs, { withFileTypes: true })) {
    const abs = path.join(dirAbs, entry.name);
    const zipName = `${zipPrefix}/${entry.name}`;
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules" || entry.name === ".uc") {
        continue;
      }
      collectFiles(abs, zipName, entries, filterFn);
    } else {
      if (entry.name.endsWith(".map")) continue;
      if (!filterFn(zipName, entry.name)) continue;
      entries.push({ name: zipName, data: fs.readFileSync(abs) });
    }
  }
}

function buildManifest(format) {
  const baseIdentity = {
    name: "understand-codebase",
    version: "0.1.0",
    description:
      "Builds a local interactive knowledge graph for repositories using static analysis and AI summaries.",
    author: {
      name: "Himanshu Chaudhari",
      email: "himanshuchaudhari855@gmail.com",
      url: "https://github.com/himanshu-855/understand-codebase",
    },
    homepage: "https://understand-codebase.in",
    repository: "https://github.com/himanshu-855/understand-codebase",
    license: "MIT",
    keywords: [
      "codebase",
      "knowledge-graph",
      "architecture",
      "tree-sitter",
      "static-analysis",
      "onboarding",
      "developer-tools",
    ],
  };

  const interfaceMeta = {
    displayName: "Understand Codebase",
    shortDescription: "Interactive codebase graph",
    longDescription:
      "Analyzes a local repository using Tree-sitter WASM and dedicated parsers, then adds plain-language summaries, architectural layers, guided tours, and code lessons stored locally in .uc/.",
    developerName: "Himanshu Chaudhari",
    category: "Developer Tools",
    capabilities: [
      "Analyze repository structure",
      "Generate interactive knowledge graph",
      "Create guided codebase tours",
    ],
    websiteURL: "https://understand-codebase.in",
    supportURL: "https://github.com/himanshu-855/understand-codebase/issues",
    defaultPrompt: [
      "Analyze this repository and build its knowledge graph.",
      "Explain the architecture and generate a guided tour.",
      "Show which components are affected by my uncommitted changes.",
    ],
    brandColor: "#252019",
    composerIcon: "./assets/icon.png",
    logo: "./assets/logo.png",
  };

  const publicationMeta = {
    release_notes:
      "Initial release: deterministic static scanner, Louvain batching, 9 skills, and local dashboard.",
  };

  if (format === "codex") {
    return {
      ...baseIdentity,
      skills: "./skills/",
      requires_local_executor: true,
      interface: interfaceMeta,
      extensions: {
        "com.openai": {
          onboardingSkill: "./skills/codebase/SKILL.md",
          publication: publicationMeta,
        },
      },
    };
  }

  return {
    $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
    ...baseIdentity,
    extensions: {
      "com.openai": {
        requires_local_executor: true,
        interface: interfaceMeta,
        onboardingSkill: "./skills/codebase/SKILL.md",
        publication: publicationMeta,
      },
    },
  };
}

export function buildOpenAiPackage(options = {}) {
  const format = options.format ?? "both";
  const outDir = path.resolve(options.outDir ?? path.join(REPO_ROOT, "dist", "openai"));

  if (!fs.existsSync(BUNDLE_DIR)) {
    throw new Error(`Missing plugin/bundle at ${BUNDLE_DIR}. Run \`pnpm build\` first.`);
  }

  const formats = format === "both" ? ["agent", "codex"] : [format];
  const logoPng = renderLogoPng(512);
  const logoSvg = fs.readFileSync(path.join(REPO_ROOT, "homepage", "public", "logo.svg"));
  const licenseBuf = fs.readFileSync(path.join(REPO_ROOT, "LICENSE"));
  const noticesBuf = fs.readFileSync(path.join(REPO_ROOT, "THIRD_PARTY_NOTICES.md"));

  const outputs = [];

  for (const fmt of formats) {
    if (fmt !== "agent" && fmt !== "codex") {
      throw new Error(`Unsupported format "${fmt}". Expected agent, codex, or both.`);
    }

    const entries = [];
    const manifest = buildManifest(fmt);
    const manifestPath = fmt === "codex" ? ".codex-plugin/plugin.json" : "plugin.json";
    entries.push({
      name: manifestPath,
      data: Buffer.from(`${JSON.stringify(manifest, null, 2)}\n`, "utf8"),
    });

    // Skills (all 9 skills, rewritten for relative paths)
    const skillsDir = path.join(BUNDLE_DIR, "skills");
    for (const d of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!d.isDirectory()) continue;
      const skillDir = path.join(skillsDir, d.name);
      for (const file of fs.readdirSync(skillDir, { withFileTypes: true })) {
        if (!file.isFile() || file.name.endsWith(".map")) continue;
        const abs = path.join(skillDir, file.name);
        if (file.name === "SKILL.md") {
          const rewritten = rewriteSkillForOpenAi(fs.readFileSync(abs, "utf8"), d.name);
          entries.push({
            name: `skills/${d.name}/SKILL.md`,
            data: Buffer.from(rewritten, "utf8"),
          });
        } else {
          entries.push({
            name: `skills/${d.name}/${file.name}`,
            data: fs.readFileSync(abs),
          });
        }
      }
    }

    // Move agent instructions inside skills/codebase/agents/
    collectFiles(path.join(BUNDLE_DIR, "agents"), "skills/codebase/agents", entries);

    // WASM grammars and built dashboard (referenced via ../../wasm and ../../dashboard from skill scripts)
    collectFiles(path.join(BUNDLE_DIR, "wasm"), "wasm", entries);
    collectFiles(path.join(BUNDLE_DIR, "dashboard"), "dashboard", entries);

    // Assets & legal notices
    entries.push({ name: "assets/icon.png", data: logoPng });
    entries.push({ name: "assets/logo.png", data: logoPng });
    entries.push({ name: "assets/logo.svg", data: logoSvg });
    entries.push({ name: "LICENSE", data: licenseBuf });
    entries.push({ name: "THIRD_PARTY_NOTICES.md", data: noticesBuf });

    const outZip = path.join(outDir, `understand-codebase-${fmt}.zip`);
    writeZip(entries, outZip);
    const sizeBytes = fs.statSync(outZip).size;
    outputs.push({ format: fmt, outZip, sizeBytes, entryCount: entries.length });
  }

  return outputs;
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = process.argv.slice(2);
  let format = "both";
  let outDir;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--format" && i + 1 < args.length) {
      format = args[++i];
    } else if (arg === "--out-dir" && i + 1 < args.length) {
      outDir = args[++i];
    }
  }
  try {
    const results = buildOpenAiPackage({ format, outDir });
    for (const r of results) {
      console.log(
        `[package:openai] ${r.format}: ${r.outZip} (${r.entryCount} entries, ${(r.sizeBytes / (1024 * 1024)).toFixed(2)} MiB)`
      );
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  }
}
