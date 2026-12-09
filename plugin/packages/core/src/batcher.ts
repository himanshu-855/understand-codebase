import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { UndirectedGraph } from "graphology";
import louvain from "graphology-communities-louvain";
import { readJsonIfExists, writeJsonAtomic } from "./persistence.js";
import type { KnowledgeGraph } from "./types.js";

export interface FileBatch {
  batchId: string;
  communityId: number;
  filePaths: string[];
  nodeIds: string[];
  batchHash?: string;
}

export interface BatchPlan {
  totalFiles: number;
  batches: FileBatch[];
}

export interface BatchOptions {
  minBatchSize?: number;
  maxBatchSize?: number;
  maxBatchTokens?: number;
  rootDir?: string;
  existingBatches?: FileBatch[];
}

function compareStrings(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function estimateFileTokens(
  filePath: string,
  rootDir: string | undefined,
  lineRange?: [number, number]
): number {
  if (rootDir) {
    const abs = path.join(rootDir, filePath);
    try {
      if (fs.existsSync(abs)) {
        return Math.max(1, Math.ceil(fs.statSync(abs).size / 4));
      }
    } catch {
      // fall through to metadata estimate
    }
  }
  if (lineRange) {
    return Math.max(100, (lineRange[1] - lineRange[0] + 1) * 15);
  }
  return 300;
}

export function createBatches(
  graph: KnowledgeGraph,
  options: BatchOptions = {}
): BatchPlan {
  const minSize = options.minBatchSize ?? 10;
  const maxSize = options.maxBatchSize ?? 15;
  const maxTokens = options.maxBatchTokens ?? 12_000;
  const rootDir = options.rootDir;
  const existingBatches = options.existingBatches;

  // Identify file-level nodes (nodes that have a filePath and whose id is <prefix>:<filePath>)
  const fileNodes = graph.nodes
    .filter((n) => n.filePath && n.id === `${n.type === "file" ? "file" : n.type}:${n.filePath}`)
    .sort((a, b) => compareStrings(a.filePath ?? "", b.filePath ?? ""));

  if (fileNodes.length === 0) {
    return { totalFiles: 0, batches: [] };
  }

  // Map every node ID to its owning filePath (in deterministic node.id order)
  const nodeIdToFile = new Map<string, string>();
  const fileToNodeIds = new Map<string, string[]>();
  const sortedNodes = [...graph.nodes].sort((a, b) => compareStrings(a.id, b.id));
  for (const node of sortedNodes) {
    if (!node.filePath) {
      continue;
    }
    nodeIdToFile.set(node.id, node.filePath);
    const list = fileToNodeIds.get(node.filePath) ?? [];
    list.push(node.id);
    fileToNodeIds.set(node.filePath, list);
  }

  if (existingBatches && existingBatches.length > 0) {
    return createIncrementalBatches(
      graph,
      fileNodes,
      nodeIdToFile,
      fileToNodeIds,
      existingBatches,
      { minSize, maxSize, maxTokens, rootDir }
    );
  }

  return createFreshBatches(
    graph,
    fileNodes,
    nodeIdToFile,
    fileToNodeIds,
    1,
    { minSize, maxSize, maxTokens, rootDir }
  );
}

function createIncrementalBatches(
  graph: KnowledgeGraph,
  fileNodes: KnowledgeGraph["nodes"],
  nodeIdToFile: Map<string, string>,
  fileToNodeIds: Map<string, string[]>,
  existingBatches: FileBatch[],
  cfg: { minSize: number; maxSize: number; maxTokens: number; rootDir?: string }
): BatchPlan {
  const currentFiles = new Set(fileNodes.map((n) => n.filePath!));
  const assignedFiles = new Set<string>();
  const preservedBatches: FileBatch[] = [];
  let maxBatchNum = 0;

  for (const eb of existingBatches) {
    const match = /^batch-(\d+)$/.exec(eb.batchId);
    if (match?.[1]) {
      maxBatchNum = Math.max(maxBatchNum, Number(match[1]));
    }
    const keptFiles = (eb.filePaths ?? [])
      .filter((fp) => currentFiles.has(fp) && !assignedFiles.has(fp))
      .sort(compareStrings);
    if (keptFiles.length === 0) {
      continue;
    }
    for (const fp of keptFiles) {
      assignedFiles.add(fp);
    }
    const nodeIds = keptFiles
      .flatMap((fp) => fileToNodeIds.get(fp) ?? [])
      .sort(compareStrings);
    preservedBatches.push({
      batchId: eb.batchId,
      communityId: eb.communityId,
      filePaths: keptFiles,
      nodeIds,
    });
  }

  const unassignedFileNodes = fileNodes.filter((n) => !assignedFiles.has(n.filePath!));
  if (unassignedFileNodes.length === 0) {
    return { totalFiles: fileNodes.length, batches: preservedBatches };
  }

  const newPlan = createFreshBatches(
    graph,
    unassignedFileNodes,
    nodeIdToFile,
    fileToNodeIds,
    maxBatchNum + 1,
    cfg
  );
  return {
    totalFiles: fileNodes.length,
    batches: [...preservedBatches, ...newPlan.batches],
  };
}

function createFreshBatches(
  graph: KnowledgeGraph,
  fileNodes: KnowledgeGraph["nodes"],
  nodeIdToFile: Map<string, string>,
  fileToNodeIds: Map<string, string[]>,
  startBatchIndex: number,
  cfg: { minSize: number; maxSize: number; maxTokens: number; rootDir?: string }
): BatchPlan {
  const { minSize, maxSize, maxTokens, rootDir } = cfg;

  const g = new UndirectedGraph({ multi: false });
  for (const fn of fileNodes) {
    if (fn.filePath && !g.hasNode(fn.filePath)) {
      g.addNode(fn.filePath);
    }
  }

  const edgeKeys = new Set<string>();
  const sortedEdges: Array<[string, string]> = [];
  for (const edge of graph.edges) {
    const srcFile = nodeIdToFile.get(edge.source);
    const dstFile = nodeIdToFile.get(edge.target);
    if (srcFile && dstFile && srcFile !== dstFile && g.hasNode(srcFile) && g.hasNode(dstFile)) {
      const [a, b] = compareStrings(srcFile, dstFile) <= 0 ? [srcFile, dstFile] : [dstFile, srcFile];
      const key = `${a}\0${b}`;
      if (!edgeKeys.has(key)) {
        edgeKeys.add(key);
        sortedEdges.push([a, b]);
      }
    }
  }
  sortedEdges.sort((e1, e2) => compareStrings(e1[0], e2[0]) || compareStrings(e1[1], e2[1]));
  for (const [a, b] of sortedEdges) {
    g.addEdge(a, b);
  }

  const communities: Record<string, number> =
    g.size > 0
      ? louvain(g, { rng: mulberry32(0x5f3759df) })
      : Object.fromEntries(fileNodes.map((n, idx) => [n.filePath!, idx]));

  // Group files by community
  const byCommunity = new Map<number, string[]>();
  for (const fn of fileNodes) {
    const fp = fn.filePath!;
    const cid = communities[fp] ?? 0;
    const list = byCommunity.get(cid) ?? [];
    list.push(fp);
    byCommunity.set(cid, list);
  }

  // Sort communities deterministically by their first filePath
  const sortedGroups = Array.from(byCommunity.entries())
    .map(([cid, files]) => ({
      communityId: cid,
      files: files.sort(compareStrings),
    }))
    .sort((a, b) => compareStrings(a.files[0] ?? "", b.files[0] ?? ""));

  // Estimate tokens per file for token-capped batching
  const fileTokens = new Map<string, number>();
  for (const fn of fileNodes) {
    if (fn.filePath) {
      fileTokens.set(fn.filePath, estimateFileTokens(fn.filePath, rootDir, fn.lineRange));
    }
  }
  const sumTokens = (files: readonly string[]): number =>
    files.reduce((acc, fp) => acc + (fileTokens.get(fp) ?? 300), 0);

  // Merge undersized groups (< minSize) into adjacent groups within maxSize & maxTokens
  const mergedGroups: Array<{ communityId: number; files: string[] }> = [];
  let pending: { communityId: number; files: string[] } | null = null;

  for (const group of sortedGroups) {
    if (pending) {
      const combinedLen = pending.files.length + group.files.length;
      const combinedTok = sumTokens(pending.files) + sumTokens(group.files);
      if (combinedLen <= maxSize && combinedTok <= maxTokens) {
        pending.files.push(...group.files);
        if (pending.files.length >= minSize || sumTokens(pending.files) >= maxTokens) {
          mergedGroups.push(pending);
          pending = null;
        }
        continue;
      } else {
        mergedGroups.push(pending);
        pending = null;
      }
    }

    if (group.files.length < minSize && sumTokens(group.files) < maxTokens) {
      pending = { communityId: group.communityId, files: [...group.files] };
    } else {
      mergedGroups.push(group);
    }
  }

  if (pending) {
    const last = mergedGroups.at(-1);
    if (
      last &&
      last.files.length + pending.files.length <= maxSize &&
      sumTokens(last.files) + sumTokens(pending.files) <= maxTokens
    ) {
      last.files.push(...pending.files);
    } else {
      mergedGroups.push(pending);
    }
  }

  const batches: FileBatch[] = [];
  let batchIndex = startBatchIndex;

  for (const group of mergedGroups) {
    const sortedFiles = [...group.files].sort(compareStrings);
    let slice: string[] = [];
    let sliceTokens = 0;

    const flushSlice = () => {
      if (slice.length === 0) return;
      const nodeIds = slice
        .flatMap((fp) => fileToNodeIds.get(fp) ?? [])
        .sort(compareStrings);
      batches.push({
        batchId: `batch-${String(batchIndex++).padStart(3, "0")}`,
        communityId: group.communityId,
        filePaths: slice,
        nodeIds,
      });
      slice = [];
      sliceTokens = 0;
    };

    for (const fp of sortedFiles) {
      const tok = fileTokens.get(fp) ?? 300;
      if (slice.length > 0 && (slice.length >= maxSize || sliceTokens + tok > maxTokens)) {
        flushSlice();
      }
      slice.push(fp);
      sliceTokens += tok;
    }
    flushSlice();
  }

  return {
    totalFiles: fileNodes.length,
    batches,
  };
}

export function computeBatchHash(
  rootDir: string,
  batch: Pick<FileBatch, "filePaths" | "nodeIds">
): string {
  const hash = crypto.createHash("sha256");
  for (const nid of [...batch.nodeIds].sort()) {
    hash.update(`node:${nid}\0`);
  }
  for (const fp of [...batch.filePaths].sort()) {
    const abs = path.join(rootDir, fp);
    hash.update(`file:${fp}\0`);
    if (fs.existsSync(abs)) {
      hash.update(fs.readFileSync(abs));
    }
    hash.update("\0");
  }
  return hash.digest("hex");
}

export function reconcileBatchArtifacts(
  rootDir: string,
  interDir: string,
  batches: FileBatch[]
): FileBatch[] {
  fs.mkdirSync(interDir, { recursive: true });
  const withHashes = batches.map((b) => ({
    ...b,
    batchHash: computeBatchHash(rootDir, b),
  }));

  const prevBatches = readJsonIfExists<{ batches?: FileBatch[] }>(
    path.join(interDir, "batches.json")
  );
  const prevHashByBatchId = new Map<string, string>();
  for (const pb of prevBatches?.batches ?? []) {
    if (pb.batchId && pb.batchHash) {
      prevHashByBatchId.set(pb.batchId, pb.batchHash);
    }
  }

  const statePath = path.join(interDir, "batch-state.json");
  const prevState = readJsonIfExists<{
    retries?: Record<string, number>;
    completedHashes?: Record<string, string>;
  }>(statePath);
  const retries: Record<string, number> = { ...(prevState?.retries ?? {}) };
  const completedHashes: Record<string, string> = {
    ...(prevState?.completedHashes ?? {}),
  };

  for (const b of withHashes) {
    const batchFile = path.join(interDir, `${b.batchId}.json`);
    const recordedHash =
      completedHashes[b.batchId] ?? prevHashByBatchId.get(b.batchId);

    if (fs.existsSync(batchFile)) {
      if (recordedHash && recordedHash === b.batchHash) {
        completedHashes[b.batchId] = b.batchHash;
      } else {
        fs.rmSync(batchFile, { force: true });
        delete retries[b.batchId];
        delete completedHashes[b.batchId];
      }
    } else {
      delete retries[b.batchId];
      delete completedHashes[b.batchId];
    }
  }

  writeJsonAtomic(statePath, { retries, completedHashes });
  return withHashes;
}
