import { useState } from "react";
import { useGraphStore } from "../store/graph-store.js";

export function PathFinderModal() {
  const {
    graph,
    pathFinderOpen,
    pathSourceId,
    pathTargetId,
    highlightedPathNodeIds,
    setPathFinderOpen,
    computePath,
    clearPath,
    focusNodeInGraph,
  } = useGraphStore();

  const [source, setSource] = useState(pathSourceId);
  const [target, setTarget] = useState(pathTargetId);
  const [searched, setSearched] = useState(false);

  if (!pathFinderOpen || !graph) return null;

  const nodes = [...graph.nodes].sort((a, b) => a.id.localeCompare(b.id, "en"));

  return (
    <div
      role="dialog"
      aria-label="Path finder"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
      onClick={() => setPathFinderOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-[var(--border-medium)] bg-[var(--bg-panel)] p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
          <h2 className="font-serif-heading text-lg text-[var(--text-primary)]">
            Path Finder
          </h2>
          <button
            type="button"
            onClick={() => setPathFinderOpen(false)}
            className="rounded border border-[var(--border-medium)] px-2 py-0.5 text-xs text-[var(--text-secondary)]"
          >
            Esc
          </button>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="block text-[var(--text-secondary)]">From node</label>
            <select
              aria-label="Path source node"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-2 text-[var(--text-primary)]"
            >
              <option value="">Select source...</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.filePath ?? n.name} ({n.type})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[var(--text-secondary)]">To node</label>
            <select
              aria-label="Path target node"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-2 text-[var(--text-primary)]"
            >
              <option value="">Select target...</option>
              {nodes.map((n) => (
                <option key={n.id} value={n.id}>
                  {n.filePath ?? n.name} ({n.type})
                </option>
              ))}
            </select>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={() => {
                computePath(source, target);
                setSearched(true);
              }}
              className="flex-1 rounded-lg bg-[var(--accent)] py-2 font-semibold text-[#0a0a0a]"
            >
              Find Shortest Path
            </button>
            <button
              type="button"
              onClick={() => {
                clearPath();
                setSearched(false);
              }}
              className="rounded-lg border border-[var(--border-medium)] px-3 py-2 text-[var(--text-secondary)]"
            >
              Clear
            </button>
          </div>

          {searched && (
            <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
              {highlightedPathNodeIds.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="font-mono text-[11px] text-[var(--accent)]">
                    Path ({highlightedPathNodeIds.length} nodes):
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {highlightedPathNodeIds.map((nid, idx) => (
                      <span key={nid} className="flex items-center gap-1">
                        {idx > 0 && <span className="text-[var(--text-muted)]">→</span>}
                        <button
                          type="button"
                          onClick={() => {
                            focusNodeInGraph(nid);
                            setPathFinderOpen(false);
                          }}
                          className="rounded border border-[var(--border-medium)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-primary)] hover:border-[var(--accent)]"
                        >
                          {nid}
                        </button>
                      </span>
                    ))}
                  </div>
                </div>
              ) : (
                <span className="text-[var(--text-secondary)]">
                  No path found between the selected nodes.
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
