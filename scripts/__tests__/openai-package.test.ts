import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const buildScript = path.join(REPO_ROOT, "scripts", "build-openai-package.mjs");
const validateScript = path.join(REPO_ROOT, "scripts", "validate-openai-package.mjs");
const tsSample = path.join(REPO_ROOT, "tests", "fixtures", "ts-sample");

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function unzipToDir(zipPath: string, outDir: string): void {
  const buf = fs.readFileSync(zipPath);
  // Locate End of Central Directory
  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) throw new Error(`Invalid ZIP (missing EOCD): ${zipPath}`);
  const cdOffset = buf.readUInt32LE(eocdOffset + 16);
  const totalEntries = buf.readUInt16LE(eocdOffset + 10);

  let pos = cdOffset;
  for (let i = 0; i < totalEntries; i++) {
    if (buf.readUInt32LE(pos) !== 0x02014b50) {
      throw new Error(`Invalid central directory header at ${pos}`);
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
    const content = method === 0 ? compData : zlib.inflateRawSync(compData);

    const dest = path.join(outDir, ...name.split("/"));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, content);
  }
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

describe("OpenAI plugin ZIP packaging", () => {
  it("builds and validates agent & codex ZIPs and runs self-contained codebase skill", () => {
    const outDir = makeTempDir("uc-openai-out-");
    const buildRes = spawnSync(
      process.execPath,
      [buildScript, "--format", "both", "--out-dir", outDir],
      { encoding: "utf8" }
    );
    expect(buildRes.status, buildRes.stderr).toBe(0);

    const agentZip = path.join(outDir, "understand-codebase-agent.zip");
    const codexZip = path.join(outDir, "understand-codebase-codex.zip");
    expect(fs.existsSync(agentZip)).toBe(true);
    expect(fs.existsSync(codexZip)).toBe(true);

    const valAgent = spawnSync(process.execPath, [validateScript, agentZip, "--format", "agent"], {
      encoding: "utf8",
    });
    expect(valAgent.status, valAgent.stderr).toBe(0);

    const valCodex = spawnSync(process.execPath, [validateScript, codexZip, "--format", "codex"], {
      encoding: "utf8",
    });
    expect(valCodex.status, valCodex.stderr).toBe(0);

    // Unzip agent ZIP into an isolated empty folder (with space) with no repo present
    // and run exact commands from built SKILL.md from inside a separate project folder
    const extracted = makeTempDir("uc openai unzip ");
    unzipToDir(agentZip, extracted);

    const sampleCopy = makeTempDir("uc openai sample ");
    fs.cpSync(tsSample, sampleCopy, { recursive: true });

    const codebaseSkillDir = path.join(extracted, "skills", "codebase");
    const codebaseSkillMd = fs.readFileSync(path.join(codebaseSkillDir, "SKILL.md"), "utf8");
    expect(codebaseSkillMd).toContain("## Locate this skill");
    expect(codebaseSkillMd).toContain('"<SKILL_DIR>/preflight.mjs"');
    expect(codebaseSkillMd).toContain('"<SKILL_DIR>/scan.mjs"');
    expect(codebaseSkillMd).toContain('"<SKILL_DIR>/agents/file-analyzer.md"');
    expect(codebaseSkillMd).not.toMatch(/\.\/[^\s"`)]+\.mjs\b|\.\/agents\//);

    const runFromProject = (scriptPath: string, extraArgs: string[] = []) =>
      execFileSync(process.execPath, [scriptPath, ...extraArgs], {
        cwd: sampleCopy,
        encoding: "utf8",
      });

    runFromProject(path.join(codebaseSkillDir, "preflight.mjs"), [sampleCopy]);
    runFromProject(path.join(codebaseSkillDir, "scan.mjs"), [sampleCopy]);
    runFromProject(path.join(codebaseSkillDir, "batch.mjs"), [sampleCopy]);

    const batchesJson = JSON.parse(
      fs.readFileSync(path.join(sampleCopy, ".uc", "intermediate", "batches.json"), "utf8")
    ) as { batches: Array<{ batchId: string; nodeIds: string[] }> };
    expect(batchesJson.batches.length).toBeGreaterThan(0);

    for (const b of batchesJson.batches) {
      fs.writeFileSync(
        path.join(sampleCopy, ".uc", "intermediate", `${b.batchId}.json`),
        JSON.stringify({
          batchId: b.batchId,
          nodeUpdates: b.nodeIds.map((id) => ({
            id,
            summary: `Summary for ${id}`,
            tags: ["core"],
            complexity: "simple",
          })),
        })
      );
    }

    runFromProject(path.join(codebaseSkillDir, "merge.mjs"), [sampleCopy]);
    runFromProject(path.join(codebaseSkillDir, "validate.mjs"), [sampleCopy]);

    const graph = JSON.parse(
      fs.readFileSync(path.join(sampleCopy, ".uc", "knowledge-graph.json"), "utf8")
    ) as { nodes: unknown[] };
    expect(graph.nodes.length).toBeGreaterThan(0);

    // Verify codebase-chat query.mjs from project folder
    const chatSkillDir = path.join(extracted, "skills", "codebase-chat");
    const chatOut = runFromProject(path.join(chatSkillDir, "query.mjs"), [sampleCopy, "greet"]);
    expect(chatOut).toContain("greet");

    // Verify codebase-dashboard server.mjs starts and stops cleanly from project folder
    const dashSkillDir = path.join(extracted, "skills", "codebase-dashboard");
    try {
      const dashOut = runFromProject(path.join(dashSkillDir, "server.mjs"), [sampleCopy, "--port", "4188"]);
      expect(dashOut).toContain("http://127.0.0.1:");
    } finally {
      runFromProject(path.join(dashSkillDir, "server.mjs"), [sampleCopy, "--stop"]);
    }
  }, 60000);
});
