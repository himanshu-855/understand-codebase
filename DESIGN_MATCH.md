# Design: match the Understand Anything dashboard

Decision by the project owner: the dashboard should look and behave like the Understand Anything dashboard.

This file **replaces** DASHBOARD_SPEC.md section 2 and the "own visual design / do not imitate" lines in DASHBOARD_SPEC.md and PRD.md section 9. Update those lines. All other requirements stay.

## 0. Licence (required)

- Create `THIRD_PARTY_NOTICES.md` containing the full MIT licence text from https://github.com/Egonex-AI/Understand-Anything/blob/main/LICENSE with both lines: `Copyright (c) 2026 Yuxiang Lin` and `Copyright (c) 2026 Infinite Universe, Inc.`
- Add to README: "Dashboard design based on Understand Anything (MIT)."
- Include the notice in the packaged plugin and viewer.
- Do not use their product name, company name, logo, images or website text.

## 1. Theme (use CSS variables so more themes can be added)

| Variable | Value |
| --- | --- |
| root | `#0a0a0a` |
| surface | `#111111` |
| panel | `#141414` |
| elevated | `#1a1a1a` |
| accent / dim / bright | `#d4a574` / `#c9a96e` / `#e8c49a` |
| text primary / secondary / muted | `#f5f0eb` / `#a39787` / `#6b5f53` |
| border subtle / medium | `rgba(212,165,116,0.12)` / `rgba(212,165,116,0.25)` |
| edge / edge dimmed | `rgba(212,165,116,0.3)` / `rgba(212,165,116,0.08)` |

Node type colours: file `#4a7c9b`, function `#5a9e6f`, class `#8b6fb0`, module `#c9a06c`, concept `#b07a8a`, config `#5eead4`, document `#7dd3fc`, service `#a78bfa`, table `#6ee7b7`, endpoint `#fdba74`, pipeline `#fda4af`, schema `#fcd34d`, resource `#a5b4fc`.

Fonts, bundled with `@fontsource` (no Google Fonts links): **DM Serif Display** for headings and card names, **Inter** for text, **JetBrains Mono** for badges and code. Remove Space Grotesk.

Use muted text only for hints. Body text and summaries use secondary or primary so they stay readable.

## 2. Layout

| Area | Specification |
| --- | --- |
| Header row, about 64 px | Project name in serif, divider, segmented control Overview / Learn / Deep Dive, detail toggle Files / +Classes, Filter button, help button |
| Search row, about 56 px | Search icon and full-width rounded input |
| Main | Graph fills the space; sidebar 400 px (360 px below 1440 px wide) |

Segmented controls: rounded track on elevated; the active item has an accent tint and accent text.

Show a header button (Domain, Diff, Export, Path, Theme, Semantic) only once its feature works. No dead controls.

## 3. Graph

- Background: root colour with a faint dot grid.
- **Breadcrumb pill**, top left: `Project › LAYER NAME` and the hint `(Esc to go back)`.
- Hint, top right: `Press ? for keyboard shortcuts`. The `?` overlay must exist.
- **Top level, layer cards:** 300 px, rounded, left colour bar, small `LAYER` label, complexity at the right, serif name, 2-line description, file count, `Click to explore →` on hover.
- **Inside a layer, folder containers:** group files by folder in a rounded box with an accent border, the folder name at top left, file count at top right, collapsible.
- **File cards:** about 230 px, elevated background, 4 px left bar in the node type colour, uppercase type label at left, complexity at right (simple green, moderate gold, complex red), serif file name, 2-line summary.
- **Edges:** thin curved gold lines with a small label chip (`imports`, `depends_on`, `calls`).
- **Controls:** zoom, fit and lock stacked bottom left. Minimap bottom right, dark. Move the layer legend into header chips so nothing overlaps.

## 4. Sidebar

Two tabs, **INFO** and **FILES**; the active one has an accent-tinted pill.

- **Overview (nothing selected):** serif project name, description, 2x2 stat tiles with large accent numbers (nodes, edges, layers, types), language chips, framework chips, analyzed date, full-width outlined **Start Guided Tour** button. The distributions and most-connected list from DASHBOARD_SPEC section 5 follow below.
- **Tour:** header `TOUR 1 / 15`, `Exit Tour` at the right, accent progress bar, serif step title, explanation with comfortable line height, `REFERENCED COMPONENTS` chips (click to focus), Previous and Next buttons pinned at the bottom.

## 5. Check

- Screenshots at 1440x900: overview, inside a layer with folder containers, selected node, tour step.
- No overlap, no clipped header items, text readable at 100% zoom.
- No network requests in the browser's network log other than 127.0.0.1.
