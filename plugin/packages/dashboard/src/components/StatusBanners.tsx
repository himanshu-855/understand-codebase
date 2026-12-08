import { getDashboardStrings } from "../i18n/translations.js";
import { useGraphStore } from "../store/graph-store.js";

export function StatusBanners() {
  const { loading, error, stale, graph, uiLanguage } = useGraphStore();
  const t = getDashboardStrings(uiLanguage);

  if (loading) {
    return (
      <div
        role="status"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-5 py-2 text-xs text-[var(--accent)]"
      >
        Loading...
      </div>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="border-b border-rose-800 bg-rose-950/80 px-5 py-2 text-xs text-rose-200"
      >
        {error}
      </div>
    );
  }

  if (graph && graph.nodes.length === 0) {
    return (
      <div
        role="status"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-panel)] px-5 py-2 text-xs text-[var(--text-secondary)]"
      >
        {t.noGraph}
      </div>
    );
  }

  if (stale) {
    return (
      <div
        role="status"
        className="border-b border-amber-700/60 bg-amber-950/60 px-5 py-2 text-xs text-amber-200"
      >
        {t.staleWarning}
      </div>
    );
  }

  return null;
}
