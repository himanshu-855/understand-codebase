import { DomainGraphSchema } from "./schema.js";
import type {
  DomainFlow,
  DomainFlowStep,
  DomainGraph,
  DomainGroup,
  GraphEdge,
  GraphNode,
  KnowledgeGraph,
} from "./types.js";

export interface RawDomainStepInput {
  id?: string;
  order?: number;
  title?: string;
  description?: string;
  linkedNodeIds?: unknown;
}

export interface RawDomainFlowInput {
  id?: string;
  domainId?: string;
  name?: string;
  description?: string;
  steps?: unknown;
}

export interface RawDomainGroupInput {
  id?: string;
  name?: string;
  description?: string;
  nodeIds?: unknown;
  flowIds?: unknown;
}

export interface RawDomainInput {
  domains?: unknown;
  flows?: unknown;
}

export interface MergeDomainResult {
  domainGraph: DomainGraph;
  rejectedNodeIds: string[];
  droppedSteps: number;
  droppedFlows: number;
  droppedDomains: number;
}

function slugify(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned || fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

export function mergeDomainGraph(
  knowledgeGraph: KnowledgeGraph,
  rawInput: unknown
): MergeDomainResult {
  const input = (rawInput && typeof rawInput === "object" ? rawInput : {}) as RawDomainInput;
  const validNodeIds = new Set(knowledgeGraph.nodes.map((n) => n.id));
  const rejectedSet = new Set<string>();

  let droppedSteps = 0;
  let droppedFlows = 0;
  let droppedDomains = 0;

  const rawDomains = Array.isArray(input.domains)
    ? (input.domains as RawDomainGroupInput[])
    : [];
  const rawFlows = Array.isArray(input.flows) ? (input.flows as RawDomainFlowInput[]) : [];

  const preliminaryDomains = new Map<
    string,
    { id: string; name: string; description: string; nodeIds: Set<string>; flowIds: string[] }
  >();

  for (let i = 0; i < rawDomains.length; i++) {
    const raw = rawDomains[i]!;
    const name = typeof raw.name === "string" && raw.name.trim() ? raw.name.trim() : `Domain ${i + 1}`;
    const id =
      typeof raw.id === "string" && raw.id.trim()
        ? raw.id.trim()
        : `domain:${slugify(name, `d-${i + 1}`)}`;

    const acceptedNodeIds = new Set<string>();
    for (const nid of asStringArray(raw.nodeIds)) {
      if (validNodeIds.has(nid)) {
        acceptedNodeIds.add(nid);
      } else {
        rejectedSet.add(nid);
      }
    }

    preliminaryDomains.set(id, {
      id,
      name,
      description: typeof raw.description === "string" ? raw.description.trim() : "",
      nodeIds: acceptedNodeIds,
      flowIds: [],
    });
  }

  const flows: DomainFlow[] = [];
  for (let fIdx = 0; fIdx < rawFlows.length; fIdx++) {
    const rawFlow = rawFlows[fIdx]!;
    const domainId = typeof rawFlow.domainId === "string" ? rawFlow.domainId.trim() : "";
    const domain = preliminaryDomains.get(domainId);
    if (!domain) {
      droppedFlows += 1;
      continue;
    }

    const flowName =
      typeof rawFlow.name === "string" && rawFlow.name.trim()
        ? rawFlow.name.trim()
        : `Flow ${fIdx + 1}`;
    const flowId =
      typeof rawFlow.id === "string" && rawFlow.id.trim()
        ? rawFlow.id.trim()
        : `flow:${slugify(flowName, `f-${fIdx + 1}`)}`;

    const rawSteps = Array.isArray(rawFlow.steps)
      ? (rawFlow.steps as RawDomainStepInput[])
      : [];
    const steps: DomainFlowStep[] = [];

    for (let sIdx = 0; sIdx < rawSteps.length; sIdx++) {
      const rawStep = rawSteps[sIdx]!;
      const linkedNodeIds: string[] = [];
      for (const nid of asStringArray(rawStep.linkedNodeIds)) {
        if (validNodeIds.has(nid)) {
          if (!linkedNodeIds.includes(nid)) linkedNodeIds.push(nid);
        } else {
          rejectedSet.add(nid);
        }
      }

      if (linkedNodeIds.length === 0) {
        droppedSteps += 1;
        continue;
      }

      const order =
        typeof rawStep.order === "number" && Number.isFinite(rawStep.order)
          ? Math.max(1, Math.round(rawStep.order))
          : steps.length + 1;
      const title =
        typeof rawStep.title === "string" && rawStep.title.trim()
          ? rawStep.title.trim()
          : `Step ${order}`;
      const stepId =
        typeof rawStep.id === "string" && rawStep.id.trim()
          ? rawStep.id.trim()
          : `step:${slugify(flowId, `f-${fIdx + 1}`)}:${order}`;

      for (const nid of linkedNodeIds) {
        domain.nodeIds.add(nid);
      }

      steps.push({
        id: stepId,
        order,
        title,
        description: typeof rawStep.description === "string" ? rawStep.description.trim() : "",
        linkedNodeIds: linkedNodeIds.sort(),
      });
    }

    if (steps.length === 0) {
      droppedFlows += 1;
      continue;
    }

    steps.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
    domain.flowIds.push(flowId);
    flows.push({
      id: flowId,
      domainId,
      name: flowName,
      description: typeof rawFlow.description === "string" ? rawFlow.description.trim() : "",
      steps,
    });
  }

  const domains: DomainGroup[] = [];
  for (const dom of preliminaryDomains.values()) {
    if (dom.flowIds.length === 0 && dom.nodeIds.size === 0) {
      droppedDomains += 1;
      continue;
    }
    domains.push({
      id: dom.id,
      name: dom.name,
      description: dom.description,
      nodeIds: [...dom.nodeIds].sort(),
      flowIds: [...dom.flowIds].sort(),
    });
  }

  domains.sort((a, b) => a.id.localeCompare(b.id));
  flows.sort((a, b) => a.id.localeCompare(b.id));

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];

  for (const dom of domains) {
    nodes.push({
      id: dom.id,
      type: "domain",
      name: dom.name,
      summary: dom.description || `${dom.flowIds.length} flows, ${dom.nodeIds.length} code nodes.`,
      tags: ["domain"],
      complexity: dom.flowIds.length > 2 ? "moderate" : "simple",
      metadata: {
        nodeIds: dom.nodeIds,
        flowIds: dom.flowIds,
      },
    });
  }

  for (const flow of flows) {
    nodes.push({
      id: flow.id,
      type: "flow",
      name: flow.name,
      summary: flow.description || `${flow.steps.length} steps.`,
      tags: ["flow"],
      complexity: flow.steps.length > 4 ? "moderate" : "simple",
      metadata: {
        domainId: flow.domainId,
        stepCount: flow.steps.length,
      },
    });
    edges.push({
      source: flow.domainId,
      target: flow.id,
      type: "contains_flow",
      direction: "forward",
      weight: 0.9,
    });

    for (let i = 0; i < flow.steps.length; i++) {
      const step = flow.steps[i]!;
      nodes.push({
        id: step.id,
        type: "step",
        name: `${step.order}. ${step.title}`,
        summary: step.description,
        tags: ["step"],
        complexity: step.linkedNodeIds.length > 3 ? "moderate" : "simple",
        metadata: {
          domainId: flow.domainId,
          flowId: flow.id,
          order: step.order,
          linkedNodeIds: step.linkedNodeIds,
        },
      });
      edges.push({
        source: i === 0 ? flow.id : flow.steps[i - 1]!.id,
        target: step.id,
        type: "flow_step",
        direction: "forward",
        weight: 0.8,
      });
    }
  }

  // Derive deterministic cross_domain edges when code nodes in domain A connect to code nodes in domain B
  const domainsByCodeNode = new Map<string, string[]>();
  for (const dom of domains) {
    for (const nid of dom.nodeIds) {
      const list = domainsByCodeNode.get(nid) ?? [];
      list.push(dom.id);
      domainsByCodeNode.set(nid, list);
    }
  }
  const crossDomainSeen = new Set<string>();
  for (const edge of knowledgeGraph.edges) {
    const srcDomains = domainsByCodeNode.get(edge.source) ?? [];
    const tgtDomains = domainsByCodeNode.get(edge.target) ?? [];
    for (const sd of srcDomains) {
      for (const td of tgtDomains) {
        if (sd === td) continue;
        const key = `${sd}->${td}`;
        if (!crossDomainSeen.has(key)) {
          crossDomainSeen.add(key);
          edges.push({
            source: sd,
            target: td,
            type: "cross_domain",
            direction: "forward",
            weight: 0.5,
          });
        }
      }
    }
  }

  const domainGraph = DomainGraphSchema.parse({
    version: "1.0.0",
    generatedAt: new Date().toISOString(),
    project: knowledgeGraph.project,
    domains,
    flows,
    nodes,
    edges,
  });

  return {
    domainGraph,
    rejectedNodeIds: [...rejectedSet].sort(),
    droppedSteps,
    droppedFlows,
    droppedDomains,
  };
}
