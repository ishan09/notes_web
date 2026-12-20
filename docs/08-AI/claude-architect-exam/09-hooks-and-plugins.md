# Claude Code: Hooks & Plugins (Deep Dive)

> Sources: [Hooks docs](https://code.claude.com/docs/en/hooks) · [Plugins docs](https://code.claude.com/docs/en/plugins)

---

## PART 1 — HOOKS

*In this section*: hooks: what they are, when they fire, how to configure them and what they receive and return.

### What Are Hooks?

Hooks are shell commands, HTTP endpoints, [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) prompts, or [MCP](../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol) tool calls that execute **automatically at specific lifecycle points** in a Claude Code session. They let you:

- Enforce policies (block destructive commands)
- Inject context automatically (load branch/issue info at session start)
- Automate post-processing (run linter after every file edit)
- Integrate external systems (call an internal [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) before tool use)

**Mental model**: Hooks are middleware for Claude's action pipeline.

---

### The 5 Hook Handler Types

| Type | What it does | Use when |
|---|---|---|
| `command` | Runs a shell command; receives event [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) on stdin | Most cases — flexible, scriptable |
| `http` | POSTs event JSON to an HTTP endpoint | Calling internal APIs or services |
| `mcp_tool` | Calls a tool on an already-connected MCP server | MCP-native integrations |
| `prompt` | Asks Claude (a separate model call) to evaluate | Semantic validation (is this safe?) |
| `agent` | Spawns a subagent with tool access | Complex multi-step evaluation logic |

**How the five differ in practice:**

- **`command`** is the workhorse. Claude Code starts your script, writes the event JSON to its stdin, and reads its exit code and stdout. It is deterministic (same input, same result) and costs no tokens. Default timeout: 600 seconds.
- **`http`** sends the same JSON as a POST body to a URL and reads the JSON response. Use it when the policy lives in a central service your security team already runs.
- **`mcp_tool`** calls a tool on an MCP server that is already connected to the session, with `server`, `tool` and an `input` object (which can reference fields of the event, e.g. `${tool_input.file_path}`).
- **`prompt`** sends your prompt plus the event JSON (inserted where you write `$ARGUMENTS`) to a model. The model must answer with JSON such as `{"ok": false, "reason": "Writes to the prod bucket"}`. Use it for judgement calls a regex cannot make. Default timeout: 30 seconds.
- **`agent`** (marked experimental in the docs) is a `prompt` hook that can also use tools such as Read, Grep and Glob for up to 50 turns before returning `{"ok": true/false}`. Use it when the check needs to look at files, e.g. "are all tests passing before Claude stops?". Default timeout: 60 seconds.

> **Rule of thumb**: if you can write the rule as code, use `command` — it is cheaper, faster and repeatable. Reach for `prompt`/`agent` only for checks that need understanding.

---

### Lifecycle Events — When Hooks Fire

#### Session-level (once per session)
| Event | When | Can Block? |
|---|---|---|
| `SessionStart` | Session begins or resumes | No |
| `SessionEnd` | Session terminates | No |
| `Setup` | `claude --init-only`, or `claude -p` with `--init` / `--maintenance` | No |

#### Turn-level (once per user message)
| Event | When | Can Block? |
|---|---|---|
| `UserPromptSubmit` | User submits a message (30s timeout) | Yes |
| `UserPromptExpansion` | Slash command expands | Yes |
| `Stop` | Claude finishes responding | Yes |
| `StopFailure` | Turn ends due to API error | No |

#### Tool-level (per tool call)
| Event | When | Can Block? |
|---|---|---|
| `PreToolUse` | Before a tool executes | Yes — can allow/deny/ask |
| `PostToolUse` | After successful tool call | No — the tool already ran. `decision: "block"` only adds your `reason` next to the tool result so Claude reacts to it |
| `PostToolUseFailure` | After tool failure | No |
| `PostToolBatch` | After a parallel batch of tools completes | Yes |
| `PermissionRequest` | Permission dialog appears | Yes — by answering allow/deny for the user |
| `PermissionDenied` | Tool denied by auto-mode classifier | No |

> **Why "Post" hooks cannot block**: by the time `PostToolUse` fires, the file is written or the command has run. To *prevent* an action, use `PreToolUse`. A `PostToolUse` hook is for reacting: formatting the file, running a linter, or telling Claude "this file is generated, edit the source instead".

#### Other notable events
| Event | When |
|---|---|
| `Notification` | Claude Code shows a notification (e.g. waiting for permission or idle input) |
| `InstructionsLoaded` | A CLAUDE.md or rules file is loaded into context |
| `SubagentStart` / `SubagentStop` | Subagent spawned/finished (`SubagentStop` can block, like `Stop`) |
| `PreCompact` / `PostCompact` | Before/after context compaction (`PreCompact` can block) |
| `WorktreeCreate` / `WorktreeRemove` | Worktree lifecycle |
| `FileChanged` | Watched file changes on disk |
| `CwdChanged` | Working directory changes |
| `ConfigChange` | Config file changes mid-session |
| `TaskCreated` / `TaskCompleted` | Task lifecycle |
| `Elicitation` / `ElicitationResult` | MCP server requests user input |

The docs list more events than this (for example `PreModelSwitch`, `Interrupt`, `TeammateIdle`); the tables above cover the ones most likely to come up. Check the hooks reference for the full, current list.

#### Where the main events fire in one turn

```mermaid
flowchart TD
    A["SessionStart"] --> B["User types a prompt"]
    B --> C["UserPromptSubmit"]
    C --> D["Claude decides to call a tool"]
    D --> E["PreToolUse"]
    E -->|deny| D
    E -->|allow| F["Tool runs"]
    F --> G["PostToolUse"]
    G --> H{"More tool calls?"}
    H -->|yes| D
    H -->|no| I["Stop"]
    I -->|block| D
    I -->|allow| J["Wait for next prompt"]
    J --> B
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| SessionStart | Hook event when a session begins |
| UserPromptSubmit | Fires when the user sends a prompt, before Claude sees it |
| PreToolUse | Fires before a tool runs; can allow or deny it |
| PostToolUse | Fires after a tool runs |
| Stop | Fires when Claude wants to finish; a hook can block it to make Claude keep working |
| deny / block arrows | The hook's decision sends Claude back to choose again |

Read it as: `PreToolUse` is the **gate** (it can stop a call before it happens), `PostToolUse` is the **reaction** (it runs after), and `Stop` is the **exit check** (blocking it makes Claude keep working, e.g. "tests are still failing").

---

### How to Configure Hooks

Hooks go in `settings.json` (or `settings.local.json` for local-only). Three levels of nesting:

```
Hook event → Matcher group → Handler
```

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "command",
            "command": "${CLAUDE_PROJECT_DIR}/.claude/hooks/validate.sh",
            "timeout": 30
          }
        ]
      }
    ]
  }
}
```

#### Where hooks can live (priority order, highest first)

| Location | Scope | Shared? |
|---|---|---|
| Managed policy settings | Org-wide | Yes (admin) |
| `.claude/settings.json` | Project | Yes (commit to repo) |
| `.claude/settings.local.json` | Project | No (gitignored) |
| `~/.claude/settings.json` | All projects on machine | No |
| Plugin `hooks/hooks.json` | When plugin is enabled | Yes |
| Skill/agent [YAML](../ai-glossary.md#yaml-yaml-aint-markup-language) frontmatter | Skill/agent lifetime | Yes |

> **Important nuance**: hooks are **merged, not overridden**. If your user settings and the project settings both define a `PreToolUse` hook for `Bash`, *both* run. The order in this table matters for *control*, not for which hook wins: managed policy can set `allowManagedHooksOnly` to switch off user, project, local and plugin hooks, and `disableAllHooks: true` turns hooks off (it cannot turn off managed hooks unless it is itself set at the managed level).

---

### Matcher Patterns

Matchers filter which tool calls (or events) trigger the hook:

| Matcher value | Evaluated as | Example |
|---|---|---|
| `"*"`, `""`, or omitted | Match all | Always fires |
| Only letters, digits, `_`, `-`, spaces, `,` and `\|` | Exact name, or a list separated by `\|` or `,` | `"Bash"` or `"Edit\|Write"` |
| Anything else | Unanchored JavaScript regex | `"^Notebook"` or `"mcp__memory__.*"` |

For MCP tools, match on `mcp__<server>__<tool>`:
```json
{ "matcher": "mcp__memory__.*" }
```

**Gotcha — regexes are unanchored.** `"Edit.*"` contains a `.` so it is treated as a regex, and it also matches `NotebookEdit`. Write `"^Edit$"` when you mean exactly one tool. Tools from an MCP server bundled in a plugin are named `mcp__plugin_<plugin>_<server>__<tool>`, so a matcher on the bare server name never fires.

For non-tool events the matcher filters something else: `SessionStart` matches how the session began (`startup`, `resume`, `clear`, `compact`), `PreCompact` matches `manual` or `auto`, and `SubagentStop` matches the agent type. Events such as `UserPromptSubmit` and `Stop` ignore the matcher.

---

### Input — What Hooks Receive

All hooks receive JSON (via stdin for `command`, via POST body for `http`):

```json
{
  "session_id": "abc123",
  "transcript_path": "/path/to/transcript.jsonl",
  "cwd": "/current/working/dir",
  "permission_mode": "default",
  "hook_event_name": "PreToolUse",
  "tool_name": "Bash",
  "tool_input": {
    "command": "rm -rf /tmp/old"
  }
}
```

Every event carries the common fields (`session_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`); the rest depends on the event. Tool events add `tool_name` and `tool_input` (and `PostToolUse` adds the tool's response), `UserPromptSubmit` adds `prompt`, and `Stop` adds `stop_hook_active`, which is `true` when Claude is already continuing because a stop hook blocked earlier — check it so your hook does not keep Claude looping forever.

---

### Output — How Hooks Respond

#### Exit codes (for `command` hooks)

| Exit code | Meaning | Behavior |
|---|---|---|
| `0` | Success | Parse JSON stdout for decisions |
| `2` | Blocking error | Show stderr as error, **block the action** (only on events that can block; on `PostToolUse`, `SessionStart` and similar, stderr is just shown) |
| Other | Non-blocking error | Show stderr in transcript, continue (unless the hook sets `onFailure: "block"`) |

Two ways to say "no": **exit 2 + a message on stderr** (simplest; the stderr text becomes the reason Claude sees), or **exit 0 + JSON on stdout** (richer: allow/deny/ask, extra context, a system message). Claude Code only parses the JSON when the exit code is 0, so do not mix the two in one response.

#### JSON stdout structure

```json
{
  "continue": true,
  "suppressOutput": false,
  "systemMessage": "Warning: this file is auto-generated",
  "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "Blocked for security"
  }
}
```

#### Decision fields by event

| Event | Field | Values |
|---|---|---|
| `PreToolUse` | `hookSpecificOutput.permissionDecision` | `"allow"` / `"deny"` / `"ask"` / `"defer"` |
| `PermissionRequest` | `hookSpecificOutput.decision.behavior` | `"allow"` / `"deny"` |
| `PostToolUse`, `Stop`, `UserPromptSubmit`, etc. | `decision` (+ `reason`) | `"block"` (omit = allow) |
| `PermissionDenied` | `hookSpecificOutput.retry` | `true` (tells model it may retry) |

What each `permissionDecision` does: `allow` skips the permission prompt, `deny` cancels the tool call (the reason is shown to Claude), `ask` shows the normal confirmation prompt to the user, and `defer` (only in non-interactive `claude -p` runs) ends the turn so the call can be resumed later with `claude -p --resume <session-id>`. `PreToolUse` can also return `updatedInput` to rewrite the tool's arguments before they run (it replaces the whole input object). `decision: "block"` means different things per event: on `Stop` it makes Claude keep working, on `UserPromptSubmit` it rejects the prompt, and on `PostToolUse` it only feeds the `reason` back to Claude.

#### Injecting context (most useful pattern)

```json
{
  "hookSpecificOutput": {
    "hookEventName": "PostToolUse",
    "additionalContext": "This file is generated — edit src/schema.ts instead."
  }
}
```

---

### Practical Examples

#### 1. Block destructive `rm -rf` commands

`settings.json`:
```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [{ "type": "command", "command": "${CLAUDE_PROJECT_DIR}/.claude/hooks/block-rm.sh" }]
      }
    ]
  }
}
```

`block-rm.sh`:
```bash
#!/bin/bash
COMMAND=$(jq -r '.tool_input.command' < /dev/stdin)

if echo "$COMMAND" | grep -qE 'rm\s+-rf'; then
  jq -n '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: "rm -rf is blocked. Use safer deletion."
    }
  }'
else
  exit 0
fi
```

You can test a hook without starting Claude Code by piping a fake event into it:

```bash
chmod +x .claude/hooks/block-rm.sh
echo '{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"rm -rf build/"}}' \
  | .claude/hooks/block-rm.sh
# {"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"deny",...}}
```

The regex is deliberately simple for teaching; a real policy would also catch `rm -fr`, `rm -r -f` and so on — another reason teams pair a hook with sandboxing or permission rules rather than rely on one pattern.

#### 2. Auto-inject context at session start (branch + open issues)

```bash
#!/bin/bash
BRANCH=$(git rev-parse --abbrev-ref HEAD 2>/dev/null || echo "unknown")
ISSUES=$(gh issue list -S "assignee:@me" --json title --jq ".[].title" 2>/dev/null || echo "none")

jq -n \
  --arg branch "$BRANCH" \
  --arg issues "$ISSUES" \
  '{
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: "Branch: \($branch)\nYour open issues:\n\($issues)"
    }
  }'
```

Register it under `SessionStart` (matcher `"startup"` if you only want it on fresh sessions, not on resume). Whatever the hook prints as `additionalContext` is added to Claude's context before your first prompt.

#### 3. Auto-lint after every file edit

A `command` hook does **not** get `${tool_input.file_path}` substituted into its command line — the tool input arrives as JSON on stdin (that `${...}` syntax exists only in the `input` field of `mcp_tool` hooks). So the hook script reads the path itself:

```json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [
          {
            "type": "command",
            "command": "\"${CLAUDE_PROJECT_DIR}\"/.claude/hooks/format.sh"
          }
        ]
      }
    ]
  }
}
```

`.claude/hooks/format.sh`:
```bash
#!/bin/bash
FILE=$(jq -r '.tool_input.file_path // empty')   # read the edited path from stdin
case "$FILE" in
  *.ts|*.tsx|*.js|*.json|*.md) npx prettier --write "$FILE" >/dev/null 2>&1 ;;
esac
exit 0   # PostToolUse can't undo the edit anyway; never fail the turn over formatting
```

#### 4. HTTP hook — validate via internal API

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Bash",
        "hooks": [
          {
            "type": "http",
            "url": "http://internal-api/validate-command",
            "headers": { "Authorization": "Bearer $AUTH_TOKEN" },
            "allowedEnvVars": ["AUTH_TOKEN"]
          }
        ]
      }
    ]
  }
}
```

#### 5. Prompt hook — semantic safety check

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "mcp__.*__write.*",
        "hooks": [
          {
            "type": "prompt",
            "prompt": "Is this MCP write operation safe and appropriate? Answer ok=false if it deletes or overwrites data.\n\n$ARGUMENTS"
          }
        ]
      }
    ]
  }
}
```

`$ARGUMENTS` is replaced by the event JSON. The evaluating model replies with `{"ok": true}` or `{"ok": false, "reason": "..."}`; `ok: false` blocks the call and the reason is shown to Claude. You can add a `"model"` field (for example a small, fast model such as `claude-haiku-5-5`); if you leave it out, Claude Code uses the model it normally uses for background tasks. Every check is a model call, so keep the matcher narrow.

#### 6. Agent hook — don't let Claude stop while tests fail

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "agent",
            "prompt": "Run the unit tests. If any fail, answer ok=false with the failing test names as the reason. $ARGUMENTS",
            "timeout": 120
          }
        ]
      }
    ]
  }
}
```

When the subagent answers `ok: false`, the `Stop` is blocked and Claude gets the reason ("3 tests failing in `test_billing.py`") as its next instruction. Agent hooks run in `dontAsk` mode, so a command like `npm test` needs an allow rule (e.g. `Bash(npm test *)`) or it is denied. Claude Code also caps repeated blocks (by default, after stop hooks have kept the turn going eight times in a row, it overrides the next block and ends the turn), so a hook that can never pass does not trap the session.

---

### Advanced Hook Features

#### Async hooks (fire and forget)
```json
{ "type": "command", "command": "/path/to/slow-task.sh", "async": true }
```
Normally Claude waits for a hook to finish. With `async: true` the hook runs in the background and Claude carries on — good for slow side jobs such as uploading a transcript or sending a metric. The trade-off: an async hook cannot block or steer anything (`decision`, `permissionDecision` and `continue` are ignored), because the action has already moved on. Only `command` hooks support it.

#### Async with rewake (background task can re-engage Claude)
```json
{ "type": "command", "command": "/path/to/task.sh", "asyncRewake": true }
```
Exit code 2 from the background script re-wakes Claude with stderr as a system reminder.

#### Persist env vars across commands
`SessionStart`, `Setup`, `CwdChanged`, `FileChanged` hooks can write to `$CLAUDE_ENV_FILE`:
```bash
echo 'export NODE_ENV=production' >> "$CLAUDE_ENV_FILE"
```
Variables then persist into all subsequent Bash tool calls in the session.

#### Path placeholders
- `${CLAUDE_PROJECT_DIR}` — project root
- `${CLAUDE_PLUGIN_ROOT}` — plugin install directory
- `${CLAUDE_PLUGIN_DATA}` — plugin persistent data directory

#### View all active hooks
Type `/hooks` in Claude Code — shows a read-only browser of all hooks, matchers, and their source (User / Project / Local / Plugin / Session / Built-in).

#### Disable all hooks
```json
{ "disableAllHooks": true }
```

---

### Hooks in Skills/Agents (Scoped Hooks)

Define hooks in YAML frontmatter — they only live while that skill/agent is active:

```yaml
---
name: secure-operations
hooks:
  PreToolUse:
    - matcher: "Bash"
      hooks:
        - type: command
          command: "./scripts/security-check.sh"
---
```

Use `once: true` (skill frontmatter only) to run the hook only once per session then remove it.

Note that agents shipped **inside a plugin** ignore `hooks` (and `mcpServers`, `permissionMode`) in their frontmatter; put such hooks in the plugin's `hooks/hooks.json` instead. Scoped hooks work for your own skills and for subagents in `.claude/agents/`.

---

### Security Considerations

| Risk | Mitigation |
|---|---|
| Hook injection via PR | Hooks in version control are subject to code review |
| Leaking env vars to HTTP hooks | Must explicitly opt in with `allowedEnvVars` |
| Org policy bypass | Admins can set `allowManagedHooksOnly` to block project/user hooks |
| Interactive stalls | Hooks run without `/dev/tty` — use `terminalSequence` for notifications |

---

## PART 2 — PLUGINS

*In this section*: plugins: what they bundle, their structure and how to build one.

### What Are Plugins?

Plugins **bundle skills, agents, hooks, MCP configs, [LSP](../ai-glossary.md#lsp-language-server-protocol) (Language Server Protocol) servers, and settings** into a single shareable unit. They let teams distribute consistent Claude Code setups without manual copying.

**Standalone vs Plugin:**

| | Standalone (`.claude/`) | Plugin |
|---|---|---|
| Skill name | `/hello` | `/my-plugin:hello` (namespaced) |
| Sharing | Manual copy | `/plugin install` |
| Best for | Single project, personal | Teams, orgs, community |
| Versioned | No | Yes |

**Rule of thumb**: Start with standalone in `.claude/` for iteration. Convert to plugin when you're ready to share.

---

### Plugin Directory Structure

```
my-plugin/
├── .claude-plugin/
│   └── plugin.json          ← manifest (only file inside .claude-plugin/)
├── skills/
│   └── code-review/
│       └── SKILL.md
├── agents/
│   └── security-reviewer.md
├── hooks/
│   └── hooks.json
├── .mcp.json                ← MCP server configs
├── .lsp.json                ← LSP server configs
├── monitors/
│   └── monitors.json
├── bin/                     ← executables added to Bash PATH
├── settings.json            ← default settings when plugin enabled
└── README.md
```

> **Common mistake**: Do NOT put `skills/`, `agents/`, `hooks/` inside `.claude-plugin/`. Only `plugin.json` goes there.

---

### The Plugin Manifest (`plugin.json`)

```json
{
  "name": "my-plugin",
  "description": "Description shown in the plugin manager",
  "version": "1.0.0",
  "author": {
    "name": "Your Name"
  },
  "homepage": "https://github.com/you/my-plugin",
  "repository": "https://github.com/you/my-plugin",
  "license": "MIT"
}
```

| Field | Required | Purpose |
|---|---|---|
| `name` | Yes (the only required field) | Unique ID and namespace prefix; use kebab-case |
| `description` | No (recommended) | Shown in plugin manager |
| `version` | No | If set, users stay on that version until you bump it; if omitted in a git-hosted marketplace, the commit SHA is used, so every commit is a new version |
| `author` | No | Attribution (`name` required inside it) |

The manifest file itself is optional: without it Claude Code loads whatever it finds in the standard folders and names the plugin after the marketplace entry or the directory. Write one when you want metadata, components in non-default places, or `userConfig` (values such as an API URL or token that Claude Code asks the user for when the plugin is enabled). Run `claude plugin validate ./my-plugin` to check a manifest before sharing it.

---

### How to Create a Plugin (Step by Step)

**1. Scaffold the directory:**
```bash
mkdir -p my-plugin/.claude-plugin
```

**2. Create the manifest:**
```json
// my-plugin/.claude-plugin/plugin.json
{
  "name": "my-plugin",
  "description": "What this plugin does",
  "version": "1.0.0"
}
```

**3. Add a skill:**
```bash
mkdir -p my-plugin/skills/my-skill
```
```markdown
<!-- my-plugin/skills/my-skill/SKILL.md -->
---
description: What this skill does and when Claude should use it
---

Instructions for Claude to follow when this skill is invoked.
Use $ARGUMENTS to capture anything the user typed after the skill name.
```

**4. Add hooks (optional):**
```json
// my-plugin/hooks/hooks.json
{
  "hooks": {
    "PostToolUse": [
      {
        "matcher": "Edit|Write",
        "hooks": [{ "type": "command", "command": "\"${CLAUDE_PLUGIN_ROOT}/scripts/lint-fix.sh\"" }]
      }
    ]
  }
}
```

`scripts/lint-fix.sh` reads the edited path from stdin (`jq -r '.tool_input.file_path'`), exactly like the standalone formatter in example 3. Wrap `${CLAUDE_PLUGIN_ROOT}` in double quotes so an install path with spaces stays one argument; you don't know where users will install the plugin, so never hard-code a path.

**5. Add MCP servers (optional):**
```json
// my-plugin/.mcp.json
{
  "mcpServers": {
    "my-server": {
      "command": "node",
      "args": ["${CLAUDE_PLUGIN_ROOT}/bin/server.js"]
    }
  }
}
```

**6. Add default settings (optional):**
```json
// my-plugin/settings.json
{
  "agent": "security-reviewer"
}
```
This activates `agents/security-reviewer.md` as the main thread when the plugin is enabled.

**7. Test locally:**
```bash
claude --plugin-dir ./my-plugin
# Then inside Claude Code:
/my-plugin:my-skill
/reload-plugins   # pick up changes without restarting
```

---

### Background Monitors

Monitors watch logs, files, or external state and feed events to Claude in real time:

```json
// monitors/monitors.json
[
  {
    "name": "error-log",
    "command": "tail -F ./logs/error.log",
    "description": "Application error log"
  }
]
```

Each stdout line from `command` is delivered to Claude as a notification. Claude Code starts monitors automatically when the plugin is active (or, with `"when": "on-skill-invoke:<skill>"`, the first time that skill runs). Monitors run only in interactive sessions — not with `claude -p` — and run with your full user permissions outside the sandbox.

**Example**: with the `error-log` monitor above, a new line `ERROR PaymentService: timeout calling ledger` appears in Claude's context as soon as it is written, so while you are fixing something else Claude can say "the ledger timeouts started right after your last change" without being asked to look.

---

### Converting Standalone Config to Plugin

If you already have hooks/skills in `.claude/`:

```bash
# 1. Create plugin structure
mkdir -p my-plugin/.claude-plugin
echo '{"name":"my-plugin","description":"Migrated","version":"1.0.0"}' > my-plugin/.claude-plugin/plugin.json

# 2. Copy commands/skills/agents
cp -r .claude/commands my-plugin/
cp -r .claude/skills my-plugin/     # if any
cp -r .claude/agents my-plugin/     # if any

# 3. Migrate hooks — copy the "hooks" object from settings.json into:
# my-plugin/hooks/hooks.json

# 4. Test
claude --plugin-dir ./my-plugin

# 5. Remove originals to avoid duplicates
```

After migration, skill names change from `/hello` → `/my-plugin:hello`.

---

### Distributing Plugins

| Method | How |
|---|---|
| Folder or `.zip`, no marketplace | `claude --plugin-dir ./my-plugin` (a folder or a `.zip`), or `claude --plugin-url https://.../plugin.zip` — loads for that session only, no updates |
| Your own marketplace (git repo) | Add `.claude-plugin/marketplace.json` listing the plugin; teammates run `claude plugin marketplace add your-org/your-repo` once, then `claude plugin install my-plugin@your-marketplace` (or `/plugin` inside a session) |
| Org-wide rollout | Admins allowlist marketplaces and force-enable plugins through managed settings |
| Anthropic's directory | Submit from the developer portal at `claude.ai/directory/manage` (paid claude.ai plan required); listed plugins also reach claude.ai and Cowork users |

A **marketplace** is just a catalog file (`marketplace.json`) in a repo that says "these plugins exist and here is where to fetch each one". Users install by `name@marketplace`, and `claude plugin update` pulls a new copy when the `version` changes.

---

## Decision Framework: Hooks vs Skills vs Plugins

*In this section*: how to choose between the options in this domain.

| Need | Use |
|---|---|
| Run something automatically at a lifecycle point | **Hook** |
| Give Claude reusable expertise/workflow | **Skill** |
| Bundle multiple things for distribution | **Plugin** |
| Call external systems/tools | **MCP server** (often inside a plugin) |
| Block or allow specific tool calls | **PreToolUse hook** |
| Add context from external state | **SessionStart hook** |
| Auto-format after edits | **PostToolUse hook** |
| Share a working setup with the team | **Plugin** |
| Quick personal experiment | **Standalone `.claude/`** |

---

## Common Mistakes

*In this section*: the mistakes people make most often with these features.

| Mistake | Reality |
|---|---|
| Putting expertise/docs in hooks | Hooks are for automation, not knowledge — use Skills for that |
| Putting `skills/` inside `.claude-plugin/` | Only `plugin.json` goes in `.claude-plugin/` |
| Using hooks for things that need interactive input | Hooks run without `/dev/tty` — they can't prompt the user |
| Not setting `allowedEnvVars` in HTTP hooks | Env vars are blocked by default for security |
| Loading everything in CLAUDE.md | Move reusable expertise to Skills; automation to Hooks |
| Building MCP connections before basics | Get CLAUDE.md + hooks right first, then add MCP |

---

## Quick Reference

*In this section*: the key facts on one screen.

```
HOOKS:
  Config:  settings.json → hooks → { EventName: [{ matcher, hooks: [handler] }] }
  Handler types: command | http | mcp_tool | prompt | agent
  Exit codes:    0 = success (JSON parsed), 2 = block action (blockable events only), other = non-blocking
  Can't block:   PostToolUse (tool already ran) — use PreToolUse to prevent
  Tool input:    read from stdin JSON (jq), not ${tool_input.*} in command
  Block a tool:  hookSpecificOutput.permissionDecision = "deny"
  Inject context: hookSpecificOutput.additionalContext = "..."
  Env persist:   write to $CLAUDE_ENV_FILE in SessionStart hook
  View all:      /hooks inside Claude Code

PLUGINS:
  Structure:  my-plugin/.claude-plugin/plugin.json + skills/ + hooks/ + agents/ + .mcp.json
  Test local: claude --plugin-dir ./my-plugin
  Reload:     /reload-plugins inside session
  Skill name: /plugin-name:skill-name (always namespaced)
  Distribute: folder/.zip (--plugin-dir), marketplace repo (name@marketplace), Anthropic directory
  Manifest:   optional; only "name" is required
```

---

## Related Topics

*In this section*: what to read before and after this page.

- **Previous**: `08-cheat-sheet.md`
- **Related**: `02-claude-code-workflows.md` (seven-layer harness overview)
- **Related**: `04-tool-design-and-mcp.md` (MCP servers used inside plugins)
- **Related**: `01-agentic-architecture.md` (subagents as hook handlers)

## Further reading

*In this section*: links to go deeper, starting with the official docs.

- [Claude Code hooks](https://docs.claude.com/en/docs/claude-code/hooks) (official docs)
- [Claude Code plugins](https://docs.claude.com/en/docs/claude-code/plugins) (official docs)
- [Claude Code subagents](https://docs.claude.com/en/docs/claude-code/sub-agents) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Claude Code settings and precedence](https://code.claude.com/docs/en/settings) — user / project / local / managed settings and which wins
- [Extend Claude Code with skills](https://code.claude.com/docs/en/skills) — custom slash commands and skills
- [Claude Code security](https://code.claude.com/docs/en/security) — permission model, prompt-injection protections and safe defaults
- [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills) — packaging instructions + scripts as skills that load only when relevant (progressive disclosure)
- [Making Claude Code safer with sandboxing](https://www.anthropic.com/research/claude-code-sandboxing) — filesystem and network isolation so an agent can run with fewer permission prompts
