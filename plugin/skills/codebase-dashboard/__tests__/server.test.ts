import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { startDashboardServer } from "../server.mjs";

const SERVER_MJS = path.resolve(import.meta.dirname, "../server.mjs");

const tempDirs: string[] = [];
const openServers: Array<{ close: (cb: () => void) => void }> = [];

function makeTempProject(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-srv-"));
  tempDirs.push(dir);
  fs.mkdirSync(path.join(dir, ".uc"), { recursive: true });
  fs.mkdirSync(path.join(dir, "src"), { recursive: true });

  fs.writeFileSync(path.join(dir, "src", "index.ts"), "export const ok = true;\n");
  fs.writeFileSync(path.join(dir, "src", "unlisted.ts"), "export const secret = 1;\n");
  fs.writeFileSync(path.join(dir, ".env"), "API_KEY=do_not_expose\n");

  fs.writeFileSync(
    path.join(dir, ".uc", "knowledge-graph.json"),
    JSON.stringify({
      version: "1.0.0",
      kind: "codebase",
      project: {
        name: "srv-test",
        languages: ["TypeScript"],
        frameworks: [],
        description: "Test",
        analyzedAt: "2026-12-07T00:00:00.000Z",
        gitCommitHash: "",
      },
      nodes: [
        {
          id: "file:src/index.ts",
          type: "file",
          name: "index.ts",
          filePath: "src/index.ts",
          summary: "Entry",
          tags: [],
          complexity: "simple",
        },
        {
          id: "config:.env",
          type: "config",
          name: ".env",
          filePath: ".env",
          summary: "Env",
          tags: [],
          complexity: "simple",
        },
      ],
      edges: [],
      layers: [],
      tour: [],
    })
  );
  fs.writeFileSync(
    path.join(dir, ".uc", "meta.json"),
    JSON.stringify({ analyzedAt: "2026-12-07T00:00:00.000Z", gitCommitHash: "", fileCount: 2 })
  );

  return dir;
}

afterEach(async () => {
  for (const srv of openServers.splice(0)) {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("dashboard local server", () => {
  it("requires token on all data routes (403 without token) and enforces file allowlist + traversal checks", async () => {
    const dir = makeTempProject();
    const { server, token, port } = await startDashboardServer(dir);
    openServers.push(server);

    const base = `http://127.0.0.1:${port}`;

    // Missing token -> 403
    const noTokenGraph = await fetch(`${base}/knowledge-graph.json`);
    expect(noTokenGraph.status).toBe(403);

    const wrongTokenFile = await fetch(`${base}/file-content.json?path=src/index.ts&token=wrong`);
    expect(wrongTokenFile.status).toBe(403);

    // Multi-byte UTF-8 token with same UTF-16 character length as expected token -> 403 (no RangeError crash)
    const multiByteToken = encodeURIComponent("é".repeat(token.length));
    const multiByteRes = await fetch(`${base}/knowledge-graph.json?token=${multiByteToken}`);
    expect(multiByteRes.status).toBe(403);

    // Valid token -> 200 on graph, meta, staleness, and graph-listed file
    const okGraph = await fetch(`${base}/knowledge-graph.json?token=${token}`);
    expect(okGraph.status).toBe(200);
    const graphJson = (await okGraph.json()) as { project: { name: string } };
    expect(graphJson.project.name).toBe("srv-test");

    const okStale = await fetch(`${base}/staleness.json?token=${token}`);
    expect(okStale.status).toBe(200);

    const okFile = await fetch(`${base}/file-content.json?path=src/index.ts&token=${token}`);
    expect(okFile.status).toBe(200);
    const fileJson = (await okFile.json()) as { content: string };
    expect(fileJson.content).toContain("export const ok = true;");

    // .env values are redacted
    const envFile = await fetch(`${base}/file-content.json?path=.env&token=${token}`);
    expect(envFile.status).toBe(200);
    const envJson = (await envFile.json()) as { content: string };
    expect(envJson.content).not.toContain("do_not_expose");
    expect(envJson.content).toContain("API_KEY=");

    // Unlisted file & traversal -> 403
    const unlisted = await fetch(`${base}/file-content.json?path=src/unlisted.ts&token=${token}`);
    expect(unlisted.status).toBe(403);

    const traversal = await fetch(`${base}/file-content.json?path=../secret.txt&token=${token}`);
    expect(traversal.status).toBe(403);
  });

  it("rejects symlinks that leave the project root", async () => {
    const dir = makeTempProject();
    const outsideDir = fs.mkdtempSync(path.join(os.tmpdir(), "uc-outside-"));
    tempDirs.push(outsideDir);
    const outsideFile = path.join(outsideDir, "outside.ts");
    fs.writeFileSync(outsideFile, "export const leaked = true;\n");

    const linkPath = path.join(dir, "src", "escape.ts");
    try {
      fs.symlinkSync(outsideFile, linkPath, "file");
    } catch {
      // On Windows without Developer Mode, symlink creation may require privileges; skip gracefully if EPERM
      return;
    }

    const graphPath = path.join(dir, ".uc", "knowledge-graph.json");
    const graph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
    graph.nodes.push({
      id: "file:src/escape.ts",
      type: "file",
      name: "escape.ts",
      filePath: "src/escape.ts",
      summary: "Escape",
      tags: [],
      complexity: "simple",
    });
    fs.writeFileSync(graphPath, JSON.stringify(graph));

    const { server, token, port } = await startDashboardServer(dir);
    openServers.push(server);

    const res = await fetch(
      `http://127.0.0.1:${port}/file-content.json?path=src/escape.ts&token=${token}`
    );
    expect(res.status).toBe(403);
  });

  it("starts detached in background, prints URL and exits 0, reuses .uc/server.json, retries busy ports, and stops with --stop", async () => {
    const dir = makeTempProject();

    // Occupy an ephemeral port so server.mjs --port <busyPort> must retry to busyPort + 1
    const blocker = http.createServer((_req, res) => res.end("busy"));
    await new Promise<void>((resolve) => blocker.listen(0, "127.0.0.1", () => resolve()));
    const busyPort = (blocker.address() as { port: number }).port;
    openServers.push(blocker);

    try {
      // 1. First launch (with timeout 8000): starts in background, prints URL, exits 0
      const r1 = spawnSync(
        process.execPath,
        [SERVER_MJS, dir, "--port", String(busyPort)],
        { encoding: "utf8", timeout: 15000 }
      );
      expect(r1.status, `stdout=${r1.stdout}\nstderr=${r1.stderr}\nerr=${String(r1.error)}\nhasServerJson=${fs.existsSync(path.join(dir, ".uc", "server.json"))}`).toBe(0);
      const urlMatch1 = /http:\/\/127\.0\.0\.1:(\d+)\/\?token=([a-f0-9]+)/.exec(r1.stdout);
      expect(urlMatch1).not.toBeNull();
      const launchedPort = Number(urlMatch1![1]);
      expect(launchedPort).toBeGreaterThan(busyPort);
      expect(launchedPort).toBeLessThanOrEqual(busyPort + 20);

      // .uc/server.json exists and background server responds
      const serverJsonPath = path.join(dir, ".uc", "server.json");
      expect(fs.existsSync(serverJsonPath)).toBe(true);
      const serverMeta = JSON.parse(fs.readFileSync(serverJsonPath, "utf8")) as {
        pid: number;
        port: number;
        url: string;
      };
      expect(serverMeta.port).toBe(launchedPort);
      expect(serverMeta.pid).toBeGreaterThan(0);

      const liveRes = await fetch(`${serverMeta.url.replace("/?", "/knowledge-graph.json?")}`);
      expect(liveRes.status).toBe(200);

      // 2. Second launch for same project: prints same URL and exits 0 without starting another
      const r2 = spawnSync(
        process.execPath,
        [SERVER_MJS, dir, "--port", String(busyPort)],
        { encoding: "utf8", timeout: 15000 }
      );
      expect(r2.status).toBe(0);
      expect(r2.stdout).toContain(serverMeta.url);

      // 3. --stop shuts down background server and removes .uc/server.json
      const rStop = spawnSync(
        process.execPath,
        [SERVER_MJS, dir, "--stop"],
        { encoding: "utf8", timeout: 15000 }
      );
      expect(rStop.status).toBe(0);
      expect(fs.existsSync(serverJsonPath)).toBe(false);
    } finally {
      // Ensure cleanup even on failure
      spawnSync(process.execPath, [SERVER_MJS, dir, "--stop"], { encoding: "utf8", timeout: 3000 });
    }
  }, 30000);
});
