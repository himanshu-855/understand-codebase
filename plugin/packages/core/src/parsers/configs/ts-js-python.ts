import type { Node as SyntaxNode } from "web-tree-sitter";
import type { TreeSitterLanguageConfig } from "../tree-sitter-extractor.js";
import type { ExtractedExport, ExtractedImport } from "../types.js";

function stripQuotes(text: string): string {
  return text.replace(/^['"`]|['"`]$/g, "");
}

function extractJsTsImports(node: SyntaxNode): ExtractedImport[] {
  const line = node.startPosition.row + 1;
  const sourceNode = node.childForFieldName("source");
  if (!sourceNode) {
    return [];
  }
  const source = stripQuotes(sourceNode.text);
  const specifiers: string[] = [];
  const aliases: Record<string, string> = {};

  for (const child of node.namedChildren) {
    if (child.type === "import_clause") {
      for (const clauseChild of child.namedChildren) {
        if (clauseChild.type === "identifier") {
          specifiers.push(clauseChild.text);
        } else if (clauseChild.type === "namespace_import") {
          specifiers.push("*");
        } else if (clauseChild.type === "named_imports") {
          for (const spec of clauseChild.namedChildren) {
            if (spec.type === "import_specifier") {
              const nameNode = spec.childForFieldName("name") ?? spec.namedChildren[0];
              const aliasNode = spec.childForFieldName("alias");
              if (nameNode) {
                specifiers.push(nameNode.text);
                if (aliasNode) {
                  aliases[aliasNode.text] = nameNode.text;
                }
              }
            }
          }
        }
      }
    }
  }

  return [
    {
      source,
      specifiers: specifiers.length > 0 ? specifiers : ["*"],
      ...(Object.keys(aliases).length > 0 ? { aliases } : {}),
      line,
    },
  ];
}

function extractJsTsExports(node: SyntaxNode): ExtractedExport[] {
  const line = node.startPosition.row + 1;
  const results: ExtractedExport[] = [];
  const sourceNode = node.childForFieldName("source");
  const source = sourceNode ? stripQuotes(sourceNode.text) : undefined;
  const isDefault = node.text.startsWith("export default");

  for (const child of node.namedChildren) {
    if (
      child.type === "function_declaration" ||
      child.type === "class_declaration" ||
      child.type === "interface_declaration" ||
      child.type === "type_alias_declaration"
    ) {
      const nameNode = child.childForFieldName("name");
      if (nameNode) {
        results.push({ name: nameNode.text, isDefault, source, line });
      }
    } else if (child.type === "lexical_declaration" || child.type === "variable_declaration") {
      for (const decl of child.namedChildren) {
        if (decl.type === "variable_declarator") {
          const nameNode = decl.childForFieldName("name");
          if (nameNode) {
            results.push({ name: nameNode.text, isDefault, source, line });
          }
        }
      }
    } else if (child.type === "export_clause") {
      for (const spec of child.namedChildren) {
        if (spec.type === "export_specifier") {
          const nameNode = spec.childForFieldName("alias") ?? spec.childForFieldName("name") ?? spec.namedChildren[0];
          if (nameNode) {
            results.push({ name: nameNode.text, isDefault: false, source, line });
          }
        }
      }
    } else if (isDefault && child.type === "identifier") {
      results.push({ name: child.text, isDefault: true, source, line });
    }
  }

  return results;
}

function extractPythonImports(node: SyntaxNode): ExtractedImport[] {
  const line = node.startPosition.row + 1;

  if (node.type === "import_statement") {
    const results: ExtractedImport[] = [];
    for (const child of node.namedChildren) {
      if (child.type === "dotted_name") {
        results.push({ source: child.text, specifiers: ["*"], line });
      } else if (child.type === "aliased_import") {
        const nameNode = child.childForFieldName("name") ?? child.namedChildren[0];
        if (nameNode) {
          results.push({ source: nameNode.text, specifiers: ["*"], line });
        }
      }
    }
    return results;
  }

  if (node.type === "import_from_statement") {
    const moduleNode = node.childForFieldName("module_name");
    const source = moduleNode ? moduleNode.text : ".";
    const specifiers: string[] = [];
    const aliases: Record<string, string> = {};

    for (const child of node.namedChildren) {
      if (moduleNode && child.id === moduleNode.id) {
        continue;
      }
      if (child.type === "dotted_name" || child.type === "identifier") {
        specifiers.push(child.text);
      } else if (child.type === "aliased_import") {
        const nameNode = child.childForFieldName("name") ?? child.namedChildren[0];
        const aliasNode = child.childForFieldName("alias");
        if (nameNode) {
          specifiers.push(nameNode.text);
          if (aliasNode) {
            aliases[aliasNode.text] = nameNode.text;
          }
        }
      } else if (child.type === "wildcard_import") {
        specifiers.push("*");
      }
    }

    return [
      {
        source,
        specifiers: specifiers.length > 0 ? specifiers : ["*"],
        ...(Object.keys(aliases).length > 0 ? { aliases } : {}),
        line,
      },
    ];
  }

  return [];
}

const JS_TS_SHARED = {
  functionNodeTypes: [
    "function_declaration",
    "generator_function_declaration",
    "method_definition",
    "arrow_function",
    "function_expression",
  ],
  classNodeTypes: ["class_declaration", "interface_declaration"],
  importNodeTypes: ["import_statement"],
  exportNodeTypes: ["export_statement"],
  callNodeTypes: ["call_expression"],
  extractImports: extractJsTsImports,
  extractExports: extractJsTsExports,
} as const;

export const TS_JS_PYTHON_CONFIGS: readonly TreeSitterLanguageConfig[] = [
  {
    id: "tree-sitter-typescript",
    languages: ["TypeScript"],
    wasmName: "tree-sitter-typescript.wasm",
    supports: (ctx) => !ctx.filePath.toLowerCase().endsWith(".tsx"),
    ...JS_TS_SHARED,
  },
  {
    id: "tree-sitter-tsx",
    languages: ["TypeScript"],
    wasmName: "tree-sitter-tsx.wasm",
    supports: (ctx) => ctx.filePath.toLowerCase().endsWith(".tsx"),
    ...JS_TS_SHARED,
  },
  {
    id: "tree-sitter-javascript",
    languages: ["JavaScript"],
    wasmName: "tree-sitter-javascript.wasm",
    ...JS_TS_SHARED,
  },
  {
    id: "tree-sitter-python",
    languages: ["Python"],
    wasmName: "tree-sitter-python.wasm",
    functionNodeTypes: ["function_definition"],
    classNodeTypes: ["class_definition"],
    importNodeTypes: ["import_statement", "import_from_statement"],
    exportNodeTypes: [],
    callNodeTypes: ["call"],
    extractImports: extractPythonImports,
  },
];
