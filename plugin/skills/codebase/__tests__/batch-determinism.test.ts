import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const REPO_ROOT = path.resolve(import.meta.dirname, "../../../..");
const preflightScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "preflight.mjs");
const scanScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "scan.mjs");
const batchScript = path.join(REPO_ROOT, "plugin", "skills", "codebase", "batch.mjs");
const checkBatchesScript = path.join(
  REPO_ROOT,
  "plugin",
  "skills",
  "codebase",
  "check-batches.mjs"
);

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const d of tempDirs.splice(0)) {
    fs.rmSync(d, { recursive: true, force: true });
  }
});

/**
 * Generates a 120-file TypeScript project:
 * 8 folders (mod0..mod7) of 15 files (f00..f14).
 * Each file imports the previous file in its folder, and some files import across folders.
 */
function create120FileProject(prefix: string): string {
  const dir = makeTempDir(prefix);
  for (let folder = 0; folder < 8; folder++) {
    const folderDir = path.join(dir, "src", `mod${folder}`);
    fs.mkdirSync(folderDir, { recursive: true });
    for (let idx = 0; idx < 15; idx++) {
      const imports: string[] = [];
      if (idx > 0) {
        imports.push(
          `import { fn_${folder}_${idx - 1} } from "./f${String(idx - 1).padStart(2, "0")}";`
        );
      }
      if (folder > 0 && idx % 5 === 0) {
        const prevFolder = folder - 1;
        imports.push(
          `import { fn_${prevFolder}_${idx} } from "../mod${prevFolder}/f${String(idx).padStart(2, "0")}";`
        );
      }
      const bodyCalls: string[] = [];
      if (idx > 0) bodyCalls.push(`fn_${folder}_${idx - 1}()`);
      if (folder > 0 && idx % 5 === 0) bodyCalls.push(`fn_${folder - 1}_${idx}()`);
      const body = bodyCalls.length > 0 ? bodyCalls.join(" + ") : `${folder * 100 + idx}`;
      fs.writeFileSync(
        path.join(folderDir, `f${String(idx).padStart(2, "0")}.ts`),
        `${imports.join("\n")}\nexport function fn_${folder}_${idx}(): number {\n  return ${body};\n}\n`,
        "utf8"
      );
    }
  }
  return dir;
}

interface BatchPlanJson {
  totalFiles: number;
  batches: Array<{
    batchId: string;
    communityId: number;
    filePaths: string[];
    nodeIds: string[];
    batchHash: string;
  }>;
}

function runPipeline(proj: string, full = false): BatchPlanJson {
  const preArgs = full ? [preflightScript, proj, "--full"] : [preflightScript, proj];
  execFileSync(process.execPath, preArgs, { encoding: "utf8" });
  execFileSync(process.execPath, [scanScript, proj], { encoding: "utf8" });
  execFileSync(process.execPath, [batchScript, proj], { encoding: "utf8" });
  return JSON.parse(
    fs.readFileSync(path.join(proj, ".uc", "intermediate", "batches.json"), "utf8")
  ) as BatchPlanJson;
}

function writeBatchResult(
  proj: string,
  batch: { batchId: string; nodeIds: string[] }
): void {
  fs.writeFileSync(
    path.join(proj, ".uc", "intermediate", `${batch.batchId}.json`),
    JSON.stringify({
      batchId: batch.batchId,
      nodeUpdates: batch.nodeIds.map((id) => ({
        id,
        summary: `Summary for ${id}`,
        tags: ["module"],
        complexity: "simple",
      })),
    }),
    "utf8"
  );
}

describe("batch determinism and incremental stability", () => {
  it("produces an identical batches.json across 20 runs on the same 120-file project", () => {
    const proj = create120FileProject("uc-det-120-");
    const baseline = runPipeline(proj, true);
    expect(baseline.totalFiles).toBe(120);
    expect(baseline.batches.length).toBeGreaterThanOrEqual(8);

    const baselineLayout = JSON.stringify(
      baseline.batches.map((b) => ({
        batchId: b.batchId,
        filePaths: b.filePaths,
        nodeIds: b.nodeIds,
      }))
    );

    for (let run = 2; run <= 20; run++) {
      const current = runPipeline(proj, true);
      const currentLayout = JSON.stringify(
        current.batches.map((b) => ({
          batchId: b.batchId,
          filePaths: b.filePaths,
          nodeIds: b.nodeIds,
        }))
      );
      expect(currentLayout, `run ${run} layout differed from run 1`).toBe(baselineLayout);
    }
  }, 60000);

  it("keeps existing batches stable on edit, add, and discards all on --full", () => {
    const proj = create120FileProject("uc-stable-120-");
    const plan1 = runPipeline(proj, true);
    const totalBatches = plan1.batches.length;
    expect(totalBatches).toBeGreaterThanOrEqual(8);

    // Finish 4 of N batches
    for (let i = 0; i < 4; i++) {
      writeBatchResult(proj, plan1.batches[i]!);
    }

    // Edit one file in finished batch 2 (index 1)
    const editedBatch = plan1.batches[1]!;
    const editedFile = editedBatch.filePaths[0]!;
    fs.appendFileSync(
      path.join(proj, editedFile),
      "\nexport function addedHelper(): number { return 42; }\n",
      "utf8"
    );

    // Rerun preflight -> scan -> batch -> check-batches
    const plan2 = runPipeline(proj, false);
    expect(plan2.batches.map((b) => b.batchId)).toEqual(plan1.batches.map((b) => b.batchId));
    expect(plan2.batches.map((b) => b.filePaths)).toEqual(plan1.batches.map((b) => b.filePaths));

    const chkEdit = spawnSync(process.execPath, [checkBatchesScript, proj], {
      encoding: "utf8",
    });
    expect(chkEdit.status).toBe(0);
    const progressEdit = JSON.parse(chkEdit.stdout) as {
      completed: string[];
      pending: string[];
    };
    expect(progressEdit.completed).toEqual([
      plan1.batches[0]!.batchId,
      plan1.batches[2]!.batchId,
      plan1.batches[3]!.batchId,
    ]);
    expect(progressEdit.pending).toEqual([
      editedBatch.batchId,
      ...plan1.batches.slice(4).map((b) => b.batchId),
    ]);

    // Add one new file -> existing completed batches stay completed, new file gets a pending batch
    fs.writeFileSync(
      path.join(proj, "src", "mod0", "extra_new.ts"),
      "export function brandNew(): number { return 7; }\n",
      "utf8"
    );
    const plan3 = runPipeline(proj, false);
    expect(plan3.totalFiles).toBe(121);
    const chkAdd = spawnSync(process.execPath, [checkBatchesScript, proj], {
      encoding: "utf8",
    });
    expect(chkAdd.status).toBe(0);
    const progressAdd = JSON.parse(chkAdd.stdout) as {
      completed: string[];
      pending: string[];
    };
    expect(progressAdd.completed).toEqual([
      plan1.batches[0]!.batchId,
      plan1.batches[2]!.batchId,
      plan1.batches[3]!.batchId,
    ]);
    expect(progressAdd.pending.length).toBe(totalBatches - 3 + 1);

    // --full discards everything
    runPipeline(proj, true);
    const chkFull = spawnSync(process.execPath, [checkBatchesScript, proj], {
      encoding: "utf8",
    });
    expect(chkFull.status).toBe(0);
    const progressFull = JSON.parse(chkFull.stdout) as {
      completed: string[];
      pending: string[];
    };
    expect(progressFull.completed).toEqual([]);
    expect(progressFull.pending.length).toBeGreaterThanOrEqual(8);
  }, 60000);
});
