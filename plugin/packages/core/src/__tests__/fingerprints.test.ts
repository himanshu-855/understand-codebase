import { describe, expect, it } from "vitest";
import {
  buildFileFingerprint,
  classifyIncrementalChange,
  type FingerprintsFile,
} from "../fingerprints.js";

function makeFpFile(
  entries: Record<string, { content: string; funcs?: string[] }>
): FingerprintsFile {
  const files: FingerprintsFile["files"] = {};
  for (const [fp, val] of Object.entries(entries)) {
    files[fp] = buildFileFingerprint(val.content, {
      symbols: (val.funcs ?? []).map((name) => ({
        kind: "function",
        name,
        lineRange: [1, 3],
      })),
      imports: [],
      exports: [],
      calls: [],
    });
  }
  return { version: "1.0.0", generatedAt: "2026-12-07T00:00:00.000Z", files };
}

describe("fingerprints", () => {
  it("returns skip on comment-only / cosmetic changes", () => {
    const prev = makeFpFile({
      "src/a.ts": { content: "export function a() { return 1; }", funcs: ["a"] },
      "src/b.ts": { content: "export function b() { return 2; }", funcs: ["b"] },
      "src/c.ts": { content: "export function c() { return 3; }", funcs: ["c"] },
    });
    const next = makeFpFile({
      "src/a.ts": { content: "// added comment\nexport function a() { return 1; }", funcs: ["a"] },
      "src/b.ts": { content: "export function b() { return 2; }", funcs: ["b"] },
      "src/c.ts": { content: "export function c() { return 3; }", funcs: ["c"] },
    });

    const plan = classifyIncrementalChange(prev, next);
    expect(plan.action).toBe("skip");
    expect(plan.cosmeticFiles).toEqual(["src/a.ts"]);
    expect(plan.affectedFiles).toEqual([]);
  });

  it("returns partial when one function changes in one file", () => {
    const prev = makeFpFile({
      "src/a.ts": { content: "export function a() {}", funcs: ["a"] },
      "src/b.ts": { content: "export function b() {}", funcs: ["b"] },
      "src/c.ts": { content: "export function c() {}", funcs: ["c"] },
    });
    const next = makeFpFile({
      "src/a.ts": { content: "export function a2() {}", funcs: ["a2"] },
      "src/b.ts": { content: "export function b() {}", funcs: ["b"] },
      "src/c.ts": { content: "export function c() {}", funcs: ["c"] },
    });

    const plan = classifyIncrementalChange(prev, next);
    expect(plan.action).toBe("partial");
    expect(plan.affectedFiles).toEqual(["src/a.ts"]);
  });

  it("returns architecture when folders are added or > 10 structural changes occur", () => {
    const base: Record<string, { content: string; funcs: string[] }> = {};
    for (let i = 0; i < 30; i++) {
      base[`src/f${i}.ts`] = { content: `export function f${i}() {}`, funcs: [`f${i}`] };
    }
    const prev = makeFpFile(base);
    const nextMap = {
      ...base,
      "src/newdir/g.ts": { content: "export function g() {}", funcs: ["g"] },
    };
    const next = makeFpFile(nextMap);

    const plan = classifyIncrementalChange(prev, next);
    expect(plan.action).toBe("architecture");
    expect(plan.foldersChanged).toBe(true);
  });

  it("returns full when more than half the files change", () => {
    const prev = makeFpFile({
      "src/a.ts": { content: "a1", funcs: ["a1"] },
      "src/b.ts": { content: "b1", funcs: ["b1"] },
      "src/c.ts": { content: "c1", funcs: ["c1"] },
    });
    const next = makeFpFile({
      "src/a.ts": { content: "a2", funcs: ["a2"] },
      "src/b.ts": { content: "b2", funcs: ["b2"] },
      "src/c.ts": { content: "c1", funcs: ["c1"] },
    });

    const plan = classifyIncrementalChange(prev, next);
    expect(plan.action).toBe("full");
  });
});
