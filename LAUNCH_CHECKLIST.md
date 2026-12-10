# Launch checklist for understand-codebase.in

## 1. Add the SEO changes to the repo
Unzip `homepage-seo.zip` over the repo root (same folder layout), then:

    pnpm install --frozen-lockfile
    pnpm --filter @understand-codebase/homepage run build

Commit and push to `main`. Do not push yet if you want to wait for step 2.

## 2. Turn on GitHub Pages
1. Repo Settings > Pages > Build and deployment > Source: **GitHub Actions**.
2. Same page > Custom domain: `understand-codebase.in` > Save. Tick **Enforce HTTPS** once it becomes available (can take up to an hour after DNS works).
3. Recommended: GitHub profile Settings > Pages > Add a domain, and verify it with the TXT record GitHub shows. This stops anyone else claiming your domain.
4. Push to `main`. The "Deploy website" action builds and publishes. Check the Actions tab.

## 3. DNS (at the registrar where you bought the .in domain)
Add these records. Remove any default parking or forwarding records first.

| Type  | Name | Value |
|-------|------|-------|
| A     | @    | 185.199.108.153 |
| A     | @    | 185.199.109.153 |
| A     | @    | 185.199.110.153 |
| A     | @    | 185.199.111.153 |
| CNAME | www  | himanshu-855.github.io |

Optional IPv6 (AAAA, name @): 2606:50c0:8000::153, 2606:50c0:8001::153, 2606:50c0:8002::153, 2606:50c0:8003::153.
Check the current values at https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site before saving. DNS can take minutes to hours.

## 4. Tell search engines
1. Google Search Console > Add property > **Domain** `understand-codebase.in` > add the TXT record it shows at your registrar.
2. Sitemaps > submit `https://understand-codebase.in/sitemap.xml`.
3. URL Inspection > enter `https://understand-codebase.in/` > Request indexing.
4. Bing Webmaster Tools > Import from Google Search Console. This also covers DuckDuckGo and others that use Bing.

## 5. Check it
- Rich results: https://search.google.com/test/rich-results (expect FAQ and Software Application, no errors).
- Link preview: paste the URL in WhatsApp, LinkedIn, X, Slack. It should show the dark card with the headline.
- PageSpeed: https://pagespeed.web.dev/ for mobile and desktop.
- View source on the live page: the text of every section should be in the HTML, not an empty `<div id="root">`.

## 6. After the site is live, update these (ask Antigravity)
- Repo "About" box on GitHub: Website = https://understand-codebase.in
- `package.json` `homepage`, README links, plugin manifests (`websiteURL`, `homepage`), OpenAI package build script.
- Add your privacy and support page URLs if the OpenAI form asks for them.

## 7. Getting found (what actually moves rankings)
- A new site takes weeks to appear. No setting makes it instant.
- Backlinks matter most: README link, GitHub repo topics (claude-code, codex, gemini-cli, codebase-visualization, developer-tools), a post on Reddit r/programming-style communities where self-promo is allowed, Hacker News "Show HN", Product Hunt, dev.to or Hashnode write-up with a link back.
- Keep one idea per page. If you later add pages (docs, per-tool install guides such as "Understand Codebase for Claude Code"), add each to `public/sitemap.xml`.
