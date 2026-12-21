# Claude Code Configuration & Workflows (Domain 2 — 20%)

> **Before you start**: Do you know what CLAUDE.md is and why it exists? This domain covers Claude Code as a platform for automating engineering workflows.

---

## What Is Claude Code?

*In this section*: what Claude Code is and what it can do.

Claude Code is Anthropic's AI coding assistant that operates as a [CLI](../ai-glossary.md#cli-command-line-interface) (Command-Line Interface) tool with deep codebase integration. For architects, it's a **platform** for automating engineering workflows, not just a coding helper.

**Analogy**: Think of Claude Code like a senior engineer you can give a GitHub repo and say "implement this feature, write tests, open a PR." The architect's job is to configure the environment so this engineer can work autonomously and safely.

---

## CLAUDE.md — The Configuration System

*In this section*: the CLAUDE.md file, its three levels and what goes in it.

### What is CLAUDE.md?

`CLAUDE.md` is the configuration file that gives Claude Code persistent instructions. It's like a project's "employee handbook" — Claude reads it at every session start.

### The Hierarchy (3 levels)

```
~/.claude/CLAUDE.md              ← Global (applies to all projects)
/project-root/CLAUDE.md          ← Project-level (applies to this repo)
/project-root/src/CLAUDE.md      ← Directory-level (applies to this subtree)
```

Claude loads all applicable levels and merges them. **More specific usually wins in practice** (the common exam shorthand is "more specific overrides more general").

How this actually works (worth getting exactly right for the exam):

- **Nothing is "overridden" mechanically.** Claude Code concatenates every applicable file into context, broadest first, so a project instruction appears *after* a user instruction. Because the specific file is read last and is more targeted, it usually wins in practice — but if two files contradict each other, Claude may follow either. The fix for a conflict is to remove it, not to rely on order.
- **When files load**: CLAUDE.md files in the working directory and every parent directory load at launch. A CLAUDE.md in a *subdirectory* (like `src/CLAUDE.md`) loads on demand, only when Claude reads, writes or edits files in that subtree — that is what keeps monorepo context lean.
- **More locations than the three above**:

| Scope | Location | Shared with |
|---|---|---|
| Managed policy | `/etc/claude-code/CLAUDE.md` (Linux), `/Library/Application Support/ClaudeCode/CLAUDE.md` (macOS) | Everyone in the org (set by IT) |
| User | `~/.claude/CLAUDE.md` | Only you, all projects |
| Project | `./CLAUDE.md` or `./.claude/CLAUDE.md` | Team, via git |
| Local | `./CLAUDE.local.md` (add to `.gitignore`) | Only you, this project |
| Rules | `.claude/rules/*.md`, optionally scoped to file paths | Team, via git |

- **Imports**: a CLAUDE.md can pull in another file with `@path/to/file.md` (for example `See @docs/git-workflow.md`), up to four hops deep. Imports help organise but do not save context — the imported text is loaded too.
- **Size**: the docs suggest keeping each CLAUDE.md under about 200 lines; longer files cost context and reduce how reliably Claude follows them.
- **Useful commands**: `/init` generates a starter CLAUDE.md from your codebase; `/memory` opens the memory files for editing.
- **CLAUDE.md is guidance, not enforcement.** Claude treats it as context. A rule that must hold every time ("never edit `migrations/`") belongs in a `PreToolUse` hook or a permission deny rule — see `09-hooks-and-plugins.md`.

### What goes in CLAUDE.md?

```markdown
# Project: Payment Service

## Architecture Overview
- Microservices, each service in /services/<name>/
- Java 21 + Spring Boot 3
- PostgreSQL for persistence

## Coding Standards
- Always add tests for new public methods
- Never commit secrets — use environment variables
- Follow existing error handling patterns in ErrorHandler.java

## Workflow Rules
- Run `./scripts/lint.sh` before committing
- PRs must reference a Jira ticket (format: PAY-1234)

## Off-limits
- Never modify migration files directly
- Never push to main branch directly
```

**Key rule**: CLAUDE.md should encode decisions so Claude doesn't have to ask or guess.

### ❌ vs ✅ CLAUDE.md patterns

❌ Vague:
```markdown
Write good tests.
```

✅ Explicit:
```markdown
Write unit tests for all public methods. Use JUnit 5. Mock external dependencies with Mockito. Test names follow pattern: `methodName_scenario_expectedResult`.
```

### CLAUDE.md vs settings.json

The two are easy to confuse. **CLAUDE.md** is *instructions* (prose Claude reads and tries to follow). **`settings.json`** is *configuration* that Claude Code itself enforces: permissions, hooks, environment variables, model, enabled plugins.

| File | Scope | Committed? |
|---|---|---|
| Managed settings (deployed by IT/MDM) | Whole org | n/a — users cannot override |
| `.claude/settings.local.json` | You, this project | No (gitignored) |
| `.claude/settings.json` | Everyone on this project | Yes |
| `~/.claude/settings.json` | You, all projects | No |

Precedence, highest first: **managed → command-line flags → local → project → user**. For most keys the higher level wins; permission rules from all levels are combined, and a `deny` anywhere beats an `allow`.

```json
{
  "permissions": {
    "allow": ["Bash(npm test *)", "Bash(git diff *)"],
    "deny":  ["Read(./.env)", "Bash(git push *)"]
  }
}
```

With this in `.claude/settings.json`, every teammate can run tests without a prompt, and nobody's Claude can read `.env` or push — even if a CLAUDE.md line or a prompt says otherwise. Run `/status` in a session to see which settings files are active.

---

## Custom Slash Commands & Skills

*In this section*: slash commands, skills and subagents.

### What are slash commands?

Custom slash commands let you define reusable workflows that Claude executes on demand.

**Location**: `.claude/commands/<command-name>.md` (older format, still works) or, preferred today, `.claude/skills/<command-name>/SKILL.md`. Custom commands have been merged into skills: both appear in the `/` menu and both run with `/<name>`. Put them in the repo's `.claude/` to share with the team, or in `~/.claude/` for yourself.

**Example: `/review-pr` command**
```markdown
# Review PR

Review the current PR diff and:
1. Check for security vulnerabilities
2. Verify test coverage for changed code
3. Check against CLAUDE.md coding standards
4. Summarize findings in a structured comment
```

Invoke with: `/review-pr`

### What are Skills?

Skills are more powerful — they can include tool use, multi-step logic, and agent invocation patterns. They extend what Claude Code can do beyond simple instruction following.

A **skill** is a folder with a `SKILL.md` file (instructions plus YAML frontmatter) and, optionally, supporting files such as scripts, templates or reference docs. Two things make it different from a CLAUDE.md entry:

1. **Claude can invoke it on its own.** Only the skill's `description` sits in context all the time; when your request matches it, Claude loads the full body. You can also run it yourself as `/skill-name`.
2. **Progressive disclosure.** The body and supporting files load only when used, so a 2,000-line API reference costs almost nothing until it is needed. CLAUDE.md, by contrast, is loaded every session.

**Example: `.claude/skills/fix-issue/SKILL.md`**
```markdown
---
description: Fix a GitHub issue end to end. Use when the user gives an issue number to fix.
argument-hint: [issue-number]
disable-model-invocation: true
allowed-tools: Bash(gh issue view *), Bash(npm test *)
---

Fix GitHub issue $ARGUMENTS:
1. Run `gh issue view $ARGUMENTS` and read the issue.
2. Find the relevant code, make the change, add a test.
3. Run `npm test` and fix failures before you stop.
```

Running `/fix-issue 123` replaces `$ARGUMENTS` with `123`. `disable-model-invocation: true` means only a human can trigger it (useful for anything with side effects); `allowed-tools` lets those specific commands run without a permission prompt while the skill is active.

### Subagents

A **subagent** is a separate Claude instance with its own context window, its own system prompt and a restricted tool list. The main conversation delegates a task ("search the codebase for every caller of `chargeCard`"), the subagent does the noisy exploration in *its* context, and only a short summary comes back. That keeps the main context clean — the main reason to use one.

Subagents are Markdown files in `.claude/agents/` (project) or `~/.claude/agents/` (personal):

```markdown
---
name: code-reviewer
description: Reviews diffs for security and test coverage. Use proactively after code changes.
tools: Read, Glob, Grep
model: sonnet
---

You are a code reviewer. Read the changed files and report injection, auth and missing-test
risks, most severe first. Do not edit files.
```

Only `name` and `description` are required. Claude picks a subagent by matching your task to its `description`; you can also ask for one by name or type `@agent-code-reviewer`. Leaving out `tools` gives the subagent every tool, so list them explicitly for least privilege (this reviewer cannot write files). Subagents do not see your conversation history, so the delegating prompt must contain everything they need.

---

## Plan Mode

*In this section*: separating planning from editing.

**Plan mode** separates the planning and execution phases:

1. Claude analyzes the task and writes a detailed plan
2. Human reviews and approves/edits the plan
3. Claude executes the approved plan

**When to use**:
- Non-trivial features that touch multiple files
- Refactors with high blast radius
- Any task where unexpected scope could cause problems

**Architecture pattern**: For autonomous [CI/CD](../ai-glossary.md#ci-continuous-integration) (Continuous Integration / Continuous Delivery) pipelines, run plan mode first, then require human approval before execution — this is the "human in the loop" checkpoint.

```bash
# Interactive: start in plan mode (or press Shift+Tab during a session to cycle into it)
claude --permission-mode plan
> implement user authentication
# Claude reads code and proposes a plan, but cannot edit files or run
# modifying commands. You review/edit the plan, approve it, and Claude
# switches to a normal mode to implement it.
```

There is no separate `--plan` / `--execute` pair of commands: plan mode is one of the **permission modes** (`default`, `acceptEdits`, `plan`, `auto`, `dontAsk`, `bypassPermissions`). For a pipeline you can reproduce the pattern in two steps — a read-only run that writes a plan, a human approval gate, then a second run that implements it:

```bash
claude -p --permission-mode plan "Plan how to add rate limiting to the API" > plan.md
# ... human reviews plan.md (e.g. a required approval step in the CI system) ...
claude -p --permission-mode acceptEdits "Implement the plan in plan.md. Run the tests."
```

---

## Headless Mode — CI/CD Integration

*In this section*: running Claude Code without a person, in pipelines.

Headless mode runs Claude Code non-interactively, making it suitable for automation pipelines.

```bash
# Basic headless execution
claude -p "Review this PR for security issues and output findings as JSON"

# With output format control
claude -p "Generate unit tests for AuthService.java" --output-format json

# In a GitHub Actions workflow
- name: Claude Code Review
  run: |
    claude -p "Review changed files for bugs and security issues. Output as GitHub PR comment format."
  env:
    ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

**Key headless flags:**
- `-p` / `--print`: Run in print mode (non-interactive, outputs to stdout)
- `--output-format json`: Structured output for pipeline parsing (`text`, `json` or `stream-json`)
- `--max-turns N`: Limit agent iterations (print mode only)
- `--allowedTools "Read,Grep,Bash(npm test *)"`: Pre-approve specific tools. In `-p` mode there is nobody to click "allow", so a tool that would need a prompt is not run — pre-approve exactly what the job needs instead of reaching for `--dangerously-skip-permissions`
- `--permission-mode plan|acceptEdits|...`: Start in a given permission mode
- `--json-schema '<schema>'`: Return validated JSON matching a schema after the run (print mode only)
- `--max-budget-usd 2.00`: Stop once estimated spend reaches the cap (print mode only)
- `--append-system-prompt "..."`: Add pipeline-specific instructions on top of the default system prompt

**What `--output-format json` returns** — one JSON object you can parse with `jq` (abridged; field names can change between versions, so check the headless docs):

```json
{
  "type": "result",
  "subtype": "success",
  "is_error": false,
  "num_turns": 6,
  "result": "Found 2 issues: ...",
  "session_id": "8c1f...",
  "total_cost_usd": 0.41
}
```

```bash
claude -p "List security issues in src/auth as JSON" --output-format json | jq -r '.result'
```

**Architecture pattern for CI/CD**:
```
Code Push
    ↓
GitHub Actions trigger
    ↓
claude -p "Review changes" --output-format json
    ↓
Parse JSON output
    ↓
Post comment to PR / Block merge if critical issues
```

---

## Batch Processing for Parallelization

*In this section*: running many requests at half price with the Message Batches API.

Batch processing lets you run many Claude requests in parallel at half price. Be precise about what it is: the **Message Batches API** is a feature of the Claude API (plain Messages requests), **not** a way to run Claude Code instances. A batched request cannot open files, run tests or loop over tools on your machine — you send it the text (e.g. a diff) and get text back. To run many *Claude Code* agents at once you use headless mode plus worktrees (below).

**Use case**: Review 50 PR diffs overnight, or generate documentation for 200 functions whose source you paste into each request.

```python
import time
import anthropic

client = anthropic.Anthropic()

# One request per PR; custom_id lets you match results back (they can arrive in any order)
requests = [
    {
        "custom_id": f"review-pr-{pr_id}",
        "params": {
            "model": "claude-opus-5-5",
            "max_tokens": 4096,
            "messages": [{"role": "user", "content": f"Review this diff for bugs:\n<diff>{pr_diff}</diff>"}],
        },
    }
    for pr_id, pr_diff in pr_list
]

batch = client.messages.batches.create(requests=requests)   # GA: no beta namespace needed

while client.messages.batches.retrieve(batch.id).processing_status != "ended":
    time.sleep(60)                                           # poll politely

for item in client.messages.batches.results(batch.id):
    if item.result.type == "succeeded":
        print(item.custom_id, item.result.message.content[0].text[:200])
    else:                                                    # errored / canceled / expired
        print(item.custom_id, "failed:", item.result.type)
```

**Cost model**: Batch [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) offers 50% cost reduction vs synchronous calls. Trade-off: results in up to 24 hours, not real-time (most batches finish within an hour). At the time of writing a batch can hold up to 100,000 requests or 256 MB, and results stay downloadable for 29 days — check the docs for current limits.

**Worked numbers**: 200 reviews × 20,000 input tokens × $4 per million input tokens (Claude Opus 5.5 list price at the time of writing) = $16 of input synchronously, $8 through the Batches API — before output tokens, which are also halved.

---

## Worktree Isolation for Parallel Agents

*In this section*: stopping parallel agents from editing the same files.

**Problem**: Multiple Claude Code agents working on the same repo simultaneously can conflict on file changes.

**Solution**: Git worktrees — each agent gets its own isolated filesystem copy of the repo.

```bash
# Option 1: plain git — create worktrees, then run one headless agent inside each
git worktree add -b feature-a /tmp/agent-feature-a
git worktree add -b feature-b /tmp/agent-feature-b
git worktree add -b bugfix-c  /tmp/agent-bugfix-c

(cd /tmp/agent-feature-a && claude -p "Implement feature A") &
(cd /tmp/agent-feature-b && claude -p "Implement feature B") &
(cd /tmp/agent-bugfix-c  && claude -p "Fix bug C") &
wait   # all complete

git worktree remove /tmp/agent-feature-a

# Option 2: let Claude Code create the worktree for you
claude -w feature-auth     # = --worktree feature-auth → <repo>/.claude/worktrees/feature-auth
```

A **git worktree** is a second (third, fourth...) checkout of the same repository in another folder, each on its own branch, sharing one `.git` object store. It is cheaper than a full clone, and two agents editing `UserService.java` in different worktrees never overwrite each other's file — conflicts only show up later as ordinary merge conflicts, which code review handles. Note that `--worktree`/`-w` takes a **name**, not a path. Subagents can get the same isolation with `isolation: worktree` in their frontmatter.

**When to use worktrees**:
- Multiple agents working on the same repo simultaneously
- Testing a change without affecting the main workspace
- Parallel feature development

---

## Automated PR Creation Workflows

*In this section*: a full ticket-to-pull-request workflow.

**Full autonomous workflow**:
```
Issue created in GitHub
    ↓
Webhook triggers CI pipeline
    ↓
Claude Code (headless):
  1. Read issue description
  2. Identify relevant files
  3. Implement changes
  4. Run tests
  5. Commit changes
  6. Open PR with description
    ↓
Human review + merge
```

```bash
# Claude creates PR automatically
claude -p "
Implement the feature described in GitHub issue #${ISSUE_NUMBER}.
After implementation:
1. Run existing tests and fix any failures
2. Commit with message referencing #${ISSUE_NUMBER}
3. Create a PR with title 'feat: [description] (fixes #${ISSUE_NUMBER})'
Include test coverage in the PR
"
```

---

## GitLab / GitHub Actions Integration

*In this section*: running Claude Code in CI with GitHub Actions or GitLab.

### GitHub Actions example:
```yaml
name: Claude Code Review
on:
  pull_request:
    types: [opened, synchronize]

jobs:
  ai-review:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0

      - name: Install Claude Code
        run: npm install -g @anthropic-ai/claude-code

      - name: Run Claude Code Review
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
        run: |
          claude -p --allowedTools "Read,Grep,Glob,Bash(git diff *)" "
          Review the changed files in this PR.
          Check for: security issues, performance problems, missing tests.
          Output as JSON: {issues: [{file, line, severity, description}]}
          " --output-format json > review.json

      - name: Post Review Comment
        run: |
          # Parse and post review.json as PR comment
          python scripts/post_review.py review.json
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

Things to notice: the runner does not have Claude Code preinstalled, so the job installs it; the API key comes from a repository secret and is given only to the step that needs it; and `--allowedTools` limits the review job to reading files and `git diff`, so a prompt-injected PR cannot make it run arbitrary commands. With `--output-format json` the review text is in the `result` field of `review.json`, so `post_review.py` should parse that field (or use `--json-schema` to get validated JSON). Anthropic also publishes an official GitHub Action (`anthropics/claude-code-action`) that wraps this setup and can respond to `@claude` mentions in PRs and issues — see the GitHub Actions link in Further reading.

---

## 🧠 Decision Framework

*In this section*: how to choose between the options in this domain.

| Situation | Use |
|---|---|
| One-time project config | CLAUDE.md at project root |
| Global personal preferences | CLAUDE.md at `~/.claude/` |
| Reusable workflow | Custom slash command |
| Human approval checkpoint | Plan mode |
| CI/CD automation | Headless mode (`-p`) |
| Multiple agents on same repo | Worktrees |
| Batch non-urgent processing | Batch API (50% cost savings) |
| Real-time response needed | Synchronous API |

### Plan Mode vs Direct Execution

| Factor | Plan Mode | Direct Execution |
|---|---|---|
| Safety | Higher (human approval) | Lower |
| Speed | Slower (review step) | Faster |
| Use when | Risky/broad changes | Safe/scoped changes |
| CI/CD | Include for critical ops | Default for routine |

---

## 🔍 Failure Modes & Debugging

*In this section*: what goes wrong in this domain and how to find the cause.

| Failure | Root Cause | Fix |
|---|---|---|
| Agent ignores CLAUDE.md | File not found or malformed | Check hierarchy, validate markdown |
| Headless hangs | Interactive prompt reached | Ensure `-p` flag, avoid interactive tools |
| Worktree conflicts | Race condition on shared files | Enforce one agent per worktree |
| Batch results timeout | Job too large | Split into smaller batches |
| PR has wrong format | CLAUDE.md not explicit enough | Add PR template to CLAUDE.md |
| Agent modifies wrong files | No file scope in CLAUDE.md | Add explicit file boundaries |

---

## ⚖️ Trade-offs

*In this section*: the main trade-offs in this domain, side by side.

| Choice | Latency | Cost | Control | Complexity |
|---|---|---|---|---|
| Interactive Claude Code | Manual | Per token | High | Low |
| Headless (-p) | Automated | Per token | Medium | Medium |
| Batch API | Hours | 50% less | Low | Medium |
| Worktrees | None added | Storage | Isolation | Medium |
| Plan mode | Slower | Same | Highest | Low |

---

## 📊 Evaluation & Metrics

*In this section*: what to measure to know this part of the system works.

| Metric | Target |
|---|---|
| PR auto-creation success rate | >90% |
| CI pipeline review time | <5 min per PR |
| CLAUDE.md coverage (% of decisions encoded) | >80% |
| Human intervention rate in autonomous workflows | <15% |
| Worktree merge conflict rate | <5% |

---

## 🔗 Cross-domain Connections

*In this section*: how this domain links to the others.

- **→ Agentic Architecture**: Headless mode + worktrees = agentic multi-agent pattern
- **→ Prompt Engineering**: CLAUDE.md is a system prompt at infrastructure level
- **→ Context Management**: Long CI pipelines can hit context limits — use summarization
- **→ Tool Design**: Claude Code integrates tools (bash, file system, git) that follow tool design principles

---

## Claude Code in Large Codebases — The Seven-Layer Harness

*In this section*: the seven layers that make Claude Code work in a large codebase.

> Source: [Anthropic blog — How Claude Code Works in Large Codebases](https://claude.com/blog/how-claude-code-works-in-large-codebases-best-practices-and-where-to-start)

Claude Code navigates codebases like a software engineer — traversing the file system, reading files, using grep, and following references. It works on the **live codebase** locally, avoiding the staleness problems of RAG/embedding-based tools. But raw model capability is secondary; the **harness** (configuration infrastructure) determines performance more than the model alone.

### The 7 Layers

| Layer | Purpose | Key Principle |
|---|---|---|
| **CLAUDE.md** | Auto-loaded context every session | Lean & layered (root = big picture, subdirs = local conventions) |
| **Hooks** | Scripts at key lifecycle moments | Use for continuous improvement, not prevention |
| **Skills** | On-demand specialized expertise | Avoid loading everything into CLAUDE.md — causes context bloat |
| **Plugins** | Bundle skills + hooks + [MCP](../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol) configs | Distribute standardized setups across orgs, prevent tribal knowledge |
| **[LSP](../ai-glossary.md#lsp-language-server-protocol) (Language Server Protocol)** | Symbol-level precision search | Critical for multi-language codebases; won't auto-configure |
| **MCP Servers** | Connect to internal tools/APIs | Build only after basics (CLAUDE.md, LSP) are working |
| **Subagents** | Separate Claude instances per task | Split exploration from editing — don't do both in same session |

### Three Configuration Patterns

**Pattern 1: Making the Codebase Navigable**
- Initialize Claude in the **relevant subdirectory**, not the repo root
- Scope test/lint commands per subdirectory (avoids timeouts in large monorepos)
- Add `.ignore` files to exclude generated code and build artifacts
- Create codebase maps when directory structure is unclear
- Deploy LSP for typed languages (especially Java, C, C#, C++) — it won't configure itself

**Pattern 2: Active CLAUDE.md Maintenance**
- Review every **3–6 months** or after major model releases
- Instructions written for an older model can actively work against a newer one
- Migrate expertise from CLAUDE.md → Skills as the skill becomes reusable across projects

**Pattern 3: Organizational Ownership**
- Assign a **DRI** (directly responsible individual) before broad rollout
- Establish cross-functional working groups (engineering + security + governance)
- Create curated skill/plugin marketplaces to prevent fragmentation
- Good setups that stay tribal become silos — publish them as plugins

### Common Mistakes

| Component | Mistake | Correct Approach |
|---|---|---|
| CLAUDE.md | Putting reusable expertise directly in it | Move to Skills |
| Hooks | Using prompts for automated tasks | Script it in a hook |
| Skills | Loading everything into CLAUDE.md | Load skills on-demand |
| Plugins | Letting working setups stay tribal | Package and distribute |
| LSP | Assuming it auto-configures | Explicitly set it up |
| MCP | Building connections before basics work | Get CLAUDE.md + LSP right first |
| Subagents | Mixing exploration + editing in one session | Dedicated subagent for mapping, another for editing |

### Key Insight for Architects
> "The ecosystem built around the model — the harness — determines how Claude Code performs more than the model alone."

This reframes the architect's job: less about prompt quality, more about **infrastructure design** — layered CLAUDE.md files, LSP integration, hooks for capture/feedback, and skills for context efficiency.

---

## Quick Check

*In this section*: questions to answer from memory before you move on.

1. Where does a global CLAUDE.md go? (`~/.claude/CLAUDE.md`)
2. What flag runs Claude Code non-interactively? (`-p`)
3. What's the cost advantage of Batch API? (50% cheaper, but up to 24h delay)
4. Why use worktrees? (Isolate parallel agents on same repo)
5. What does plan mode add? (Human review checkpoint before execution)

---

## Interview / Exam Questions

*In this section*: exam-style questions with answers.

**Q: You want to run Claude Code reviews on 500 PRs overnight. What's the best approach?**
A: Use the Batch API — 50% cost reduction, async processing. Set up the batch before end of day, poll for results in the morning. Don't use synchronous calls (cost inefficient) or sequential processing (too slow). Caveat: a batched request only sees what you put in it (the diff, relevant files), so this suits single-pass reviews. If each review needs Claude to explore the repo and run tests, you need headless Claude Code runs (in parallel worktrees) instead, at normal prices.

**Q: Two Claude Code agents are modifying the same repo and causing conflicts. What should you do?**
A: Use git worktrees to give each agent an isolated filesystem view of the repo. Each agent works on its own branch in its own worktree, then PRs are reviewed and merged independently.

**Q: A developer wants Claude Code to always add Jira ticket references to commits. How do you configure this?**
A: Add it to the project's CLAUDE.md: "All commit messages must include a Jira ticket reference in format PAY-XXXX." Claude reads this at every session start and follows it throughout.

---

## ⚡ Cheat Sheet

*In this section*: this page on one screen, for last-minute revision.

```
CLAUDE.md HIERARCHY:
  ~/.claude/CLAUDE.md → global
  /project/CLAUDE.md → project
  /project/dir/CLAUDE.md → directory (loads on demand)
  ./CLAUDE.local.md → personal, gitignored
  All are loaded together; more specific usually wins — remove conflicts
  Must-always rules → hooks / permission deny, not CLAUDE.md

HEADLESS: claude -p "task" --output-format json --allowedTools "..."

BATCH: 50% cost savings, up to 24h delay (Messages API, not Claude Code)

WORKTREES: One agent per worktree for isolation (claude -w <name>)

PLAN MODE: Use for risky, broad, or critical changes
  (--permission-mode plan, or Shift+Tab)

SKILLS: .claude/skills/<name>/SKILL.md — loaded on demand, /name
SUBAGENTS: .claude/agents/<name>.md — own context, limited tools

KEY METRICS:
  - PR success rate > 90%
  - Human intervention < 15%
  - Pipeline time < 5 min/PR
```

---

## Related Topics

*In this section*: what to read before and after this page.

- **Prerequisite**: Git basics, CI/CD concepts, Claude API
- **Previous**: `01-agentic-architecture.md`
- **Next**: `03-prompt-engineering.md`
- **Related**: `07-decision-frameworks.md` (when to use which approach)
- **Deep dive**: `09-hooks-and-plugins.md` (hooks lifecycle, all 5 handler types, plugin creation step-by-step)

## Further reading

*In this section*: links to go deeper, starting with the official docs.

- [Claude Code overview](https://docs.claude.com/en/docs/claude-code/overview) (official docs)
- [Claude Code memory (CLAUDE.md)](https://docs.claude.com/en/docs/claude-code/memory) (official docs)
- [Claude Code subagents](https://docs.claude.com/en/docs/claude-code/sub-agents) (official docs)
- [Claude Code best practices (Anthropic)](https://www.anthropic.com/engineering/claude-code-best-practices) (article)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Claude Code settings and precedence](https://code.claude.com/docs/en/settings) — user / project / local / managed settings and which wins
- [Extend Claude Code with skills](https://code.claude.com/docs/en/skills) — custom slash commands and skills
- [Run Claude Code programmatically](https://code.claude.com/docs/en/headless) — non-interactive mode for scripts and CI
- [Claude Code GitHub Actions](https://code.claude.com/docs/en/github-actions) — running Claude in pull-request workflows
- [Manage Claude Code costs](https://code.claude.com/docs/en/costs) — tracking and reducing token spend
