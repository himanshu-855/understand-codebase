import { LANGUAGE_OPTIONS } from "@understand-codebase/core/i18n";
import {
  COMPLEXITY_LEVELS,
  NODE_TYPES,
  type Complexity,
  type GraphNode,
  type NodeType,
  type OutputLanguage,
} from "@understand-codebase/core/types";
import { useMemo, useState } from "react";
import { getDashboardStrings } from "../i18n/translations.js";
import {
  useGraphStore,
  type DashboardTheme,
  type GraphMode,
  type PersonaMode,
  type ViewMode,
} from "../store/graph-store.js";
import { getLayerColor } from "../utils/colors.js";
import { ExportMenu } from "./ExportMenu.js";

const VIEW_MODES: ReadonlyArray<{ id: ViewMode; label: string }> = [
  { id: "overview", label: "Overview" },
  { id: "learn", label: "Learn" },
  { id: "deep-dive", label: "Deep Dive" },
];

const TYPE_ICONS: Partial<Record<NodeType, string>> = {
  file: "FILE",
  function: "FN",
  class: "CLS",
  config: "CFG",
  document: "DOC",
  service: "SVC",
  table: "TBL",
  endpoint: "API",
};

export function SearchFilterBar() {
  const {
    graph,
    domainGraph,
    graphMode,
    uiLanguage,
    viewMode,
    persona,
    theme,
    semanticMode,
    showClasses,
    showDiffOverlay,
    diffOverlay,
    filterPanelOpen,
    selectedLayerId,
    searchQuery,
    filterType,
    filterComplexity,
    filterLayerId,
    algorithm,
    setGraphMode,
    setUiLanguage,
    setViewMode,
    setPersona,
    setTheme,
    toggleSemanticMode,
    setShowClasses,
    toggleDiffOverlay,
    toggleFilterPanel,
    setPathFinderOpen,
    setHelpOpen,
    toggleMobileSidebar,
    drillToLayers,
    drillToLayer,
    drillToFile,
    selectNode,
    setSearchQuery,
    setFilterType,
    setFilterComplexity,
    setFilterLayerId,
    setAlgorithm,
    getFilteredNodes,
  } = useGraphStore();

  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const searchResults = useMemo(() => {
    if (!graph || searchQuery.trim().length === 0) return [];
    return getFilteredNodes().slice(0, 8);
  }, [graph, searchQuery, filterType, filterComplexity, filterLayerId, getFilteredNodes]);

  const layerByNodeId = useMemo(() => {
    const map = new Map<string, string>();
    for (const layer of graph?.layers ?? []) {
      for (const nid of layer.nodeIds) {
        if (!map.has(nid)) map.set(nid, layer.id);
      }
    }
    return map;
  }, [graph]);

  function handleSelectResult(node: GraphNode) {
    setDropdownOpen(false);
    const layerId = layerByNodeId.get(node.id);
    if (layerId) {
      drillToLayer(layerId);
    } else if (node.filePath) {
      drillToFile(node.filePath);
    }
    selectNode(node.id);
  }

  const t = getDashboardStrings(uiLanguage);
  const viewModeLabels: Record<ViewMode, string> = {
    overview: t.overview,
    learn: t.learn,
    "deep-dive": t.deepDive,
  };

  return (
    <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      {/* Header row (~64px on desktop, wraps cleanly on narrow mobile) */}
      <div className="flex min-h-16 flex-wrap items-center justify-between gap-2 px-4 py-2 sm:gap-4 sm:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
          <h1 className="font-serif-heading truncate text-xl text-[var(--text-primary)]">
            {graph?.project.name ?? "Understand Codebase"}
          </h1>

          <span className="hidden h-5 w-px bg-[var(--border-medium)] sm:inline-block" aria-hidden="true" />

          {/* Structural / Domain switch (shown only when a domain graph exists) */}
          {domainGraph && (
            <div
              role="group"
              aria-label="Graph perspective"
              className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
            >
              {(
                [
                  { id: "structural", label: t.structural },
                  { id: "domain", label: t.domain },
                ] as const satisfies ReadonlyArray<{ id: GraphMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={graphMode === opt.id}
                  onClick={() => setGraphMode(opt.id)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                    graphMode === opt.id
                      ? "bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Segmented control: Overview / Learn / Deep Dive */}
          <div
            role="group"
            aria-label="View mode"
            className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
          >
            {VIEW_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={viewMode === m.id}
                onClick={() => setViewMode(m.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition sm:px-3 ${
                  viewMode === m.id
                    ? "bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {viewModeLabels[m.id]}
              </button>
            ))}
          </div>

          {/* Detail toggle: Files / +Classes */}
          <div
            role="group"
            aria-label="Detail level"
            className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-0.5"
          >
            <button
              type="button"
              aria-pressed={!showClasses}
              onClick={() => setShowClasses(false)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                !showClasses
                  ? "bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t.files}
            </button>
            <button
              type="button"
              aria-pressed={showClasses}
              onClick={() => setShowClasses(true)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
                showClasses
                  ? "bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t.plusClasses}
            </button>
          </div>
        </div>

        {/* Right actions: Path, Diff, Export, Persona, Theme, Language, Filter, Help, Mobile Sidebar */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => setPathFinderOpen(true)}
            className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent)]"
          >
            {t.path}
          </button>
          {diffOverlay && (
            <button
              type="button"
              aria-pressed={showDiffOverlay}
              onClick={toggleDiffOverlay}
              className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                showDiffOverlay
                  ? "border-[var(--accent)] bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
                  : "border-[var(--border-medium)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
              }`}
            >
              Diff ({diffOverlay.changedFiles.length})
            </button>
          )}
          <ExportMenu />
          <select
            aria-label="Persona mode"
            value={persona}
            onChange={(e) => setPersona(e.target.value as PersonaMode)}
            className="hidden rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs text-[var(--text-primary)] lg:block"
          >
            <option value="junior">Junior Dev</option>
            <option value="pm">Product Manager</option>
            <option value="power">Power User</option>
          </select>
          <select
            aria-label="Theme"
            value={theme}
            onChange={(e) => setTheme(e.target.value as DashboardTheme)}
            className="hidden rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs text-[var(--text-primary)] lg:block"
          >
            <option value="dark-gold">Dark Gold</option>
            <option value="midnight-slate">Midnight Slate</option>
            <option value="high-contrast">High Contrast</option>
          </select>
          <select
            aria-label="Interface language"
            value={uiLanguage}
            onChange={(e) => setUiLanguage(e.target.value as OutputLanguage)}
            className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2 py-1.5 text-xs text-[var(--text-primary)]"
          >
            {LANGUAGE_OPTIONS.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.nativeName}
              </option>
            ))}
          </select>
          <button
            type="button"
            aria-expanded={filterPanelOpen}
            onClick={toggleFilterPanel}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition ${
              filterPanelOpen
                ? "border-[var(--accent)] bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
                : "border-[var(--border-medium)] bg-[var(--bg-elevated)] text-[var(--text-primary)] hover:border-[var(--accent)]"
            }`}
          >
            {t.filter}
          </button>
          <button
            type="button"
            aria-label="Keyboard shortcuts"
            onClick={() => setHelpOpen(true)}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] text-xs font-semibold text-[var(--accent)] hover:border-[var(--accent)]"
          >
            ?
          </button>
          <button
            type="button"
            aria-label="Toggle sidebar"
            onClick={toggleMobileSidebar}
            className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] md:hidden"
          >
            {t.panel}
          </button>
        </div>
      </div>

      {/* Search row (~56px) */}
      <div className="flex h-14 items-center gap-3 border-t border-[var(--border-subtle)] px-4 sm:px-5">
        <div className="relative flex-1">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-xs text-[var(--text-secondary)]"
          >
            ⌕
          </span>
          <label className="sr-only" htmlFor="uc-search">
            Search nodes
          </label>
          <input
            id="uc-search"
            type="search"
            role="combobox"
            aria-expanded={dropdownOpen && searchResults.length > 0}
            aria-autocomplete="list"
            value={searchQuery}
            onFocus={() => setDropdownOpen(true)}
            onBlur={() => setTimeout(() => setDropdownOpen(false), 150)}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setDropdownOpen(true);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (searchResults.length === 0) return;
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setDropdownOpen(true);
                setActiveIndex((idx) => (idx + 1) % searchResults.length);
              } else if (e.key === "ArrowUp") {
                e.preventDefault();
                setDropdownOpen(true);
                setActiveIndex((idx) => (idx - 1 + searchResults.length) % searchResults.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                const chosen = searchResults[activeIndex];
                if (chosen) handleSelectResult(chosen);
              } else if (e.key === "Escape") {
                setDropdownOpen(false);
              }
            }}
            placeholder={t.searchPlaceholder}
            className="w-full rounded-full border border-[var(--border-medium)] bg-[var(--bg-elevated)] py-2 pr-4 pl-9 text-[13px] text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
          />

          {dropdownOpen && searchResults.length > 0 && (
            <ul
              role="listbox"
              className="absolute right-0 left-0 z-50 mt-1.5 max-h-80 overflow-y-auto rounded-xl border border-[var(--border-medium)] bg-[var(--bg-elevated)] p-1 shadow-2xl"
            >
              {searchResults.map((node, idx) => (
                <li key={node.id} role="option" aria-selected={idx === activeIndex}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelectResult(node);
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-lg px-3 py-2 text-left ${
                      idx === activeIndex ? "bg-[rgba(212,165,116,0.14)]" : "hover:bg-[var(--bg-panel)]"
                    }`}
                  >
                    <span className="mt-0.5 inline-flex shrink-0 rounded bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent)]">
                      {TYPE_ICONS[node.type] ?? node.type.toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium text-[var(--text-primary)]">{node.name}</span>
                        {node.filePath && (
                          <span className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                            {node.filePath}
                          </span>
                        )}
                      </div>
                      {node.summary && (
                        <p className="truncate text-xs text-[var(--text-secondary)]">{node.summary}</p>
                      )}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          type="button"
          aria-pressed={semanticMode}
          onClick={toggleSemanticMode}
          className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
            semanticMode
              ? "border-[var(--accent)] bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
              : "border-[var(--border-medium)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          {t.smart}
        </button>
      </div>

      {/* Collapsible Filter controls */}
      {filterPanelOpen && (
        <div className="flex flex-wrap items-center gap-3 border-t border-[var(--border-subtle)] bg-[var(--bg-panel)] px-5 py-2">
          <select
            aria-label="Filter by node type"
            value={filterType}
            onChange={(e) => setFilterType(e.target.value as NodeType | "all")}
            className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">{t.allTypes}</option>
            {NODE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by complexity"
            value={filterComplexity}
            onChange={(e) => setFilterComplexity(e.target.value as Complexity | "all")}
            className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">{t.allComplexity}</option>
            {COMPLEXITY_LEVELS.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by layer"
            value={filterLayerId}
            onChange={(e) => setFilterLayerId(e.target.value)}
            className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="all">{t.allLayers}</option>
            {(graph?.layers ?? []).map((layer) => (
              <option key={layer.id} value={layer.id}>
                {layer.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Layout algorithm"
            value={algorithm}
            onChange={(e) => setAlgorithm(e.target.value as "dagre" | "force")}
            className="rounded-lg border border-[var(--border-medium)] bg-[var(--bg-elevated)] px-2.5 py-1 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
          >
            <option value="dagre">Dagre layout</option>
            <option value="force">Force layout</option>
          </select>
        </div>
      )}

      {/* Layer chips in header (replaces floating legend so nothing overlaps) */}
      {graph && graph.layers.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] px-4 py-1.5 sm:px-5">
          <button
            type="button"
            onClick={drillToLayers}
            className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
              selectedLayerId === null
                ? "border-[var(--accent)] bg-[rgba(212,165,116,0.16)] text-[var(--accent)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            {t.allLayers}
          </button>
          {graph.layers.map((layer, idx) => {
            const color = getLayerColor(idx);
            const active = selectedLayerId === layer.id;
            return (
              <button
                key={layer.id}
                type="button"
                onClick={() => drillToLayer(layer.id)}
                className={`flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                  active
                    ? "border-[var(--accent)] bg-[rgba(212,165,116,0.16)] text-[var(--text-primary)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:border-[var(--border-medium)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />
                <span>{layer.name}</span>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {layer.nodeIds.length}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </header>
  );
}
