import type { Node as SyntaxNode } from "web-tree-sitter";
import { createTreeSitterParser, hasWasmGrammar } from "./tree-sitter-runtime.js";
import type {
  ExtractedCall,
  ExtractedExport,
  ExtractedImport,
  ExtractedSymbol,
  LanguageParser,
  ParseContext,
  ParseResult,
} from "./types.js";

export interface TreeSitterLanguageConfig {
  id: string;
  languages: readonly string[];
  wasmName: string;
  supports?: (context: ParseContext) => boolean;
  functionNodeTypes: readonly string[];
  classNodeTypes: readonly string[];
  /** AST node types that establish an owner scope (e.g. Rust `impl_item`) without emitting a class symbol. */
  ownerOnlyNodeTypes?: readonly string[];
  importNodeTypes: readonly string[];
  exportNodeTypes: readonly string[];
  callNodeTypes: readonly string[];
  /** Extract custom import(s) from an import AST node. */
  extractImports?: (node: SyntaxNode) => ExtractedImport[];
  /** Extract custom export(s) from an export AST node. */
  extractExports?: (node: SyntaxNode) => ExtractedExport[];
  /** Extract callee name from a call AST node. */
  extractCallee?: (node: SyntaxNode) => string | undefined;
  /** Optional owner resolver for out-of-class methods (e.g., Go receiver type). */
  extractOwner?: (node: SyntaxNode) => string | undefined;
}

function stripQuotes(text: string): string {
  return text.replace(/^['"`<]|['"`>]$/g, "");
}

function getNodeName(node: SyntaxNode): string | undefined {
  const nameField = node.childForFieldName("name");
  if (nameField) {
    return nameField.text;
  }

  // C / C++ function_definition stores name inside nested `declarator`
  const declarator = node.childForFieldName("declarator");
  if (declarator) {
    if (declarator.type === "identifier" || declarator.type === "field_identifier") {
      return declarator.text;
    }
    const inner = getNodeName(declarator);
    if (inner) {
      return inner;
    }
  }

  for (const child of node.namedChildren) {
    if (
      child.type === "identifier" ||
      child.type === "type_identifier" ||
      child.type === "property_identifier" ||
      child.type === "simple_identifier" ||
      child.type === "field_identifier" ||
      child.type === "constant"
    ) {
      return child.text;
    }
  }
  return undefined;
}

function defaultExtractCallee(node: SyntaxNode): string | undefined {
  const fn =
    node.childForFieldName("function") ??
    node.childForFieldName("name") ??
    node.childForFieldName("method");
  if (fn) {
    return fn.text;
  }
  const first = node.namedChildren[0];
  if (!first) {
    return undefined;
  }
  if (first.type === "identifier" || first.type === "member_expression" || first.type === "attribute") {
    return first.text;
  }
  return first.text;
}

function defaultExtractImports(node: SyntaxNode): ExtractedImport[] {
  const line = node.startPosition.row + 1;
  const sourceNode =
    node.childForFieldName("source") ??
    node.childForFieldName("module_name") ??
    node.namedChildren.find((c) => c.type.includes("string"));
  if (sourceNode) {
    return [
      {
        source: stripQuotes(sourceNode.text),
        specifiers: ["*"],
        line,
      },
    ];
  }
  const text = node.text.replace(/^(import|using|use|require|include)\s+/, "").replace(/;$/, "").trim();
  if (text.length > 0) {
    return [{ source: stripQuotes(text), specifiers: ["*"], line }];
  }
  return [];
}

function toLineRange(node: SyntaxNode): [number, number] {
  return [node.startPosition.row + 1, node.endPosition.row + 1];
}

export function createTreeSitterParserPlugin(
  config: TreeSitterLanguageConfig
): LanguageParser {
  const functionTypes = new Set(config.functionNodeTypes);
  const classTypes = new Set(config.classNodeTypes);
  const ownerOnlyTypes = new Set(config.ownerOnlyNodeTypes ?? []);
  const importTypes = new Set(config.importNodeTypes);
  const exportTypes = new Set(config.exportNodeTypes);
  const callTypes = new Set(config.callNodeTypes);

  return {
    id: config.id,
    languages: config.languages,
    supports: config.supports,
    async parse(context: ParseContext): Promise<ParseResult> {
      if (!hasWasmGrammar(config.wasmName)) {
        return {
          symbols: [],
          imports: [],
          exports: [],
          calls: [],
          unsupportedLanguage: true,
          errorMessage: `unsupported language: ${context.language} (missing WASM grammar "${config.wasmName}")`,
        };
      }

      const parser = await createTreeSitterParser(config.wasmName);
      const tree = parser.parse(context.content);
      if (!tree) {
        return {
          symbols: [],
          imports: [],
          exports: [],
          calls: [],
          hasSyntaxError: true,
          errorMessage: "Tree-sitter returned null parse tree",
        };
      }

      const symbols: ExtractedSymbol[] = [];
      const imports: ExtractedImport[] = [];
      const exports: ExtractedExport[] = [];
      const calls: ExtractedCall[] = [];

      const ownerStack: string[] = [];
      const callerStack: string[] = [];

      function walk(node: SyntaxNode): void {
        let pushedOwner = false;
        let pushedCaller = false;

        if (classTypes.has(node.type)) {
          const name = getNodeName(node);
          if (name) {
            symbols.push({
              kind: "class",
              name,
              owner: ownerStack.at(-1),
              lineRange: toLineRange(node),
            });
            ownerStack.push(name);
            pushedOwner = true;
          }
        } else if (ownerOnlyTypes.has(node.type)) {
          const name = getNodeName(node);
          if (name) {
            ownerStack.push(name);
            pushedOwner = true;
          }
        } else if (functionTypes.has(node.type)) {
          let name = getNodeName(node);
          // Handle `const foo = () => {}` in JS/TS
          if (!name && node.parent?.type === "variable_declarator") {
            name = getNodeName(node.parent);
          }
          if (name) {
            const owner = config.extractOwner?.(node) ?? ownerStack.at(-1);
            symbols.push({
              kind: "function",
              name,
              owner,
              lineRange: toLineRange(node),
            });
            callerStack.push(owner ? `${owner}.${name}` : name);
            pushedCaller = true;
          }
        }

        if (importTypes.has(node.type)) {
          const extracted = config.extractImports
            ? config.extractImports(node)
            : defaultExtractImports(node);
          imports.push(...extracted);
        }

        if (exportTypes.has(node.type) && config.extractExports) {
          exports.push(...config.extractExports(node));
        }

        if (callTypes.has(node.type)) {
          const callee = (config.extractCallee ?? defaultExtractCallee)(node);
          if (callee && callee.length > 0) {
            calls.push({
              caller: callerStack.at(-1),
              callee,
              line: node.startPosition.row + 1,
            });
          }
        }

        for (const child of node.namedChildren) {
          walk(child);
        }

        if (pushedCaller) {
          callerStack.pop();
        }
        if (pushedOwner) {
          ownerStack.pop();
        }
      }

      let hasSyntaxError = false;
      try {
        walk(tree.rootNode);
        hasSyntaxError = tree.rootNode.hasError;
      } finally {
        tree.delete();
        parser.delete();
      }

      return {
        symbols,
        imports,
        exports,
        calls,
        hasSyntaxError,
        errorMessage: hasSyntaxError ? `Syntax error in ${context.filePath}` : undefined,
      };
    },
  };
}
