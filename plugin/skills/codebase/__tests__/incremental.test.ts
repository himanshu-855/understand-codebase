import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runPreflight } from "../preflight.mjs";
import { runUpdateFingerprints } from "../update-fingerprints.mjs";

const repoRoot = path.resolve(import.meta.dirname, "../../../..");
const mergeScript = path.join(repoRoot, "plugin", "skills", "codebase", "merge.py");
const pythonCmd = process.platform === "win32" ? "python" : "python3";
const tempDirs: string[] = [];

function copyFixtureToTemp(fixtureName: string): string {
  const srcDir = path.join(repoRoot, "tests", "fixtures", fixtureName);
  const dstDir = fs.mkdtempSync(path.join(os.tmpdir(), `uc-inc-${fixtureName}-`));
  fs.cpSync(srcDir, dstDir, { recursive: true });
  tempDirs.push(dstDir);
  return dstDir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("incremental preflight & merge", () => {
  it("skips model calls on a comment-only change and re-analyzes only the affected file on a one-function change", async () => {
    const dir = copyFixtureToTemp("ts-sample");

    // Initial preflight + fingerprints + seed summaries
    await runPreflight(dir, { full: true });
    await runUpdateFingerprints(dir);

    const graphPath = path.join(dir, ".uc", "knowledge-graph.json");
    const initialGraph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
    for (const n of initialGraph.nodes) {
      n.summary = `Initial summary for ${n.name}`;
    }
    fs.writeFileSync(graphPath, JSON.stringify(initialGraph, null, 2));

    // 1. Comment-only change -> skip (0 batches)
    const indexPath = path.join(dir, "src", "index.ts");
    const origIndex = fs.readFileSync(indexPath, "utf8");
    fs.writeFileSync(indexPath, `// cosmetic comment\n${origIndex}`);

    const commentResult = await runPreflight(dir);
    expect(commentResult.plan.action).toBe("skip");
    expect(commentResult.batchesWritten).toBe(0);

    // 2. One-function change -> partial, only src/index.ts in batches.json
    fs.writeFileSync(
      indexPath,
      `${origIndex}\nexport function extraFn(): number { return 7; }\n`
    );

    const fnResult = await runPreflight(dir);
    expect(fnResult.plan.action).toBe("partial");
    expect(fnResult.plan.affectedFiles).toEqual(["src/index.ts"]);
    expect(fnResult.batchesWritten).toBe(1);

    const batches = JSON.parse(
      fs.readFileSync(path.join(dir, ".uc", "intermediate", "batches.json"), "utf8")
    );
    expect(batches.batches[0].filePaths).toEqual(["src/index.ts"]);

    // Verify code-lessons.json merge rejects invented paths
    fs.writeFileSync(
      path.join(dir, ".uc", "intermediate", "code-lessons.json"),
      JSON.stringify({
        "src/index.ts": "## Entrypoint\nCalls greet.",
        "src/invented.ts": "Should be rejected",
      })
    );
    execFileSync(pythonCmd, [mergeScript, dir], { encoding: "utf8" });

    const lessons = JSON.parse(
      fs.readFileSync(path.join(dir, ".uc", "code-lessons.json"), "utf8")
    );
    expect(lessons).toEqual({
      "src/index.ts": "## Entrypoint\nCalls greet.",
    });

    // Untouched file summary is preserved
    const updatedGraph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
    const greetNode = updatedGraph.nodes.find((n: { id: string }) => n.id === "file:src/utils/greet.ts");
    expect(greetNode.summary).toBe("Initial summary for greet.ts");
  });

  it("prunes deleted nodeIds from layers and tour on file-only deletion in partial mode", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-inc-del-"));
    tempDirs.push(dir);
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "a.ts"), "export const a = 1;\n");
    fs.writeFileSync(path.join(dir, "src", "b.ts"), "export const b = 2;\n");
    fs.writeFileSync(path.join(dir, "src", "c.ts"), "export const c = 3;\n");
    fs.writeFileSync(path.join(dir, "src", "d.ts"), "export const d = 4;\n");

    await runPreflight(dir, { full: true });
    await runUpdateFingerprints(dir);
    const graphPath = path.join(dir, ".uc", "knowledge-graph.json");
    const graph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
    graph.layers = [
      { id: "layer:core", name: "Core", description: "Core", nodeIds: ["file:src/a.ts", "file:src/d.ts"] },
    ];
    graph.tour = [
      { order: 1, title: "A", description: "A", nodeIds: ["file:src/a.ts"] },
      { order: 2, title: "D", description: "D", nodeIds: ["file:src/d.ts"] },
    ];
    fs.writeFileSync(graphPath, JSON.stringify(graph, null, 2));

    fs.rmSync(path.join(dir, "src", "d.ts"));
    const res = await runPreflight(dir);
    expect(res.plan.action).toBe("partial");
    const afterDeleteGraph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
    expect(afterDeleteGraph.layers[0].nodeIds).toEqual(["file:src/a.ts"]);
    expect(afterDeleteGraph.tour).toHaveLength(1);
    expect(afterDeleteGraph.tour[0].nodeIds).toEqual(["file:src/a.ts"]);
  });
});
