import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "../../../..");
const mergeScript = path.join(repoRoot, "plugin", "skills", "codebase", "merge.py");
const pythonCmd = process.platform === "win32" ? "python" : "python3";
const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-merge-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("merge.py", () => {
  it("normalizes IDs, merges batch updates, removes dangling edges, and links tests", () => {
    const dir = makeTempDir();
    const ucDir = path.join(dir, ".uc");
    const interDir = path.join(ucDir, "intermediate");
    fs.mkdirSync(interDir, { recursive: true });

    fs.writeFileSync(
      path.join(ucDir, "knowledge-graph.json"),
      JSON.stringify({
        version: "1.0.0",
        kind: "codebase",
        project: {
          name: "merge-demo",
          languages: ["TypeScript"],
          frameworks: [],
          description: "",
          analyzedAt: "2026-12-07T00:00:00.000Z",
          gitCommitHash: "",
        },
        nodes: [
          {
            id: "file:src\\greet.ts",
            type: "file",
            name: "greet.ts",
            filePath: "src\\greet.ts",
            summary: "",
            tags: [],
            complexity: "simple",
          },
          {
            id: "file:src/greet.test.ts",
            type: "file",
            name: "greet.test.ts",
            filePath: "src/greet.test.ts",
            summary: "",
            tags: [],
            complexity: "simple",
          },
        ],
        edges: [
          {
            source: "file:src/greet.ts",
            target: "file:src/does-not-exist.ts",
            type: "imports",
            direction: "forward",
            weight: 0.7,
          },
        ],
        layers: [],
        tour: [],
      })
    );

    fs.writeFileSync(
      path.join(interDir, "batch-001.json"),
      JSON.stringify({
        batchId: "batch-001",
        nodeUpdates: [
          {
            id: "file:src/greet.ts",
            summary: "Greeting helper module.",
            tags: ["greeting", "helper"],
            complexity: "simple",
          },
          {
            id: "file:src/invented.ts",
            summary: "Should be ignored",
            tags: [],
            complexity: "simple",
          },
        ],
        edges: [],
      })
    );

    execFileSync(pythonCmd, [mergeScript, dir], { encoding: "utf8" });

    const merged = JSON.parse(
      fs.readFileSync(path.join(interDir, "merged-graph.json"), "utf8")
    );

    expect(merged.nodes.map((n: { id: string }) => n.id)).toEqual([
      "file:src/greet.test.ts",
      "file:src/greet.ts",
    ]);
    expect(merged.nodes.find((n: { id: string }) => n.id === "file:src/greet.ts")?.summary).toBe(
      "Greeting helper module."
    );
    expect(merged.edges).toEqual([
      {
        source: "file:src/greet.ts",
        target: "file:src/greet.test.ts",
        type: "tested_by",
        direction: "forward",
        weight: 0.5,
      },
    ]);

    // Malformed project-description.json, layers.json, and tour.json log warnings instead of crashing
    fs.writeFileSync(path.join(interDir, "project-description.json"), "{bad json");
    fs.writeFileSync(path.join(interDir, "layers.json"), "{bad json");
    fs.writeFileSync(path.join(interDir, "tour.json"), "{bad json");
    expect(() => execFileSync(pythonCmd, [mergeScript, dir], { encoding: "utf8" })).not.toThrow();
    const warnJson = JSON.parse(
      fs.readFileSync(path.join(interDir, "merge-warnings.json"), "utf8")
    ) as { warnings: string[] };
    expect(warnJson.warnings.some((w) => w.includes("project-description.json"))).toBe(true);
    expect(warnJson.warnings.some((w) => w.includes("layers.json"))).toBe(true);
    expect(warnJson.warnings.some((w) => w.includes("tour.json"))).toBe(true);
  });
});
