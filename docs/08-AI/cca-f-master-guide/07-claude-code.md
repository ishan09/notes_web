# 07 — Claude Code

> **Domain mapping:** Domain 3 — *Claude Code Configuration & Workflows* — **20%**, the second-heaviest domain.
> The blueprint names: **CLAUDE.md hierarchy**, **`.claude/rules/`**, **skills**, **hooks**, **permissions**,
> **custom slash commands**, **plan mode**, **[CI/CD](../ai-glossary.md#ci-continuous-integration) (Continuous Integration / Continuous Delivery) integration**, **persistent project context**, and
> **iterative refinement**.
>
> Candidates under-study this because it looks like "tooling". It is not: *choosing between CLAUDE.md, rules,
> skills, hooks and permissions for a given requirement is a configuration-architecture decision with a right
> answer.* That decision is the heart of Domain 3.
>
> Everything here is **[Claude Code-specific]** unless stated otherwise.

---

**Chapter map** — this is a long chapter, so jump to the part you need:

| Section | What it covers |
|---|---|
| [7.1 Fundamentals](#71-fundamentals) | What Claude Code is, how its loop gathers context, and what loads when a session starts. |
| [7.2 Claude Code context](#72-claude-code-context) | Which directories and files Claude Code can see and act on. |
| [7.3 CLAUDE.md and `.claude/rules/` — persistent project context](#73-claudemd-and-clauderules--persistent-project-context) | The CLAUDE.md hierarchy, what belongs in it, rules files, imports, auto memory and what survives `/compact`. |
| [7.4 Tools](#74-tools) | The built-in tools and which of them prompt for permission. |
| [7.5 Permissions](#75-permissions-explicitly-tested) | Permission modes, how allow and deny rules are evaluated, settings precedence and sandboxing. |
| [7.6 Hooks — the enforcement layer](#76-hooks--the-enforcement-layer-explicitly-tested-incl-as-d1-orchestration-layer-safeguards) | Hooks: shell commands that run at fixed points, their events and contract, a worked policy gate, and hook security. |
| [7.7 MCP integration in Claude Code](#77-mcp-integration-in-claude-code) | The Claude Code specifics of using MCP servers. |
| [7.8 Workflows](#78-workflows-explicitly-tested-plan-mode-slash-commands-iterative-refinement-cicd) | Plan mode, the standard workflow, slash commands, skills, and running Claude Code headless in CI/CD. |
| [7.9 Agentic patterns: subagents](#79-agentic-patterns-subagents-d1--d3) | Subagents: what they are, how to define them, what they inherit, and when to use them. |
| [7.10 Context management commands](#710-context-management-commands-d5) | The commands that manage the context window, such as `/clear` and `/compact`, and when to use each. |

**Quick lookup: I need to…**

| I need to… | Go to |
|---|---|
| Know which CLAUDE.md file wins | [§7.3.1](#731-the-hierarchy-explicitly-tested) |
| Understand why a CLAUDE.md rule can still be ignored (and what enforces it) | [§7.3.3](#733-the-critical-caveat-commonly-tested) |
| Work out whether a permission rule allows or denies | [§7.5.2](#752-rule-evaluation--memorise-this) |
| Block an action deterministically with a hook | [§7.6.4](#764-worked-example-a-deterministic-policy-gate) |
| Run Claude Code in CI/CD (continuous integration and delivery) | [§7.8.5](#785-headless-mode-and-cicd-explicitly-tested) |
| Decide whether to use a subagent | [§7.9.4](#794-when-to-use-subagents) |

After the last numbered section, the chapter ends with key takeaways, things to memorise, common mistakes and scenario questions for revision.

---

## 7.1 Fundamentals

*In this section*: what Claude Code is, how its loop gathers context, and what loads when a session starts.

### 7.1.1 What Claude Code is

Claude Code is an **agentic coding harness**: a client that runs the agent loop (§09.2) with a built-in tool set
over your filesystem, shell and git, plus a configuration system for instructions, permissions and automation.
It runs in the terminal, in IDE (Integrated Development Environment) extensions, in a desktop app, on the web, and headlessly in CI.

The same harness is available as a library — the **Claude Agent [SDK](../ai-glossary.md#sdk-software-development-kit) (Software Development Kit)** (`claude-agent-sdk` for Python,
`@anthropic-ai/claude-agent-sdk` for TypeScript): built-in tools, agent loop, context management, hooks,
subagents, permissions, sessions, skills, commands and plugins, driven by `query(prompt, options)`.

**Positioning (this comparison is examinable):**

| Surface | You get | You host | Use when |
|---|---|---|---|
| **Claude Code [CLI](../ai-glossary.md#cli-command-line-interface) (Command-Line Interface)** | Interactive terminal agent | — | Daily development, one-off tasks |
| **Claude Agent SDK** | Claude Code as a library (harness + built-in tools) | **Yes** | A coding/filesystem agent in your own product |
| **Claude [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) + Tool Runner** | The loop over *your* tools only — no built-in tools, no sandbox | **Yes** | A custom-tool agent |
| **Claude API — manual loop** | Nothing; you write the loop | **Yes** | You need control the runner does not expose |
| **Managed Agents** | Anthropic runs the loop **and** hosts a per-session sandbox | No | Long-running/scheduled agents without your own infra |

Only Managed Agents supplies **both** harness *and* deployment. The other three are harness-only.

To build with the Agent SDK, see the [Claude Agent SDK how-to](../frameworks-and-tools/05-agent-sdks/02-claude-agent-sdk-how-to.md).

### 7.1.2 The loop and context gathering

Claude Code does not index your repository ahead of time. It **explores on demand** — `Glob` for structure,
`Grep` for symbols, `Read` for the files that matter — and this is deliberate: the context is assembled fresh
for the task rather than retrieved from a stale index.

The practical consequence for you: **the quality of the agent's output is dominated by the quality of the
context it gathers**, which is why plan mode, CLAUDE.md and subagent delegation exist.

### 7.1.3 What loads at session start

| Item | Notes |
|---|---|
| System prompt | Core behaviour; you never see it |
| Auto memory (`MEMORY.md`) | First **200 lines or 25KB**, whichever comes first |
| Environment info | cwd, platform, OS, git status |
| CLAUDE.md hierarchy | Ancestor files in full; subdirectory files on demand |
| `.claude/rules/*.md` | Unscoped rules at launch; path-scoped rules when Claude reads, writes or edits a matching file |
| Skill **descriptions** | Bodies load only when invoked |
| [MCP](../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol) tool **names** | Schemas deferred by default (tool search) |
| Output style / `--append-system-prompt` | Into the system prompt |

Run `/context` in a session to see the live breakdown. This is the single best debugging command for "why is
Claude not following my instructions" — if a file is not listed under **Memory files**, Claude cannot see it.

---

## 7.2 Claude Code context

*In this section*: which directories and files Claude Code can see and act on.

**Working directories.** Read-only operations are allowed without prompting inside the working directory and
any `additionalDirectories` (added with `--add-dir`, `/add-dir`, or the setting). Everything outside is a
boundary.

**Git.** Claude Code reads branch, status and recent commits at session start. Git is also where verification
lives: `git diff` is how you check what the agent actually did.

**`/compact`, `/clear`, `/context`.** Context management commands — see §7.10.

---

## 7.3 CLAUDE.md and `.claude/rules/` — persistent project context

*In this section*: the CLAUDE.md hierarchy, what belongs in it, rules files, imports, auto memory and what survives `/compact`.

### 7.3.1 The hierarchy **[explicitly tested]**

Files load **broadest scope first**, so more specific instructions appear later in context:

| Scope | Location | Purpose | Shared with |
|---|---|---|---|
| **Managed policy** | macOS `/Library/Application Support/ClaudeCode/CLAUDE.md`; Linux/WSL (Windows Subsystem for Linux) `/etc/claude-code/CLAUDE.md`; Windows `C:\Program Files\ClaudeCode\CLAUDE.md` | Org-wide instructions | Everyone on the machine |
| **User** | `~/.claude/CLAUDE.md` | Personal preferences, all projects | Just you |
| **Project** | `./CLAUDE.md` or `./.claude/CLAUDE.md` | Team-shared project instructions | Team, via version control |
| **Local** | `./CLAUDE.local.md` | Personal project preferences | Just you — **gitignore it** |

**Resolution rules to memorise:**

- Claude Code **walks up the directory tree** from the cwd, collecting `CLAUDE.md` and `CLAUDE.local.md` at each
  level. All discovered files are **concatenated, not overridden**.
- Ordering is **filesystem root → cwd**, so instructions closest to where you launched are read *last*.
- Within a directory, `CLAUDE.local.md` is appended **after** `CLAUDE.md`.
- **Subdirectory** `CLAUDE.md` files are **not** loaded at launch — they load when Claude reads, writes or edits a
  file in that subdirectory. (This is the mechanism monorepos rely on.)
- Managed policy CLAUDE.md **cannot be excluded** by user settings. `claudeMdExcludes` (glob patterns against
  absolute paths, merged across settings layers) skips other teams' files in a monorepo.
- The `claudeMd` key in **managed settings** embeds managed CLAUDE.md content inline; honoured only in managed
  and policy settings.

### 7.3.2 What belongs in CLAUDE.md — and what does not

CLAUDE.md is loaded into context **every session**, so it is a standing token cost and a standing attention cost.

| ✅ Belongs | ❌ Does not belong |
|---|---|
| Build/test/lint commands | Anything Claude can derive by reading the code |
| Project layout ("API handlers live in `src/api/handlers/`") | Full directory listings |
| Conventions that differ from tool defaults | Generic best practices ("write clean code") |
| Pitfalls and non-obvious constraints | Long architecture essays |
| "Always do X" rules | Multi-step procedures → make it a **skill** |
| | Instructions that only matter for one subtree → **path-scoped rule** |
| | Anything that must be *enforced* → **hook or permission rule** |
| | Secrets, credentials, internal hostnames |

**Size target: under 200 lines.** Longer files consume more context and *reduce* adherence. `/doctor` proposes
trims: it cuts content derivable from the codebase (directory layouts, dependency lists) and keeps pitfalls,
rationale and conventions.

### 7.3.3 The critical caveat **[commonly tested]**

> CLAUDE.md content is delivered as a **user message after the system prompt** — it is *context, not enforced
> configuration*. Claude reads it and tries to follow it. There is **no guarantee of compliance**, especially
> for vague or conflicting instructions.

Therefore: **if a rule must hold, it is a hook or a permission rule, not a CLAUDE.md line.** This is the same
instruction-hierarchy argument as §2.3.2, and Anthropic's own documentation states it explicitly:

| Concern | Configure in |
|---|---|
| Block specific tools, commands, or file paths | Managed settings `permissions.deny` |
| Enforce sandbox isolation | `sandbox.enabled` |
| Environment variables, provider routing | Managed settings `env` |
| Code style and quality guidance | CLAUDE.md |
| Behavioural instructions | CLAUDE.md |

**A quick way to choose the mechanism** for any new requirement (this decision is the heart of Domain 3):

```mermaid
flowchart TD
    A["New requirement"] --> B{"Must it ALWAYS hold?"}
    B -->|yes| C{"Simple allow or deny of a tool, path or command?"}
    C -->|yes| D["Permission rule"]
    C -->|no, needs logic| E["Hook"]
    B -->|no, guidance| F{"Multi-step procedure?"}
    F -->|yes| G["Skill"]
    F -->|no| H{"Only for some paths?"}
    H -->|yes| I["Path-scoped rule"]
    H -->|no| J["CLAUDE.md"]
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Permission rule | `allow` / `ask` / `deny` entries in settings | [§7.5](./07-claude-code.md#75-permissions-explicitly-tested) |
| Hook | Script run at a lifecycle event; can block | [§7.6](./07-claude-code.md#76-hooks--the-enforcement-layer-explicitly-tested-incl-as-d1-orchestration-layer-safeguards) |
| Skill | Procedure loaded on demand | [§7.8.4](./07-claude-code.md#784-skills) |
| Path-scoped rule | `.claude/rules/*.md` with `paths:` frontmatter | [§7.3.5](./07-claude-code.md#735-clauderules--modular-optionally-path-scoped) |
| CLAUDE.md | Always-loaded project instructions | [§7.3.1](./07-claude-code.md#731-the-hierarchy-explicitly-tested) |

Example: "never edit files under `infra/`" → must always hold, simple path → `deny: ["Edit(infra/**)"]`.
"Block `git commit` unless `make lint` passes" → must hold, needs logic → PreToolUse hook. "How we cut a
release" → procedure → skill. "Use the internal HTTP client in `src/api/`" → guidance for some paths →
path-scoped rule.

### 7.3.4 Imports

`@path/to/file` imports another file into CLAUDE.md. Relative paths resolve **relative to the importing file**.
Recursive imports allowed, **max depth 4**. Import parsing skips code spans and fenced blocks — write
`` `@README` `` to mention a path without importing it.

**Important cost note:** imports help *organisation*, not context size — imported files load in full at launch.

**External imports** (paths resolving outside the working directory, e.g. `@~/.claude/my-notes.md`) trigger a
one-time approval dialog the first time Claude Code sees them in a project — a defence against files other
people commit to a shared repo. Imports in *user-scope* memory files load without the dialog.

**`AGENTS.md`:** recent Claude Code versions read `AGENTS.md` as the project instructions **when there is no
`CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md`** in the working directory or above it; if any of those
exist, only the CLAUDE.md files load by default (a setting can load both). Older versions read `CLAUDE.md` only.
The portable pattern that works everywhere: a `CLAUDE.md` containing `@AGENTS.md` plus any Claude-specific
additions below it.

### 7.3.5 `.claude/rules/` — modular, optionally path-scoped

```
your-project/
├── CLAUDE.md                    # short: build commands, layout, key conventions
└── .claude/
    └── rules/
        ├── testing.md           # no frontmatter → loads every session
        ├── api-design.md
        └── frontend/
            └── react.md
```

Rules are discovered **recursively**. Rules **without** `paths:` frontmatter load at launch with the same
priority as `.claude/CLAUDE.md`. Rules **with** `paths:` load only when Claude reads, writes or edits a
matching file:

```markdown
---
paths:
  - "src/api/**/*.ts"
  - "src/**/*.{ts,tsx}"
---

# API rules
- Every endpoint validates input with the shared Zod schemas in `src/schemas/`.
- Errors use the `ApiError` envelope; never return a bare string.
- Add an OpenAPI comment block above each handler.
```

**Gap to know:** changing a matching file with a shell command such as `sed -i` does *not* load the rule. Viewing one
with `cat` or `head` does.

Details worth knowing: glob patterns support brace expansion with a bounded budget (1,000 expanded patterns /
4 MiB per rule); a `[` that cannot be read as a bracket expression makes that one pattern match nothing (escape
it as `\[`); user-level rules live in `~/.claude/rules/` and load **before** project rules, giving project rules
higher priority; `.claude/rules/` supports symlinks so you can share a rule set across repos.

**Why path-scoped rules are the right answer for monorepos:** they keep the always-on context small while
delivering the right instructions exactly when they matter. The alternative — one giant CLAUDE.md — pays for
every team's conventions on every request and degrades adherence for all of them.

### 7.3.6 Auto memory

Claude writes its own notes across sessions to `~/.claude/projects/<project>/memory/`, with a `MEMORY.md` index
(first **200 lines / 25KB** loaded each session) and topic files loaded on demand.

| | CLAUDE.md | Auto memory |
|---|---|---|
| Written by | You | Claude |
| Contains | Instructions and rules | Learnings and discovered patterns |
| Scope | Project / user / org | Per repository (shared across worktrees) |
| Configure | Files in the repo | `autoMemoryEnabled`, `autoMemoryDirectory` |

It is machine-local and not shared across machines. Subagents do **not** inherit the main conversation's auto
memory (except forks); a subagent can have its own via the `memory` field.

### 7.3.7 What survives `/compact` **[Domain 5 relevant]**

| Mechanism | After compaction |
|---|---|
| System prompt, output style | Unchanged (not in message history) |
| **Project-root CLAUDE.md and unscoped rules** | **Re-injected from disk** |
| Auto memory | Re-injected from disk |
| **Rules with `paths:` frontmatter** | **Lost** until Claude next reads, writes or edits a matching file |
| **Nested CLAUDE.md in subdirectories** | **Lost** until Claude next reads, writes or edits a file there |
| Invoked skill bodies | Re-injected, capped 5,000 tokens/skill, 25,000 total, oldest dropped first |
| Hooks | N/A — hooks are code, not context |

**The design consequence:** *if an instruction must survive a long session, put it in the project-root CLAUDE.md
or an unscoped rule — not in a path-scoped rule or a nested CLAUDE.md.* This is a precise, memorisable fact and
exactly the kind of thing Domain 3 tests.

---

## 7.4 Tools

*In this section*: the built-in tools and which of them prompt for permission.

Built-in: `Read`, `Write`, `Edit`, `Glob`, `Grep`, `Bash`, `WebFetch`, `WebSearch`, `Agent` (subagents),
`Skill`, `TaskCreate`/`TaskUpdate`, `NotebookEdit`, plus MCP tools as `mcp__server__tool`.

Notes that matter architecturally:

- **Read-only tools within the working directory do not prompt.** Bash prompts except for a built-in read-only
  set (`ls`, `cat`, `grep`, `find`, `head`, `tail`, `wc`, `which`, `diff`, `stat`, `du`, `cd`, read-only `git`
  forms…). That set is **not configurable** — to require a prompt for one of them, add an `ask` or `deny` rule.
- **Compound commands are parsed.** `Bash(safe-cmd *)` does **not** authorise `safe-cmd && rm -rf /`. Separators
  recognised: `&&`, `||`, `;`, `|`, `|&`, `&`, newlines. Each subcommand must match a rule independently.
- **Wrappers are stripped** before matching (`timeout`, `time`, `nice`, `nohup`, `stdbuf`, `command`, `builtin`,
  `noglob`, bare `xargs`), so `Bash(npm test *)` matches `timeout 30 npm test`. But **environment runners are
  not** — `devbox run`, `npx`, `docker exec`, `mise exec` execute their arguments, so `Bash(devbox run *)`
  authorises `devbox run rm -rf .`. Write `Bash(devbox run npm test)` instead.

---

## 7.5 Permissions **[explicitly tested]**

*In this section*: permission modes, how allow and deny rules are evaluated, settings precedence and sandboxing.

### 7.5.1 Modes

| Mode | Behaviour |
|---|---|
| `default` (a.k.a. *Manual*) | Prompts on first use of each tool |
| `acceptEdits` | Auto-accepts file edits and common fs commands (`mkdir`, `touch`, `mv`, `cp`) in the working directory |
| `plan` | Read-only exploration; does not edit source files |
| `auto` | Auto-approves with **background safety checks** that verify actions align with your request |
| `dontAsk` | **Auto-denies** anything not pre-approved via `permissions.allow` |
| `bypassPermissions` | Skips prompts except for actions no mode auto-approves. **Isolated environments only.** |

Set the starting mode with `defaultMode`. Organisations can forbid the risky ones with
`permissions.disableBypassPermissionsMode` / `disableAutoMode` set to `"disable"` in **managed settings**, where
they cannot be overridden.

### 7.5.2 Rule evaluation — **memorise this**

> Rules are evaluated **deny → ask → allow**. The **first match in that order** wins.
> **Specificity does not change the order.**

Consequences:
- A broad `deny` like `Bash(aws *)` blocks calls that also match a narrower `allow` like `Bash(aws s3 ls)`.
  **A deny rule cannot carry allowlist exceptions.**
- A matching `ask` prompts even when a more specific `allow` also matches.

**Worked evaluation.** Given these rules:

```json
{ "permissions": {
    "allow": ["Bash(git *)", "Bash(aws s3 ls *)"],
    "ask":   ["Bash(git push *)"],
    "deny":  ["Bash(aws *)"] } }
```

| Command Claude wants to run | deny? | ask? | allow? | Outcome |
|---|---|---|---|---|
| `git status` | no | no | `Bash(git *)` | **Runs** without a prompt |
| `git push origin main` | no | `Bash(git push *)` | also matches | **Prompts** — ask is checked before allow |
| `aws s3 ls s3://logs` | `Bash(aws *)` | — | would match | **Blocked** — the narrower allow never gets a say |
| `npm install` | no | no | no | Falls through to the **mode** (prompt in `default`, denied in `dontAsk`) |

To let `aws s3 ls` through, the deny must be narrowed (e.g. deny `Bash(aws * delete*)`, `Bash(aws iam *)` …),
not "excepted" by an allow.

**Bare tool name vs scoped rule:** a bare `deny` of `Bash` **removes the tool from Claude's context entirely** —
Claude never sees it. A scoped rule like `Bash(rm *)` leaves the tool available and blocks matching calls.

### 7.5.3 Rule syntax

```json
{
  "permissions": {
    "allow": ["Bash(npm run *)", "Bash(git commit *)", "Read(src/**)",
              "WebFetch(domain:docs.internal.example.com)",
              "mcp__github__get_*"],
    "ask":   ["Bash(git push *)"],
    "deny":  ["Bash(curl *)", "Bash(rm -rf *)", "Read(.env)", "Read(**/*.pem)",
              "Edit(/infra/**)", "mcp__*", "Agent(Explore)"]
  }
}
```

Details that decide questions:

- **Bash wildcards** match at any position. A trailing ` *` enforces a word boundary: `Bash(ls *)` matches
  `ls -la` but not `lsof`; `Bash(ls*)` matches both. `Bash(ls:*)` is equivalent to `Bash(ls *)`.
- **Read/Edit** use **gitignore** pattern syntax with four anchors: `//abs`, `~/home`, `/settings-source-relative`,
  and `relative`. **A single leading slash is *not* absolute** — it anchors to the settings source. Use `//` for
  filesystem-absolute.
- A relative single-segment directory pattern behaves differently by rule type: `Edit(src/**)` as an **allow**
  matches only `<cwd>/src`; as a **deny/ask** it matches a `src` directory at **any depth**. (Deny rules are
  deliberately broader.)
- `Edit` rules cover all file-editing tools; `Read` rules are best-effort across Grep/Glob/`@file` mentions. A
  `Read` deny also blocks Edit and Write on that path. Writing a path rule for `Write`, `Glob` or `NotebookEdit`
  is accepted but **never consulted** — use `Edit(...)` and `Read(...)`.
- **Parameter matching**: `Tool(param:value)` for deny/ask only (e.g. `Agent(model:opus)`,
  `Bash(run_in_background:true)`). You cannot match a tool's primary content field this way —
  `Bash(command:rm *)` is ignored with a startup warning because a compound command would bypass it.
- **WebFetch** uses `domain:`; `*.example.com` matches subdomains but not the apex; a mid-position `*` matches
  only within one dot-segment.
- **Symlinks**: allow rules require **both** the symlink and its target to match; deny rules fire if **either**
  matches.

### 7.5.4 Settings files and precedence

```
managed policy  >  --settings file  >  local (.claude/settings.local.json)
                >  project (.claude/settings.json)  >  user (~/.claude/settings.json)
```

`.claude/settings.json` is committed and shared; `.claude/settings.local.json` is personal and gitignored, and
is where "Yes, don't ask again" writes Bash rules (saved at the git repository root as of recent versions, so
the approval applies across subdirectories and worktrees).

### 7.5.5 Sandboxing and the enforcement line

**Read/Edit deny rules apply to Claude's file tools and to file commands Claude Code recognises in Bash
(`cat`, `head`, `tail`, `sed`). They do NOT apply to arbitrary subprocesses** — a Python script the agent writes
can open any file. For **OS-level enforcement across all processes**, enable the sandbox
(`sandbox.enabled`).

> **This is the sharpest expression of the whole permission philosophy:** permission rules constrain *Claude*;
> sandboxing constrains *the machine*. If your threat model includes a subprocess the agent writes, you need
> the sandbox.

Bash URL filtering is explicitly documented as fragile: `Bash(curl http://github.com/ *)` misses
`curl -X GET …`, `https://`, redirects, and `URL=… && curl $URL`. The recommended pattern is: **deny `curl` and
`wget`, allow `WebFetch(domain:...)`, and back it with egress control** — plus a PreToolUse hook if you need
custom validation.

---

## 7.6 Hooks — the enforcement layer **[explicitly tested, incl. as D1 "orchestration-layer safeguards"]**

*In this section*: hooks: shell commands that run at fixed points, their events and contract, a worked policy gate, and hook security.

### 7.6.1 What hooks are

Hooks are **shell commands (or HTTP/MCP/agent callbacks) that Claude Code executes at fixed lifecycle events**.
Unlike CLAUDE.md, they run **regardless of what Claude decides**. They are how you turn "please always" into
"always".

### 7.6.2 The events you must know

There are many events; these are the load-bearing ones:

| Event | Fires | Can block? | Typical use |
|---|---|---|---|
| **SessionStart** | Session begins/resumes | No | Inject env context; start services |
| **UserPromptSubmit** | Before Claude sees the prompt | **Yes** | Block secrets in prompts; inject context |
| **PreToolUse** | Before a tool executes | **Yes** | **Policy gate** — validate args, allow/deny/escalate |
| **PostToolUse** | After a tool succeeds | Adds context | Auto-format, lint, run tests after an edit |
| **PostToolUseFailure** | After a tool fails | Adds context | Enrich the error the model sees |
| **PostToolBatch** | After a batch of parallel calls resolves | **Yes** | Stop the agentic loop before the next model call |
| **PermissionRequest** | A call needs a decision | Decides | Programmatic approval routing |
| **Stop** / **SubagentStop** | Turn/subagent finishes | **Yes** | Verification gate — refuse to stop until tests pass |
| **PreCompact** / **PostCompact** | Around compaction | Pre: yes | Persist state before summarisation |
| **SubagentStart** | Subagent spawned | No | Audit/tracing |
| **Elicitation** | MCP server requests input | **Yes** | Auto-respond to elicitation |
| **InstructionsLoaded** | A CLAUDE.md / rule file loads | No | **Debug which instructions actually loaded** |
| **SessionEnd** | Session terminates | No | Cleanup, ship logs |

### 7.6.3 Contract: exit codes and JSON

Input arrives as **[JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) on stdin** (`session_id`, `transcript_path`, `cwd`, `permission_mode`,
`hook_event_name`, plus event-specific fields like `tool_name` / `tool_input`).

**Exit codes:**

| Code | Meaning |
|---|---|
| `0` | Success. If stdout starts with `{`, it is parsed as JSON and decision fields are honoured. For `UserPromptSubmit`, `UserPromptExpansion` and `SessionStart`, plain-text stdout is **added as context Claude can see**. For most other events stdout goes to the debug log only. |
| `2` | **Blocking error.** The action is blocked (for PreToolUse, treated like `deny`). **stderr** is fed back to Claude as the reason, so write an actionable message there. |
| other | Non-blocking error; valid JSON decision fields are still honoured. |

**Structured output:**

```json
{
  "continue": true,
  "systemMessage": "Shown to the user",
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "allow" | "deny" | "ask" | "defer",
    "permissionDecisionReason": "why",
    "additionalContext": "extra text for Claude"
  }
}
```

`permissionDecision` values for PreToolUse: **`allow`** skips the permission prompt (settings `deny`/`ask` rules
are still evaluated), **`deny`** blocks the call and shows the reason to Claude, **`ask`** forces a user prompt,
and **`defer`** ends the turn so the call can be resumed later (headless `-p` runs only). When several hooks
disagree, `deny` > `defer` > `ask` > `allow`. (The block above shows the alternatives with `|` for reading; real
output contains one string.)

`continue: false` stops processing entirely and takes precedence over event-specific decisions.
Timeouts: 600s for `command`/`http`/`mcp_tool`, 30s for `prompt` and for `UserPromptSubmit` hooks, 60s for
`agent`. **A timed-out command hook does not block** — the action proceeds through the normal permission flow.
Design accordingly: a policy gate that silently times open is a security hole, so keep gates fast and
fail-closed inside the script. Recent Claude Code versions also accept `"onFailure": "block"` on a PreToolUse
command hook so a timeout blocks the call; check the hooks docs for your version.

### 7.6.4 Worked example: a deterministic policy gate

```json
{
  "hooks": {
    "PreToolUse": [
      { "matcher": "Bash",
        "hooks": [{ "type": "command", "command": ".claude/hooks/guard-bash.sh" }] }
    ],
    "PostToolUse": [
      { "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": ".claude/hooks/format-and-lint.sh" }] }
    ]
  }
}
```

```bash
#!/usr/bin/env bash
# .claude/hooks/guard-bash.sh — blocks writes to production infrastructure
set -euo pipefail
INPUT=$(cat)
CMD=$(printf '%s' "$INPUT" | jq -r '.tool_input.command // empty')

if printf '%s' "$CMD" | grep -qE '\b(terraform apply|kubectl .*(delete|apply).*prod|aws .* --profile prod)\b'; then
  echo "Blocked: production infrastructure changes require the release pipeline." >&2
  exit 2                      # exit 2 = block
fi
exit 0
```

**Why this beats a CLAUDE.md line saying "never touch prod":** it is enforced, it is auditable, it is testable
in CI, and it works no matter what an injected document tells the model.

### 7.6.5 Hooks as orchestration-layer safeguards **[D1]**

The blueprint frames PreToolUse/PostToolUse hooks as *orchestration-layer safeguards*. Concretely, hooks give an
agentic system:

- **A gate the model cannot argue with** (PreToolUse deny).
- **Automatic verification** (PostToolUse runs the formatter/tests, feeding failures back as context).
- **A termination guard** (Stop hook exits 2 to refuse to end until the acceptance criteria pass).
- **A loop breaker** (PostToolBatch exits 2 to stop the loop before the next model call).
- **An audit trail** independent of the model's narration.

**Worked example: a Stop hook as a verification gate.** Claude says "done"; the hook runs the tests; if they
fail, exit 2 refuses the stop and the failure text goes back to Claude, which keeps working.

```json
{ "hooks": { "Stop": [ { "hooks": [
    { "type": "command", "command": ".claude/hooks/require-green-tests.sh", "timeout": 300 } ] } ] } }
```

```bash
#!/usr/bin/env bash
# .claude/hooks/require-green-tests.sh
INPUT=$(cat)
# Avoid an endless loop: if we already blocked once in this stop cycle, let it stop.
if [ "$(printf '%s' "$INPUT" | jq -r '.stop_hook_active')" = "true" ]; then exit 0; fi

if ! OUT=$(npm test --silent 2>&1); then
  printf 'Tests are failing, so the task is not done. Fix them before stopping:\n%s\n' \
    "$(printf '%s' "$OUT" | tail -40)" >&2
  exit 2                                  # block the stop; stderr goes to Claude
fi
exit 0
```

The `stop_hook_active` check matters: it is `true` when Claude is already continuing because of a stop hook, and
without it a test that Claude genuinely cannot fix would trap the session in a stop → block → stop loop. (Claude
Code also has its own cap on consecutive stop-hook continuations, but do not rely on it as your design.) A
variant that allows more than one retry counts attempts in a temp file and lets the stop through after, say,
three blocks, so the session ends with a clear "tests still failing" status instead of spinning.

### 7.6.6 Hook security

Hooks execute with **your** privileges. Treat `.claude/settings.json` hooks as executable code: they run before
you trust a folder only under the workspace-trust rules, they must be reviewed like any script, they must quote
variables, and they must never `eval` model-supplied strings.

---

## 7.7 MCP integration in Claude Code

*In this section*: the Claude Code specifics of using MCP servers.

Covered in §06.6. The Claude Code-specific essentials:

- Scopes **local / project / user**, precedence local → project → user → plugin → connector.
- `.mcp.json` with `${VAR}` / `${VAR:-default}` expansion.
- Tools appear as `mcp__server__tool`; permissions use that naming.
- **Tool search is on by default** — only names and server instructions load; schemas are fetched on demand.
- Project-scope servers require approval interactively; **non-interactive contexts cannot prompt** — use
  `disabledMcpjsonServers` or `--setting-sources` in CI.
- Output limits: warn >10K tokens, cap 25K (`MAX_MCP_OUTPUT_TOKENS`).

---

## 7.8 Workflows **[explicitly tested: plan mode, slash commands, iterative refinement, CI/CD]**

*In this section*: plan mode, the standard workflow, slash commands, skills, and running Claude Code headless in CI/CD.

### 7.8.1 Plan mode

`plan` mode is read-only exploration: Claude investigates and proposes a plan without editing source. You
approve before anything changes.

**Use it when** the change is large, the codebase is unfamiliar, the blast radius is significant, or you want to
review the approach before paying for the implementation. The economic argument is real: a wrong plan wastes an
entire implementation run, and reviewing a plan is far cheaper than reviewing a diff.

**How to use it.** Start a session with `claude --permission-mode plan` (or cycle into plan mode with
Shift+Tab during a session), then ask for the change. Claude reads files and searches, then presents a plan and
asks you to approve it; only after approval does it switch to a mode that can edit. A typical exchange:

```
you:    Add rate limiting to the public API.
claude: (reads src/api/*, middleware, config, tests)
        Plan:
        1. Add a token-bucket limiter in src/middleware/rate_limit.ts (Redis-backed, per API key)
        2. Register it in src/api/router.ts before auth
        3. Config keys RATE_LIMIT_RPS / RATE_LIMIT_BURST in config/default.json
        4. Tests: limiter unit tests + one integration test for HTTP 429
        Open question: limit per API key or per IP for unauthenticated routes?
you:    Per IP for unauthenticated routes. Approve.
```

The open question is the payoff: you answered it in one line instead of discovering the wrong choice in a
400-line diff.

### 7.8.2 The canonical workflow

```
1. EXPLORE   (plan mode, or an Explore subagent)  → understand before changing
2. PLAN      → an explicit, reviewable plan
3. IMPLEMENT → small, verifiable increments
4. VERIFY    → tests / lint / typecheck (ideally a PostToolUse hook, not a request)
5. REVIEW    → git diff, then a code-review subagent or a human
6. COMMIT    → conventional message; push only when asked
```

**Iterative refinement** — the blueprint's phrase — is steps 3–4 in a tight loop with *automated verification*.
The insight worth internalising: an agent with a **verifier** (tests, types, linters, a compiler) is dramatically
more reliable than one without, because it can detect and correct its own errors. Providing a fast, reliable
verifier is the highest-leverage thing you can do for an agentic coding system.

### 7.8.3 Custom slash commands

Markdown files that expand into prompts:

```
.claude/commands/            # project, shared via git
~/.claude/commands/          # personal
```

```markdown
---
description: Review the current diff against our security checklist
allowed-tools: Read, Grep, Glob, Bash(git diff *)
---

Review the staged diff for:
1. Input validation on every new endpoint
2. Authorisation checks on every data access
3. Secrets or credentials in code or config
4. SQL built by string concatenation

Report findings as a table: file:line | severity | issue | fix.
If there are no findings, say so explicitly.
```

Invoke with `/security-review` (the file name, e.g. `.claude/commands/security-review.md`, becomes the command
name). Arguments are available inside the command body: `$ARGUMENTS` is everything typed after the command, and
`$0`, `$1` … (shorthand for `$ARGUMENTS[0]`, `$ARGUMENTS[1]`; **0-based**) are positional arguments. For example, a `.claude/commands/fix-issue.md` whose body is
`Read GitHub issue #$ARGUMENTS, reproduce it with a failing test, then fix it.` turns `/fix-issue 1234` into
that full prompt. (Custom commands and skills have been merged in current Claude Code: a file in
`.claude/commands/` and a skill both create a `/name` command.)

**Command vs skill vs subagent — a decision that is very likely to be tested:**

| Use | When |
|---|---|
| **Slash command** | A prompt *you* invoke deliberately, every time, in the main context |
| **Skill** | A capability *Claude* should load when relevant, without you asking |
| **Subagent** | Work that needs its **own context window**, its own tool restrictions, or parallelism |

### 7.8.4 Skills

A skill is a folder with `SKILL.md` ([YAML](../ai-glossary.md#yaml-yaml-aint-markup-language) frontmatter: `name`, `description`) plus optional supporting files.
The **description sits in context by default**; the **body loads only when the skill is invoked or Claude judges
it relevant**. That is the whole point: capability without permanent context cost.

Use a skill for a **multi-step procedure** ("how we cut a release", "how we write migrations") rather than
putting it in CLAUDE.md, which pays for it every session.

```
.claude/skills/db-migration/
├── SKILL.md
└── template.sql          # supporting file, read only when the skill says so
```

```markdown
---
name: db-migration
description: Write a new Postgres schema migration. Use when the user asks to add/alter tables, columns or indexes.
---

1. Copy template.sql to migrations/<UTC timestamp>_<slug>.sql.
2. Every migration must be reversible: write both `-- up` and `-- down`.
3. Never drop a column in the same release that stops writing it; add a follow-up ticket instead.
4. Run `make migrate-test` and fix failures before reporting done.
```

Only the one-line `description` (~30 tokens) is in every session; the body and `template.sql` cost tokens only
when Claude is actually writing a migration. For a skill with side effects that Claude should **not** start on
its own (a deploy), add `disable-model-invocation: true`: then only you can run it with `/name`, and its
description is not loaded into context at all.

Remember the compaction behaviour: invoked skill bodies are re-injected after compaction but **truncated to
5,000 tokens per skill / 25,000 total, keeping the start of the file** — so put the most important instructions
at the top of `SKILL.md`.

### 7.8.5 Headless mode and CI/CD **[explicitly tested]**

```bash
claude --bare -p "Review the diff on this PR for security issues" \
  --output-format json \
  --json-schema "$(cat findings.schema.json)" \
  --allowedTools "Read,Grep,Glob,Bash(git diff *)" \
  --permission-mode dontAsk
```

- **`--bare`** skips auto-discovery of hooks, skills, subagents, MCP servers, auto memory and CLAUDE.md. Without it,
  `claude -p` runs the project's hooks and connects its `.mcp.json` servers with no trust prompt. It needs
  `ANTHROPIC_API_KEY`, because it does not use a subscription login. Leave it out only when the job needs the
  project's configuration **and** you trust the checkout.
- **`--json-schema`** with `--output-format json` puts the result in the `structured_output` field. If the field is
  missing, treat the run as failed, not as "no findings".

Design rules for CI:

| Rule | Why |
|---|---|
| **Never `bypassPermissions` in CI with repo credentials** | An injected PR description would run with your token |
| **Prefer `dontAsk` + explicit `allow` rules** | Deny-by-default; nothing unexpected runs |
| **Scope tools to the job** | A review job needs no write tools |
| **Treat PR titles, descriptions, and diffs as untrusted** | They are attacker-controlled on public repos |
| **Bound cost and time** | Max turns, job timeout, budget alerts |
| **Structured output** | `--output-format json` with `--json-schema` for a result the pipeline can parse; `stream-json` for events as they happen |
| **Control MCP loading** | Non-interactive sessions cannot prompt for approval, and without `--bare` they connect project servers anyway |
| **Ephemeral, least-privilege credentials** | Short-lived tokens, no production access |

The `system/init` event in `stream-json` reports `mcp_server_errors`, so scripts can detect a server that never
loaded — use it rather than assuming your tools are present.

**Common CI applications:** PR review, test generation for uncovered code, changelog/release notes, migration
sweeps ("update this deprecated API across 200 files"), triaging failing tests, documentation generation.

---

## 7.9 Agentic patterns: subagents **[D1 + D3]**

*In this section*: subagents: what they are, how to define them, what they inherit, and when to use them.

### 7.9.1 What a subagent is

A subagent is a **separate agent with its own context window**, spawned by the main agent for a scoped task,
returning only a summary.

```
main context (yours)
   │  "investigate why checkout is slow"
   ├──▶ Explore subagent ─── reads 40 files, 60K tokens ──▶ returns 800-token summary
   │                          (those 60K tokens never enter your context)
   └──▶ continue with the summary
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| main context | Your conversation with Claude Code | [§7.1.2](./07-claude-code.md#712-the-loop-and-context-gathering) |
| Explore subagent | A separate Claude instance with its own context that does the reading | [§7.9.1](./07-claude-code.md#791-what-a-subagent-is), [§7.9.2](./07-claude-code.md#792-definition) |
| returns summary | Only the condensed result comes back — protects the main context | [§7.9.4](./07-claude-code.md#794-when-to-use-subagents), [ch. 8 §8.6.2](./08-context-engineering.md#862-the-structured-handoff-package-explicitly-named-in-d1d5) |

**The primary benefit is context isolation, not parallelism.** Verbose exploration stays out of the main
conversation, so the main agent keeps room for the actual work.

### 7.9.2 Definition

```markdown
---
name: db-reader
description: Runs read-only analytical queries against the reporting database
tools: Read, Grep, Bash
disallowedTools: Write, Edit
model: sonnet
permissionMode: default
maxTurns: 10
effort: medium
memory: project
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: "./scripts/validate-readonly-query.sh"
---

You run read-only analytical queries. Never modify data. Return results as a markdown
table plus a one-paragraph interpretation.
```

Discovery precedence: **managed settings → `--agents` CLI flag → `.claude/agents/` → `~/.claude/agents/` →
plugin `agents/`**.

Fields worth knowing: `tools` (allowlist) / `disallowedTools` (denylist), `model`
(`sonnet|opus|haiku|fable|inherit|full-id`), `permissionMode`, `maxTurns`, `skills` (preloaded),
`mcpServers`, `hooks`, `memory` (`user|project|local`), `effort`, `isolation: worktree`, `background`,
`initialPrompt`. You can also restrict which subagents it may spawn: `tools: Agent(worker, researcher), Read`.

### 7.9.3 What a subagent inherits — and what it does not

**Loads:** its own system prompt (not the full Claude Code one), the delegation task message, the CLAUDE.md
hierarchy, a git-status snapshot, preloaded skills, and a roster of sibling agents for messaging.

**Exceptions:** the built-in **Explore**, **Plan** and `web-fetch` agents skip the CLAUDE.md hierarchy, and so does
any agent with `omitClaudeMd: true` (managed policy files usually still load). If a rule must reach one of them,
repeat it in the delegation prompt.

**Does NOT load:** conversation history, output style, the main conversation's auto memory, previous skill
invocations.

**Forks** (`/subtask`) are the exception: a fork inherits the entire conversation, the same system prompt and
the same tools, and shares the prompt cache — cheaper but less isolated.

| | Fork | Non-fork subagent |
|---|---|---|
| Context | Full conversation | Fresh |
| System prompt | Same as main | From its definition |
| Tools | Same as main | From its definition |
| Cache | Shared | Separate |

### 7.9.4 When to use subagents

**Use** when: output is verbose (logs, test results, wide searches); you want enforced tool restrictions; the
work is self-contained and summarisable; or you want parallel independent investigations.

**Do not use** when: the task needs frequent back-and-forth; phases share substantial context; the change is
small and targeted; or latency is critical (spawning costs a full context setup).

Nested subagents are allowed (default depth 3, configurable via `CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH`).
`isolation: worktree` gives a subagent a temporary git worktree — genuine filesystem isolation for parallel
work on the same repo.

### 7.9.5 Verification

The pattern that raises reliability most: **a separate agent verifies the first agent's work.** A reviewer
subagent with read-only tools and a different prompt catches errors the author is blind to — the same reason
humans do code review. Pair it with a Stop hook that refuses to finish until tests pass, and you have a
closed loop.

---

## 7.10 Context management commands **[D5]**

*In this section*: the commands that manage the context window, such as `/clear` and `/compact`, and when to use each.

| Command | Effect |
|---|---|
| `/context` | Live breakdown of what is in the context window, by category |
| `/compact [focus]` | Summarise now, optionally with a focus (`/compact focus on the auth bug`) |
| `/autocompact <tokens>` | Set how full the window gets before automatic compaction |
| `/clear` | Wipe the conversation — use when switching to unrelated work |
| `/memory` | Browse/edit CLAUDE.md, CLAUDE.local.md and auto memory; toggle auto memory |
| `/doctor` | Configuration checkup, including proposed CLAUDE.md trims |
| `/permissions` | View and edit permission rules, showing which settings file each came from |
| `/mcp` | Server status, auth, enable/disable |

**Practical guidance:** `/clear` between unrelated tasks is the cheapest performance improvement available —
old conversation crowds out the files you need next and is re-billed on every message. Delegate large reads to
subagents. Compact *with a focus* before starting a long new phase rather than letting the automatic pass guess.

---

## Key takeaways

*In this section*: the chapter's main points in a few lines. Use it to check you remember the chapter, or to revise before the exam.

- **CLAUDE.md is context, not enforcement.** Hooks and permission rules are enforcement. This distinction drives
  most Domain 3 answers.
- Hierarchy: managed → user → project → local, concatenated, root→cwd, `CLAUDE.local.md` last within a
  directory. Subdirectory files load **on demand**.
- Target &lt;200 lines. Procedures → skills. Path-specific instructions → `.claude/rules/` with `paths:`.
  Must-enforce → hooks/permissions.
- **After compaction**, project-root CLAUDE.md and unscoped rules are re-injected; **path-scoped rules and
  nested CLAUDE.md are lost** until re-triggered.
- Permissions evaluate **deny → ask → allow**, first match wins, specificity irrelevant. A bare-name deny
  removes the tool from context.
- Permission rules constrain Claude; **sandboxing constrains the machine** (subprocesses bypass Read/Edit rules).
- Hooks are shell commands at lifecycle events; exit 2 blocks; PreToolUse is the policy gate; Stop is the
  verification gate.
- Subagents exist primarily for **context isolation**; forks inherit everything and share the cache.
- CI: `dontAsk` + explicit allows, scoped tools, untrusted PR content, bounded cost — never `bypassPermissions`
  with real credentials.

## Things to memorise

*In this section*: facts, names and numbers worth knowing by heart for the exam.

- The four CLAUDE.md scopes and their exact paths.
- The compaction survival table.
- `deny → ask → allow`, first match wins.
- `//abs` vs `/settings-relative` in Read/Edit patterns.
- Hook exit codes 0 / 2 / other, and which events can block.
- Subagent frontmatter fields and what a subagent does *not* inherit.
- MCP scopes and precedence.

## Common mistakes

*In this section*: the mistakes people make most often on this topic, in the exam and in real systems, with the fix for each.

- Writing a security rule in CLAUDE.md and believing it is enforced.
- Expecting a deny rule to have allowlist exceptions.
- Using `/path` when you meant filesystem-absolute (`//path`).
- Assuming path-scoped rules survive compaction.
- Putting a long procedure in CLAUDE.md instead of a skill.
- Running CI in `bypassPermissions` with repository write credentials.
- Assuming `Bash(devbox run *)` is safe (environment runners are not stripped wrappers).
- Using a subagent for a small, chatty, iterative change.

---

## Scenario questions

*In this section*: exam-style scenarios on this chapter. Try to answer each one before you read the explanation.

**Q1.** A monorepo has 8 teams. The root CLAUDE.md has grown to 900 lines. Claude ignores many instructions and
each session starts with heavy context use. Redesign.

<details><summary>Answer</summary>

Two problems: **attention dilution** (900 lines reduces adherence) and **standing context cost** paid by every
session in every team.

Redesign:
1. **Root CLAUDE.md ≤200 lines** — only what every team needs every session: build/test commands, repo layout,
   cross-cutting conventions.
2. **`.claude/rules/` with `paths:` frontmatter** per team/area (`services/payments/**`, `web/**`). These load
   only when Claude touches matching files — the mechanism designed for exactly this.
3. **Nested `CLAUDE.md`** in each package for package-specific facts; loaded on demand when Claude works there.
4. **Multi-step procedures → skills** (release process, migration authoring), which load only when relevant.
5. **Must-enforce rules → hooks/permissions** (e.g. a PreToolUse hook blocking edits to `infra/` from
   non-infra work).
6. `claudeMdExcludes` in `.claude/settings.local.json` so an engineer working in `web/` skips other teams'
   ancestor files.
7. Run `/doctor` to trim content derivable from the codebase, and `/context` to verify what actually loads.

**Critical caveat to state:** path-scoped rules and nested CLAUDE.md are **lost after compaction** until
re-triggered. Anything that must hold for a whole long session stays in the root CLAUDE.md or an unscoped rule.
</details>

**Q2.** A team requires "always run `make lint` before committing". Two proposals: (a) add it to CLAUDE.md,
(b) a PostToolUse hook on `Bash(git commit *)`. Which, and why?

<details><summary>Answer</summary>

Neither is quite right, and the reasoning is the point.

- **(a)** is context, not enforcement — Claude will usually comply and sometimes will not, and an injected
  instruction or a long session can push it out. Fine as *guidance*, insufficient as a *requirement*.
- **(b)** is the right *mechanism* but the wrong *event*: PostToolUse fires **after** the commit succeeded, so
  linting then is too late.

Correct: a **PreToolUse hook matching `Bash(git commit *)`** that runs `make lint` and **exits 2** on failure,
blocking the commit with the lint output as the reason (which Claude then sees and can fix). Complement with a
**PostToolUse hook on `Edit|Write`** that formats and lints incrementally, so problems surface early rather than
at commit time — this is the "iterative refinement with a verifier" pattern.

Keep a one-line CLAUDE.md note too, so Claude anticipates the gate rather than discovering it. And keep the
hook fast: a command hook that times out does **not** block.
</details>

**Q3.** A CI job runs `claude -p "Fix the failing tests and push"` with `--permission-mode bypassPermissions`
and a GitHub token with write access. Identify every risk and propose a safe design.

<details><summary>Answer</summary>

Risks:
1. **Indirect prompt injection** — the test output, source files, and (on public repos) the PR title/description
   are attacker-controlled. In `bypassPermissions` an injected instruction runs with no gate.
2. **Unbounded write authority** — the agent can push to any branch, including main, and edit CI configuration
   (a persistence foothold).
3. **Credential exposure** — a token in the environment can be exfiltrated via any network-capable command.
4. **No cost/time bound** — a loop can burn budget and CI minutes.
5. **No verification** — "fix the tests" can be satisfied by deleting them.
6. **Uncontrolled MCP loading** — non-interactive sessions load project-scope servers without prompting.

Safe design:
- `--permission-mode dontAsk` with an explicit `allow` list: `Read`, `Grep`, `Glob`, `Edit(src/**)`,
  `Edit(tests/**)`, `Bash(npm test *)`, `Bash(git add *)`, `Bash(git commit *)`.
- **Deny** `Bash(curl *)`, `Bash(wget *)`, `Edit(.github/**)`, `Edit(infra/**)`, `Read(**/*.pem)`, and network
  tools generally; enable the **sandbox** with an egress allowlist so subprocesses cannot bypass the rules.
- **Never push from the agent.** It commits to a branch; a separate, non-agentic step opens the PR. Human review
  is the gate.
- Ephemeral, least-privilege token; no production access; no secrets in the environment beyond what is needed.
- Bound turns, wall-clock and cost; alert on overruns.
- Require the **test suite to pass** as a pipeline step after the agent finishes — verification outside the
  agent, so deleting tests fails the build.
- Control MCP explicitly via `disabledMcpjsonServers` / `--setting-sources`.
- Use `--output-format json` with `--json-schema` for the result. If the job depends on MCP servers, use `stream-json`
  and check `mcp_server_errors` in `system/init`.
</details>

**Q4.** An engineer wants Claude to "always use our internal HTTP client instead of `fetch`" in `src/api/`, but
not elsewhere. Compare CLAUDE.md, a path-scoped rule, a skill, and a hook.

<details><summary>Answer</summary>

- **Root CLAUDE.md** — works but is wrong scope: every session in every directory pays for it, and it will
  eventually be applied where it does not belong.
- **Path-scoped rule** (`.claude/rules/api-client.md` with `paths: ["src/api/**/*.ts"]`) — **the right primary
  answer.** It loads exactly when Claude reads, writes or edits a matching file, costs nothing otherwise, and lives with the
  code. Caveat: it is **lost after compaction** until Claude next touches a matching file — acceptable here because
  working on such a file is precisely what re-triggers it.
- **Skill** — wrong shape. Skills are for multi-step procedures invoked on demand, not for a passive convention.
- **Hook** — the right answer *if this must be enforced*: a PostToolUse hook on `Edit|Write` that greps changed
  files under `src/api/` for `fetch(` and exits 2 with a fix instruction. Better still, make the linter enforce
  it (an ESLint `no-restricted-globals` rule) and let the existing PostToolUse lint hook catch it — then the
  rule holds for humans too.

Best combined answer: path-scoped rule for guidance **plus** a lint rule enforced by a PostToolUse hook. Prompt
for intent, code for guarantee.
</details>

**Q5.** A developer reports Claude is "ignoring" a rule in `.claude/rules/security.md`. Give a diagnostic
procedure.

<details><summary>Answer</summary>

1. **`/context`** — is the file listed under memory files? If not, Claude cannot see it and everything else is
   moot.
2. **Check for `paths:` frontmatter.** A path-scoped rule loads only when Claude reads, writes or edits a matching file. Verify
   the globs actually match (watch bracket characters — an unescaped `[` that is not a valid bracket expression
   matches nothing).
3. **Did the session compact?** Path-scoped rules and nested CLAUDE.md are dropped by compaction until
   re-triggered. This is the most common cause of "it worked earlier".
4. **`InstructionsLoaded` hook** — log exactly which instruction files load, when, and why. This is the purpose-
   built debugging tool.
5. **Check `--setting-sources` / workspace trust** — project rules are skipped when `project` is excluded, and
   an untrusted folder changes what applies.
6. **Look for conflicts** across user rules, project rules and CLAUDE.md files; when two rules disagree Claude
   may pick either.
7. **Assess specificity.** "Be secure" is unfollowable; "never build SQL by string concatenation — use the
   query builder in `src/db/query.ts`" is.
8. **Then accept the architecture:** if the rule *must* hold, move it to a **PreToolUse hook or a permission
   rule**. Instructions are influence; only code is enforcement.
</details>

**Q6.** A team wants a code-review step after every implementation. Compare: a slash command, a subagent, a
Stop hook, and a CI job.

<details><summary>Answer</summary>

They are complementary, and the right answer names the trade-offs:

- **Slash command** (`/review`) — a human deliberately invokes it, runs in the main context, sees the whole
  conversation. Cheap and immediate, but **it is optional**: if nobody runs it, no review happens. Good for
  interactive use.
- **Subagent** — runs in its **own context** with read-only tools and a reviewer persona. The independent
  context is the point: a fresh reviewer catches what the author is blind to, and the verbose reading stays out
  of the main window. Best *quality* of automated review, but still needs to be triggered.
- **Stop hook** — fires automatically when the turn ends and can **exit 2 to refuse to stop** until checks pass.
  This is enforcement: it makes review non-optional within the session. Best for mechanical gates (tests, lint,
  typecheck); heavier for full semantic review because it blocks the turn.
- **CI job** — runs outside the developer's session on every PR, cannot be skipped, and reviews the *actual
  diff* that will merge. The strongest guarantee, the slowest feedback.

Recommended composition: **PostToolUse hook** for fast mechanical checks during editing → **subagent review**
invoked by the main agent before finishing → **Stop hook** enforcing "tests pass before you stop" →
**CI job** as the non-bypassable gate on the PR. Fast feedback where it is cheap; hard enforcement where it
matters.
</details>

## Further reading

*In this section*: links to go deeper, grouped by source. Start with the official docs; the rest add other views and real-world experience.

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
- [Claude Code security](https://code.claude.com/docs/en/security) — permission model, prompt-injection protections and safe defaults
- [Making Claude Code safer with sandboxing](https://www.anthropic.com/research/claude-code-sandboxing) — filesystem and network isolation so an agent can run with fewer permission prompts
- [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills) — packaging instructions + scripts as skills that load only when relevant (progressive disclosure)
