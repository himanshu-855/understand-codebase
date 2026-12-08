import { useState } from "react";
import { useGraphStore } from "../store/graph-store.js";

function downloadBlob(filename: string, content: string | Blob, mime: string) {
  const blob = content instanceof Blob ? content : new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildGraphSvg(): { svg: string; width: number; height: number } | null {
  const container = document.querySelector(".react-flow");
  if (!container) return null;

  const containerRect = container.getBoundingClientRect();
  const width = Math.max(800, Math.round(containerRect.width));
  const height = Math.max(500, Math.round(containerRect.height));

  const themeEl = document.querySelector("[data-theme]") ?? document.documentElement;
  const styles = getComputedStyle(themeEl);
  const bgRoot = styles.getPropertyValue("--bg-root").trim() || "#0a0a0a";
  const bgElevated = styles.getPropertyValue("--bg-elevated").trim() || "#1a1a1a";
  const textPrimary = styles.getPropertyValue("--text-primary").trim() || "#f5f0eb";
  const accent = styles.getPropertyValue("--accent").trim() || "#d4a574";

  const elements: string[] = [];

  // 1. Copy edge paths using the React Flow viewport transform so they align with getBoundingClientRect() node coordinates
  const viewportEl = container.querySelector(".react-flow__viewport") as HTMLElement | null;
  const vpTransform = viewportEl ? getComputedStyle(viewportEl).transform : "";
  const hasTransform = vpTransform && vpTransform !== "none";
  const edgePaths = container.querySelectorAll(".react-flow__edges path.react-flow__edge-path");
  const edgeElements: string[] = [];
  for (const pathEl of edgePaths) {
    const d = pathEl.getAttribute("d");
    if (!d) continue;
    edgeElements.push(
      `<path d="${escapeXml(d)}" fill="none" stroke="${escapeXml(accent)}" stroke-opacity="0.45" stroke-width="1.5" />`
    );
  }
  if (edgeElements.length > 0) {
    if (hasTransform) {
      elements.push(`<g transform="${escapeXml(vpTransform)}">`, ...edgeElements, `</g>`);
    } else {
      elements.push(...edgeElements);
    }
  }

  // 2. Render visible nodes
  const nodeEls = container.querySelectorAll(".react-flow__node");
  for (const nodeEl of nodeEls) {
    const rect = nodeEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;
    const x = Math.round(rect.left - containerRect.left);
    const y = Math.round(rect.top - containerRect.top);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    const isContainer = nodeEl.classList.contains("react-flow__node-folderContainer");

    if (isContainer) {
      elements.push(
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="none" stroke="${escapeXml(accent)}" stroke-opacity="0.35" stroke-width="1.5" />`
      );
      continue;
    }

    const heading = nodeEl.querySelector("h3")?.textContent?.trim() ?? nodeEl.textContent?.trim().slice(0, 32) ?? "";
    elements.push(
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="12" fill="${escapeXml(bgElevated)}" stroke="${escapeXml(accent)}" stroke-opacity="0.4" stroke-width="1.5" />`
    );
    if (heading) {
      elements.push(
        `<text x="${x + 14}" y="${y + 28}" fill="${escapeXml(textPrimary)}" font-family="sans-serif" font-size="14" font-weight="600">${escapeXml(heading)}</text>`
      );
    }
  }

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${escapeXml(bgRoot)}" />`,
    ...elements,
    `</svg>`,
  ].join("\n");

  return { svg, width, height };
}

export function ExportMenu() {
  const { exportFilteredJson, graph } = useGraphStore();
  const [open, setOpen] = useState(false);
  const projectName = graph?.project.name ?? "knowledge-graph";

  function handleExportSvg() {
    const built = buildGraphSvg();
    if (!built) return;
    downloadBlob(`${projectName}.svg`, built.svg, "image/svg+xml");
    setOpen(false);
  }

  function handleExportPng() {
    const built = buildGraphSvg();
    if (!built) return;
    const img = new Image();
    const svgBlob = new Blob([built.svg], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = built.width;
      canvas.height = built.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        canvas.toBlob((blob) => {
          if (blob) downloadBlob(`${projectName}.png`, blob, "image/png");
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
    setOpen(false);
  }

  function handleExportJson() {
    downloadBlob(`${projectName}.filtered.json`, exportFilteredJson(), "application/json");
    setOpen(false);
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
      >
        Export
      </button>
      {open && (
        <div className="absolute right-0 z-50 mt-1 w-40 rounded-xl border border-[var(--border-medium)] bg-[var(--bg-elevated)] p-1 shadow-xl">
          <button
            type="button"
            onClick={handleExportPng}
            className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
          >
            Export PNG
          </button>
          <button
            type="button"
            onClick={handleExportSvg}
            className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
          >
            Export SVG
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="block w-full rounded-lg px-3 py-1.5 text-left text-xs text-[var(--text-primary)] hover:bg-[var(--bg-panel)]"
          >
            Export Filtered JSON
          </button>
        </div>
      )}
    </div>
  );
}
