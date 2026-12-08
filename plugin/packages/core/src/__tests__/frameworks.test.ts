import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { detectFrameworks } from "../frameworks.js";
import type { ParseResult } from "../parsers/types.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-fw-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("frameworks", () => {
  it("detects frameworks from manifests and imports", () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ dependencies: { next: "15.0.0", react: "19.0.0", express: "5.0.0" } })
    );
    fs.writeFileSync(path.join(dir, "requirements.txt"), "fastapi==0.115.0\n");

    const parseResults = new Map<string, ParseResult>([
      [
        "app.py",
        {
          symbols: [],
          imports: [{ source: "flask", specifiers: ["Flask"], line: 1 }],
          exports: [],
          calls: [],
        },
      ],
    ]);

    const detected = detectFrameworks(dir, parseResults);
    expect(detected).toEqual(["Express", "FastAPI", "Flask", "Next.js", "React"]);
  });
});
