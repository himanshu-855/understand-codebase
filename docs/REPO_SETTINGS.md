# Repository Settings Checklist

Apply these settings in GitHub repository settings for `himanshu-855/understand-codebase`:

- **Description:** `Interactive knowledge graph plugin for AI coding tools`
- **Website:** `https://github.com/himanshu-855/understand-codebase#readme`
- **Topics:** `knowledge-graph`, `codebase-analysis`, `tree-sitter`, `mcp`, `ai-coding-tools`, `developer-tools`
- **Features:**
  - Enable **Issues**
  - Disable unused features if not needed (Wiki, Projects)
- **Security & Analysis:**
  - Enable **Private vulnerability reporting**
  - Enable **Dependabot alerts** and **Dependabot security updates**
- **Branch Protection (`main`):**
  - Require a pull request before merging
  - Require status checks to pass before merging:
    - `Build, Test, Lint (ubuntu-latest)`
    - `Build, Test, Lint (windows-latest)`
  - Require branches to be up to date before merging
