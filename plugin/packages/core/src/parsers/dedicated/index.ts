import { parse as parseYaml } from "yaml";
import type {
  ExtractedImport,
  ExtractedSymbol,
  LanguageParser,
  ParseContext,
  ParseResult,
} from "../types.js";

function emptyResult(overrides: Partial<ParseResult> = {}): ParseResult {
  return {
    symbols: [],
    imports: [],
    exports: [],
    calls: [],
    ...overrides,
  };
}

function lineNumberAt(content: string, index: number): number {
  return content.slice(0, index).split(/\r?\n/).length;
}

const yamlParser: LanguageParser = {
  id: "dedicated-yaml",
  languages: ["YAML"],
  parse(context: ParseContext): ParseResult {
    try {
      const doc = parseYaml(context.content) as Record<string, unknown> | null;
      if (!doc || typeof doc !== "object" || Array.isArray(doc)) {
        return emptyResult({ fileNodeType: "config" });
      }

      const variants: string[] = [];
      const symbols: ExtractedSymbol[] = [];
      let fileNodeType: ParseResult["fileNodeType"] = "config";
      const lowerPath = context.filePath.toLowerCase();

      if (lowerPath.includes(".github/workflows/")) {
        variants.push("GitHub Actions");
        fileNodeType = "pipeline";
      }

      if (
        (lowerPath.includes("compose") || "services" in doc) &&
        doc.services &&
        typeof doc.services === "object" &&
        !Array.isArray(doc.services)
      ) {
        variants.push("Docker Compose");
        for (const serviceName of Object.keys(doc.services as Record<string, unknown>).sort()) {
          symbols.push({
            kind: "service",
            name: serviceName,
            lineRange: [1, 1],
          });
        }
      }

      if (typeof doc.apiVersion === "string" && typeof doc.kind === "string") {
        variants.push("Kubernetes");
        fileNodeType = "resource";
      }

      if (typeof doc.openapi === "string" || typeof doc.swagger === "string") {
        variants.push("OpenAPI");
        fileNodeType = "schema";
        if (doc.paths && typeof doc.paths === "object" && !Array.isArray(doc.paths)) {
          for (const route of Object.keys(doc.paths as Record<string, unknown>).sort()) {
            symbols.push({
              kind: "endpoint",
              name: route,
              lineRange: [1, 1],
            });
          }
        }
      }

      return emptyResult({ fileNodeType, symbols, variants });
    } catch (error) {
      return emptyResult({
        fileNodeType: "config",
        hasSyntaxError: true,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  },
};

const jsonParser: LanguageParser = {
  id: "dedicated-json",
  languages: ["JSON"],
  parse(context: ParseContext): ParseResult {
    try {
      const parsed = JSON.parse(context.content) as Record<string, unknown> | null;
      const variants: string[] = [];
      const symbols: ExtractedSymbol[] = [];
      let fileNodeType: ParseResult["fileNodeType"] = "config";

      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        if (typeof parsed.$schema === "string") {
          variants.push("JSON Schema");
          fileNodeType = "schema";
        }
        if (typeof parsed.openapi === "string" || typeof parsed.swagger === "string") {
          variants.push("OpenAPI");
          fileNodeType = "schema";
          if (parsed.paths && typeof parsed.paths === "object" && !Array.isArray(parsed.paths)) {
            for (const route of Object.keys(parsed.paths as Record<string, unknown>).sort()) {
              symbols.push({
                kind: "endpoint",
                name: route,
                lineRange: [1, 1],
              });
            }
          }
        }
      }

      return emptyResult({ fileNodeType, symbols, variants });
    } catch (error) {
      return emptyResult({
        fileNodeType: "config",
        hasSyntaxError: true,
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    }
  },
};

const dockerfileParser: LanguageParser = {
  id: "dedicated-dockerfile",
  languages: ["Dockerfile"],
  parse(context: ParseContext): ParseResult {
    const symbols: ExtractedSymbol[] = [];
    const lines = context.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const fromMatch = /^\s*FROM\s+\S+(?:\s+AS\s+(\S+))?/i.exec(line);
      if (fromMatch?.[1]) {
        symbols.push({
          kind: "service",
          name: fromMatch[1],
          lineRange: [i + 1, i + 1],
        });
      }
    }
    return emptyResult({ fileNodeType: "config", symbols });
  },
};

const envParser: LanguageParser = {
  id: "dedicated-env",
  languages: ["env"],
  parse(): ParseResult {
    // Never store .env values in the graph
    return emptyResult({ fileNodeType: "config" });
  },
};

const graphqlParser: LanguageParser = {
  id: "dedicated-graphql",
  languages: ["GraphQL"],
  parse(context: ParseContext): ParseResult {
    const symbols: ExtractedSymbol[] = [];
    const regex = /^\s*(?:type|interface|input|enum|union|scalar)\s+([A-Za-z_][A-Za-z0-9_]*)/gm;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(context.content)) !== null) {
      if (match[1]) {
        const line = lineNumberAt(context.content, match.index);
        symbols.push({
          kind: "schema",
          name: match[1],
          lineRange: [line, line],
        });
      }
    }
    return emptyResult({ fileNodeType: "schema", symbols });
  },
};

const makefileParser: LanguageParser = {
  id: "dedicated-makefile",
  languages: ["Makefile"],
  parse(context: ParseContext): ParseResult {
    const symbols: ExtractedSymbol[] = [];
    const lines = context.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const targetMatch = /^([A-Za-z0-9_.-]+)\s*:/.exec(line);
      if (targetMatch?.[1] && !targetMatch[1].startsWith(".")) {
        symbols.push({
          kind: "pipeline",
          name: targetMatch[1],
          lineRange: [i + 1, i + 1],
        });
      }
    }
    return emptyResult({ fileNodeType: "pipeline", symbols });
  },
};

const markdownParser: LanguageParser = {
  id: "dedicated-markdown",
  languages: ["Markdown"],
  parse(context: ParseContext): ParseResult {
    const imports: ExtractedImport[] = [];
    const linkRegex = /\[[^\]]+\]\(([^)]+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = linkRegex.exec(context.content)) !== null) {
      const target = match[1]?.trim();
      if (target && !target.startsWith("http://") && !target.startsWith("https://") && !target.startsWith("#")) {
        imports.push({
          source: target.split("#")[0] ?? target,
          specifiers: ["*"],
          line: lineNumberAt(context.content, match.index),
        });
      }
    }
    return emptyResult({ fileNodeType: "document", imports });
  },
};

const protobufParser: LanguageParser = {
  id: "dedicated-protobuf",
  languages: ["Protobuf"],
  parse(context: ParseContext): ParseResult {
    const symbols: ExtractedSymbol[] = [];
    const imports: ExtractedImport[] = [];
    const lines = context.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const importMatch = /^\s*import\s+"([^"]+)"\s*;/.exec(line);
      if (importMatch?.[1]) {
        imports.push({ source: importMatch[1], specifiers: ["*"], line: i + 1 });
      }
      const msgMatch = /^\s*(?:message|enum)\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
      if (msgMatch?.[1]) {
        symbols.push({ kind: "schema", name: msgMatch[1], lineRange: [i + 1, i + 1] });
      }
      const svcMatch = /^\s*service\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
      if (svcMatch?.[1]) {
        symbols.push({ kind: "service", name: svcMatch[1], lineRange: [i + 1, i + 1] });
      }
    }
    return emptyResult({ fileNodeType: "schema", symbols, imports });
  },
};

const shellParser: LanguageParser = {
  id: "dedicated-shell",
  languages: ["Shell"],
  parse(context: ParseContext): ParseResult {
    const symbols: ExtractedSymbol[] = [];
    const imports: ExtractedImport[] = [];
    const lines = context.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const fnMatch = /^\s*(?:function\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(\s*\)/.exec(line);
      if (fnMatch?.[1]) {
        symbols.push({ kind: "function", name: fnMatch[1], lineRange: [i + 1, i + 1] });
      }
      const sourceMatch = /^\s*(?:source|\.)\s+["']?([^\s"']+)["']?/.exec(line);
      if (sourceMatch?.[1]) {
        imports.push({ source: sourceMatch[1], specifiers: ["*"], line: i + 1 });
      }
    }
    return emptyResult({ fileNodeType: "file", symbols, imports });
  },
};

const sqlParser: LanguageParser = {
  id: "dedicated-sql",
  languages: ["SQL"],
  parse(context: ParseContext): ParseResult {
    const symbols: ExtractedSymbol[] = [];
    const tableRegex = /CREATE\s+(?:OR\s+REPLACE\s+)?(?:TABLE|VIEW)\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"[]?([A-Za-z_][A-Za-z0-9_.]*)[`"\]]?/gi;
    let match: RegExpExecArray | null;
    while ((match = tableRegex.exec(context.content)) !== null) {
      if (match[1]) {
        const line = lineNumberAt(context.content, match.index);
        symbols.push({ kind: "table", name: match[1], lineRange: [line, line] });
      }
    }
    return emptyResult({ fileNodeType: "schema", symbols });
  },
};

const terraformParser: LanguageParser = {
  id: "dedicated-terraform",
  languages: ["Terraform"],
  parse(context: ParseContext): ParseResult {
    const symbols: ExtractedSymbol[] = [];
    const lines = context.content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i] ?? "";
      const resMatch = /^\s*(?:resource|data)\s+"([^"]+)"\s+"([^"]+)"/.exec(line);
      if (resMatch?.[1] && resMatch[2]) {
        symbols.push({
          kind: "resource",
          name: `${resMatch[1]}.${resMatch[2]}`,
          lineRange: [i + 1, i + 1],
        });
      }
    }
    return emptyResult({ fileNodeType: "resource", symbols });
  },
};

const tomlParser: LanguageParser = {
  id: "dedicated-toml",
  languages: ["TOML"],
  parse(): ParseResult {
    return emptyResult({ fileNodeType: "config" });
  },
};

const jenkinsfileParser: LanguageParser = {
  id: "dedicated-jenkinsfile",
  languages: ["Jenkinsfile"],
  parse(): ParseResult {
    return emptyResult({ fileNodeType: "pipeline", variants: ["Jenkinsfile"] });
  },
};

export const DEDICATED_PARSERS: readonly LanguageParser[] = [
  yamlParser,
  jsonParser,
  dockerfileParser,
  envParser,
  graphqlParser,
  makefileParser,
  markdownParser,
  protobufParser,
  shellParser,
  sqlParser,
  terraformParser,
  tomlParser,
  jenkinsfileParser,
];
