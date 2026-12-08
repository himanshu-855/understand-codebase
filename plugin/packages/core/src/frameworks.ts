import fs from "node:fs";
import path from "node:path";
import type { ParseResult } from "./parsers/types.js";

interface FrameworkSignature {
  name: string;
  packages: readonly string[];
  importPatterns: readonly RegExp[];
}

const FRAMEWORK_SIGNATURES: readonly FrameworkSignature[] = [
  {
    name: "Next.js",
    packages: ["next"],
    importPatterns: [/^next(\/|$)/],
  },
  {
    name: "React",
    packages: ["react", "react-dom"],
    importPatterns: [/^react(\/|$)/],
  },
  {
    name: "Vue",
    packages: ["vue", "nuxt"],
    importPatterns: [/^vue(\/|$)/],
  },
  {
    name: "Express",
    packages: ["express"],
    importPatterns: [/^express$/],
  },
  {
    name: "Django",
    packages: ["django"],
    importPatterns: [/^django(\.|$)/],
  },
  {
    name: "FastAPI",
    packages: ["fastapi"],
    importPatterns: [/^fastapi(\.|$)/],
  },
  {
    name: "Flask",
    packages: ["flask"],
    importPatterns: [/^flask(\.|$)/],
  },
  {
    name: "Gin",
    packages: ["github.com/gin-gonic/gin"],
    importPatterns: [/github\.com\/gin-gonic\/gin/],
  },
  {
    name: "Rails",
    packages: ["rails"],
    importPatterns: [/^rails$/],
  },
  {
    name: "Spring",
    packages: ["spring-boot", "org.springframework"],
    importPatterns: [/^org\.springframework/],
  },
];

function readManifestText(rootDir: string): string {
  const manifestFiles = [
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "go.mod",
    "Gemfile",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
  ];

  const chunks: string[] = [];
  for (const file of manifestFiles) {
    const fullPath = path.join(rootDir, file);
    if (fs.existsSync(fullPath)) {
      chunks.push(fs.readFileSync(fullPath, "utf8").toLowerCase());
    }
  }
  return chunks.join("\n");
}

export function detectFrameworks(
  rootDir: string,
  parseResults: ReadonlyMap<string, ParseResult>
): string[] {
  const detected = new Set<string>();
  const manifestText = readManifestText(rootDir);

  const allImports: string[] = [];
  for (const result of parseResults.values()) {
    for (const imp of result.imports) {
      allImports.push(imp.source);
    }
  }

  for (const sig of FRAMEWORK_SIGNATURES) {
    const inManifest = sig.packages.some((pkg) =>
      manifestText.includes(pkg.toLowerCase())
    );
    const inImports = allImports.some((imp) =>
      sig.importPatterns.some((pattern) => pattern.test(imp))
    );

    if (inManifest || inImports) {
      detected.add(sig.name);
    }
  }

  return Array.from(detected).sort((a, b) => a.localeCompare(b, "en"));
}
