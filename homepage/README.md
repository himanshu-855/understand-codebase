# Understand Codebase website

React 19, Vite 6, Tailwind CSS 4, Motion and React Flow. Replaces the Astro site.

    pnpm install
    pnpm --filter @understand-codebase/homepage dev       # local preview
    pnpm --filter @understand-codebase/homepage build     # output in dist/

Before publishing:
- REPO in `src/content.ts` is `himanshu-855/understand-codebase`. Keep the install commands in step with the real installer and with docs/HOSTS.md.
- Remove any feature or language there that your build does not support.
- The logo is `public/logo.svg` and `src/components/Logo.tsx`; change both together.

Edit text in `src/content.ts`. The demo reads `src/demo/graph.json` (the same shape as
`.uc/knowledge-graph.json`, file nodes only) and `src/demo/flows.ts`.
The demo is a lightweight stand-in for the real dashboard and runs on made-up sample data.
