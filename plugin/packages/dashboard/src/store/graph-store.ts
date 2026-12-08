import { resolveOutputLanguage } from "@understand-codebase/core/i18n";
import { findShortestPath } from "@understand-codebase/core/pathfinder";
import { DomainGraphSchema, KnowledgeGraphSchema } from "@understand-codebase/core/schema";
import { createGraphSearchIndex } from "@understand-codebase/core/search";
import { createSemanticSearchIndex } from "@understand-codebase/core/semantic-search";
import type {
  Complexity,
  DomainGraph,
  GraphNode,
  KnowledgeGraph,
  NodeType,
  OutputLanguage,
} from "@understand-codebase/core/types";
import { create } from "zustand";
import type { LayoutAlgorithm } from "../utils/layout.js";

export type DrillLevel = "layers" | "layer" | "file";
export type ViewMode = "overview" | "learn" | "deep-dive";
export type GraphMode = "structural" | "domain";
export type SidebarTab = "info" | "files";
export type PersonaMode = "junior" | "pm" | "power";
export type DashboardTheme = "dark-gold" | "midnight-slate" | "high-contrast";

export interface DiffOverlayData {
  generatedAt: string;
  changedFiles: string[];
  directlyAffectedNodeIds: string[];
  impactedNodeIds: string[];
}

export interface SourceViewerState {
  open: boolean;
  filePath: string;
  content: string;
  loading: boolean;
  error: string | null;
  fullscreen: boolean;
  highlightRange?: [number, number];
}

export interface DashboardState {
  token: string;
  graph: KnowledgeGraph | null;
  domainGraph: DomainGraph | null;
  graphMode: GraphMode;
  selectedDomainId: string | null;
  uiLanguage: OutputLanguage;
  codeLessons: Record<string, string>;
  diffOverlay: DiffOverlayData | null;
  loading: boolean;
  error: string | null;
  stale: boolean;
  staleReason: string | null;

  viewMode: ViewMode;
  persona: PersonaMode;
  theme: DashboardTheme;
  semanticMode: boolean;
  showClasses: boolean;
  showDiffOverlay: boolean;
  filterPanelOpen: boolean;
  pathFinderOpen: boolean;
  helpOpen: boolean;
  mobileSidebarOpen: boolean;

  pathSourceId: string;
  pathTargetId: string;
  highlightedPathNodeIds: string[];

  drillLevel: DrillLevel;
  selectedLayerId: string | null;
  selectedFilePath: string | null;
  selectedNodeId: string | null;
  hoveredNodeId: string | null;
  collapsedFolders: Record<string, boolean>;
  sidebarTab: SidebarTab;

  tourActive: boolean;
  tourStepIndex: number;

  searchQuery: string;
  filterType: NodeType | "all";
  filterComplexity: Complexity | "all";
  filterLayerId: string | "all";
  algorithm: LayoutAlgorithm;

  sourceViewer: SourceViewerState;

  setToken: (token: string) => void;
  loadFromServer: (token: string) => Promise<void>;
  setGraphData: (raw: unknown) => void;
  setDomainGraphData: (raw: unknown) => void;
  setGraphMode: (mode: GraphMode) => void;
  selectDomain: (domainId: string | null) => void;
  setUiLanguage: (lang: OutputLanguage) => void;
  jumpToCodeNode: (nodeId: string) => void;
  setStale: (stale: boolean, reason?: string | null) => void;
  setViewMode: (mode: ViewMode) => void;
  setPersona: (persona: PersonaMode) => void;
  setTheme: (theme: DashboardTheme) => void;
  toggleSemanticMode: () => void;
  setShowClasses: (show: boolean) => void;
  toggleDiffOverlay: () => void;
  toggleFilterPanel: () => void;
  setPathFinderOpen: (open: boolean) => void;
  computePath: (sourceId: string, targetId: string) => string[];
  clearPath: () => void;
  setHelpOpen: (open: boolean) => void;
  toggleMobileSidebar: () => void;
  toggleFolder: (folderPath: string) => void;

  drillToLayers: () => void;
  drillToLayer: (layerId: string) => void;
  drillToFile: (filePath: string) => void;
  goBack: () => void;
  selectNode: (nodeId: string | null) => void;
  setHoveredNode: (nodeId: string | null) => void;
  setSidebarTab: (tab: SidebarTab) => void;

  startTour: () => void;
  exitTour: () => void;
  nextTourStep: () => void;
  prevTourStep: () => void;
  goToTourStep: (index: number) => void;
  focusNodeInGraph: (nodeId: string) => void;

  setSearchQuery: (query: string) => void;
  setFilterType: (type: NodeType | "all") => void;
  setFilterComplexity: (complexity: Complexity | "all") => void;
  setFilterLayerId: (layerId: string | "all") => void;
  setAlgorithm: (algorithm: LayoutAlgorithm) => void;
  openSourceViewer: (filePath: string, highlightRange?: [number, number]) => Promise<void>;
  closeSourceViewer: () => void;
  toggleSourceFullscreen: () => void;
  getFilteredNodes: () => GraphNode[];
  exportFilteredJson: () => string;
}

function focusTourStep(
  graph: KnowledgeGraph | null,
  stepIndex: number
): Partial<DashboardState> {
  if (!graph || graph.tour.length === 0) return {};
  const step = graph.tour[stepIndex];
  if (!step || step.nodeIds.length === 0) return {};
  const firstNodeId = step.nodeIds[0]!;
  const layer = graph.layers.find((l) => l.nodeIds.includes(firstNodeId));
  if (layer) {
    return {
      drillLevel: "layer",
      selectedLayerId: layer.id,
      selectedFilePath: null,
      selectedNodeId: firstNodeId,
      sidebarTab: "info",
    };
  }
  const node = graph.nodes.find((n) => n.id === firstNodeId);
  if (node) {
    const fileNode = node.filePath
      ? graph.nodes.find((n) => n.filePath === node.filePath && n.id.endsWith(`:${node.filePath}`))
      : undefined;
    const fileLayer = fileNode
      ? graph.layers.find((l) => l.nodeIds.includes(fileNode.id))
      : undefined;
    if (fileLayer) {
      return {
        drillLevel: "layer",
        selectedLayerId: fileLayer.id,
        selectedFilePath: null,
        selectedNodeId: firstNodeId,
        sidebarTab: "info",
      };
    }
  }
  return { selectedNodeId: firstNodeId, sidebarTab: "info" };
}

export const useGraphStore = create<DashboardState>((set, get) => ({
  token: "",
  graph: null,
  domainGraph: null,
  graphMode: "structural",
  selectedDomainId: null,
  uiLanguage: "en",
  codeLessons: {},
  diffOverlay: null,
  loading: false,
  error: null,
  stale: false,
  staleReason: null,

  viewMode: "overview",
  persona: "junior",
  theme: "dark-gold",
  semanticMode: false,
  showClasses: false,
  showDiffOverlay: false,
  filterPanelOpen: false,
  pathFinderOpen: false,
  helpOpen: false,
  mobileSidebarOpen: false,

  pathSourceId: "",
  pathTargetId: "",
  highlightedPathNodeIds: [],

  drillLevel: "layers",
  selectedLayerId: null,
  selectedFilePath: null,
  selectedNodeId: null,
  hoveredNodeId: null,
  collapsedFolders: {},
  sidebarTab: "info",

  tourActive: false,
  tourStepIndex: 0,

  searchQuery: "",
  filterType: "all",
  filterComplexity: "all",
  filterLayerId: "all",
  algorithm: "dagre",

  sourceViewer: {
    open: false,
    filePath: "",
    content: "",
    loading: false,
    error: null,
    fullscreen: false,
  },

  setToken(token) {
    set({ token });
  },

  setGraphData(raw) {
    const parsed = KnowledgeGraphSchema.safeParse(raw);
    if (!parsed.success) {
      const msg = parsed.error.issues
        .slice(0, 3)
        .map((i) => `${i.path.join(".") || "root"}: ${i.message}`)
        .join("; ");
      set({ graph: null, loading: false, error: `Invalid knowledge graph: ${msg}` });
      return;
    }
    const graph = parsed.data;
    set({
      graph,
      loading: false,
      error: null,
      drillLevel: graph.layers.length > 0 ? "layers" : "layer",
      selectedLayerId: null,
      selectedFilePath: null,
      selectedNodeId: null,
      hoveredNodeId: null,
      collapsedFolders: {},
      tourActive: false,
      tourStepIndex: 0,
    });
  },

  setDomainGraphData(raw) {
    const parsed = DomainGraphSchema.safeParse(raw);
    if (!parsed.success) {
      set({ domainGraph: null, graphMode: "structural", selectedDomainId: null });
      return;
    }
    set({ domainGraph: parsed.data });
  },

  setGraphMode(graphMode) {
    if (graphMode === "domain" && !get().domainGraph) return;
    set({
      graphMode,
      selectedDomainId: null,
      selectedNodeId: null,
      hoveredNodeId: null,
    });
  },

  selectDomain(selectedDomainId) {
    set({
      selectedDomainId,
      selectedNodeId: null,
      hoveredNodeId: null,
    });
  },

  setUiLanguage(uiLanguage) {
    set({ uiLanguage });
  },

  jumpToCodeNode(nodeId) {
    const { graph } = get();
    if (!graph) return;
    const node = graph.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    const layer =
      graph.layers.find((l) => l.nodeIds.includes(nodeId)) ??
      (node.filePath
        ? graph.layers.find((l) =>
            l.nodeIds.some((nid) => nid.endsWith(`:${node.filePath}`))
          )
        : undefined);
    set({
      graphMode: "structural",
      selectedDomainId: null,
      drillLevel: layer ? "layer" : "layers",
      selectedLayerId: layer?.id ?? null,
      selectedFilePath: null,
      selectedNodeId: nodeId,
      sidebarTab: "info",
    });
  },

  setStale(stale, reason = null) {
    set({ stale, staleReason: reason });
  },

  setViewMode(viewMode) {
    if (viewMode === "learn") {
      const { graph } = get();
      const hasTour = Boolean(graph && graph.tour.length > 0);
      set({
        viewMode,
        tourActive: hasTour,
        tourStepIndex: 0,
        ...(hasTour ? focusTourStep(graph, 0) : {}),
      });
      return;
    }
    if (viewMode === "deep-dive") {
      set({ viewMode, showClasses: true, tourActive: false });
      return;
    }
    set({ viewMode, showClasses: false, tourActive: false });
  },

  setPersona(persona) {
    if (persona === "pm") {
      set({ persona, viewMode: "overview", showClasses: false });
    } else if (persona === "power") {
      set({ persona, viewMode: "deep-dive", showClasses: true });
    } else {
      set({ persona });
    }
  },

  setTheme(theme) {
    set({ theme });
  },

  toggleSemanticMode() {
    set((s) => ({ semanticMode: !s.semanticMode }));
  },

  setShowClasses(showClasses) {
    set({ showClasses });
  },

  toggleDiffOverlay() {
    set((s) => ({ showDiffOverlay: !s.showDiffOverlay }));
  },

  toggleFilterPanel() {
    set((s) => ({ filterPanelOpen: !s.filterPanelOpen }));
  },

  setPathFinderOpen(pathFinderOpen) {
    set({ pathFinderOpen });
  },

  computePath(sourceId, targetId) {
    const graph = get().graph;
    if (!graph || !sourceId || !targetId) {
      set({ pathSourceId: sourceId, pathTargetId: targetId, highlightedPathNodeIds: [] });
      return [];
    }
    const res = findShortestPath(graph.edges, sourceId, targetId, false);
    set({
      pathSourceId: sourceId,
      pathTargetId: targetId,
      highlightedPathNodeIds: res.found ? res.nodeIds : [],
    });
    return res.nodeIds;
  },

  clearPath() {
    set({ pathSourceId: "", pathTargetId: "", highlightedPathNodeIds: [] });
  },

  setHelpOpen(helpOpen) {
    set({ helpOpen });
  },

  toggleMobileSidebar() {
    set((s) => ({ mobileSidebarOpen: !s.mobileSidebarOpen }));
  },

  toggleFolder(folderPath) {
    set((s) => ({
      collapsedFolders: {
        ...s.collapsedFolders,
        [folderPath]: !s.collapsedFolders[folderPath],
      },
    }));
  },

  async loadFromServer(token) {
    set({ token, loading: true, error: null });
    try {
      const graphRes = await fetch(`/knowledge-graph.json?token=${encodeURIComponent(token)}`);
      if (!graphRes.ok) {
        set({
          loading: false,
          error:
            graphRes.status === 403
              ? "Unauthorized: invalid or missing dashboard token."
              : `Failed to load knowledge graph (HTTP ${graphRes.status}).`,
        });
        return;
      }
      const rawGraph = (await graphRes.json()) as unknown;
      get().setGraphData(rawGraph);

      const [staleRes, lessonsRes, diffRes, domainRes, configRes] = await Promise.all([
        fetch(`/staleness.json?token=${encodeURIComponent(token)}`).catch(() => null),
        fetch(`/code-lessons.json?token=${encodeURIComponent(token)}`).catch(() => null),
        fetch(`/diff-overlay.json?token=${encodeURIComponent(token)}`).catch(() => null),
        fetch(`/domain-graph.json?token=${encodeURIComponent(token)}`).catch(() => null),
        fetch(`/config.json?token=${encodeURIComponent(token)}`).catch(() => null),
      ]);

      if (staleRes && staleRes.ok && staleRes.status !== 204) {
        const staleJson = (await staleRes.json()) as { stale?: boolean; reason?: string };
        if (staleJson.stale) {
          set({
            stale: true,
            staleReason: staleJson.reason ?? "Repository has new commits since the last analysis.",
          });
        }
      }

      if (lessonsRes && lessonsRes.ok && lessonsRes.status !== 204) {
        const lessonsJson = (await lessonsRes.json()) as Record<string, string>;
        set({ codeLessons: lessonsJson });
      }

      if (diffRes && diffRes.ok && diffRes.status !== 204) {
        const diffJson = (await diffRes.json()) as DiffOverlayData;
        set({ diffOverlay: diffJson });
      }

      if (domainRes && domainRes.ok && domainRes.status !== 204) {
        const domainJson = (await domainRes.json()) as unknown;
        get().setDomainGraphData(domainJson);
      } else {
        set({ domainGraph: null, graphMode: "structural", selectedDomainId: null });
      }

      if (configRes && configRes.ok && configRes.status !== 204) {
        const cfg = (await configRes.json()) as { outputLanguage?: string };
        if (cfg.outputLanguage) {
          set({ uiLanguage: resolveOutputLanguage(cfg.outputLanguage) });
        }
      }
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to connect to local server.",
      });
    }
  },

  drillToLayers() {
    set({
      drillLevel: "layers",
      selectedLayerId: null,
      selectedFilePath: null,
      hoveredNodeId: null,
    });
  },

  drillToLayer(layerId) {
    set({
      drillLevel: "layer",
      selectedLayerId: layerId,
      selectedFilePath: null,
      hoveredNodeId: null,
    });
  },

  drillToFile(filePath) {
    const graph = get().graph;
    const fileNode = graph?.nodes.find(
      (n) => n.filePath === filePath && n.id.endsWith(`:${filePath}`)
    );
    set({
      drillLevel: "file",
      selectedFilePath: filePath,
      selectedNodeId: fileNode?.id ?? get().selectedNodeId,
      hoveredNodeId: null,
    });
  },

  goBack() {
    const { sourceViewer, helpOpen, pathFinderOpen, drillLevel, selectedLayerId, selectedNodeId } = get();
    if (helpOpen) {
      set({ helpOpen: false });
      return;
    }
    if (pathFinderOpen) {
      set({ pathFinderOpen: false });
      return;
    }
    if (sourceViewer.open) {
      set({ sourceViewer: { ...sourceViewer, open: false, fullscreen: false } });
      return;
    }
    if (drillLevel === "file") {
      set({
        drillLevel: selectedLayerId ? "layer" : "layers",
        selectedFilePath: null,
        hoveredNodeId: null,
      });
      return;
    }
    if (drillLevel === "layer") {
      set({
        drillLevel: "layers",
        selectedLayerId: null,
        selectedFilePath: null,
        hoveredNodeId: null,
      });
      return;
    }
    if (selectedNodeId) {
      set({ selectedNodeId: null });
    }
  },

  selectNode(nodeId) {
    set({ selectedNodeId: nodeId, sidebarTab: "info" });
  },

  setHoveredNode(hoveredNodeId) {
    set({ hoveredNodeId });
  },

  setSidebarTab(sidebarTab) {
    set({ sidebarTab });
  },

  startTour() {
    const { graph } = get();
    if (!graph || graph.tour.length === 0) return;
    set({
      viewMode: "learn",
      tourActive: true,
      tourStepIndex: 0,
      ...(focusTourStep(graph, 0)),
    });
  },

  exitTour() {
    set({ tourActive: false, viewMode: "overview" });
  },

  nextTourStep() {
    const { graph, tourStepIndex } = get();
    if (!graph || graph.tour.length === 0) return;
    const nextIdx = Math.min(graph.tour.length - 1, tourStepIndex + 1);
    set({
      tourStepIndex: nextIdx,
      ...focusTourStep(graph, nextIdx),
    });
  },

  prevTourStep() {
    const { graph, tourStepIndex } = get();
    if (!graph || graph.tour.length === 0) return;
    const prevIdx = Math.max(0, tourStepIndex - 1);
    set({
      tourStepIndex: prevIdx,
      ...focusTourStep(graph, prevIdx),
    });
  },

  goToTourStep(index) {
    const { graph } = get();
    if (!graph || graph.tour.length === 0) return;
    const clamped = Math.max(0, Math.min(graph.tour.length - 1, index));
    set({
      tourStepIndex: clamped,
      ...focusTourStep(graph, clamped),
    });
  },

  focusNodeInGraph(nodeId) {
    const { graph } = get();
    if (!graph) return;
    const node = graph.nodes.find((n) => n.id === nodeId);
    const layer = graph.layers.find((l) => l.nodeIds.includes(nodeId));
    if (layer) {
      set({
        drillLevel: "layer",
        selectedLayerId: layer.id,
        selectedFilePath: null,
        selectedNodeId: nodeId,
        sidebarTab: "info",
      });
      return;
    }
    if (node?.filePath) {
      const fileNode = graph.nodes.find(
        (n) => n.filePath === node.filePath && n.id.endsWith(`:${node.filePath}`)
      );
      const fileLayer = fileNode
        ? graph.layers.find((l) => l.nodeIds.includes(fileNode.id))
        : undefined;
      if (fileLayer) {
        set({
          drillLevel: "layer",
          selectedLayerId: fileLayer.id,
          selectedFilePath: null,
          selectedNodeId: nodeId,
          sidebarTab: "info",
        });
        return;
      }
    }
    set({ selectedNodeId: nodeId, sidebarTab: "info" });
  },

  setSearchQuery(searchQuery) {
    set({ searchQuery });
  },

  setFilterType(filterType) {
    set({ filterType });
  },

  setFilterComplexity(filterComplexity) {
    set({ filterComplexity });
  },

  setFilterLayerId(filterLayerId) {
    set({ filterLayerId });
  },

  setAlgorithm(algorithm) {
    set({ algorithm });
  },

  async openSourceViewer(filePath, highlightRange) {
    const token = get().token;
    set({
      sourceViewer: {
        open: true,
        filePath,
        content: "",
        loading: true,
        error: null,
        fullscreen: false,
        highlightRange,
      },
    });
    try {
      const res = await fetch(
        `/file-content.json?path=${encodeURIComponent(filePath)}&token=${encodeURIComponent(token)}`
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        set({
          sourceViewer: {
            open: true,
            filePath,
            content: "",
            loading: false,
            error: body.error ?? `Failed to load file (HTTP ${res.status})`,
            fullscreen: false,
            highlightRange,
          },
        });
        return;
      }
      const data = (await res.json()) as { content: string };
      set({
        sourceViewer: {
          open: true,
          filePath,
          content: data.content,
          loading: false,
          error: null,
          fullscreen: false,
          highlightRange,
        },
      });
    } catch (err) {
      set({
        sourceViewer: {
          open: true,
          filePath,
          content: "",
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load file",
          fullscreen: false,
          highlightRange,
        },
      });
    }
  },

  closeSourceViewer() {
    set((state) => ({
      sourceViewer: { ...state.sourceViewer, open: false, fullscreen: false },
    }));
  },

  toggleSourceFullscreen() {
    set((state) => ({
      sourceViewer: {
        ...state.sourceViewer,
        fullscreen: !state.sourceViewer.fullscreen,
      },
    }));
  },

  getFilteredNodes() {
    const {
      graph,
      searchQuery,
      semanticMode,
      filterType,
      filterComplexity,
      filterLayerId,
    } = get();
    if (!graph) {
      return [];
    }

    if (semanticMode && searchQuery.trim().length > 0) {
      const semIndex = createSemanticSearchIndex(graph.nodes);
      let hits = semIndex.search(searchQuery, 50).map((h) => h.node);
      if (filterType !== "all") hits = hits.filter((n) => n.type === filterType);
      if (filterComplexity !== "all") hits = hits.filter((n) => n.complexity === filterComplexity);
      if (filterLayerId !== "all") {
        const layerSet = new Set(
          graph.layers.find((l) => l.id === filterLayerId)?.nodeIds ?? []
        );
        hits = hits.filter((n) => layerSet.has(n.id));
      }
      return hits;
    }

    const index = createGraphSearchIndex(graph.nodes, graph.layers);
    return index.search({
      query: searchQuery,
      types: filterType === "all" ? undefined : [filterType],
      complexities: filterComplexity === "all" ? undefined : [filterComplexity],
      layerIds: filterLayerId === "all" ? undefined : [filterLayerId],
    });
  },

  exportFilteredJson() {
    const { graph } = get();
    if (!graph) return "{}";
    const filteredNodes = get().getFilteredNodes();
    const ids = new Set(filteredNodes.map((n) => n.id));
    const filteredEdges = graph.edges.filter(
      (e) => ids.has(e.source) && ids.has(e.target)
    );
    return JSON.stringify(
      {
        ...graph,
        nodes: filteredNodes,
        edges: filteredEdges,
      },
      null,
      2
    );
  },
}));
