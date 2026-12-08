import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createDefaultParserRegistry } from "../default-registry.js";

const fixturesDir = path.resolve(
  import.meta.dirname,
  "../../../../../../tests/fixtures/languages"
);

function readFixture(fileName: string): string {
  return fs.readFileSync(path.join(fixturesDir, fileName), "utf8");
}

describe("15 Tree-sitter languages verification", () => {
  const registry = createDefaultParserRegistry();

  const supportedCases = [
    {
      fileName: "sample.ts",
      language: "TypeScript",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say", "run"],
      expectedImports: ["./helper.js"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "sample.js",
      language: "JavaScript",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say", "run"],
      expectedImports: ["./helper.js"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "sample.py",
      language: "Python",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say", "run"],
      expectedImports: ["app.helper"],
      expectedCalls: ["format_name"],
    },
    {
      fileName: "sample.go",
      language: "Go",
      expectedClasses: ["Greeter", "Notifier"],
      expectedFunctions: ["Greeter.Say", "Notifier.Say", "run"],
      expectedImports: ["fmt"],
      expectedCalls: ["fmt.Println"],
    },
    {
      fileName: "sample.rs",
      language: "Rust",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say", "run"],
      expectedImports: ["std::fmt"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "Sample.java",
      language: "Java",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say"],
      expectedImports: ["java.util.List"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "sample.c",
      language: "C",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["run"],
      expectedImports: ["helper.h"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "sample.cpp",
      language: "C++",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say", "run"],
      expectedImports: ["helper.hpp"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "Sample.cs",
      language: "C#",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.Say"],
      expectedImports: ["System"],
      expectedCalls: ["Helper"],
    },
    {
      fileName: "sample.rb",
      language: "Ruby",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say"],
      expectedImports: ["json", "./helper"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "sample.php",
      language: "PHP",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say"],
      expectedImports: ["App\\Helper"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "Sample.kt",
      language: "Kotlin",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say"],
      expectedImports: ["kotlin.io.println"],
      expectedCalls: ["helper"],
    },
    {
      fileName: "Sample.scala",
      language: "Scala",
      expectedClasses: ["Greeter"],
      expectedFunctions: ["Greeter.say"],
      expectedImports: ["scala.util.Try"],
      expectedCalls: ["helper"],
    },
  ] as const;

  for (const tc of supportedCases) {
    it(`extracts exact classes, functions, imports, and calls for ${tc.language}`, async () => {
      const { result, diagnostic } = await registry.parseFile({
        filePath: tc.fileName,
        language: tc.language,
        content: readFixture(tc.fileName),
      });

      expect(diagnostic).toBeUndefined();

      const classes = result.symbols
        .filter((s) => s.kind === "class")
        .map((s) => s.name);
      const functions = result.symbols
        .filter((s) => s.kind === "function")
        .map((s) => (s.owner ? `${s.owner}.${s.name}` : s.name));
      const imports = result.imports.map((i) => i.source);
      const calls = Array.from(new Set(result.calls.map((c) => c.callee)));

      expect(classes).toEqual(tc.expectedClasses);
      expect(functions).toEqual(tc.expectedFunctions);
      expect(imports).toEqual(tc.expectedImports);
      expect(calls).toEqual(tc.expectedCalls);
    });
  }

  const unsupportedCases = [
    { fileName: "Sample.swift", language: "Swift", wasm: "tree-sitter-swift.wasm" },
    { fileName: "sample.dart", language: "Dart", wasm: "tree-sitter-dart.wasm" },
  ] as const;

  for (const uc of unsupportedCases) {
    it(`reports unsupported language (not syntax error) for ${uc.language}`, async () => {
      const { result, diagnostic } = await registry.parseFile({
        filePath: uc.fileName,
        language: uc.language,
        content: readFixture(uc.fileName),
      });

      expect(diagnostic).toBeDefined();
      expect(diagnostic?.fatal).toBe(false);
      expect(diagnostic?.kind).toBe("unsupported-language");
      expect(diagnostic?.message).toContain("unsupported language");
      expect(result.hasSyntaxError).not.toBe(true);
      expect(result.symbols).toEqual([]);
    });
  }
});
