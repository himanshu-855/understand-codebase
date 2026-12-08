import { OTHER_TREE_SITTER_CONFIGS } from "./configs/other-languages.js";
import { TS_JS_PYTHON_CONFIGS } from "./configs/ts-js-python.js";
import { DEDICATED_PARSERS } from "./dedicated/index.js";
import { ParserRegistry } from "./registry.js";
import { createTreeSitterParserPlugin } from "./tree-sitter-extractor.js";

export function createDefaultParserRegistry(): ParserRegistry {
  const registry = new ParserRegistry();

  for (const config of TS_JS_PYTHON_CONFIGS) {
    registry.register(createTreeSitterParserPlugin(config));
  }
  for (const config of OTHER_TREE_SITTER_CONFIGS) {
    registry.register(createTreeSitterParserPlugin(config));
  }
  for (const parser of DEDICATED_PARSERS) {
    registry.register(parser);
  }

  return registry;
}
