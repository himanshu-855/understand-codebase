import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { KnowledgeGraphSchema } from "../../../packages/core/src/schema.js";

const repoRoot = path.resolve(import.meta.dirname, "../../../..");
const scanScript = path.join(repoRoot, "plugin", "skills", "codebase", "scan.mjs");
const tempDirs: string[] = [];

function copyFixtureToTemp(fixtureName: string): string {
  const srcDir = path.join(repoRoot, "tests", "fixtures", fixtureName);
  const dstDir = fs.mkdtempSync(path.join(os.tmpdir(), `uc-fixture-${fixtureName}-`));
  fs.cpSync(srcDir, dstDir, { recursive: true });
  tempDirs.push(dstDir);
  return dstDir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("scan.mjs", () => {
  it("extracts functions, classes, imports, contains, and calls for ts-sample deterministically", () => {
    const targetDir = copyFixtureToTemp("ts-sample");

    execFileSync(process.execPath, [scanScript, targetDir], { encoding: "utf8" });
    const graphPath = path.join(targetDir, ".uc", "knowledge-graph.json");
    const firstGraph = KnowledgeGraphSchema.parse(
      JSON.parse(fs.readFileSync(graphPath, "utf8"))
    );

    const filePaths = new Set(firstGraph.nodes.filter((n) => n.filePath).map((n) => n.filePath));
    expect(filePaths.has("node_modules/fake-dep/index.js")).toBe(false);
    expect(filePaths.has("dist/index.js")).toBe(false);
    expect(JSON.stringify(firstGraph)).not.toContain("fixture_secret_value");

    const nodeIds = new Set(firstGraph.nodes.map((n) => n.id));
    expect(nodeIds.has("file:src/index.ts")).toBe(true);
    expect(nodeIds.has("function:src/index.ts:main")).toBe(true);
    expect(nodeIds.has("class:src/utils/greet.ts:Greeter")).toBe(true);
    expect(nodeIds.has("function:src/utils/greet.ts:Greeter.sayHello")).toBe(true);
    expect(nodeIds.has("function:src/utils/greet.ts:greet")).toBe(true);

    expect(firstGraph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "file:src/index.ts",
          target: "file:src/utils/greet.ts",
          type: "imports",
        }),
        expect.objectContaining({
          source: "file:src/index.ts",
          target: "function:src/index.ts:main",
          type: "contains",
        }),
        expect.objectContaining({
          source: "function:src/index.ts:main",
          target: "function:src/utils/greet.ts:greet",
          type: "calls",
        }),
      ])
    );

    execFileSync(process.execPath, [scanScript, targetDir], { encoding: "utf8" });
    const secondGraph = KnowledgeGraphSchema.parse(
      JSON.parse(fs.readFileSync(graphPath, "utf8"))
    );

    expect({
      ...secondGraph,
      project: { ...secondGraph.project, analyzedAt: firstGraph.project.analyzedAt },
    }).toEqual(firstGraph);
  }, 15000);

  it("extracts functions, classes, imports, contains, and calls for py-sample deterministically", () => {
    const targetDir = copyFixtureToTemp("py-sample");

    execFileSync(process.execPath, [scanScript, targetDir], { encoding: "utf8" });
    const graphPath = path.join(targetDir, ".uc", "knowledge-graph.json");
    const firstGraph = KnowledgeGraphSchema.parse(
      JSON.parse(fs.readFileSync(graphPath, "utf8"))
    );

    const nodeIds = new Set(firstGraph.nodes.map((n) => n.id));
    expect(nodeIds.has("file:app/main.py")).toBe(true);
    expect(nodeIds.has("function:app/main.py:run")).toBe(true);
    expect(nodeIds.has("class:app/helper.py:Greeter")).toBe(true);
    expect(nodeIds.has("function:app/helper.py:Greeter.say_hello")).toBe(true);
    expect(nodeIds.has("function:app/helper.py:format_name")).toBe(true);

    expect(firstGraph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "file:app/main.py",
          target: "file:app/helper.py",
          type: "imports",
        }),
        expect.objectContaining({
          source: "function:app/main.py:run",
          target: "function:app/helper.py:format_name",
          type: "calls",
        }),
      ])
    );

    execFileSync(process.execPath, [scanScript, targetDir], { encoding: "utf8" });
    const secondGraph = KnowledgeGraphSchema.parse(
      JSON.parse(fs.readFileSync(graphPath, "utf8"))
    );

    expect({
      ...secondGraph,
      project: { ...secondGraph.project, analyzedAt: firstGraph.project.analyzedAt },
    }).toEqual(firstGraph);
  }, 15000);

  it("reports a file that fails to parse and does not stop the run", () => {
    const targetDir = copyFixtureToTemp("ts-sample");
    fs.writeFileSync(path.join(targetDir, "src", "broken.ts"), "export function ((( {\n");

    const proc = spawnSync(process.execPath, [scanScript, targetDir], {
      encoding: "utf8",
    });

    expect(proc.status).toBe(0);
    expect(proc.stderr).toContain("broken.ts");

    const graphPath = path.join(targetDir, ".uc", "knowledge-graph.json");
    const graph = KnowledgeGraphSchema.parse(
      JSON.parse(fs.readFileSync(graphPath, "utf8"))
    );
    expect(graph.nodes.some((n) => n.id === "file:src/broken.ts")).toBe(true);
    expect(graph.nodes.some((n) => n.id === "function:src/index.ts:main")).toBe(true);
  });
});
