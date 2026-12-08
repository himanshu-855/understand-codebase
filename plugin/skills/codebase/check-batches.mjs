import path from "node:path";
import { pathToFileURL } from "node:url";
import {
  getUcDir,
  inspectBatchProgress,
  markBatchDispatched,
} from "../../packages/core/dist/index.js";

export function runCheckBatchesCli(targetPath = ".", markDispatched = false) {
  const ucDir = getUcDir(path.resolve(targetPath));
  const report = inspectBatchProgress(ucDir);
  if (markDispatched) {
    markBatchDispatched(
      ucDir,
      [...report.pending, ...report.retry].map((b) => b.batchId)
    );
  }
  return report;
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  try {
    const args = process.argv.slice(2);
    const markDispatched = args.includes("--mark-dispatched");
    const target = args.find((a) => !a.startsWith("-")) ?? ".";
    const report = runCheckBatchesCli(target, markDispatched);

    for (const line of report.reports) {
      console.error(`[batch-report] ${line}`);
    }
    console.log(
      JSON.stringify(
        {
          completed: report.completed.map((b) => b.batchId),
          pending: report.pending.map((b) => b.batchId),
          retry: report.retry.map((b) => b.batchId),
          failed: report.failed.map((f) => ({ batchId: f.batch.batchId, reason: f.reason })),
        },
        null,
        2
      )
    );
    if (report.failed.length > 0) {
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
