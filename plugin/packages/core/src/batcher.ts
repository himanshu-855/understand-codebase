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
}

export function createBatches(
  graph: KnowledgeGraph,
  options: BatchOptions = {}
): BatchPlan {
  const minSize = options.minBatchSize ?? 3;
  const maxSize = options.maxBatchSize ?? 35;

  // Identify file-level nodes (nodes that have a filePath and whose id is <prefix>:<filePath>)
  const fileNodes = graph.nodes
    .filter((n) => n.filePath && n.id === `${n.type === "file" ? "file" : n.type}:${n.filePath}`)
    .sort((a, b) => (a.filePath ?? "").localeCompare(b.filePath ?? "", "en"));

  if (fileNodes.length === 0) {
    return { totalFiles: 0, batches: [] };
  }

  // Map every node ID to its owning filePath
  const nodeIdToFile = new Map<string, string>();
  const fileToNodeIds = new Map<string, string[]>();
  for (const node of graph.nodes) {
    if (!node.filePath) {
      continue;
    }
    nodeIdToFile.set(node.id, node.filePath);
    const list = fileToNodeIds.get(node.filePath) ?? [];
    list.push(node.id);
    fileToNodeIds.set(node.filePath, list);
  }

  const g = new UndirectedGraph({ multi: false });
  for (const fn of fileNodes) {
    if (fn.filePath && !g.hasNode(fn.filePath)) {
      g.addNode(fn.filePath);
    }
  }

  for (const edge of graph.edges) {
    const srcFile = nodeIdToFile.get(edge.source);
    const dstFile = nodeIdToFile.get(edge.target);
    if (srcFile && dstFile && srcFile !== dstFile && g.hasNode(srcFile) && g.hasNode(dstFile)) {
      if (!g.hasEdge(srcFile, dstFile)) {
        g.addEdge(srcFile, dstFile);
      }
    }
  }

  const communities: Record<string, number> =
    g.size > 0
      ? louvain(g)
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
      files: files.sort((a, b) => a.localeCompare(b, "en")),
    }))
    .sort((a, b) => (a.files[0] ?? "").localeCompare(b.files[0] ?? "", "en"));

  // Merge undersized groups (< minSize) into adjacent groups, then chunk oversized (> maxSize)
  const mergedGroups: Array<{ communityId: number; files: string[] }> = [];
  let pending: { communityId: number; files: string[] } | null = null;

  for (const group of sortedGroups) {
    if (pending) {
      if (pending.files.length + group.files.length <= maxSize) {
        pending.files.push(...group.files);
        if (pending.files.length >= minSize) {
          mergedGroups.push(pending);
          pending = null;
        }
        continue;
      } else {
        mergedGroups.push(pending);
        pending = null;
      }
    }

    if (group.files.length < minSize) {
      pending = { communityId: group.communityId, files: [...group.files] };
    } else {
      mergedGroups.push(group);
    }
  }

  if (pending) {
    const last = mergedGroups.at(-1);
    if (last && last.files.length + pending.files.length <= maxSize) {
      last.files.push(...pending.files);
    } else {
      mergedGroups.push(pending);
    }
  }

  const batches: FileBatch[] = [];
  let batchIndex = 1;

  for (const group of mergedGroups) {
    const sortedFiles = [...group.files].sort((a, b) => a.localeCompare(b, "en"));
    for (let i = 0; i < sortedFiles.length; i += maxSize) {
      const slice = sortedFiles.slice(i, i + maxSize);
      const nodeIds = slice
        .flatMap((fp) => fileToNodeIds.get(fp) ?? [])
        .sort((a, b) => a.localeCompare(b, "en"));

      batches.push({
        batchId: `batch-${String(batchIndex++).padStart(3, "0")}`,
        communityId: group.communityId,
        filePaths: slice,
        nodeIds,
      });
    }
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
