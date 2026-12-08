import { OUTPUT_LANGUAGES, type OutputLanguage } from "./types.js";

export interface LanguageOption {
  code: OutputLanguage;
  nativeName: string;
  englishName: string;
}

export const LANGUAGE_OPTIONS: readonly LanguageOption[] = [
  { code: "en", nativeName: "English", englishName: "English" },
  { code: "zh", nativeName: "简体中文", englishName: "Simplified Chinese" },
  { code: "zh-TW", nativeName: "繁體中文", englishName: "Traditional Chinese" },
  { code: "ja", nativeName: "日本語", englishName: "Japanese" },
  { code: "ko", nativeName: "한국어", englishName: "Korean" },
  { code: "ru", nativeName: "Русский", englishName: "Russian" },
  { code: "vi", nativeName: "Tiếng Việt", englishName: "Vietnamese" },
] as const;

export function resolveOutputLanguage(raw?: string | null): OutputLanguage {
  if (!raw) return "en";
  const normalized = raw.trim();
  if ((OUTPUT_LANGUAGES as readonly string[]).includes(normalized)) {
    return normalized as OutputLanguage;
  }
  const lower = normalized.toLowerCase();
  if (lower === "zh-tw" || lower === "zh_tw") return "zh-TW";
  if ((OUTPUT_LANGUAGES as readonly string[]).includes(lower)) {
    return lower as OutputLanguage;
  }
  return "en";
}

export function getLanguageInstruction(lang: OutputLanguage): string {
  const option = LANGUAGE_OPTIONS.find((item) => item.code === lang) ?? LANGUAGE_OPTIONS[0]!;
  if (lang === "en") {
    return "Write all natural-language summaries, descriptions, tour steps, and lessons in English.";
  }
  return `Write all natural-language summaries, descriptions, tour steps, and lessons in ${option.englishName} (${option.nativeName}, code: ${option.code}). Keep file paths, node IDs, and code identifiers exact.`;
}
