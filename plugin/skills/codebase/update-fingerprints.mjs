import path from "node:path";
import { pathToFileURL } from "node:url";
import { analyzeRepository, saveFingerprints } from "../../packages/core/dist/index.js";

export async function runUpdateFingerprints(targetPath = ".") {
  const resolved = path.resolve(targetPath);
  const { fingerprints } = await analyzeRepository(resolved);
  return saveFingerprints(resolved, fingerprints);
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMain) {
  const target = process.argv[2] ?? ".";
  runUpdateFingerprints(target)
    .then((savedPath) => {
      console.log(`Updated fingerprints -> ${savedPath}`);
    })
    .catch((err) => {
      console.error(err instanceof Error ? err.message : String(err));
      process.exit(1);
    });
}
