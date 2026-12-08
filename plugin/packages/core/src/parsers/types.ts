import type { EdgeType, NodeType } from "../types.js";

export interface ExtractedSymbol {
  kind: Extract<NodeType, "function" | "class" | "table" | "endpoint" | "service" | "schema" | "pipeline" | "resource">;
  name: string;
  /** Owner symbol name when disambiguating methods/nested symbols (e.g., "ClassName"). */
  owner?: string;
  lineRange: [number, number];
  /** Superclass or implemented interfaces/traits. */
  inherits?: string[];
  implements?: string[];
  exported?: boolean;
}

export interface ExtractedImport {
  /** Raw specifier or module name (e.g., "./utils/greet.js", "app.helper", "react"). */
  source: string;
  /** Imported symbol names, or ["*"] for namespace, or ["default"]. */
  specifiers: string[];
  /** Optional map from local alias to original exported symbol name. */
  aliases?: Record<string, string>;
  line: number;
}

export interface ExtractedExport {
  name: string;
  isDefault?: boolean;
  /** Re-export source if `export { x } from "./y"`. */
  source?: string;
  line: number;
}

export interface ExtractedCall {
  /** Caller symbol name (or "Class.method"), or undefined for module top-level. */
  caller?: string;
  /** Callee name (e.g., "greet", "obj.method"). */
  callee: string;
  line: number;
}

export interface ExtractedRelation {
  target: string;
  type: EdgeType;
}

export type DiagnosticKind = "syntax-error" | "unsupported-language" | "parse-failure";

export interface ParseDiagnostic {
  filePath: string;
  parserId: string;
  kind: DiagnosticKind;
  message: string;
  fatal: boolean;
}

export interface ParseResult {
  /** Override file node type when a dedicated parser classifies it (e.g. config, document, schema, pipeline). */
  fileNodeType?: NodeType;
  symbols: ExtractedSymbol[];
  imports: ExtractedImport[];
  exports: ExtractedExport[];
  calls: ExtractedCall[];
  relations?: ExtractedRelation[];
  variants?: string[];
  hasSyntaxError?: boolean;
  unsupportedLanguage?: boolean;
  errorMessage?: string;
}

export interface ParseContext {
  filePath: string;
  language: string;
  content: string;
}

export interface LanguageParser {
  readonly id: string;
  readonly languages: readonly string[];
  /** Optional predicate for extension/filename-based matching (e.g., .tsx vs .ts). */
  supports?(context: ParseContext): boolean;
  parse(context: ParseContext): Promise<ParseResult> | ParseResult;
}
