# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.0] - 2026-12-09

### Added
- Static repository scanner using Tree-sitter WASM and dedicated parsers across TypeScript, JavaScript, Python, Go, Rust, Java, C#, C, C++, Ruby, PHP, Kotlin, and Scala.
- Deterministic Louvain community batching (`createBatches`) with incremental resume support and `--full` reset.
- Nine skills: `/codebase`, `/codebase-dashboard`, `/codebase-chat`, `/codebase-explain`, `/codebase-diff`, `/codebase-onboard`, `/codebase-domain`, `/codebase-knowledge`, and `/codebase-figma`.
- Local interactive React dashboard served on `127.0.0.1` with per-session token authentication, detached background mode, port retry, and `--stop`.
- Local MCP server (`@understand-codebase/mcp`) and read-only CLI viewer (`@understand-codebase/viewer`).
- Cross-platform installers (`install.ps1` and `install.sh`) with interactive host selection, update, uninstall, and `doctor` diagnostics, plus a self-contained `plugin/bundle/`.
