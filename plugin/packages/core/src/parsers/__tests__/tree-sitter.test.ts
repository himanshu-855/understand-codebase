import { describe, expect, it } from "vitest";
import { createDefaultParserRegistry } from "../default-registry.js";

describe("tree-sitter extractors", () => {
  const registry = createDefaultParserRegistry();

  it("extracts functions, classes, Class.method, imports, exports, and calls in TypeScript", async () => {
    const code = `
import { helper } from "./helper.js";

export class Service {
  run(id: string): string {
    return helper(id);
  }
}

export function topLevel(): void {
  const s = new Service();
  s.run("1");
}
`;
    const { result, diagnostic } = await registry.parseFile({
      filePath: "src/service.ts",
      language: "TypeScript",
      content: code,
    });

    expect(diagnostic).toBeUndefined();
    expect(result.imports).toEqual([
      { source: "./helper.js", specifiers: ["helper"], line: 2 },
    ]);
    expect(result.symbols.map((s) => ({ kind: s.kind, name: s.name, owner: s.owner }))).toEqual([
      { kind: "class", name: "Service", owner: undefined },
      { kind: "function", name: "run", owner: "Service" },
      { kind: "function", name: "topLevel", owner: undefined },
    ]);
    expect(result.exports.map((e) => e.name)).toEqual(["Service", "topLevel"]);
    expect(result.calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ caller: "Service.run", callee: "helper" }),
        expect.objectContaining({ caller: "topLevel", callee: "s.run" }),
      ])
    );
  });

  it("extracts functions, classes, imports, and calls in Python", async () => {
    const code = `
from app.helper import format_name

class Greeter:
    def say_hello(self, name: str) -> str:
        return format_name(name)
`;
    const { result, diagnostic } = await registry.parseFile({
      filePath: "app/main.py",
      language: "Python",
      content: code,
    });

    expect(diagnostic).toBeUndefined();
    expect(result.imports).toEqual([
      { source: "app.helper", specifiers: ["format_name"], line: 2 },
    ]);
    expect(result.symbols.map((s) => ({ kind: s.kind, name: s.name, owner: s.owner }))).toEqual([
      { kind: "class", name: "Greeter", owner: undefined },
      { kind: "function", name: "say_hello", owner: "Greeter" },
    ]);
    expect(result.calls).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ caller: "Greeter.say_hello", callee: "format_name" }),
      ])
    );
  });

  it("parses Go, Rust, and Java via WASM grammars", async () => {
    const samples = [
      { filePath: "main.go", language: "Go", content: "package main\nfunc hello() {}\n" },
      { filePath: "lib.rs", language: "Rust", content: "struct App {}\nfn run() {}\n" },
      { filePath: "App.java", language: "Java", content: "class App { void run() {} }\n" },
    ];

    for (const sample of samples) {
      const { result, diagnostic } = await registry.parseFile(sample);
      expect(diagnostic).toBeUndefined();
      expect(result.symbols.length).toBeGreaterThan(0);
    }
  });
});
