---
name: codebase-domain
description: Generate a business domain, flow, and step view (.uc/domain-graph.json) linked to real nodes in .uc/knowledge-graph.json.
---

# `/codebase-domain [path]`

Builds `.uc/domain-graph.json` describing the codebase's business domains, user/data flows, and ordered steps.

## Workflow

1. Read `.uc/knowledge-graph.json` and `.uc/config.json` (if present) in the target repository.
   - If `.uc/knowledge-graph.json` is missing, tell the user to run `/codebase` first.
   - Respect `config.json` `outputLanguage` (`en`, `zh`, `zh-TW`, `ja`, `ko`, `ru`, `vi`) for all domain, flow, and step titles/descriptions.
2. Analyze the nodes, layers, and edges in `.uc/knowledge-graph.json` and write `.uc/intermediate/domain-raw.json`:
   ```json
   {
     "domains": [
       { "id": "domain:todos", "name": "Todo Management", "description": "...", "nodeIds": ["file:src/..."] }
     ],
     "flows": [
       {
         "id": "flow:create-todo",
         "domainId": "domain:todos",
         "name": "Create Todo",
         "description": "...",
         "steps": [
           { "order": 1, "title": "Validate request", "description": "...", "linkedNodeIds": ["function:src/..."] }
         ]
       }
     ]
   }
   ```
   - **Rule:** Every `linkedNodeIds` and `nodeIds` entry MUST be an exact node `id` from `.uc/knowledge-graph.json`. Never invent IDs or file paths.
3. Run the deterministic merge & validation script:
   ```bash
   node "${CLAUDE_PLUGIN_ROOT}/skills/codebase-domain/merge-domain.mjs" "<target-dir>"
   ```
   The script rejects any invented node IDs, drops steps with no valid linked nodes, derives `contains_flow` / `flow_step` / `cross_domain` edges, and writes `.uc/domain-graph.json` atomically.
4. Report the domain/flow/step counts and any rejected IDs to the user.
