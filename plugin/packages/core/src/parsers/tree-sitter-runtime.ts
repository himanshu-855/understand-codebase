import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { Language, Parser } from "web-tree-sitter";

const require = createRequire(import.meta.url);

let initPromise: Promise<void> | null = null;
const languageCache = new Map<string, Promise<Language>>();

const PACKAGE_WASM_PATHS: Record<string, string> = {
  "tree-sitter-kotlin.wasm": "@tree-sitter-grammars/tree-sitter-kotlin/tree-sitter-kotlin.wasm",
  "tree-sitter-scala.wasm": "tree-sitter-scala/tree-sitter-scala.wasm",
};

function findBundledWasm(wasmName: string): string | undefined {
  const candidates = [
    path.resolve(import.meta.dirname, "wasm", wasmName),
    path.resolve(import.meta.dirname, "../wasm", wasmName),
    path.resolve(import.meta.dirname, "../../wasm", wasmName),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return undefined;
}

function resolveWasmPath(wasmName: string): string | undefined {
  const bundled = findBundledWasm(wasmName);
  if (bundled) {
    return bundled;
  }

  const localBuilt = path.resolve(import.meta.dirname, "../../grammars", wasmName);
  if (fs.existsSync(localBuilt)) {
    return localBuilt;
  }

  const pkgSpec = PACKAGE_WASM_PATHS[wasmName];
  if (pkgSpec) {
    try {
      const resolved = require.resolve(pkgSpec);
      if (fs.existsSync(resolved)) {
        return resolved;
      }
    } catch {
      return undefined;
    }
  }

  try {
    const pkgJsonPath = require.resolve("@vscode/tree-sitter-wasm/package.json");
    const candidate = path.join(path.dirname(pkgJsonPath), "wasm", wasmName);
    return fs.existsSync(candidate) ? candidate : undefined;
  } catch {
    return undefined;
  }
}

export function hasWasmGrammar(wasmName: string): boolean {
  return resolveWasmPath(wasmName) !== undefined;
}

export async function ensureTreeSitterInit(): Promise<void> {
  if (!initPromise) {
    const coreWasm =
      findBundledWasm("web-tree-sitter.wasm") ?? findBundledWasm("tree-sitter.wasm");
    initPromise = coreWasm
      ? Parser.init({
          locateFile: (scriptName: string) =>
            findBundledWasm(scriptName) ?? scriptName,
        })
      : Parser.init();
  }
  return initPromise;
}

export async function loadTreeSitterLanguage(wasmName: string): Promise<Language> {
  const cached = languageCache.get(wasmName);
  if (cached) {
    return cached;
  }

  const loader = (async () => {
    await ensureTreeSitterInit();
    const wasmPath = resolveWasmPath(wasmName);
    if (!wasmPath) {
      throw new Error(`Tree-sitter WASM grammar not found: ${wasmName}`);
    }
    return Language.load(wasmPath);
  })();

  languageCache.set(wasmName, loader);
  return loader;
}

export async function createTreeSitterParser(wasmName: string): Promise<Parser> {
  const language = await loadTreeSitterLanguage(wasmName);
  const parser = new Parser();
  parser.setLanguage(language);
  return parser;
}
