/* global document */
// Saves the fully rendered home page into dist/index.html so search engines and link previews
// read real text instead of an empty <div id="root">. The app still mounts normally in browsers.
// Needs Playwright with Chromium. If it is missing, the build keeps the plain client-rendered page.
import { createServer } from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".json": "application/json", ".ico": "image/x-icon" };

let chromium;
try {
  ({ chromium } = await import("playwright"));
} catch {
  console.warn("prerender: Playwright is not installed, leaving dist/index.html as built.");
  process.exit(0);
}

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname));
  const file = join(dist, path.endsWith("/") ? path + "index.html" : path);
  try {
    if (!file.startsWith(dist)) throw new Error("outside dist");
    res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const { port } = server.address();

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Freeze the clock so entrance animations stay in their starting state. The saved page then matches
  // what the app renders on first load, and nothing flickers when the app takes over.
  await page.clock.install();
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load" });
  await page.waitForSelector("h1");
  await page.waitForTimeout(500);
  if (errors.length) throw new Error("page errors while prerendering: " + errors.join("; "));
  const html = "<!doctype html>\n" + (await page.evaluate(() => document.documentElement.outerHTML));
  if (!/<h1[\s>]/.test(html) || html.length < 5000) throw new Error("prerendered HTML looks empty");
  await writeFile(join(dist, "index.html"), html);
  console.log(`prerender: wrote dist/index.html (${(html.length / 1024).toFixed(0)} kB)`);
} finally {
  await browser.close();
  server.close();
}
