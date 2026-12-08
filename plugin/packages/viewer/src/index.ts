#!/usr/bin/env node
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { KnowledgeGraphSchema } from "@understand-codebase/core";

const MIME_TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

function safeCompareToken(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export async function startReadOnlyViewer(
  targetPath: string,
  options?: { port?: number; dashboardDist?: string }
): Promise<{ server: http.Server; url: string; port: number; token: string }> {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) {
    throw new Error(`Viewer target not found: ${resolved}`);
  }

  const stat = fs.statSync(resolved);
  if (stat.isDirectory()) {
    const serverModCandidates = [
      path.resolve(import.meta.dirname, "../skills/codebase-dashboard/server.mjs"),
      path.resolve(import.meta.dirname, "../../../skills/codebase-dashboard/server.mjs"),
    ];
    const serverModPath =
      serverModCandidates.find((p) => fs.existsSync(p)) ?? serverModCandidates[1]!;
    const mod = (await import(pathToFileURL(serverModPath).href)) as {
      startDashboardServer: (
        dir: string,
        opts?: { port?: number; dashboardDist?: string }
      ) => Promise<{ server: http.Server; url: string; port: number; token: string }>;
    };
    return mod.startDashboardServer(resolved, options);
  }

  // Standalone exported JSON file mode (no repo, no model required)
  const raw = JSON.parse(fs.readFileSync(resolved, "utf8").replace(/^\uFEFF/, "")) as unknown;
  const graph = KnowledgeGraphSchema.parse(raw);
  const token = crypto.randomBytes(24).toString("hex");
  const dashboardDist =
    options?.dashboardDist ??
    (() => {
      const candidates = [
        path.resolve(import.meta.dirname, "../dashboard"),
        path.resolve(import.meta.dirname, "../../dashboard/dist"),
      ];
      for (const c of candidates) {
        if (fs.existsSync(path.join(c, "index.html"))) return c;
      }
      return candidates[1]!;
    })();
  const distReal = fs.existsSync(dashboardDist) ? fs.realpathSync(dashboardDist) : "";

  const server = http.createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = decodeURIComponent(url.pathname);
    const queryToken = url.searchParams.get("token") ?? "";
    const headerToken =
      typeof req.headers["x-uc-token"] === "string" ? req.headers["x-uc-token"] : "";
    const providedToken = queryToken || headerToken;

    if (
      pathname === "/knowledge-graph.json" ||
      pathname === "/staleness.json" ||
      pathname === "/config.json"
    ) {
      if (!safeCompareToken(providedToken, token)) {
        res.writeHead(403, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: "Forbidden" }));
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      if (pathname === "/knowledge-graph.json") {
        res.end(JSON.stringify(graph));
      } else if (pathname === "/staleness.json") {
        res.end(JSON.stringify({ stale: false }));
      } else {
        res.end(JSON.stringify({ autoUpdate: false, outputLanguage: "en" }));
      }
      return;
    }

    const cleanRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const candidate = path.resolve(dashboardDist, cleanRel);
    if (distReal && fs.existsSync(candidate)) {
      const real = fs.realpathSync(candidate);
      const rel = path.relative(distReal, real);
      if (rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))) {
        const ext = path.extname(real).toLowerCase();
        res.writeHead(200, {
          "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
        });
        fs.createReadStream(real).pipe(res);
        return;
      }
    }

    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
  });

  await new Promise<void>((resolve) => {
    server.listen(options?.port ?? 0, "127.0.0.1", () => resolve());
  });
  const addr = server.address() as { port: number };
  const url = `http://127.0.0.1:${addr.port}/?token=${token}`;
  return { server, url, port: addr.port, token };
}

const isMain = process.argv[1]?.endsWith("index.js") || process.argv[1]?.endsWith("index.ts");
if (isMain) {
  const target = process.argv[2] ?? process.cwd();
  startReadOnlyViewer(target)
    .then(({ url }) => {
      console.log(`Read-only viewer running at ${url}`);
    })
    .catch((err) => {
      console.error("[understand-codebase-viewer] Error:", err);
      process.exit(1);
    });
}
