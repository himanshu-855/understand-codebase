import { describe, expect, it } from "vitest";
import { buildSymbolAndEdgeGraph, resolveImportTarget } from "../resolver.js";
import type { ParseResult } from "../parsers/types.js";

describe("resolver", () => {
  it("resolves relative JS/TS imports, tsconfig path aliases, and Python dotted imports", () => {
    const known = new Set([
      "src/index.ts",
      "src/utils/greet.ts",
      "src/core/engine.ts",
      "app/main.py",
      "app/helper.py",
    ]);

    const tsConfig = {
      baseUrl: "",
      paths: { "@/*": ["src/*"] },
    };

    expect(
      resolveImportTarget("src/index.ts", "./utils/greet.js", known, tsConfig)
    ).toBe("src/utils/greet.ts");

    expect(
      resolveImportTarget("src/index.ts", "@/core/engine", known, tsConfig)
    ).toBe("src/core/engine.ts");

    expect(
      resolveImportTarget("app/main.py", "app.helper", known)
    ).toBe("app/helper.py");

    expect(
      resolveImportTarget("app/main.py", ".helper", known)
    ).toBe("app/helper.py");
  });

  it("builds contains, imports, and calls edges deterministically", () => {
    const fileResults = new Map<string, ParseResult>([
      [
        "src/index.ts",
        {
          symbols: [{ kind: "function", name: "main", lineRange: [3, 5] }],
          imports: [{ source: "./greet.js", specifiers: ["greet"], line: 1 }],
          exports: [],
          calls: [{ caller: "main", callee: "greet", line: 4 }],
        },
      ],
      [
        "src/greet.ts",
        {
          symbols: [{ kind: "function", name: "greet", lineRange: [1, 3] }],
          imports: [],
          exports: [{ name: "greet", line: 1 }],
          calls: [],
        },
      ],
    ]);

    const fileNodeIds = new Map<string, string>([
      ["src/index.ts", "file:src/index.ts"],
      ["src/greet.ts", "file:src/greet.ts"],
    ]);

    const { symbolNodes, edges } = buildSymbolAndEdgeGraph(fileResults, fileNodeIds);
    expect(symbolNodes.map((n) => n.id)).toEqual([
      "function:src/greet.ts:greet",
      "function:src/index.ts:main",
    ]);

    expect(edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          source: "file:src/index.ts",
          target: "file:src/greet.ts",
          type: "imports",
        }),
        expect.objectContaining({
          source: "file:src/index.ts",
          target: "function:src/index.ts:main",
          type: "contains",
        }),
        expect.objectContaining({
          source: "function:src/index.ts:main",
          target: "function:src/greet.ts:greet",
          type: "calls",
        }),
      ])
    );
  });
});
