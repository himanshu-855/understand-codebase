import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { FAQ, REPO_URL } from "./src/content";

export const SITE_URL = "https://understand-codebase.in";

// Structured data for search engines. The FAQ comes from content.ts, so the markup always matches the visible page.
function structuredData(): Plugin {
  return {
    name: "structured-data",
    transformIndexHtml() {
      const graph = [
        {
          "@type": "WebSite",
          "@id": `${SITE_URL}/#website`,
          url: `${SITE_URL}/`,
          name: "Understand Codebase",
          inLanguage: "en",
        },
        {
          "@type": "SoftwareApplication",
          "@id": `${SITE_URL}/#software`,
          name: "Understand Codebase",
          description:
            "A free, open-source plugin that turns any codebase into an interactive map with plain-language explanations, for AI coding tools such as Claude Code, Codex, Gemini CLI and Antigravity.",
          url: `${SITE_URL}/`,
          image: `${SITE_URL}/og-image.png`,
          applicationCategory: "DeveloperApplication",
          operatingSystem: "Windows, macOS, Linux",
          softwareRequirements: "Node.js 22 or newer, Git",
          license: "https://opensource.org/licenses/MIT",
          isAccessibleForFree: true,
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          downloadUrl: REPO_URL,
          sameAs: [REPO_URL],
        },
        {
          "@type": "FAQPage",
          "@id": `${SITE_URL}/#faq`,
          mainEntity: FAQ.map(([q, a]) => ({
            "@type": "Question",
            name: q,
            acceptedAnswer: { "@type": "Answer", text: a },
          })),
        },
      ];
      return [
        {
          tag: "script",
          attrs: { type: "application/ld+json" },
          children: JSON.stringify({ "@context": "https://schema.org", "@graph": graph }),
          injectTo: "head",
        },
      ];
    },
  };
}

// `vite build --mode preview` makes one self-contained HTML file you can double-click.
export default defineConfig(({ mode }) => ({
  base: mode === "preview" ? "./" : "/",
  plugins: [react(), tailwindcss(), structuredData(), ...(mode === "preview" ? [viteSingleFile()] : [])],
  build: { outDir: mode === "preview" ? "dist-preview" : "dist" },
}));
