# OpenAI Plugin Directory Submission Guide

Documentation checked on **2026-12-09**:
- `https://developers.openai.com/plugins/deploy/submission` (`.md`)
- `https://developers.openai.com/plugins/deploy/desktop-only.md`
- `https://developers.openai.com/plugins/build/plugins.md`
- `https://developers.openai.com/plugins/build/skills.md`

## Differences Observed vs. Initial Prompt Notes

1. **Manifest location in Codex layout:** The Agent Plugins layout uses `plugin.json` at the ZIP root with `$schema` and `extensions.com.openai`. The Codex layout uses `.codex-plugin/plugin.json` (not at the ZIP root), **must omit** `$schema`, and **requires** `skills: "./skills/"`, `version`, `description`, `author.name`, and `interface.capabilities`.
2. **Skills-only omission:** `submission.md` specifies omitting `mcpServers` and `review.test_cases` when submitting a skills-only plugin.
3. **Icons:** `logo` and `composerIcon` are required for Codex; `logo` is required for directory submission.

## Open Risk

- **Skill script execution and path resolution:** `build/skills.md` documents placing supporting scripts next to `SKILL.md` (`scripts/` or relative paths), and `desktop-only.md` documents `requires_local_executor: true` for skills-only plugins requiring the user's machine. However, `submission.md` and `build/skills.md` do not specify an environment variable (such as `${PLUGIN_ROOT}`, which is only documented for `mcp.json`) for resolving script paths from `SKILL.md`, nor whether automated directory review restricts bundled `.mjs` scripts in skills-only desktop submissions. Additionally, `desktop-only.md` notes that if the portal rejects `requires_local_executor`, the submitting organization's ID must be sent to an OpenAI representative for allowlisting.

## Build and Validate Locally

```bash
pnpm build
pnpm package:openai -- --format both
node scripts/validate-openai-package.mjs dist/openai/understand-codebase-agent.zip --format agent
node scripts/validate-openai-package.mjs dist/openai/understand-codebase-codex.zip --format codex
```

## Owner Submission Checklist

Confirm or provide these values in the OpenAI Plugins portal before submitting:

- [ ] **Submitting Organization & Verified Developer Identity:** Organization owner (or **Apps Management Write** role) with individual or business verification completed in OpenAI Platform organization settings.
- [ ] **Local executor allowlist (if prompted):** If the portal rejects `requires_local_executor: true`, send your OpenAI Platform Organization ID to your OpenAI representative.
- [ ] **`developerName`:** `Himanshu Chaudhari` (must match verified developer identity).
- [ ] **`websiteURL`:** `https://github.com/himanshu-855/understand-codebase` (or custom product site if preferred).
- [ ] **`supportURL`:** `https://github.com/himanshu-855/understand-codebase/issues`
- [ ] **`privacyPolicyURL` / `termsOfServiceURL`:** Optional for skills-only validation per `submission.md`; add HTTPS URLs if the portal requests them.
- [ ] **`publication.release_notes`:** Review and update the release notes string in `scripts/build-openai-package.mjs` if needed.
- [ ] **Icons:** Review generated 512×512 `assets/logo.png` and `assets/icon.png` (from `homepage/public/logo.svg`).

## Portal Steps

1. Open `https://platform.openai.com/plugins` and select **Upload new or existing plugin**.
2. Select your verified **Developer identity**.
3. Upload `dist/openai/understand-codebase-agent.zip` (or `understand-codebase-codex.zip` if targeting the Codex compatibility layout).
4. Wait for **Metadata & Skills** automated checks to complete; resolve any reported **Issues** and re-upload if needed.
5. Complete the policy attestations and select **Submit for review**.
6. After approval, open the approved package version and select **Publish plugin**.
