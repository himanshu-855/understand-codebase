# Dashboard specification (extends PRD.md section 9)

Phase 4 is **not accepted** yet. The current screen works but shows too little. Where this file and PRD section 9 differ, this file wins.

Rules: use only data already in `knowledge-graph.json` or computed from it. No placeholders or fake numbers. No network calls (bundle fonts locally with `@fontsource`). Write original code and our own visual design.

## 1. Fix these defects first

- [x] Files tab shows `FILES (0)` for a graph with 23 nodes. It must show a folder tree of every analyzed file.
- [x] Minimap is a solid white box. Dark background, nodes in layer colours, visible viewport.
- [x] Zoom controls are white with invisible icons.
- [x] Legend covers the zoom controls.
- [x] Layer nodes have self-loop edges. Never draw edges from a layer to itself; show internal relation count on the card.
- [x] Graph is tiny and off-centre. Fit to view on load and after every drill-down or filter.

## 2. Design tokens *(replaced by `DESIGN_MATCH.md`)*

| Token | Value |
| --- | --- |
| Background | `#0B1020` |
| Surface | `#121A2F` |
| Raised card | `#18223B` |
| Border | `#2A3756` |
| Text | `#E8EEF9` |
| Muted text | `#93A1BD` |
| Accent | `#22D3EE` |
| Headings, body, code | Space Grotesk, Inter, JetBrains Mono |

Body text at least 13 px, card titles at least 15 px. 8 px spacing grid, 12 px card radius.

## 3. Header

Project name; view switch **Overview / Learn / Deep Dive**; layer chips with colour and file count (click to focus); search with a result dropdown (type icon, name, path, one-line summary; arrow keys and Enter); filters.

- Overview: layers and files only, plain-language panel.
- Learn: adds the guided tour panel.
- Deep Dive: adds functions, classes, call edges and source.

Do not show a semantic search toggle until semantic search exists.

## 4. Graph

**Layer cards** (about 300 px wide): colour bar, name, 2-line description, file count, function and class count, highest complexity, search match count, "Explore" on hover.

**Edges between layers:** one aggregated edge per direction, labelled with the relation count, thickness by count, arrowhead.

**Inside a layer:** file cards showing type, complexity, name and 2-line summary, with a left colour bar. Edges are labelled (imports, calls) with arrows. Connected neighbours in other layers appear as small "portal" cards. A dashed boundary marks the layer.

**Interaction:** hover or select highlights neighbours and dims the rest. Breadcrumbs and Esc go back. Positions animate between levels.

## 5. Sidebar: project overview (nothing selected)

1. Name and description
2. Four stat tiles: nodes, edges, layers, node types
3. Languages and frameworks chips
4. Node type distribution (bars)
5. Complexity distribution (simple, moderate, complex)
6. Five most connected files (clickable) and average connections per node
7. Layer list with descriptions (clickable)
8. Analyzed date and short commit hash
9. **Start Guided Tour** button

## 6. Sidebar: selected node

Type, complexity and layer badges; name; path with copy button; summary; tags; language notes if present; contained functions and classes with line numbers; relations grouped as "Imports", "Imported by", "Calls", "Called by", "Tested by" (all clickable); **View source** button.

## 7. Guided tour

Uses `tour` from the graph (pulled forward from Phase 5). Step counter, title, explanation, previous and next, arrow keys, exit. Each step zooms to its nodes, drilling into the layer if needed.

## 8. Source viewer

Line numbers, syntax highlighting, jump to the selected symbol's line range, full screen, close with Esc.

## 9. Acceptance

- [x] All defects in section 1 are fixed.
- [x] Every stat tile and chart matches counts computed from the JSON (tested).
- [x] Component tests cover the file tree, overview panel, drill-down and tour.
- [x] A Playwright script saves screenshots at 1440x900 of: overview, inside a layer, node selected, tour step, source viewer. Open and inspect each one for overlap, unreadable text and empty panels before reporting.
- [ ] The 3,000-node graph still opens and pans smoothly.
