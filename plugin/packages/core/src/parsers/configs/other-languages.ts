import type { Node as SyntaxNode } from "web-tree-sitter";
import type { TreeSitterLanguageConfig } from "../tree-sitter-extractor.js";
import type { ExtractedImport } from "../types.js";

function extractGoOwner(node: SyntaxNode): string | undefined {
  if (node.type !== "method_declaration") {
    return undefined;
  }
  const receiver = node.childForFieldName("receiver");
  if (!receiver) {
    return undefined;
  }
  const param = receiver.namedChildren.find((c) => c.type === "parameter_declaration");
  const typeNode = param?.childForFieldName("type");
  if (!typeNode) {
    return undefined;
  }
  return typeNode.text.replace(/^\*/, "").trim() || undefined;
}

function extractRubyImports(node: SyntaxNode): ExtractedImport[] {
  if (node.type !== "call") {
    return [];
  }
  const methodNode = node.childForFieldName("method");
  const methodName = methodNode?.text;
  if (methodName !== "require" && methodName !== "require_relative") {
    return [];
  }
  const argsNode = node.childForFieldName("arguments");
  const strNode = argsNode?.namedChildren.find((c) => c.type === "string");
  if (!strNode) {
    return [];
  }
  const source = strNode.text.replace(/^['"]|['"]$/g, "");
  return source
    ? [{ source, specifiers: ["*"], line: node.startPosition.row + 1 }]
    : [];
}

function extractRubyCallee(node: SyntaxNode): string | undefined {
  const methodNode = node.childForFieldName("method");
  const name = methodNode?.text;
  if (!name || name === "require" || name === "require_relative") {
    return undefined;
  }
  const receiverNode = node.childForFieldName("receiver");
  return receiverNode ? `${receiverNode.text}.${name}` : name;
}

export const OTHER_TREE_SITTER_CONFIGS: readonly TreeSitterLanguageConfig[] = [
  {
    id: "tree-sitter-go",
    languages: ["Go"],
    wasmName: "tree-sitter-go.wasm",
    functionNodeTypes: ["function_declaration", "method_declaration"],
    classNodeTypes: ["type_spec"],
    importNodeTypes: ["import_spec"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
    extractOwner: extractGoOwner,
  },
  {
    id: "tree-sitter-rust",
    languages: ["Rust"],
    wasmName: "tree-sitter-rust.wasm",
    functionNodeTypes: ["function_item"],
    classNodeTypes: ["struct_item", "enum_item", "trait_item"],
    ownerOnlyNodeTypes: ["impl_item"],
    importNodeTypes: ["use_declaration"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
  },
  {
    id: "tree-sitter-java",
    languages: ["Java"],
    wasmName: "tree-sitter-java.wasm",
    functionNodeTypes: ["method_declaration", "constructor_declaration"],
    classNodeTypes: ["class_declaration", "interface_declaration", "enum_declaration"],
    importNodeTypes: ["import_declaration"],
    exportNodeTypes: [],
    callNodeTypes: ["method_invocation"],
  },
  {
    id: "tree-sitter-kotlin",
    languages: ["Kotlin"],
    wasmName: "tree-sitter-kotlin.wasm",
    functionNodeTypes: ["function_declaration"],
    classNodeTypes: ["class_declaration", "object_declaration"],
    importNodeTypes: ["import", "import_header"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
  },
  {
    id: "tree-sitter-scala",
    languages: ["Scala"],
    wasmName: "tree-sitter-scala.wasm",
    functionNodeTypes: ["function_definition"],
    classNodeTypes: ["class_definition", "object_definition", "trait_definition"],
    importNodeTypes: ["import_declaration"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
  },
  {
    id: "tree-sitter-c",
    languages: ["C"],
    wasmName: "tree-sitter-cpp.wasm",
    functionNodeTypes: ["function_definition"],
    classNodeTypes: ["struct_specifier"],
    importNodeTypes: ["preproc_include"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
  },
  {
    id: "tree-sitter-cpp",
    languages: ["C++"],
    wasmName: "tree-sitter-cpp.wasm",
    functionNodeTypes: ["function_definition"],
    classNodeTypes: ["class_specifier", "struct_specifier"],
    importNodeTypes: ["preproc_include"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
  },
  {
    id: "tree-sitter-csharp",
    languages: ["C#"],
    wasmName: "tree-sitter-c-sharp.wasm",
    functionNodeTypes: ["method_declaration", "constructor_declaration"],
    classNodeTypes: ["class_declaration", "interface_declaration", "struct_declaration"],
    importNodeTypes: ["using_directive"],
    exportNodeTypes: [],
    callNodeTypes: ["invocation_expression"],
  },
  {
    id: "tree-sitter-ruby",
    languages: ["Ruby"],
    wasmName: "tree-sitter-ruby.wasm",
    functionNodeTypes: ["method", "singleton_method"],
    classNodeTypes: ["class", "module"],
    importNodeTypes: ["call"],
    exportNodeTypes: [],
    callNodeTypes: ["call"],
    extractImports: extractRubyImports,
    extractCallee: extractRubyCallee,
  },
  {
    id: "tree-sitter-php",
    languages: ["PHP"],
    wasmName: "tree-sitter-php.wasm",
    functionNodeTypes: ["function_definition", "method_declaration"],
    classNodeTypes: ["class_declaration", "interface_declaration", "trait_declaration"],
    importNodeTypes: ["namespace_use_declaration"],
    exportNodeTypes: [],
    callNodeTypes: ["function_call_expression", "member_call_expression"],
  },
  {
    id: "tree-sitter-swift",
    languages: ["Swift"],
    wasmName: "tree-sitter-swift.wasm",
    functionNodeTypes: ["function_declaration"],
    classNodeTypes: ["class_declaration", "protocol_declaration"],
    importNodeTypes: ["import_declaration"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
  },
  {
    id: "tree-sitter-dart",
    languages: ["Dart"],
    wasmName: "tree-sitter-dart.wasm",
    functionNodeTypes: ["function_signature", "method_signature"],
    classNodeTypes: ["class_definition"],
    importNodeTypes: ["import_or_export"],
    exportNodeTypes: [],
    callNodeTypes: ["call_expression"],
  },
];
