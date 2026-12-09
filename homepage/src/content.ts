// Edit this file to change what the site says. Keep REPO in step with the real repository.
export const REPO = "himanshu-855/understand-codebase";
export const REPO_URL = `https://github.com/${REPO}`;

const RAW = `https://raw.githubusercontent.com/${REPO}/main`;

export const INSTALL_OS = [
  { id: "windows", label: "Windows", note: "Run in PowerShell.",
    install: `irm ${RAW}/install.ps1 | iex`,
    update: `& ([scriptblock]::Create((irm ${RAW}/install.ps1))) -Action update`,
    remove: `& ([scriptblock]::Create((irm ${RAW}/install.ps1))) -Action uninstall` },
  { id: "unix", label: "macOS and Linux", note: "Run in a terminal.",
    install: `curl -fsSL ${RAW}/install.sh | bash`,
    update: `curl -fsSL ${RAW}/install.sh | bash -s -- --action update`,
    remove: `curl -fsSL ${RAW}/install.sh | bash -s -- --action uninstall` },
];

export const INSTALL_STEPS = [
  { title: "Run one command, choose your tools", text: "It detects the AI coding tools on your computer, lets you pick which ones to configure, and prints exact next steps for each. Nothing is built or compiled." },
  { title: "Restart your tool", text: "Close it and open it again so the new commands appear." },
  { title: "Run /codebase in a project", text: "Then run /codebase-dashboard to open the map. Codex uses $codebase instead of /codebase." },
];

export const INSTALL_NEEDS = ["Node.js 22 or newer", "Git"];

export const CLAUDE_CODE_INSTALL = [`/plugin marketplace add ${REPO}`, "/plugin install understand-codebase@understand-codebase"];

export const COMMANDS = [
  { cmd: "/codebase", title: "Build the map", text: "Scans the project, parses the code and writes summaries. Later runs only re-read what changed.",
    out: ["Scanning project files", "13 files, 4 layers", "Analyzing 2 batches", "Graph saved to .uc/knowledge-graph.json"] },
  { cmd: "/codebase-chat How is an order paid?", title: "Ask a question", text: "Answers come from the graph and point to files and line numbers. If the graph has no answer, it says so.",
    out: ["Checkout calls the payment service.", "src/services/checkout.ts:18-41", "src/services/payments.ts:9-33"] },
  { cmd: "/codebase-explain src/services/checkout.ts", title: "Explain one file", text: "What a file or function is for, what it uses and what depends on it.",
    out: ["checkout.ts turns a cart into a paid order.", "Used by: api/orders.ts", "Uses: payments.ts, store/orders.ts"] },
  { cmd: "/codebase-diff", title: "Check your change", text: "Shows what your uncommitted changes can affect, before you commit them.",
    out: ["Changed: services/payments.ts", "Affected: checkout.ts, api/orders.ts", "Overlay written for the dashboard"] },
  { cmd: "/codebase-onboard", title: "Write the welcome guide", text: "A Markdown onboarding guide for the next person who joins.",
    out: ["Overview, layers and where to start", "Guide written as Markdown"] },
  { cmd: "/codebase-domain", title: "Map the business", text: "Domains, flows and steps in plain language, each linked to real code.",
    out: ["Domains: Ordering, Catalogue", "Flow: Place an order, 4 steps"] },
  { cmd: "/codebase-knowledge ~/wiki", title: "Map a wiki", text: "Turns linked Markdown notes into a graph of topics, claims and sources.",
    out: ["Reading pages and wikilinks", "Knowledge graph ready"] },
  { cmd: "/codebase-figma design.json", title: "Map a design", text: "Pages, screens, components and tokens from a Figma file export.",
    out: ["Pages, components and tokens linked", "Design graph ready"] },
];

export const STEPS = [
  { title: "Scan", text: "Finds your files and skips what you ignore." },
  { title: "Parse", text: "Tree-sitter extracts functions, classes, imports and calls." },
  { title: "Explain", text: "Your AI tool's model writes a summary for each part." },
  { title: "Arrange", text: "Files are grouped into layers and a guided tour is ordered." },
  { title: "Explore", text: "A dashboard opens on your own machine." },
];

export const COVERAGE = [
  { label: "Parsed down to functions and calls", items: ["TypeScript", "JavaScript", "Python", "Go", "Rust", "Java", "Kotlin", "Scala", "C", "C++", "C#", "Ruby", "PHP"] },
  { label: "Read by dedicated parsers", items: ["Dockerfile", "YAML", "JSON", "SQL", "Terraform", "GraphQL", "Protobuf", "Markdown", "TOML", "Makefile", "Shell", "env"] },
  { label: "Frameworks recognised", items: ["React", "Next.js", "Vue", "Express", "Django", "Flask", "FastAPI", "Spring", "Rails", "Gin"] },
  { label: "Explanations and interface", items: ["English", "简体中文", "繁體中文", "日本語", "한국어", "Русский", "Tiếng Việt"] },
];

export const FAQ = [
  ["Do I need an API key?", "No. The plugin uses the model your AI coding tool already uses, and that tool's usage limits apply."],
  ["Does my code leave my machine?", "Parsing and the dashboard run locally. Code goes only to the model your tool is set up to use. With a local model, it stays on your machine."],
  ["Do I install it once for each tool?", "No. One command installs a single copy on your computer and connects it to every supported tool it finds. Claude Code is the exception: it installs from its own plugin marketplace."],
  ["Which tools does it work with?", "Antigravity, Claude Code, Codex, Gemini CLI, GitHub Copilot, Cursor, OpenCode, Kiro, Cline and more. Each one is listed as tested only after it has been run in that tool."],
  ["How do I update or remove it?", "Run the same command with the update or uninstall option shown in the install section. Removing it leaves your other settings as they were."],
  ["Can my team see the graph without running it?", "Yes. Commit the .uc folder and open it with the read-only viewer, which needs no model."],
  ["What happens on a large project?", "The first run reads everything and can use a lot of model quota. Point it at one folder first. Later runs only re-read changed files."],
  ["Is the search semantic?", "Smart search matches word fragments and related terms locally. It does not use an embedding model."],
];
