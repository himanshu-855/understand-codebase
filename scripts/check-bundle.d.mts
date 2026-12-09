export function computePluginSourceHash(): string;
export function checkBundleFreshness():
  | { fresh: true; sourceHash: string }
  | { fresh: false; reason: string };
