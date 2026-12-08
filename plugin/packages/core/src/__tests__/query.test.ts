import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  answerFromGraph,
  computeGitDiffOverlay,
  explainTarget,
  generateOnboardingGuide,
  getGitChangedFiles,
} from "../query.js";
import type { KnowledgeGraph } from "../types.js";

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-query-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const graph: KnowledgeGraph = {
  version: "1.0.0",
  kind: "codebase",
  project: {
    name: "sample-api",
    languages: ["TypeScript"],
    frameworks: ["Express"],
    description: "A sample TypeScript API.",
    analyzedAt: "2026-12-07T00:00:00.000Z",
    gitCommitHash: "abc1234",
  },
  nodes: [
    {
      id: "file:src/routes/todo.ts",
      type: "file",
      name: "todo.ts",
      filePath: "src/routes/todo.ts",
      lineRange: [1, 20],
      summary: "HTTP route handlers for todos.",
      tags: ["api"],
      complexity: "simple",
    },
    {
      id: "file:src/services/todo-service.ts",
      type: "file",
      name: "todo-service.ts",
      filePath: "src/services/todo-service.ts",
      lineRange: [1, 30],
      summary: "Business logic for creating and listing todos.",
      tags: ["service"],
      complexity: "moderate",
    },
    {
      id: "file:src/unrelated/billing.ts",
      type: "file",
      name: "billing.ts",
      filePath: "src/unrelated/billing.ts",
      lineRange: [1, 50],
      summary: "Stripe invoice webhook processor.",
      tags: ["payments"],
      complexity: "complex",
    },
  ],
  edges: [
    {
      source: "file:src/routes/todo.ts",
      target: "file:src/services/todo-service.ts",
      type: "imports",
      direction: "forward",
      weight: 0.7,
    },
  ],
  layers: [
    { id: "layer:api", name: "API", description: "Routes", nodeIds: ["file:src/routes/todo.ts"] },
    {
      id: "layer:service",
      name: "Service",
      description: "Logic",
      nodeIds: ["file:src/services/todo-service.ts"],
    },
    {
      id: "layer:billing",
      name: "Billing",
      description: "Payments",
      nodeIds: ["file:src/unrelated/billing.ts"],
    },
  ],
  tour: [
    {
      order: 1,
      title: "Routes",
      description: "Start at todo routes.",
      nodeIds: ["file:src/routes/todo.ts"],
    },
  ],
};

describe("query, explain, diff, onboard", () => {
  it("chat cites file paths with line numbers, excludes unrelated nodes, and says when graph has no answer", () => {
    const res = answerFromGraph(graph, "Where is todo business logic?");
    expect(res.citedFiles).toContain("src/services/todo-service.ts");
    expect(res.answer).toContain("src/services/todo-service.ts:1-30");
    expect(res.answer).not.toContain("billing.ts");

    const noAnswer = answerFromGraph(graph, "quantum entanglement compiler");
    expect(noAnswer.matchedNodes).toEqual([]);
    expect(noAnswer.answer).toContain("No matching components were found");
  });

  it("explain cites line numbers, excludes unrelated nodes, and returns null when missing", () => {
    const res = explainTarget(graph, "src/routes/todo.ts");
    expect(res?.node.id).toBe("file:src/routes/todo.ts");
    expect(res?.markdown).toContain("1–20");
    expect(res?.markdown).not.toContain("billing.ts");

    expect(explainTarget(graph, "nonexistent.ts")).toBeNull();
  });

  it("diff includes staged, unstaged, and untracked files in git", () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, "src", "newdir"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "committed.ts"), "export const a = 1;\n");
    execFileSync("git", ["init"], { cwd: dir });
    execFileSync("git", ["config", "user.email", "test@example.com"], { cwd: dir });
    execFileSync("git", ["config", "user.name", "Test"], { cwd: dir });
    execFileSync("git", ["add", "."], { cwd: dir });
    execFileSync("git", ["commit", "-m", "init"], { cwd: dir });

    // 1. Staged file
    fs.writeFileSync(path.join(dir, "src", "staged.ts"), "export const s = 1;\n");
    execFileSync("git", ["add", "src/staged.ts"], { cwd: dir });
    // 2. Unstaged modification
    fs.writeFileSync(path.join(dir, "src", "committed.ts"), "export const a = 2;\n");
    // 3. Untracked file in nested directory
    fs.writeFileSync(path.join(dir, "src", "newdir", "untracked.ts"), "export const u = 1;\n");

    const changed = getGitChangedFiles(dir);
    expect(changed).toEqual([
      "src/committed.ts",
      "src/newdir/untracked.ts",
      "src/staged.ts",
    ]);

    const overlay = computeGitDiffOverlay(".", graph, ["src/services/todo-service.ts"]);
    expect(overlay.directlyAffectedNodeIds).toEqual(["file:src/services/todo-service.ts"]);
    expect(overlay.impactedNodeIds).toEqual([
      "file:src/routes/todo.ts",
      "file:src/services/todo-service.ts",
    ]);
  });

  it("generates a Markdown onboarding guide", () => {
    const md = generateOnboardingGuide(graph);
    expect(md).toContain("# sample-api — Onboarding Guide");
    expect(md).toContain("Express");
    expect(md).toContain("Guided Reading Order");
  });
});
