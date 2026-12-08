import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  buildFileGraph,
  computeLineComplexity,
  extractEnvKeys,
  scanRepository,
} from "../scanner.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-scan-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("scanner", () => {
  it("computes complexity thresholds accurately", () => {
    expect(computeLineComplexity(0)).toBe("simple");
    expect(computeLineComplexity(49)).toBe("simple");
    expect(computeLineComplexity(50)).toBe("moderate");
    expect(computeLineComplexity(200)).toBe("moderate");
    expect(computeLineComplexity(201)).toBe("complex");
  });

  it("extracts only key names from .env files without values", () => {
    const keys = extractEnvKeys("API_KEY=supersecret\n# comment\nexport DB_URL=postgres://x\n");
    expect(keys).toEqual(["API_KEY", "DB_URL"]);
  });

  it("scans files deterministically, respects ignores, and builds a valid file graph", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.mkdirSync(path.join(dir, "node_modules", "pkg"), { recursive: true });

    fs.writeFileSync(path.join(dir, "src", "a.ts"), "export const a = 1;\n");
    fs.writeFileSync(
      path.join(dir, "src", "b.py"),
      Array.from({ length: 60 }, (_, i) => `x_${i} = ${i}`).join("\n")
    );
    fs.writeFileSync(path.join(dir, "node_modules", "pkg", "index.js"), "module.exports = {};\n");
    fs.writeFileSync(path.join(dir, ".env"), "SECRET_TOKEN=do_not_leak\n");

    const result = scanRepository(dir);
    expect(result.files.map((f) => f.path)).toEqual([".env", "src/a.ts", "src/b.py"]);
    expect(result.languages).toEqual(["env", "Python", "TypeScript"]);

    const envFile = result.files.find((f) => f.path === ".env");
    expect(envFile?.envKeys).toEqual(["SECRET_TOKEN"]);

    const graph = buildFileGraph(result, {
      analyzedAt: "2026-12-07T00:00:00.000Z",
      gitCommitHash: "",
    });
    expect(graph.nodes).toHaveLength(3);
    expect(graph.nodes.find((n) => n.id === "file:src/a.ts")?.complexity).toBe("simple");
    expect(graph.nodes.find((n) => n.id === "file:src/b.py")?.complexity).toBe("moderate");
    expect(JSON.stringify(graph)).not.toContain("do_not_leak");
  });
});
