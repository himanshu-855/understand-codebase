import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createIgnoreFilter } from "../ignore.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-ignore-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("ignore", () => {
  it("ignores built-in defaults", () => {
    const dir = makeTempDir();
    const filter = createIgnoreFilter(dir);

    expect(filter.isIgnored("node_modules", true)).toBe(true);
    expect(filter.isIgnored("node_modules/pkg/index.js")).toBe(true);
    expect(filter.isIgnored(".git", true)).toBe(true);
    expect(filter.isIgnored(".uc", true)).toBe(true);
    expect(filter.isIgnored(".venv", true)).toBe(true);
    expect(filter.isIgnored("dist/index.js")).toBe(true);
    expect(filter.isIgnored("package-lock.json")).toBe(true);
    expect(filter.isIgnored("assets/logo.png")).toBe(true);
    expect(filter.isIgnored("src/index.ts")).toBe(false);
  });

  it("applies .gitignore, .uc/.ucignore, .ucignore, and --exclude in order (later wins)", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, ".uc"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".gitignore"), "secret/\n*.gen.ts\n");
    fs.writeFileSync(path.join(dir, ".uc", ".ucignore"), "!keep.gen.ts\ninternal/*\n");
    fs.writeFileSync(path.join(dir, ".ucignore"), "docs/draft.md\n");

    const filter = createIgnoreFilter(dir, ["!internal/public.ts", "tmp/**"]);

    expect(filter.isIgnored("secret/key.txt")).toBe(true);
    expect(filter.isIgnored("foo.gen.ts")).toBe(true);
    expect(filter.isIgnored("keep.gen.ts")).toBe(false);
    expect(filter.isIgnored("internal/private.ts")).toBe(true);
    expect(filter.isIgnored("internal/public.ts")).toBe(false);
    expect(filter.isIgnored("docs/draft.md")).toBe(true);
    expect(filter.isIgnored("tmp/scratch.ts")).toBe(true);
  });
});
