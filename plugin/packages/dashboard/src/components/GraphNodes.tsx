import type { Complexity } from "@understand-codebase/core/types";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { COMPLEXITY_BADGE_STYLES } from "../utils/colors.js";

export interface LayerCardData extends Record<string, unknown> {
  name: string;
  description: string;
  color: string;
  fileCount: number;
  highestComplexity: Complexity;
  internalCount: number;
  searchMatchCount: number;
  dimmed?: boolean;
}

export function LayerCardNode({ data }: NodeProps) {
  const d = data as LayerCardData;
  const compStyle =
    COMPLEXITY_BADGE_STYLES[d.highestComplexity] ?? COMPLEXITY_BADGE_STYLES.simple;

  return (
    <div
      style={{ opacity: d.dimmed ? 0.25 : 1 }}
      className="group relative w-[300px] overflow-hidden rounded-xl border border-[var(--border-medium)] bg-[var(--bg-elevated)] p-4 pl-5 text-left shadow-lg transition hover:border-[var(--accent)]"
    >
      <Handle type="target" position={Position.Left} className="!bg-[var(--accent)]" />
      <div
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: d.color }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
          LAYER
        </span>
        <span
          style={{ color: compStyle.color, backgroundColor: compStyle.bg }}
          className="rounded px-1.5 py-0.5 font-mono text-[10px] font-medium"
        >
          {d.highestComplexity}
        </span>
      </div>
      <h3 className="font-serif-heading mt-1 truncate text-[17px] text-[var(--text-primary)]">
        {d.name}
      </h3>
      <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-[var(--text-secondary)]">
        {d.description || "Architectural layer."}
      </p>
      <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-xs text-[var(--text-secondary)]">
        <span>
          {d.fileCount} {d.fileCount === 1 ? "file" : "files"} · {d.internalCount} internal
        </span>
        <span className="font-medium text-[var(--accent)] opacity-0 transition group-hover:opacity-100">
          Click to explore →
        </span>
      </div>
      <Handle type="source" position={Position.Right} className="!bg-[var(--accent)]" />
    </div>
  );
}

export interface FileCardData extends Record<string, unknown> {
  name: string;
  nodeType: string;
  complexity: Complexity;
  summary: string;
  color: string;
  selected?: boolean;
  dimmed?: boolean;
}

export function FileCardNode({ data }: NodeProps) {
  const d = data as FileCardData;
  const compStyle =
    COMPLEXITY_BADGE_STYLES[d.complexity] ?? COMPLEXITY_BADGE_STYLES.simple;

  return (
    <div
      style={{ opacity: d.dimmed ? 0.25 : 1 }}
      className={`relative w-[230px] overflow-hidden rounded-xl border bg-[var(--bg-elevated)] p-3.5 pl-4 text-left shadow-md transition ${
        d.selected
          ? "border-[var(--accent)] ring-2 ring-[rgba(212,165,116,0.3)]"
          : "border-[var(--border-medium)] hover:border-[var(--accent)]"
      }`}
    >
      <Handle type="target" position={Position.Left} className="!bg-[var(--accent)]" />
      <div
        className="absolute inset-y-0 left-0 w-1"
        style={{ backgroundColor: d.color }}
      />
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          {d.nodeType}
        </span>
        <span
          style={{ color: compStyle.color, backgroundColor: compStyle.bg }}
          className="rounded px-1.5 py-0.5 font-mono text-[10px] font-medium"
        >
          {d.complexity}
        </span>
      </div>
      <h3 className="font-serif-heading mt-1 truncate text-[16px] text-[var(--text-primary)]">
        {d.name}
      </h3>
      <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-[var(--text-secondary)]">
        {d.summary || "No summary."}
      </p>
      <Handle type="source" position={Position.Right} className="!bg-[var(--accent)]" />
    </div>
  );
}

export interface PortalCardData extends Record<string, unknown> {
  name: string;
  layerName: string;
  color: string;
  dimmed?: boolean;
}

export function PortalCardNode({ data }: NodeProps) {
  const d = data as PortalCardData;
  return (
    <div
      style={{ opacity: d.dimmed ? 0.25 : 1 }}
      className="w-[200px] rounded-xl border border-dashed border-[var(--border-medium)] bg-[var(--bg-panel)] px-3 py-2 text-left transition hover:border-[var(--accent)]"
    >
      <Handle type="target" position={Position.Left} className="!bg-[var(--accent-dim)]" />
      <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)]">
        <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
        <span className="truncate">↗ {d.layerName}</span>
      </div>
      <div className="mt-0.5 truncate font-mono text-[13px] font-medium text-[var(--text-primary)]">
        {d.name}
      </div>
      <Handle type="source" position={Position.Right} className="!bg-[var(--accent-dim)]" />
    </div>
  );
}

export interface FolderContainerData extends Record<string, unknown> {
  folderName: string;
  fileCount: number;
  collapsed: boolean;
  onToggle: (folderName: string) => void;
}

export function FolderContainerNode({ data }: NodeProps) {
  const d = data as FolderContainerData;
  return (
    <div className="h-full w-full rounded-xl border border-[var(--border-medium)] bg-[var(--bg-panel)]/65 p-3">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          d.onToggle(d.folderName);
        }}
        className="pointer-events-auto flex w-full items-center justify-between gap-2 rounded px-1 py-0.5 text-left hover:bg-[var(--bg-elevated)]"
      >
        <span className="font-mono text-xs font-semibold text-[var(--accent)]">
          {d.collapsed ? "▸" : "▾"} {d.folderName}
        </span>
        <span className="font-mono text-[11px] text-[var(--text-secondary)]">
          {d.fileCount} {d.fileCount === 1 ? "file" : "files"}
        </span>
      </button>
    </div>
  );
}
