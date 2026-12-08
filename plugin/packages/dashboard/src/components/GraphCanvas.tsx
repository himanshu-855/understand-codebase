import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from "@xyflow/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useGraphStore } from "../store/graph-store.js";
import { getLayerColor, getNodeTypeColor } from "../utils/colors.js";
import {
  computeGraphLayout,
  type LayoutEdgeInput,
  type LayoutNodeInput,
} from "../utils/layout.js";
import type { LayoutWorkerResponse } from "../workers/layout.worker.js";
import {
  FileCardNode,
  FolderContainerNode,
  LayerCardNode,
  PortalCardNode,
} from "./GraphNodes.js";

const NODE_TYPES_MAP = {
  layerCard: LayerCardNode,
  fileCard: FileCardNode,
  portalCard: PortalCardNode,
  folderContainer: FolderContainerNode,
};

const COMPLEXITY_RANK = {
  simple: 1,
  moderate: 2,
  complex: 3,
} as const;

function getFolderName(filePath?: string): string {
  if (!filePath || !filePath.includes("/")) return ".";
  return filePath.slice(0, filePath.lastIndexOf("/"));
}

function GraphCanvasInner() {
  const {
    graph,
    domainGraph,
    graphMode,
    selectedDomainId,
    viewMode,
    showClasses,
    drillLevel,
    selectedLayerId,
    selectedFilePath,
    selectedNodeId,
    hoveredNodeId,
    collapsedFolders,
    algorithm,
    searchQuery,
    filterType,
    filterComplexity,
    filterLayerId,
    selectDomain,
    drillToLayers,
    drillToLayer,
    drillToFile,
    goBack,
    selectNode,
    setHoveredNode,
    setHelpOpen,
    toggleFolder,
    getFilteredNodes,
  } = useGraphStore();

  const { fitView } = useReactFlow();
  const [positions, setPositions] = useState<Record<string, { x: number; y: number }>>({});
  const workerRef = useRef<Worker | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        goBack();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goBack]);

  const layerMeta = useMemo(() => {
    const colorMap = new Map<string, string>();
    const nameMap = new Map<string, string>();
    const nodeToLayer = new Map<string, string>();

    (graph?.layers ?? []).forEach((layer, idx) => {
      const color = getLayerColor(idx);
      colorMap.set(layer.id, color);
      nameMap.set(layer.id, layer.name);
      for (const nid of layer.nodeIds) {
        if (!nodeToLayer.has(nid)) {
          nodeToLayer.set(nid, layer.id);
        }
      }
    });

    return { colorMap, nameMap, nodeToLayer };
  }, [graph]);

  const matchedIds = useMemo(() => {
    if (!graph || searchQuery.trim().length === 0) return new Set<string>();
    return new Set(getFilteredNodes().map((n) => n.id));
  }, [graph, searchQuery, filterType, filterComplexity, filterLayerId, getFilteredNodes]);

  const { layoutInputs, baseNodes, baseEdges, portalTargets } = useMemo(() => {
    if (graphMode === "domain" && domainGraph) {
      const portalMap = new Map<string, { layerId?: string; nodeId: string }>();
      if (!selectedDomainId) {
        const nodes: Node[] = domainGraph.domains.map((dom, idx) => ({
          id: dom.id,
          type: "layerCard",
          position: { x: 0, y: 0 },
          width: 300,
          height: 145,
          data: {
            name: dom.name,
            description: dom.description || `${dom.flowIds.length} flows`,
            color: getLayerColor(idx),
            fileCount: dom.nodeIds.length,
            highestComplexity: dom.flowIds.length > 2 ? "moderate" : "simple",
            internalCount: dom.flowIds.length,
            searchMatchCount: 0,
          },
        }));
        const edges: Edge[] = domainGraph.edges
          .filter((e) => e.type === "cross_domain")
          .map((e, i) => ({
            id: `dom-${e.source}-${e.target}-${i}`,
            source: e.source,
            target: e.target,
            label: "cross_domain",
            markerEnd: { type: MarkerType.ArrowClosed, color: "#d4a574" },
            labelStyle: { fill: "var(--text-primary)", fontSize: 11, fontWeight: 600 },
            labelBgStyle: { fill: "var(--bg-panel)", fillOpacity: 0.95 },
            style: { stroke: "rgba(212,165,116,0.45)", strokeWidth: 1.5 },
          }));
        const lInputs: LayoutNodeInput[] = nodes.map((n) => ({
          id: n.id,
          width: 300,
          height: 145,
        }));
        return { layoutInputs: lInputs, baseNodes: nodes, baseEdges: edges, portalTargets: portalMap };
      }

      const domFlows = domainGraph.flows.filter((f) => f.domainId === selectedDomainId);
      const visibleIds = new Set<string>();
      const nodes: Node[] = [];
      for (const flow of domFlows) {
        visibleIds.add(flow.id);
        nodes.push({
          id: flow.id,
          type: "fileCard",
          position: { x: 0, y: 0 },
          width: 230,
          height: 118,
          data: {
            name: flow.name,
            nodeType: "flow",
            complexity: flow.steps.length > 4 ? "moderate" : "simple",
            summary: flow.description,
            color: getNodeTypeColor("flow"),
            selected: flow.id === selectedNodeId,
          },
        });
        for (const step of flow.steps) {
          visibleIds.add(step.id);
          nodes.push({
            id: step.id,
            type: "fileCard",
            position: { x: 0, y: 0 },
            width: 230,
            height: 118,
            data: {
              name: `${step.order}. ${step.title}`,
              nodeType: "step",
              complexity: step.linkedNodeIds.length > 3 ? "moderate" : "simple",
              summary: step.description,
              color: getNodeTypeColor("step"),
              selected: step.id === selectedNodeId,
            },
          });
        }
      }
      const edges: Edge[] = domainGraph.edges
        .filter((e) => visibleIds.has(e.source) && visibleIds.has(e.target))
        .map((e, i) => ({
          id: `flow-${e.source}-${e.target}-${i}`,
          source: e.source,
          target: e.target,
          label: e.type,
          markerEnd: { type: MarkerType.ArrowClosed, color: "#d4a574" },
          labelStyle: { fill: "var(--text-secondary)", fontSize: 11 },
          labelBgStyle: { fill: "var(--bg-panel)", fillOpacity: 0.95 },
          style: { stroke: "rgba(212,165,116,0.4)", strokeWidth: 1.5 },
        }));
      const lInputs: LayoutNodeInput[] = nodes.map((n) => ({
        id: n.id,
        width: 230,
        height: 118,
      }));
      return { layoutInputs: lInputs, baseNodes: nodes, baseEdges: edges, portalTargets: portalMap };
    }

    if (!graph) {
      return {
        layoutInputs: [] as LayoutNodeInput[],
        baseNodes: [] as Node[],
        baseEdges: [] as Edge[],
        portalTargets: new Map<string, { layerId?: string; nodeId: string }>(),
      };
    }

    const portalMap = new Map<string, { layerId?: string; nodeId: string }>();

    // 1. Layers overview
    if (drillLevel === "layers" && graph.layers.length > 0 && filterLayerId === "all") {
      const internalCounts = new Map<string, number>();
      const interLayerCounts = new Map<string, { source: string; target: string; count: number }>();

      for (const e of graph.edges) {
        const sl = layerMeta.nodeToLayer.get(e.source);
        const tl = layerMeta.nodeToLayer.get(e.target);
        if (!sl || !tl) continue;
        if (sl === tl) {
          internalCounts.set(sl, (internalCounts.get(sl) ?? 0) + 1);
        } else {
          const key = `${sl}->${tl}`;
          const prev = interLayerCounts.get(key);
          if (prev) {
            prev.count += 1;
          } else {
            interLayerCounts.set(key, { source: sl, target: tl, count: 1 });
          }
        }
      }

      const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));
      const nodes: Node[] = graph.layers.map((layer, idx) => {
        let highest: "simple" | "moderate" | "complex" = "simple";
        let matchCount = 0;

        for (const nid of layer.nodeIds) {
          const n = nodesById.get(nid);
          if (n && COMPLEXITY_RANK[n.complexity] > COMPLEXITY_RANK[highest]) {
            highest = n.complexity;
          }
          if (matchedIds.has(nid)) matchCount += 1;
        }

        return {
          id: layer.id,
          type: "layerCard",
          position: { x: 0, y: 0 },
          width: 300,
          height: 145,
          data: {
            name: layer.name,
            description: layer.description,
            color: getLayerColor(idx),
            fileCount: layer.nodeIds.length,
            highestComplexity: highest,
            internalCount: internalCounts.get(layer.id) ?? 0,
            searchMatchCount: matchCount,
          },
        };
      });

      const edges: Edge[] = Array.from(interLayerCounts.entries())
        .filter(([, v]) => v.source !== v.target)
        .map(([key, v]) => ({
          id: key,
          source: v.source,
          target: v.target,
          label: `${v.count}`,
          markerEnd: { type: MarkerType.ArrowClosed, color: "#c9a96e" },
          labelStyle: { fill: "var(--text-primary)", fontSize: 11, fontWeight: 600 },
          labelBgStyle: { fill: "var(--bg-panel)", fillOpacity: 0.95 },
          style: {
            stroke: "rgba(212,165,116,0.35)",
            strokeWidth: Math.min(4, 1.4 + v.count * 0.4),
          },
        }));

      return {
        layoutInputs: nodes.map((n) => ({ id: n.id, width: 300, height: 145 })),
        baseNodes: nodes,
        baseEdges: edges,
        portalTargets: portalMap,
      };
    }

    // 2. File drill-down
    if (drillLevel === "file" && selectedFilePath) {
      const fileNodes = graph.nodes.filter((n) => n.filePath === selectedFilePath);
      const ids = new Set(fileNodes.map((n) => n.id));
      const nodes: Node[] = fileNodes.map((n) => ({
        id: n.id,
        type: "fileCard",
        position: { x: 0, y: 0 },
        width: 230,
        height: 118,
        data: {
          name: n.name,
          nodeType: n.type,
          complexity: n.complexity,
          summary: n.summary,
          color: getNodeTypeColor(n.type),
          selected: n.id === selectedNodeId,
        },
      }));
      const edges: Edge[] = graph.edges
        .filter((e) => e.source !== e.target && ids.has(e.source) && ids.has(e.target))
        .map((e, i) => ({
          id: `${e.source}-${e.target}-${e.type}-${i}`,
          source: e.source,
          target: e.target,
          label: e.type,
          markerEnd: { type: MarkerType.ArrowClosed, color: "#c9a96e" },
          labelStyle: { fill: "var(--text-secondary)", fontSize: 11 },
          labelBgStyle: { fill: "var(--bg-panel)", fillOpacity: 0.95 },
          style: { stroke: "rgba(212,165,116,0.3)", strokeWidth: 1.5 },
        }));

      return {
        layoutInputs: nodes.map((n) => ({ id: n.id, width: 230, height: 118 })),
        baseNodes: nodes,
        baseEdges: edges,
        portalTargets: portalMap,
      };
    }

    // 3. Inside a layer (or filtered view)
    const activeLayerId = filterLayerId !== "all" ? filterLayerId : selectedLayerId;
    const activeLayer = graph.layers.find((l) => l.id === activeLayerId);
    const layerNodeSet = activeLayer ? new Set(activeLayer.nodeIds) : null;

    const hasSearchOrFilter =
      searchQuery.trim().length > 0 ||
      filterType !== "all" ||
      filterComplexity !== "all";

    let coreNodes = hasSearchOrFilter
      ? getFilteredNodes()
      : graph.nodes.filter((n) =>
          layerNodeSet
            ? layerNodeSet.has(n.id)
            : Boolean(n.filePath && n.id.endsWith(`:${n.filePath}`))
        );

    if ((viewMode === "deep-dive" || showClasses) && activeLayer && !hasSearchOrFilter) {
      const layerFiles = new Set(coreNodes.map((n) => n.filePath).filter(Boolean));
      const symbols = graph.nodes.filter(
        (n) =>
          (n.type === "function" || n.type === "class") &&
          n.filePath &&
          layerFiles.has(n.filePath)
      );
      coreNodes = [...coreNodes, ...symbols];
    }

    coreNodes = coreNodes.slice(0, 3000);

    // Filter out nodes inside collapsed folders
    const visibleCoreNodes = coreNodes.filter((n) => {
      const folder = getFolderName(n.filePath);
      return !collapsedFolders[folder];
    });
    const visibleCoreIds = new Set(visibleCoreNodes.map((n) => n.id));
    const nodesById = new Map(graph.nodes.map((n) => [n.id, n]));

    const portalNodes: Node[] = [];
    const portalIds = new Set<string>();
    const visibleEdges: Edge[] = [];

    for (let i = 0; i < graph.edges.length; i++) {
      const e = graph.edges[i]!;
      if (e.source === e.target) continue;
      const srcIn = visibleCoreIds.has(e.source);
      const dstIn = visibleCoreIds.has(e.target);

      if (srcIn && dstIn) {
        visibleEdges.push({
          id: `${e.source}-${e.target}-${e.type}-${i}`,
          source: e.source,
          target: e.target,
          label: e.type,
          markerEnd: { type: MarkerType.ArrowClosed, color: "#c9a96e" },
          labelStyle: { fill: "var(--text-secondary)", fontSize: 11 },
          labelBgStyle: { fill: "var(--bg-panel)", fillOpacity: 0.95 },
          style: { stroke: "rgba(212,165,116,0.3)", strokeWidth: 1.5 },
        });
      } else if (activeLayer && (srcIn || dstIn) && e.type !== "contains" && portalNodes.length < 16) {
        const extId = srcIn ? e.target : e.source;
        const extNode = nodesById.get(extId);
        if (!extNode) continue;
        const extLayerId = layerMeta.nodeToLayer.get(extId);
        if (!extLayerId || extLayerId === activeLayer.id) continue;
        const portalId = `portal:${extId}`;
        if (!portalIds.has(portalId)) {
          portalIds.add(portalId);
          portalMap.set(portalId, { layerId: extLayerId, nodeId: extId });
          portalNodes.push({
            id: portalId,
            type: "portalCard",
            position: { x: 0, y: 0 },
            width: 200,
            height: 54,
            data: {
              name: extNode.name,
              layerName: layerMeta.nameMap.get(extLayerId) ?? "Layer",
              color: layerMeta.colorMap.get(extLayerId) ?? "#d4a574",
            },
          });
        }
        visibleEdges.push({
          id: `${e.source}-${e.target}-${e.type}-p-${i}`,
          source: srcIn ? e.source : portalId,
          target: dstIn ? e.target : portalId,
          label: e.type,
          markerEnd: { type: MarkerType.ArrowClosed, color: "#c9a96e" },
          labelStyle: { fill: "var(--text-secondary)", fontSize: 11 },
          labelBgStyle: { fill: "var(--bg-panel)", fillOpacity: 0.95 },
          style: {
            stroke: "rgba(212,165,116,0.3)",
            strokeDasharray: "4 3",
            strokeWidth: 1.2,
          },
        });
      }
    }

    const coreFlowNodes: Node[] = visibleCoreNodes.map((n) => ({
      id: n.id,
      type: "fileCard",
      position: { x: 0, y: 0 },
      width: 230,
      height: 118,
      data: {
        name: n.name,
        nodeType: n.type,
        complexity: n.complexity,
        summary: n.summary,
        color: getNodeTypeColor(n.type),
        selected: n.id === selectedNodeId,
        folderName: getFolderName(n.filePath),
      },
    }));

    const allNodes = [...coreFlowNodes, ...portalNodes];
    const inputs: LayoutNodeInput[] = allNodes.map((n) => ({
      id: n.id,
      width: n.width ?? 230,
      height: n.height ?? 118,
    }));

    return {
      layoutInputs: inputs,
      baseNodes: allNodes,
      baseEdges: visibleEdges.slice(0, 4000),
      portalTargets: portalMap,
    };
  }, [
    graph,
    domainGraph,
    graphMode,
    selectedDomainId,
    viewMode,
    showClasses,
    drillLevel,
    selectedLayerId,
    selectedFilePath,
    selectedNodeId,
    collapsedFolders,
    searchQuery,
    filterType,
    filterComplexity,
    filterLayerId,
    layerMeta,
    matchedIds,
    getFilteredNodes,
  ]);

  useEffect(() => {
    const layoutEdges: LayoutEdgeInput[] = baseEdges.map((e) => ({
      source: e.source,
      target: e.target,
    }));

    const reqId = ++reqIdRef.current;

    if (typeof Worker !== "undefined") {
      if (!workerRef.current) {
        workerRef.current = new Worker(
          new URL("../workers/layout.worker.ts", import.meta.url),
          { type: "module" }
        );
      }
      const worker = workerRef.current;
      worker.onmessage = (event: MessageEvent<LayoutWorkerResponse>) => {
        if (event.data.requestId === reqIdRef.current) {
          setPositions(event.data.positions);
        }
      };
      worker.postMessage({
        requestId: reqId,
        nodes: layoutInputs,
        edges: layoutEdges,
        algorithm,
      });
    } else {
      setPositions(computeGraphLayout(layoutInputs, layoutEdges, algorithm).positions);
    }
  }, [layoutInputs, baseEdges, algorithm]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  const focusNodeId = hoveredNodeId ?? (drillLevel !== "layers" ? selectedNodeId : null);
  const highlightedIds = useMemo(() => {
    if (!focusNodeId) return null;
    const set = new Set<string>([focusNodeId]);
    for (const e of baseEdges) {
      if (e.source === focusNodeId) set.add(e.target);
      if (e.target === focusNodeId) set.add(e.source);
    }
    return set;
  }, [focusNodeId, baseEdges]);

  const flowNodes = useMemo(() => {
    const positioned = baseNodes.map((n) => {
      const pos = positions[n.id] ?? n.position;
      const dimmed = highlightedIds ? !highlightedIds.has(n.id) : false;
      return {
        ...n,
        position: pos,
        data: { ...n.data, dimmed },
      };
    });

    // Group files by folder inside a layer using collapsible FolderContainerNodes
    if (drillLevel === "layer" && graph) {
      const folderGroups = new Map<string, Node[]>();
      for (const n of positioned) {
        if (n.type !== "fileCard") continue;
        const folder = String((n.data as { folderName?: string }).folderName ?? ".");
        const list = folderGroups.get(folder) ?? [];
        list.push(n);
        folderGroups.set(folder, list);
      }

      const folderNodes: Node[] = [];
      for (const [folder, group] of folderGroups.entries()) {
        let minX = Infinity;
        let minY = Infinity;
        let maxX = -Infinity;
        let maxY = -Infinity;
        for (const n of group) {
          minX = Math.min(minX, n.position.x);
          minY = Math.min(minY, n.position.y);
          maxX = Math.max(maxX, n.position.x + (n.width ?? 230));
          maxY = Math.max(maxY, n.position.y + (n.height ?? 118));
        }
        const pad = 20;
        const topPad = 38;
        folderNodes.push({
          id: `folder:${folder}`,
          type: "folderContainer",
          position: { x: minX - pad, y: minY - topPad },
          width: maxX - minX + pad * 2,
          height: maxY - minY + topPad + pad,
          selectable: false,
          draggable: false,
          zIndex: -1,
          style: {
            width: maxX - minX + pad * 2,
            height: maxY - minY + topPad + pad,
            pointerEvents: "none",
          },
          data: {
            folderName: folder,
            fileCount: group.length,
            collapsed: Boolean(collapsedFolders[folder]),
            onToggle: toggleFolder,
          },
        });
      }

      // Also show collapsed folder stubs so users can re-expand them
      let stubY = 0;
      for (const [folder, isCollapsed] of Object.entries(collapsedFolders)) {
        if (!isCollapsed || folderGroups.has(folder)) continue;
        folderNodes.push({
          id: `folder-collapsed:${folder}`,
          type: "folderContainer",
          position: { x: 0, y: stubY },
          width: 240,
          height: 46,
          selectable: false,
          draggable: false,
          style: { width: 240, height: 46 },
          data: {
            folderName: folder,
            fileCount: 0,
            collapsed: true,
            onToggle: toggleFolder,
          },
        });
        stubY += 60;
      }

      return [...folderNodes, ...positioned];
    }

    return positioned;
  }, [baseNodes, positions, highlightedIds, drillLevel, graph, collapsedFolders, toggleFolder]);

  const flowEdges = useMemo(
    () =>
      baseEdges.map((e) => ({
        ...e,
        style: {
          ...e.style,
          stroke:
            highlightedIds &&
            e.source !== focusNodeId &&
            e.target !== focusNodeId
              ? "rgba(212,165,116,0.08)"
              : "rgba(212,165,116,0.3)",
        },
      })),
    [baseEdges, highlightedIds, focusNodeId]
  );

  useEffect(() => {
    if (flowNodes.length === 0) return;
    const timer = requestAnimationFrame(() => {
      void fitView({ padding: 0.18, duration: 220 });
    });
    return () => cancelAnimationFrame(timer);
  }, [positions, flowNodes.length, fitView]);

  const activeLayer = graph?.layers.find((l) => l.id === selectedLayerId);

  return (
    <div className="relative flex-1 bg-[var(--bg-root)]">
      {/* Breadcrumb pill top-left */}
      <div className="pointer-events-auto absolute top-3 left-4 z-10 flex items-center gap-2 rounded-full border border-[var(--border-medium)] bg-[var(--bg-panel)]/95 px-3.5 py-1.5 text-xs shadow-lg">
        <button
          type="button"
          onClick={() => {
            if (graphMode === "domain") {
              selectDomain(null);
            } else {
              drillToLayers();
            }
          }}
          className="font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
        >
          {graph?.project.name ?? "Project"}
        </button>
        {graphMode === "domain" && selectedDomainId && (
          <>
            <span className="text-[var(--text-muted)]">›</span>
            <span className="font-mono font-semibold uppercase tracking-wide text-[var(--accent)]">
              {domainGraph?.domains.find((d) => d.id === selectedDomainId)?.name ?? selectedDomainId}
            </span>
          </>
        )}
        {graphMode !== "domain" && activeLayer && (
          <>
            <span className="text-[var(--text-muted)]">›</span>
            <button
              type="button"
              onClick={() => drillToLayer(activeLayer.id)}
              className="font-mono font-semibold uppercase tracking-wide text-[var(--accent)]"
            >
              {activeLayer.name}
            </button>
          </>
        )}
        {selectedFilePath && (
          <>
            <span className="text-[var(--text-muted)]">›</span>
            <span className="font-mono text-[var(--accent-bright)]">{selectedFilePath}</span>
          </>
        )}
        {(activeLayer || selectedFilePath) && (
          <span className="ml-1 text-[11px] text-[var(--text-muted)]">(Esc to go back)</span>
        )}
      </div>

      {/* Hint top-right */}
      <button
        type="button"
        onClick={() => setHelpOpen(true)}
        className="pointer-events-auto absolute top-3 right-4 z-10 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)]/90 px-3 py-1 text-[11px] text-[var(--text-muted)] transition hover:border-[var(--border-medium)] hover:text-[var(--text-secondary)]"
      >
        Press ? for keyboard shortcuts
      </button>

      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        nodeTypes={NODE_TYPES_MAP}
        fitView
        minZoom={0.1}
        maxZoom={2}
        onNodeMouseEnter={(_e, node) => {
          if (node.type !== "folderContainer") {
            setHoveredNode(node.id);
          }
        }}
        onNodeMouseLeave={() => setHoveredNode(null)}
        onNodeClick={(_event, node) => {
          if (node.type === "folderContainer") return;

          if (graphMode === "domain" && domainGraph) {
            if (!selectedDomainId && domainGraph.domains.some((d) => d.id === node.id)) {
              selectDomain(node.id);
              return;
            }
            selectNode(node.id);
            return;
          }

          if (portalTargets.has(node.id)) {
            const target = portalTargets.get(node.id)!;
            if (target.layerId) {
              drillToLayer(target.layerId);
            }
            selectNode(target.nodeId);
            return;
          }

          if (drillLevel === "layers" && graph?.layers.some((l) => l.id === node.id)) {
            drillToLayer(node.id);
            return;
          }

          selectNode(node.id);
        }}
        onNodeDoubleClick={(_event, node) => {
          const graphNode = graph?.nodes.find((n) => n.id === node.id);
          if (graphNode?.filePath) {
            drillToFile(graphNode.filePath);
          }
        }}
      >
        <Background color="var(--border-subtle)" gap={22} size={1} />
        <Controls position="bottom-left" />
        <MiniMap
          position="bottom-right"
          bgColor="var(--bg-surface)"
          nodeColor={(n) => {
            if (n.type === "folderContainer") return "transparent";
            const gNode = graph?.nodes.find((gn) => gn.id === n.id);
            if (gNode) return getNodeTypeColor(gNode.type);
            return layerMeta.colorMap.get(n.id) ?? "var(--accent)";
          }}
          nodeStrokeColor="var(--bg-root)"
          nodeStrokeWidth={2}
          maskColor="rgba(10, 10, 10, 0.25)"
          maskStrokeColor="var(--accent)"
          pannable
          zoomable
        />
      </ReactFlow>
    </div>
  );
}

export function GraphCanvas() {
  return (
    <ReactFlowProvider>
      <GraphCanvasInner />
    </ReactFlowProvider>
  );
}
