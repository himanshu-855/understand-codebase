import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { BatchPlan, FileBatch } from "./batcher.js";
import { readJsonIfExists, writeJsonAtomic } from "./persistence.js";
import { ComplexitySchema, EdgeDirectionSchema, EdgeTypeSchema } from "./schema.js";

export const BatchNodeUpdateSchema = z.object({
  id: z.string().min(1),
  summary: z.string(),
  tags: z.array(z.string()),
  complexity: ComplexitySchema.optional(),
});

export const BatchEdgeSchema = z.object({
  source: z.string().min(1),
  target: z.string().min(1),
  type: EdgeTypeSchema,
  direction: EdgeDirectionSchema.optional(),
  weight: z.number().min(0).max(1).optional(),
  description: z.string().optional(),
});

export const BatchOutputSchema = z.object({
  batchId: z.string().min(1),
  nodeUpdates: z.array(BatchNodeUpdateSchema),
  edges: z.array(BatchEdgeSchema).optional(),
});

export type BatchOutput = z.infer<typeof BatchOutputSchema>;

export interface BatchStateFile {
  retries: Record<string, number>;
  completedHashes?: Record<string, string>;
}

export interface BatchProgressReport {
  completed: FileBatch[];
  pending: FileBatch[];
  retry: FileBatch[];
  failed: Array<{ batch: FileBatch; reason: string }>;
  reports: string[];
}

export function inspectBatchProgress(ucDir: string): BatchProgressReport {
  const intermediateDir = path.join(ucDir, "intermediate");
  const batchesPath = path.join(intermediateDir, "batches.json");
  const plan = readJsonIfExists<BatchPlan>(batchesPath);
  if (!plan) {
    throw new Error(`Missing batch plan at ${batchesPath}`);
  }

  const statePath = path.join(intermediateDir, "batch-state.json");
  const state = readJsonIfExists<BatchStateFile>(statePath) ?? {
    retries: {},
    completedHashes: {},
  };
  const completedHashes = state.completedHashes ?? {};
  state.completedHashes = completedHashes;

  const completed: FileBatch[] = [];
  const pending: FileBatch[] = [];
  const retry: FileBatch[] = [];
  const failed: Array<{ batch: FileBatch; reason: string }> = [];
  const reports: string[] = [];

  for (const batch of plan.batches) {
    const batchFile = path.join(intermediateDir, `${batch.batchId}.json`);
    if (!fs.existsSync(batchFile)) {
      const priorAttempts = state.retries[batch.batchId] ?? 0;
      if (priorAttempts === 0) {
        // First time seen without output: schedule initial run (or retry if marked attempted)
        pending.push(batch);
      } else if (priorAttempts === 1) {
        state.retries[batch.batchId] = 2;
        retry.push(batch);
        reports.push(`Batch ${batch.batchId} missing output — retrying once (attempt 2 of 2).`);
      } else {
        failed.push({ batch, reason: "Missing batch output after retry" });
        reports.push(`Batch ${batch.batchId} failed: missing output after retry.`);
      }
      continue;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(fs.readFileSync(batchFile, "utf8"));
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const priorAttempts = state.retries[batch.batchId] ?? 0;
      if (priorAttempts <= 1) {
        state.retries[batch.batchId] = 2;
        retry.push(batch);
        reports.push(`Batch ${batch.batchId} has invalid JSON (${msg}) — retrying once.`);
      } else {
        failed.push({ batch, reason: `Invalid JSON after retry: ${msg}` });
        reports.push(`Batch ${batch.batchId} failed: invalid JSON after retry (${msg}).`);
      }
      continue;
    }

    const validated = BatchOutputSchema.safeParse(parsedJson);
    if (!validated.success) {
      const msg = validated.error.issues.map((i) => i.message).join("; ");
      const priorAttempts = state.retries[batch.batchId] ?? 0;
      if (priorAttempts <= 1) {
        state.retries[batch.batchId] = 2;
        retry.push(batch);
        reports.push(`Batch ${batch.batchId} failed schema check (${msg}) — retrying once.`);
      } else {
        failed.push({ batch, reason: `Invalid batch schema after retry: ${msg}` });
        reports.push(`Batch ${batch.batchId} failed: invalid batch schema after retry (${msg}).`);
      }
      continue;
    }

    // Check content-hash & node coverage when batches.json carries batchHash
    if (batch.batchHash) {
      const priorHash = completedHashes[batch.batchId];
      if (priorHash && priorHash !== batch.batchHash) {
        pending.push(batch);
        reports.push(
          `Batch ${batch.batchId} hash changed (${priorHash.slice(0, 8)} -> ${batch.batchHash.slice(0, 8)}) — scheduling re-analysis.`
        );
        continue;
      }
      const updatedIds = new Set(
        validated.data.nodeUpdates
          .filter((u) => u.summary.trim().length > 0)
          .map((u) => u.id)
      );
      const missingNodes = batch.nodeIds.filter((nid) => !updatedIds.has(nid));
      if (missingNodes.length > 0) {
        pending.push(batch);
        reports.push(
          `Batch ${batch.batchId} is missing summaries for ${missingNodes.length} node(s) — scheduling re-analysis.`
        );
        continue;
      }
      completedHashes[batch.batchId] = batch.batchHash;
    }

    completed.push(batch);
  }

  writeJsonAtomic(statePath, state);

  return {
    completed,
    pending,
    retry,
    failed,
    reports,
  };
}

export function markBatchDispatched(ucDir: string, batchIds: readonly string[]): void {
  const statePath = path.join(ucDir, "intermediate", "batch-state.json");
  const state = readJsonIfExists<BatchStateFile>(statePath) ?? { retries: {} };
  for (const id of batchIds) {
    state.retries[id] = Math.max(state.retries[id] ?? 0, 1);
  }
  writeJsonAtomic(statePath, state);
}
