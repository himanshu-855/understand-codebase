import type { GraphNode } from "@understand-codebase/core/types";
import { useEffect, useMemo, useState } from "react";
import { getDashboardStrings } from "../i18n/translations.js";
import { useGraphStore } from "../store/graph-store.js";
import { COMPLEXITY_BADGE_STYLES, getLayerColor, getNodeTypeColor } from "../utils/colors.js";
import { FILE_LEVEL_TYPES, computeProjectStats } from "../utils/stats.js";

interface FolderTreeNode {
  name: string;
  fullPath: string;
  children: Map<string, FolderTreeNode>;
  fileNode?: GraphNode;
}

function buildFolderTree(nodes: readonly GraphNode[]): FolderTreeNode {
  const root: FolderTreeNode = { name: "", fullPath: "", children: new Map() };
  for (const node of nodes) {
    const filePath = node.filePath;
    if (!filePath) continue;
    const parts = filePath.split("/");
    let curr = root;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i]!;
      const nextPath = curr.fullPath ? `${curr.fullPath}/${part}` : part;
      let child = curr.children.get(part);
      if (!child) {
        child = { name: part, fullPath: nextPath, children: new Map() };
        curr.children.set(part, child);
      }
      if (i === parts.length - 1) {
        child.fileNode = node;
      }
      curr = child;
    }
  }
  return root;
}

function FolderTreeBranch({
  node,
  depth,
  selectedNodeId,
  onSelectFile,
}: {
  node: FolderTreeNode;
  depth: number;
  selectedNodeId: string | null;
  onSelectFile: (node: GraphNode) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const sortedChildren = useMemo(
    () =>
      Array.from(node.children.values()).sort((a, b) => {
        const aIsDir = a.children.size > 0 && !a.fileNode;
        const bIsDir = b.children.size > 0 && !b.fileNode;
        if (aIsDir !== bIsDir) return aIsDir ? -1 : 1;
        return a.name.localeCompare(b.name, "en");
      }),
    [node.children]
  );

  return (
    <ul className="space-y-0.5">
      {sortedChildren.map((child) => {
        const isDir = child.children.size > 0 && !child.fileNode;
        if (isDir) {
          return (
            <li key={child.fullPath}>
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                style={{ paddingLeft: `${depth * 14 + 6}px` }}
                className="flex w-full items-center gap-1.5 rounded py-1 pr-2 text-left text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
              >
                <span className="w-3 text-[10px] text-[var(--accent)]">{expanded ? "▾" : "▸"}</span>
                <span>{child.name}/</span>
              </button>
              {expanded && (
                <FolderTreeBranch
                  node={child}
                  depth={depth + 1}
                  selectedNodeId={selectedNodeId}
                  onSelectFile={onSelectFile}
                />
              )}
            </li>
          );
        }
        const fNode = child.fileNode!;
        const isSelected = fNode.id === selectedNodeId;
        return (
          <li key={fNode.id}>
            <button
              type="button"
              onClick={() => onSelectFile(fNode)}
              style={{ paddingLeft: `${depth * 14 + 20}px` }}
              className={`flex w-full items-center justify-between gap-2 rounded py-1 pr-2 text-left font-mono text-xs ${
                isSelected
                  ? "bg-[rgba(212,165,116,0.14)] text-[var(--accent)]"
                  : "text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              }`}
              title={fNode.filePath}
            >
              <span className="truncate">{child.name}</span>
              <span className="shrink-0 text-[10px] text-[var(--text-secondary)]">{fNode.type}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function Sidebar() {
  const {
    graph,
    domainGraph,
    graphMode,
    uiLanguage,
    mobileSidebarOpen,
    searchQuery,
    filterType,
    filterComplexity,
    filterLayerId,
    sidebarTab,
    selectedNodeId,
    tourActive,
    tourStepIndex,
    setSidebarTab,
    selectNode,
    jumpToCodeNode,
    drillToLayer,
    startTour,
    exitTour,
    nextTourStep,
    prevTourStep,
    focusNodeInGraph,
    openSourceViewer,
    getFilteredNodes,
  } = useGraphStore();

  const t = getDashboardStrings(uiLanguage);

  const [copiedPath, setCopiedPath] = useState(false);

  useEffect(() => {
    if (!tourActive) return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.tagName === "INPUT" || target?.tagName === "SELECT") return;
      if (e.key === "ArrowRight") {
        e.preventDefault();
        nextTourStep();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        prevTourStep();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tourActive, nextTourStep, prevTourStep]);

  const stats = useMemo(() => (graph ? computeProjectStats(graph) : null), [graph]);

  const selectedNode = useMemo(() => {
    if (graphMode === "domain" && domainGraph) {
      return domainGraph.nodes.find((n) => n.id === selectedNodeId) ?? null;
    }
    return graph?.nodes.find((n) => n.id === selectedNodeId) ?? null;
  }, [graph, domainGraph, graphMode, selectedNodeId]);

  const selectedNodeLayer = useMemo(() => {
    if (!graph || !selectedNode) return null;
    const direct = graph.layers.find((l) => l.nodeIds.includes(selectedNode.id));
    if (direct) return direct;
    if (selectedNode.filePath) {
      const parentFile = graph.nodes.find(
        (n) => n.filePath === selectedNode.filePath && n.id.endsWith(`:${selectedNode.filePath}`)
      );
      if (parentFile) {
        return graph.layers.find((l) => l.nodeIds.includes(parentFile.id)) ?? null;
      }
    }
    return null;
  }, [graph, selectedNode]);

  const containedSymbols = useMemo(() => {
    if (!graph || !selectedNode?.filePath || !selectedNode.id.endsWith(`:${selectedNode.filePath}`)) {
      return [];
    }
    return graph.nodes
      .filter(
        (n) =>
          n.filePath === selectedNode.filePath &&
          (n.type === "function" || n.type === "class")
      )
      .sort((a, b) => (a.lineRange?.[0] ?? 0) - (b.lineRange?.[0] ?? 0));
  }, [graph, selectedNode]);

  const groupedRelations = useMemo(() => {
    if (!graph || !selectedNode) return [];
    const groups: Array<{ label: string; items: Array<{ targetId: string; name: string }> }> = [
      { label: "Imports", items: [] },
      { label: "Imported by", items: [] },
      { label: "Calls", items: [] },
      { label: "Called by", items: [] },
      { label: "Tested by", items: [] },
    ];
    const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));

    for (const e of graph.edges) {
      if (e.source === selectedNode.id) {
        const name = nodesById.get(e.target)?.name ?? e.target;
        if (e.type === "imports") groups[0]!.items.push({ targetId: e.target, name });
        else if (e.type === "calls") groups[2]!.items.push({ targetId: e.target, name });
        else if (e.type === "tested_by") groups[4]!.items.push({ targetId: e.target, name });
      } else if (e.target === selectedNode.id) {
        const name = nodesById.get(e.source)?.name ?? e.source;
        if (e.type === "imports") groups[1]!.items.push({ targetId: e.source, name });
        else if (e.type === "calls") groups[3]!.items.push({ targetId: e.source, name });
      }
    }
    return groups.filter((g) => g.items.length > 0);
  }, [graph, selectedNode]);

  const fileNodes = useMemo(() => {
    if (!graph) return [];
    const hasFilter =
      searchQuery.trim().length > 0 ||
      filterType !== "all" ||
      filterComplexity !== "all" ||
      filterLayerId !== "all";
    const base = hasFilter ? getFilteredNodes() : graph.nodes;
    return base.filter(
      (n) => Boolean(n.filePath) && FILE_LEVEL_TYPES.has(n.type) && n.id.endsWith(`:${n.filePath}`)
    );
  }, [graph, searchQuery, filterType, filterComplexity, filterLayerId, getFilteredNodes]);

  const folderTree = useMemo(() => buildFolderTree(fileNodes), [fileNodes]);

  // Guided Tour Panel (DESIGN_MATCH.md §4 + DASHBOARD_SPEC.md §7)
  if (tourActive && graph && graph.tour.length > 0) {
    const step = graph.tour[tourStepIndex] ?? graph.tour[0]!;
    const total = graph.tour.length;
    const progressPct = Math.round(((tourStepIndex + 1) / total) * 100);
    const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));

    return (
      <aside
        aria-label="Guided tour sidebar"
        className="flex w-[360px] min-[1440px]:w-[400px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3">
          <span className="font-mono text-xs font-semibold tracking-wider text-[var(--accent)]">
            TOUR {tourStepIndex + 1} / {total}
          </span>
          <button
            type="button"
            onClick={exitTour}
            className="rounded-md border border-[var(--border-medium)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
          >
            Exit Tour
          </button>
        </div>

        <div className="h-1 w-full bg-[var(--bg-elevated)]">
          <div
            className="h-full bg-[var(--accent)] transition-all"
            style={{ width: `${progressPct}%` }}
          />
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <h2 className="font-serif-heading text-xl text-[var(--text-primary)]">{step.title}</h2>
          <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">{step.description}</p>

          {step.languageLesson && (
            <div className="rounded-xl border border-[rgba(212,165,116,0.18)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-primary)]">
              <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--accent)]">
                Language Note
              </div>
              <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">{step.languageLesson}</p>
            </div>
          )}

          {step.nodeIds.length > 0 && (
            <div>
              <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                REFERENCED COMPONENTS
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {step.nodeIds.map((nid) => {
                  const targetNode = nodesById.get(nid);
                  return (
                    <button
                      key={nid}
                      type="button"
                      onClick={() => focusNodeInGraph(nid)}
                      className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1 font-mono text-xs text-[#e8c49a] hover:border-[var(--accent)]"
                    >
                      {targetNode?.name ?? nid}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] p-4">
          <button
            type="button"
            disabled={tourStepIndex === 0}
            onClick={prevTourStep}
            className="flex-1 rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] py-2 text-xs font-medium text-[var(--text-primary)] disabled:opacity-40 hover:border-[var(--accent)]"
          >
            ← Previous
          </button>
          <button
            type="button"
            disabled={tourStepIndex >= total - 1}
            onClick={nextTourStep}
            className="flex-1 rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-[var(--bg-root)] disabled:opacity-40 hover:bg-[#e8c49a]"
          >
            Next →
          </button>
        </div>
      </aside>
    );
  }

  return (
    <aside
      aria-label="Details sidebar"
      className={`${
        mobileSidebarOpen ? "fixed inset-y-0 right-0 z-30 flex" : "hidden md:flex"
      } w-[360px] min-[1440px]:w-[400px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]`}
    >
      {/* Tabs: INFO and FILES with accent-tinted pill */}
      <div role="tablist" className="flex gap-2 border-b border-[var(--border-subtle)] p-2.5">
        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === "info"}
          onClick={() => setSidebarTab("info")}
          className={`flex-1 rounded-lg py-1.5 text-xs font-semibold uppercase tracking-wider transition ${
            sidebarTab === "info"
              ? "bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          {t.infoTab}
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sidebarTab === "files"}
          onClick={() => setSidebarTab("files")}
          className={`flex-1 rounded-lg py-1.5 text-xs font-semibold uppercase tracking-wider transition ${
            sidebarTab === "files"
              ? "bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
              : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          {t.filesTab} ({fileNodes.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-5 text-[13px]">
        {sidebarTab === "info" ? (
          selectedNode ? (
            <div className="space-y-4">
              {/* Type, complexity and layer badges */}
              <div className="flex flex-wrap items-center gap-2">
                <span
                  style={{ color: getNodeTypeColor(selectedNode.type) }}
                  className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 font-mono text-[11px] font-semibold uppercase"
                >
                  {selectedNode.type}
                </span>
                <span
                  style={{
                    color: COMPLEXITY_BADGE_STYLES[selectedNode.complexity].color,
                    backgroundColor: COMPLEXITY_BADGE_STYLES[selectedNode.complexity].bg,
                  }}
                  className="rounded px-2 py-0.5 font-mono text-[11px]"
                >
                  {selectedNode.complexity}
                </span>
                {selectedNodeLayer && (
                  <span className="rounded border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-[#e8c49a]">
                    {selectedNodeLayer.name}
                  </span>
                )}
              </div>

              <div>
                <h2 className="font-serif-heading break-all text-xl text-[var(--text-primary)]">
                  {selectedNode.name}
                </h2>
                {selectedNode.filePath && (
                  <div className="mt-1.5 flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate font-mono text-xs text-[var(--text-secondary)]">
                      {selectedNode.filePath}
                      {selectedNode.lineRange
                        ? `:${selectedNode.lineRange[0]}-${selectedNode.lineRange[1]}`
                        : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(selectedNode.filePath!);
                        setCopiedPath(true);
                        setTimeout(() => setCopiedPath(false), 1200);
                      }}
                      className="shrink-0 rounded border border-[var(--border-medium)] px-2 py-0.5 text-[11px] text-[var(--accent)] hover:bg-[var(--bg-elevated)]"
                    >
                      {copiedPath ? "Copied" : "Copy"}
                    </button>
                  </div>
                )}
              </div>

              {selectedNode.filePath && (
                <button
                  type="button"
                  onClick={() =>
                    void openSourceViewer(selectedNode.filePath!, selectedNode.lineRange)
                  }
                  className="w-full rounded-lg bg-[var(--accent)] py-2 text-xs font-semibold text-[var(--bg-root)] hover:bg-[#e8c49a]"
                >
                  {t.viewSource}
                </button>
              )}

              {Array.isArray(selectedNode.metadata?.linkedNodeIds) &&
                (selectedNode.metadata.linkedNodeIds as string[]).length > 0 && (
                  <div>
                    <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      {t.linkedCodeNodes.toUpperCase()}
                    </h3>
                    <ul className="mt-1.5 space-y-1">
                      {(selectedNode.metadata.linkedNodeIds as string[]).map((nid) => {
                        const codeNode = graph?.nodes.find((n) => n.id === nid);
                        return (
                          <li key={nid}>
                            <button
                              type="button"
                              onClick={() => jumpToCodeNode(nid)}
                              className="w-full truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-left font-mono text-xs text-[var(--accent)] hover:border-[var(--accent)]"
                            >
                              {codeNode ? `${codeNode.name} (${codeNode.filePath ?? nid})` : nid}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

              <div>
                <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {t.summary.toUpperCase()}
                </h3>
                <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                  {selectedNode.summary || "No summary available."}
                </p>
              </div>

              {selectedNode.tags.length > 0 && (
                <div>
                  <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    TAGS
                  </h3>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {selectedNode.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full border border-[rgba(212,165,116,0.18)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs text-[#e8c49a]"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {selectedNode.languageNotes && (
                <div>
                  <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    LANGUAGE NOTES
                  </h3>
                  <p className="mt-1 leading-relaxed text-[var(--text-secondary)]">
                    {selectedNode.languageNotes}
                  </p>
                </div>
              )}

              {containedSymbols.length > 0 && (
                <div>
                  <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    CONTAINED SYMBOLS ({containedSymbols.length})
                  </h3>
                  <ul className="mt-1.5 space-y-1">
                    {containedSymbols.map((sym) => (
                      <li key={sym.id}>
                        <button
                          type="button"
                          onClick={() =>
                            void openSourceViewer(sym.filePath!, sym.lineRange)
                          }
                          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs hover:bg-[var(--bg-elevated)]"
                        >
                          <span className="truncate font-mono text-[var(--text-primary)]">
                            <span style={{ color: getNodeTypeColor(sym.type) }}>{sym.type}</span>{" "}
                            {sym.name}
                          </span>
                          {sym.lineRange && (
                            <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                              L{sym.lineRange[0]}-{sym.lineRange[1]}
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {groupedRelations.map((group) => (
                <div key={group.label}>
                  <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    {group.label.toUpperCase()} ({group.items.length})
                  </h3>
                  <ul className="mt-1 space-y-1">
                    {group.items.map((item, idx) => (
                      <li key={`${item.targetId}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => focusNodeInGraph(item.targetId)}
                          className="w-full truncate rounded-lg px-2.5 py-1 text-left font-mono text-xs text-[#e8c49a] hover:bg-[var(--bg-elevated)]"
                        >
                          {item.name}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : graph && stats ? (
            <div className="space-y-5">
              <div>
                <h2 className="font-serif-heading text-2xl text-[var(--text-primary)]">
                  {graph.project.name}
                </h2>
                <p className="mt-1.5 leading-relaxed text-[var(--text-secondary)]">
                  {graph.project.description || "Select a layer or file to explore."}
                </p>
              </div>

              {/* 2x2 stat tiles with large accent numbers */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-[rgba(212,165,116,0.18)] bg-[var(--bg-elevated)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {t.nodes}
                  </div>
                  <div className="mt-1 font-serif-heading text-2xl text-[var(--accent)]">
                    {stats.totalNodes}
                  </div>
                </div>
                <div className="rounded-xl border border-[rgba(212,165,116,0.18)] bg-[var(--bg-elevated)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {t.edges}
                  </div>
                  <div className="mt-1 font-serif-heading text-2xl text-[var(--accent)]">
                    {stats.totalEdges}
                  </div>
                </div>
                <div className="rounded-xl border border-[rgba(212,165,116,0.18)] bg-[var(--bg-elevated)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {t.layers}
                  </div>
                  <div className="mt-1 font-serif-heading text-2xl text-[var(--accent)]">
                    {stats.totalLayers}
                  </div>
                </div>
                <div className="rounded-xl border border-[rgba(212,165,116,0.18)] bg-[var(--bg-elevated)] p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {t.types}
                  </div>
                  <div className="mt-1 font-serif-heading text-2xl text-[var(--accent)]">
                    {stats.distinctNodeTypes}
                  </div>
                </div>
              </div>

              {graph.tour.length > 0 && (
                <button
                  type="button"
                  onClick={startTour}
                  className="w-full rounded-xl border border-[var(--accent)] bg-transparent py-2.5 text-xs font-semibold text-[var(--accent)] transition hover:bg-[rgba(212,165,116,0.14)]"
                >
                  {t.startTour} ({graph.tour.length})
                </button>
              )}

              {/* Languages & frameworks */}
              {(graph.project.languages.length > 0 || graph.project.frameworks.length > 0) && (
                <div className="space-y-2">
                  <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    STACK
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {graph.project.languages.map((lang) => (
                      <span
                        key={lang}
                        className="rounded-full border border-[rgba(212,165,116,0.2)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-xs text-[var(--text-primary)]"
                      >
                        {lang}
                      </span>
                    ))}
                    {graph.project.frameworks.map((fw) => (
                      <span
                        key={fw}
                        className="rounded-full border border-[var(--accent)]/40 bg-[var(--border-subtle)] px-2.5 py-0.5 text-xs text-[#e8c49a]"
                      >
                        {fw}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Node type distribution bars */}
              <div>
                <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  NODE TYPES
                </h3>
                <div className="mt-2 space-y-1.5">
                  {stats.typeDistribution.map((item) => {
                    const pct = Math.max(
                      6,
                      Math.round((item.count / Math.max(1, stats.totalNodes)) * 100)
                    );
                    return (
                      <div key={item.type} className="space-y-0.5 text-xs">
                        <div className="flex justify-between text-[var(--text-secondary)]">
                          <span className="font-mono">{item.type}</span>
                          <span className="font-mono text-[var(--text-primary)]">{item.count}</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor: getNodeTypeColor(item.type),
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Complexity distribution */}
              <div>
                <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  COMPLEXITY
                </h3>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                  {(["simple", "moderate", "complex"] as const).map((level) => (
                    <div
                      key={level}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2"
                    >
                      <div
                        style={{ color: COMPLEXITY_BADGE_STYLES[level].color }}
                        className="font-mono font-semibold"
                      >
                        {stats.complexityDistribution[level]}
                      </div>
                      <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">{level}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Most connected files */}
              {stats.mostConnectedFiles.length > 0 && (
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                      MOST CONNECTED FILES
                    </h3>
                    <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                      avg {stats.averageConnectionsPerNode}
                    </span>
                  </div>
                  <ul className="mt-1.5 space-y-1">
                    {stats.mostConnectedFiles.map(({ node, degree }) => (
                      <li key={node.id}>
                        <button
                          type="button"
                          onClick={() => focusNodeInGraph(node.id)}
                          className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1 text-left text-xs hover:bg-[var(--bg-elevated)]"
                        >
                          <span className="truncate font-mono text-[#e8c49a]">
                            {node.filePath}
                          </span>
                          <span className="shrink-0 font-mono text-[var(--text-secondary)]">{degree}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Layer list */}
              {graph.layers.length > 0 && (
                <div>
                  <h3 className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    LAYERS
                  </h3>
                  <ul className="mt-1.5 space-y-1.5">
                    {graph.layers.map((layer, idx) => (
                      <li key={layer.id}>
                        <button
                          type="button"
                          onClick={() => drillToLayer(layer.id)}
                          className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-left transition hover:border-[var(--accent)]"
                        >
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ backgroundColor: getLayerColor(idx) }}
                            />
                            <span className="font-medium text-[var(--text-primary)]">{layer.name}</span>
                          </div>
                          {layer.description && (
                            <p className="mt-1 line-clamp-2 text-xs text-[var(--text-secondary)]">
                              {layer.description}
                            </p>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Analyzed date and short commit hash */}
              <div className="border-t border-[var(--border-subtle)] pt-3 font-mono text-[11px] text-[var(--text-muted)]">
                <div>Analyzed: {graph.project.analyzedAt.slice(0, 10)}</div>
                {graph.project.gitCommitHash && (
                  <div>Commit: {graph.project.gitCommitHash.slice(0, 7)}</div>
                )}
              </div>
            </div>
          ) : (
            <p className="text-[var(--text-secondary)]">No graph loaded.</p>
          )
        ) : fileNodes.length === 0 ? (
          <p className="text-[var(--text-secondary)]">No files match the current filter.</p>
        ) : (
          <FolderTreeBranch
            node={folderTree}
            depth={0}
            selectedNodeId={selectedNodeId}
            onSelectFile={(fNode) => {
              selectNode(fNode.id);
              if (fNode.filePath) {
                void openSourceViewer(fNode.filePath);
              }
            }}
          />
        )}
      </div>
    </aside>
  );
}
