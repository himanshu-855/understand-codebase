import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { checkGraphStaleness, getUcDir, readJsonIfExists, writeJsonAtomic } from "../../packages/core/dist/index.js";

const DEFAULT_DASHBOARD_DIST = (() => {
  const candidates = [
    path.resolve(import.meta.dirname, "../../dashboard"),
    path.resolve(import.meta.dirname, "../../packages/dashboard/dist"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "index.html"))) return c;
  }
  return candidates[1];
})();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const DATA_JSON_FILES = new Map([
  ["/knowledge-graph.json", "knowledge-graph.json"],
  ["/meta.json", "meta.json"],
  ["/config.json", "config.json"],
  ["/code-lessons.json", "code-lessons.json"],
  ["/domain-graph.json", "domain-graph.json"],
  ["/diff-overlay.json", "diff-overlay.json"],
]);

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify(payload));
}

function isInsideRoot(rootRealPath, candidateRealPath) {
  const rel = path.relative(rootRealPath, candidateRealPath);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

function readTokenFromRequest(req, url) {
  const queryToken = url.searchParams.get("token");
  if (queryToken) {
    return queryToken;
  }
  const headerToken = req.headers["x-uc-token"];
  if (typeof headerToken === "string" && headerToken.length > 0) {
    return headerToken;
  }
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.startsWith("Bearer ")) {
    return auth.slice("Bearer ".length).trim();
  }
  return "";
}

function safeCompareToken(provided, expected) {
  if (!provided || !expected) {
    return false;
  }
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function redactEnvContent(content) {
  const keys = [];
  for (const line of content.split(/\r?\n/)) {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
    if (match?.[1]) {
      keys.push(`${match[1]}=<redacted>`);
    }
  }
  return keys.join("\n");
}

const allowedPathsCache = new Map();

function loadAllowedFilePaths(ucDir) {
  const graphPath = path.join(ucDir, "knowledge-graph.json");
  if (!fs.existsSync(graphPath)) {
    return new Set();
  }
  try {
    const stat = fs.statSync(graphPath);
    const cached = allowedPathsCache.get(graphPath);
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) {
      return cached.allowed;
    }
    const graph = JSON.parse(fs.readFileSync(graphPath, "utf8"));
    const allowed = new Set();
    for (const node of graph.nodes ?? []) {
      if (typeof node.filePath === "string" && node.filePath.length > 0) {
        allowed.add(node.filePath.replace(/\\/g, "/"));
      }
    }
    allowedPathsCache.set(graphPath, { mtimeMs: stat.mtimeMs, size: stat.size, allowed });
    return allowed;
  } catch {
    return new Set();
  }
}

export function createDashboardServer(targetDir, options = {}) {
  const resolvedRoot = path.resolve(targetDir);
  const rootRealPath = fs.realpathSync(resolvedRoot);
  const ucDir = path.join(resolvedRoot, ".uc");
  const dashboardDist = options.dashboardDist ?? DEFAULT_DASHBOARD_DIST;
  const token = options.token ?? crypto.randomBytes(24).toString("hex");

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url ?? "/", "http://127.0.0.1");
    const pathname = reqUrl.pathname;

    const isDataRoute =
      DATA_JSON_FILES.has(pathname) ||
      pathname === "/staleness.json" ||
      pathname === "/file-content.json";

    if (isDataRoute) {
      const providedToken = readTokenFromRequest(req, reqUrl);
      if (!safeCompareToken(providedToken, token)) {
        sendJson(res, 403, { error: "Forbidden: missing or invalid token" });
        return;
      }

      if (DATA_JSON_FILES.has(pathname)) {
        const fileName = DATA_JSON_FILES.get(pathname);
        const filePath = path.join(ucDir, fileName);
        if (!fs.existsSync(filePath)) {
          if (pathname === "/knowledge-graph.json") {
            sendJson(res, 404, { error: `${fileName} not found` });
          } else {
            res.writeHead(204, { "Cache-Control": "no-store" });
            res.end();
          }
          return;
        }
        try {
          const raw = fs.readFileSync(filePath, "utf8");
          res.writeHead(200, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          });
          res.end(raw);
        } catch (err) {
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : "Failed to read file",
          });
        }
        return;
      }

      if (pathname === "/staleness.json") {
        sendJson(res, 200, checkGraphStaleness(resolvedRoot));
        return;
      }

      if (pathname === "/file-content.json") {
        const requested = reqUrl.searchParams.get("path") ?? "";
        const normalized = requested.replace(/\\/g, "/").replace(/^\.\//, "");

        if (
          normalized.length === 0 ||
          path.isAbsolute(normalized) ||
          normalized.split("/").includes("..")
        ) {
          sendJson(res, 403, { error: "Forbidden: invalid path" });
          return;
        }

        const allowedPaths = loadAllowedFilePaths(ucDir);
        if (!allowedPaths.has(normalized)) {
          sendJson(res, 403, { error: "Forbidden: file not in knowledge graph" });
          return;
        }

        const absTarget = path.resolve(resolvedRoot, normalized);
        if (!fs.existsSync(absTarget)) {
          sendJson(res, 404, { error: "File not found on disk" });
          return;
        }

        try {
          const realTarget = fs.realpathSync(absTarget);
          if (!isInsideRoot(rootRealPath, realTarget)) {
            sendJson(res, 403, { error: "Forbidden: symlink leaves project root" });
            return;
          }
          const rawContent = fs.readFileSync(realTarget, "utf8");
          const base = path.posix.basename(normalized).toLowerCase();
          const content =
            base === ".env" || base.startsWith(".env.")
              ? redactEnvContent(rawContent)
              : rawContent;
          sendJson(res, 200, { path: normalized, content });
        } catch (err) {
          sendJson(res, 500, {
            error: err instanceof Error ? err.message : "Failed to read file",
          });
        }
        return;
      }
    }

    // Static dashboard assets
    const cleanRel = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
    const staticCandidate = path.resolve(dashboardDist, cleanRel);
    const distReal = fs.existsSync(dashboardDist) ? fs.realpathSync(dashboardDist) : "";

    let fileToServe = "";
    if (distReal && fs.existsSync(staticCandidate)) {
      const staticReal = fs.realpathSync(staticCandidate);
      if (isInsideRoot(distReal, staticReal) && fs.statSync(staticReal).isFile()) {
        fileToServe = staticReal;
      }
    }
    if (!fileToServe && distReal) {
      const indexFallback = path.join(dashboardDist, "index.html");
      if (fs.existsSync(indexFallback)) {
        fileToServe = indexFallback;
      }
    }

    if (!fileToServe) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Dashboard bundle not found. Run `pnpm build` first.");
      return;
    }

    const ext = path.extname(fileToServe).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME_TYPES[ext] ?? "application/octet-stream",
    });
    fs.createReadStream(fileToServe).pipe(res);
  });

  return { server, token };
}

export async function startDashboardServer(targetDir = ".", options = {}) {
  const basePort = options.port ?? 0;
  const maxAttempts = basePort === 0 ? 1 : 20;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const candidatePort = basePort === 0 ? 0 : basePort + attempt;
    const { server, token } = createDashboardServer(targetDir, options);
    try {
      await new Promise((resolve, reject) => {
        const onError = (err) => {
          server.removeListener("listening", onListening);
          reject(err);
        };
        const onListening = () => {
          server.removeListener("error", onError);
          resolve();
        };
        server.once("error", onError);
        server.once("listening", onListening);
        server.listen(candidatePort, "127.0.0.1");
      });

      const address = server.address();
      const actualPort = typeof address === "object" && address ? address.port : candidatePort;
      const url = `http://127.0.0.1:${actualPort}/?token=${token}`;
      return { server, token, port: actualPort, url };
    } catch (err) {
      try {
        server.close();
      } catch {
        // ignore
      }
      const code = err && typeof err === "object" && "code" in err ? err.code : "";
      if (code === "EADDRINUSE" && attempt + 1 < maxAttempts) {
        continue;
      }
      if (code === "EADDRINUSE") {
        throw new Error(
          `Ports ${basePort}-${basePort + maxAttempts - 1} are all in use (EADDRINUSE).`
        );
      }
      throw err;
    }
  }

  throw new Error(`Unable to bind dashboard server starting at port ${basePort}.`);
}

function isServerResponsive(meta) {
  if (!meta?.url) return Promise.resolve(false);
  return new Promise((resolve) => {
    const req = http.get(
      meta.url.replace("/?", "/staleness.json?"),
      { timeout: 2000 },
      (res) => {
        res.resume();
        resolve(res.statusCode !== undefined && res.statusCode >= 200 && res.statusCode < 300);
      }
    );
    req.on("timeout", () => {
      req.destroy();
      resolve(false);
    });
    req.on("error", () => resolve(false));
  });
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const args = process.argv.slice(2);
  let targetDir = ".";
  let port = 4173;
  let foreground = false;
  let stop = false;
  let daemonChild = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--port" && i + 1 < args.length) {
      port = Number(args[++i]) || 4173;
    } else if (arg === "--foreground") {
      foreground = true;
    } else if (arg === "--stop") {
      stop = true;
    } else if (arg === "--daemon-child") {
      daemonChild = true;
    } else if (!arg.startsWith("-")) {
      targetDir = arg;
    }
  }

  const resolvedTarget = path.resolve(targetDir);
  const ucDir = getUcDir(resolvedTarget);
  const serverJsonPath = path.join(ucDir, "server.json");

  if (stop) {
    const meta = readJsonIfExists(serverJsonPath);
    if (meta?.pid) {
      try {
        process.kill(meta.pid, "SIGTERM");
      } catch {
        // Process already exited
      }
    }
    fs.rmSync(serverJsonPath, { force: true });
    console.log("[understand-codebase] Dashboard server stopped.");
    process.exit(0);
  }

  if (!foreground && !daemonChild) {
    const existingMeta = readJsonIfExists(serverJsonPath);
    if (existingMeta && (await isServerResponsive(existingMeta))) {
      console.log(`Understand Codebase dashboard running at ${existingMeta.url}`);
      process.exit(0);
    }

    fs.rmSync(serverJsonPath, { force: true });
    const child = spawn(
      process.execPath,
      [
        path.resolve(process.argv[1]),
        resolvedTarget,
        "--port",
        String(port),
        "--daemon-child",
      ],
      {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
      }
    );
    let childExited = false;
    child.once("exit", () => {
      childExited = true;
    });
    child.unref();

    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
      const meta = readJsonIfExists(serverJsonPath);
      if (meta && (await isServerResponsive(meta))) {
        console.log(`Understand Codebase dashboard running at ${meta.url}`);
        process.exit(0);
      }
      if (childExited) break;
      await delay(50);
    }

    console.error(`Failed to start dashboard server on ports ${port}-${port + 19}.`);
    process.exit(1);
  }

  startDashboardServer(resolvedTarget, { port })
    .then(({ server, token, port: actualPort, url }) => {
      writeJsonAtomic(serverJsonPath, {
        pid: process.pid,
        port: actualPort,
        token,
        url,
        targetDir: resolvedTarget,
      });
      const cleanupMeta = () => {
        fs.rmSync(serverJsonPath, { force: true });
        server.close(() => process.exit(0));
      };
      process.once("SIGINT", cleanupMeta);
      process.once("SIGTERM", cleanupMeta);
      if (foreground) {
        console.log(`Understand Codebase dashboard running at ${url}`);
      }
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
