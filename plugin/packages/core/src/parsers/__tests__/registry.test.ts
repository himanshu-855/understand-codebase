import { describe, expect, it } from "vitest";
import { ParserRegistry } from "../registry.js";

describe("ParserRegistry", () => {
  it("isolates parser exceptions and syntax errors without throwing", async () => {
    const registry = new ParserRegistry();
    registry.register({
      id: "throwing-parser",
      languages: ["TypeScript"],
      parse() {
        throw new Error("boom");
      },
    });
    registry.register({
      id: "syntax-err-parser",
      languages: ["Python"],
      parse() {
        return {
          symbols: [],
          imports: [],
          exports: [],
          calls: [],
          hasSyntaxError: true,
          errorMessage: "unexpected token",
        };
      },
    });

    const throwOutcome = await registry.parseFile({
      filePath: "a.ts",
      language: "TypeScript",
      content: "const x = 1;",
    });
    expect(throwOutcome.diagnostic).toEqual({
      filePath: "a.ts",
      parserId: "throwing-parser",
      kind: "parse-failure",
      message: "boom",
      fatal: true,
    });
    expect(throwOutcome.result.symbols).toEqual([]);

    const syntaxOutcome = await registry.parseFile({
      filePath: "b.py",
      language: "Python",
      content: "def (:",
    });
    expect(syntaxOutcome.diagnostic).toEqual({
      filePath: "b.py",
      parserId: "syntax-err-parser",
      kind: "syntax-error",
      message: "unexpected token",
      fatal: false,
    });
  });
});
