import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { analyzeRepository } from "../analyzer.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-edge-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("static analysis edge cases", () => {
  it("resolves aliased imports and re-exports in TypeScript and Python", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "app"), { recursive: true });

    fs.writeFileSync(
      path.join(dir, "src", "math.ts"),
      "export function add(a: number, b: number): number { return a + b; }\n"
    );
    fs.writeFileSync(
      path.join(dir, "src", "barrel.ts"),
      'export { add } from "./math.js";\n'
    );
    fs.writeFileSync(
      path.join(dir, "src", "main.ts"),
      'import { add as sum } from "./math.js";\nexport function run(): number { return sum(1, 2); }\n'
    );

    fs.writeFileSync(
      path.join(dir, "app", "util.py"),
      "def greet():\n    return 'hi'\n"
    );
    fs.writeFileSync(
      path.join(dir, "app", "entry.py"),
      "from app.util import greet as g\ndef start():\n    return g()\n"
    );

    const { graph, diagnostics } = await analyzeRepository(dir);
    expect(diagnostics).toEqual([]);

    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "file:src/main.ts",
          target: "file:src/math.ts",
          type: "imports",
        }),
        expect.objectContaining({
          source: "function:src/main.ts:run",
          target: "function:src/math.ts:add",
          type: "calls",
        }),
        expect.objectContaining({
          source: "file:src/barrel.ts",
          target: "file:src/math.ts",
          type: "exports",
        }),
        expect.objectContaining({
          source: "file:app/entry.py",
          target: "file:app/util.py",
          type: "imports",
        }),
        expect.objectContaining({
          source: "function:app/entry.py:start",
          target: "function:app/util.py:greet",
          type: "calls",
        }),
      ])
    );
  });

  it("disambiguates same method name in two classes in the same file", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "dups.ts"),
      `export class Alpha {
  run(): number { return 1; }
}
export class Beta {
  run(): number { return 2; }
}
`
    );

    const { graph, diagnostics } = await analyzeRepository(dir);
    expect(diagnostics).toEqual([]);
    const nodeIds = new Set(graph.nodes.map((n) => n.id));
    expect(nodeIds.has("class:src/dups.ts:Alpha")).toBe(true);
    expect(nodeIds.has("class:src/dups.ts:Beta")).toBe(true);
    expect(nodeIds.has("function:src/dups.ts:Alpha.run")).toBe(true);
    expect(nodeIds.has("function:src/dups.ts:Beta.run")).toBe(true);
  });

  it("handles circular imports and syntax-error files without aborting", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "src", "a.ts"),
      'import { b } from "./b.js";\nexport function a(): void { b(); }\n'
    );
    fs.writeFileSync(
      path.join(dir, "src", "b.ts"),
      'import { a } from "./a.js";\nexport function b(): void { a(); }\n'
    );
    fs.writeFileSync(
      path.join(dir, "src", "broken.ts"),
      "export function ((( {\n"
    );

    const { graph, diagnostics } = await analyzeRepository(dir);

    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]?.filePath).toBe("src/broken.ts");

    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "file:src/a.ts",
          target: "file:src/b.ts",
          type: "imports",
        }),
        expect.objectContaining({
          source: "file:src/b.ts",
          target: "file:src/a.ts",
          type: "imports",
        }),
      ])
    );
    expect(graph.nodes.some((n) => n.id === "file:src/broken.ts")).toBe(true);
  });

  it("resolves tsconfig paths alias imports in analyzeRepository", async () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src", "core"), { recursive: true });
    fs.writeFileSync(
      path.join(dir, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          baseUrl: ".",
          paths: { "@/*": ["src/*"] },
        },
      })
    );
    fs.writeFileSync(
      path.join(dir, "src", "core", "engine.ts"),
      "export function boot(): void {}\n"
    );
    fs.writeFileSync(
      path.join(dir, "src", "main.ts"),
      'import { boot } from "@/core/engine";\nexport function start(): void { boot(); }\n'
    );

    const { graph, diagnostics } = await analyzeRepository(dir);
    expect(diagnostics).toEqual([]);
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "file:src/main.ts",
          target: "file:src/core/engine.ts",
          type: "imports",
        }),
        expect.objectContaining({
          source: "function:src/main.ts:start",
          target: "function:src/core/engine.ts:boot",
          type: "calls",
        }),
      ])
    );
  });

  it("resolves Ruby require_relative and includes unsupported-language files as file nodes", async () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, "helper.rb"), "def help\nend\n");
    fs.writeFileSync(
      path.join(dir, "main.rb"),
      'require "json"\nrequire_relative "./helper"\nhelp()\n'
    );
    fs.writeFileSync(
      path.join(dir, "App.swift"),
      "class App { func run() {} }\n"
    );

    const { graph, diagnostics } = await analyzeRepository(dir);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      filePath: "App.swift",
      kind: "unsupported-language",
      fatal: false,
    });
    expect(diagnostics[0]?.message).toContain("unsupported language");

    expect(graph.nodes.some((n) => n.id === "file:App.swift")).toBe(true);
    expect(graph.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "file:main.rb",
          target: "file:helper.rb",
          type: "imports",
        }),
      ])
    );
  });
});
