import type { LanguageParser, ParseContext, ParseDiagnostic, ParseResult } from "./types.js";

export interface RegistryParseOutcome {
  result: ParseResult;
  diagnostic?: ParseDiagnostic;
}

const EMPTY_RESULT: ParseResult = {
  symbols: [],
  imports: [],
  exports: [],
  calls: [],
};

export class ParserRegistry {
  private readonly parsers: LanguageParser[] = [];
  private readonly byLanguage = new Map<string, LanguageParser[]>();

  register(parser: LanguageParser): void {
    this.parsers.push(parser);
    for (const lang of parser.languages) {
      const key = lang.toLowerCase();
      const list = this.byLanguage.get(key) ?? [];
      list.push(parser);
      this.byLanguage.set(key, list);
    }
  }

  getParser(context: ParseContext): LanguageParser | undefined {
    const candidates = this.byLanguage.get(context.language.toLowerCase()) ?? [];
    for (const candidate of candidates) {
      if (!candidate.supports || candidate.supports(context)) {
        return candidate;
      }
    }
    return undefined;
  }

  listParsers(): readonly LanguageParser[] {
    return this.parsers;
  }

  async parseFile(context: ParseContext): Promise<RegistryParseOutcome> {
    const parser = this.getParser(context);
    if (!parser) {
      return { result: EMPTY_RESULT };
    }

    try {
      const result = await parser.parse(context);
      if (result.unsupportedLanguage) {
        return {
          result,
          diagnostic: {
            filePath: context.filePath,
            parserId: parser.id,
            kind: "unsupported-language",
            message: result.errorMessage ?? `unsupported language: ${context.language}`,
            fatal: false,
          },
        };
      }
      if (result.hasSyntaxError) {
        return {
          result,
          diagnostic: {
            filePath: context.filePath,
            parserId: parser.id,
            kind: "syntax-error",
            message: result.errorMessage ?? "Syntax error detected during parse",
            fatal: false,
          },
        };
      }
      return { result };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        result: EMPTY_RESULT,
        diagnostic: {
          filePath: context.filePath,
          parserId: parser.id,
          kind: "parse-failure",
          message,
          fatal: true,
        },
      };
    }
  }
}
