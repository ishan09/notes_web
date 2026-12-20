# Last-Day Cheat Sheet — Claude Certified Architect

> **Read this the morning of your exam.** One pass, top to bottom. This is a compressed recall activator, not a learning document.

---

## Exam Fast Facts

*In this section*: the exam format in one line.

```
120 minutes | 60 MCQ | 4 of 6 scenarios randomly selected
5 domains | Scenario-based (not theoretical)
~2 min/question → skip and return if stuck
```

---

## Domain Weights (memorize this)

*In this section*: the five domain weights.

```
27% — Agentic Architecture & Orchestration  ← most important
20% — Claude Code Configuration & Workflows
20% — Prompt Engineering & Structured Output
18% — Tool Design & MCP Integration
15% — Context Management & Reliability
```

---

## Domain 1: Agentic Architecture (27%)

*In this section*: this domain's key facts.

### The Agent Loop
```
Plan → Act → Observe → Evaluate → Repeat | Exit | Escalate
```

### Orchestration Patterns
```
Sequential    → steps depend on each other
Fan-out       → independent tasks, run parallel
Hierarchical  → different subtasks need different tools/expertise
Router        → classify then route to specialist
```

### Critical Rules
```
ALWAYS set max_iterations (10-20 typical)
ALWAYS escalate when max_iterations hit
ALWAYS return partial results + resumption context on escalation
NEVER let agent run indefinitely
```

### Single vs Multi-Agent
```
Single agent when: cost matters, sequential, debugging critical
Multi-agent when: parallelism, specialization, scale
```

### Stateless vs Stateful
```
Stateless: batch, single-turn, scale
Stateful: conversations, multi-day, long workflows
```

### Escalation Triggers
```
- Max iterations reached
- Confidence < threshold
- Sensitive/irreversible action
- Tool failure ≥ 3 consecutive times
- Context > 90% full
```

### Key Metrics
```
Task completion rate  → target >85%
Escalation rate       → target <10%
Tool success rate     → target >95%
```

---

## Domain 2: Claude Code (20%)

*In this section*: this domain's key facts.

### CLAUDE.md Hierarchy
```
~/.claude/CLAUDE.md          → global (all projects)
/project/CLAUDE.md           → project (team-wide, version controlled)
/project/dir/CLAUDE.md       → directory (loads when Claude works there)
/project/CLAUDE.local.md     → personal, gitignored
All are loaded together; more specific usually wins — remove conflicts
Must-always rules → PreToolUse hook / permission deny (CLAUDE.md is guidance)
```

### Key Commands
```
claude -p "task"              → headless (non-interactive, for CI/CD)
claude -p "task" --output-format json  → structured output
claude -p ... --allowedTools "Read,Bash(npm test *)" → pre-approve tools in CI
claude --permission-mode plan          → plan mode (or Shift+Tab)
claude -w feature-x                    → new git worktree .claude/worktrees/feature-x
git worktree add -b x /tmp/agent-x     → isolate parallel agents (plain git)
```

### Where Things Live
```
.claude/settings.json        → permissions, hooks, env (enforced by Claude Code)
.claude/settings.local.json  → personal overrides, gitignored
Precedence: managed > CLI flags > local > project > user; deny beats allow
.claude/skills/<n>/SKILL.md  → skill = on-demand instructions, /n
.claude/commands/<n>.md      → older slash-command format, still works
.claude/agents/<n>.md        → subagent: own context window, limited tools
.mcp.json                    → project MCP servers
Plugin = bundle of the above, installed as name@marketplace
```

### When to Use What
```
CI/CD automation           → headless mode (-p)
Human review checkpoint    → plan mode
Multiple agents same repo  → worktrees
High-volume overnight work → Batch API (50% cheaper)
Team config consistency    → project CLAUDE.md in version control
```

### Key Metrics
```
PR success rate > 90%
Human intervention < 15%
Pipeline time < 5 min/PR
```

---

## Domain 3: Prompt Engineering (20%)

*In this section*: this domain's key facts.

### Structured Output Reliability (ranked)
```
1. Structured outputs (output_config.format) or
   strict tool use (strict: true)  ← schema guaranteed by the API
2. Tool use with JSON schema, not strict ← very reliable, not guaranteed
3. XML-wrapped schema in prompt
4. Few-shot JSON examples
5. "Output JSON:" in text     ← least reliable
Schema-valid ≠ correct values → still validate business rules
```

### XML Tags
```
Purpose: Separate instructions from data → prevents injection
Use: <task>, <document>, <output_format>, <rules>, <confidential>
```

### Few-shot
```
Use for: ambiguous edge cases, complex output patterns
Don't use for: simple tasks (wastes tokens)
Structure: examples → edge cases → now process input
```

### Extended Thinking
```
Use: complex reasoning, trade-off analysis, math
Don't use: simple queries, high-volume, latency-sensitive (<2s)
Current models: thinking={"type":"adaptive"} + output_config.effort
  (low|medium|high|xhigh|max) — budget_tokens is the older API
```

### Multi-Pass Review
```
Use: high accuracy, latency OK, safety-critical
Skip: real-time, high-volume, cost-constrained
```

### Batch API
```
When: >100 requests, non-real-time needed
Benefit: 50% cheaper, Anthropic handles parallelism
Trade-off: up to 24h processing window (most finish < 1h)
Match results by custom_id — order is not guaranteed
```

### Token Efficiency
```
Cache stable system prompts (cache reads ≈ 10% of input price)
Summarize old conversation turns
Specify output length
No filler words in prompts
```

### System Prompt Layers
```
System prompt  → persona, rules, format (hidden from user)
User message   → actual request
Tool definition → schema (hidden from user)
```

---

## Domain 4: Tool Design & MCP (18%)

*In this section*: this domain's key facts.

### Tool Description Must Include
```
1. What it does (1 sentence)
2. When to use vs similar tools
3. When NOT to use
4. Side effects (mutations, irreversibility)
5. Response shape
6. Constraints (rate limits, formats)
```

### Structured Error Response
```json
{
  "success": false,
  "error_type": "validation_error",
  "error_message": "specific, actionable message",
  "suggestion": "try X instead",
  "retry_safe": true
}
```

### MCP Primitives
```
Tools     → functions Claude calls          (model-controlled)
Resources → read-only data (files, DB records) (app-controlled)
Prompts   → reusable prompt templates       (user-controlled)
```

### MCP Transport
```
stdio           → local/CLI tools (simple, one client)
Streamable HTTP → remote/cloud (multi-client, OAuth)
(HTTP+SSE = older remote transport, deprecated in the 2025 spec)
```

### MCP Patterns
```
Adapter      → wrap existing API
Sidecar      → per-service MCP server
Facade       → aggregate multiple services
Orchestrator → MCP handles workflow logic
```

### MCP vs Direct Tools
```
Use MCP:    multiple apps, standardization, discoverability, platform
Use direct: single app, prototype, one tool, simple
```

### MCP Security
```
Authenticate: verify request origin
Scope: least privilege — expose minimum needed
Audit: log every tool call (actor, timestamp, args)
Separate: read-only MCP vs write MCP
```

### Key Metrics
```
Tool call success rate  > 95%
Self-correction rate    > 80%
Avg tool calls/task     → minimize
```

---

## Domain 5: Context Management (15%)

*In this section*: this domain's key facts.

### Context Bloat Sources
```
1. Conversation history accumulation
2. Verbose tool responses
3. Redundant system prompt content
4. Full documents instead of chunks
```

### Compression Trigger
```
Compress at 80% of context limit
Keep: first message + last 5-10 turns + summary of middle
```

### Prompt Caching
```
Cache: large stable system prompts, reference docs, few-shot examples
Don't cache: per-request dynamic content
Cost: reads ~10% of input price; writes ~1.25× (5-min TTL) or 2× (1-hour TTL)
Duration: 5 min default, refreshed on every hit; optional 1-hour TTL
Prefix match: any change before the breakpoint = miss
```

### RAG Decision
```
Use RAG:     large KB (>10K tokens), dynamic, citations needed
Skip RAG:    small/stable KB, latency critical, creative tasks
```

### RAG Best Practices
```
Hybrid search = BM25 (keyword) + semantic (embedding), fused with RRF
Contextual retrieval: LLM writes a 1–2 sentence context per chunk before
  embedding + BM25 → 49% fewer failed retrievals (67% with reranking)
Chunks must be self-contained
```

### Retry Pattern
```
Max 3 retries
Exponential backoff: 1s → 2s → 4s + jitter
Retryable: 5xx (incl. 529 overloaded), 429 rate limits (honour retry-after)
Not retryable: 4xx validation errors (400, 401, 403, 404)
Anthropic SDKs already retry twice with backoff by default (max_retries)
```

### Graceful Degradation
```
Primary → Fallback 1 → Fallback 2 → Escalate
Never silently fail
```

### Key Metrics
```
Context utilization  < 80%
RAG precision        > 85%
Cache hit rate       > 60%
Escalation rate      < 5%
```

---

## The 6 Scenarios (remember all)

*In this section*: the six scenarios and what each tests.

```
1. Customer Support Agent     → escalation, CRM tools, state management
2. Code Generation Pipeline   → worktrees, test feedback, PR automation
3. Multi-Agent Research       → fan-out parallel, grounding, aggregation
4. Developer Productivity     → CLAUDE.md, slash commands, headless CI
5. CI/CD Automation           → headless, blocking vs advisory, batch for advisory
6. Data Extraction            → tool use schema, batch API, high accuracy
```

---

## Most Common Exam Traps

*In this section*: answers that look right but are not.

```
TRAP: "Use a bigger model" → Almost never the answer. Fix the architecture.

TRAP: "Reduce feature scope" → Avoids the problem, doesn't solve it.

TRAP: "Sequential is simpler" → Only if tasks depend on each other.

TRAP: "Cache everything" → Only cache stable content.

TRAP: "Make all checks blocking" → Block critical, advise non-critical.

TRAP: "Add more retries" → Fix root cause. Retries mask, not fix.

TRAP: "Fine-tune for facts" → RAG is better for factual/dynamic knowledge.

TRAP: "Stateless agents scale better" → True, but wrong for multi-turn.

TRAP: "MCP is always better" → MCP is overkill for single-app, single-tool.

TRAP: "More tokens = better output" → Token efficiency is a core principle.
```

---

## Answer Elimination Framework

*In this section*: the order in which to eliminate options.

When you see 4 options, eliminate in this order:

1. **Eliminate** answers that add complexity without solving root cause
2. **Eliminate** answers that sacrifice quality for convenience
3. **Eliminate** answers that would fail at scale
4. **Choose** between remaining: which one is the architectural solution?

The correct answer usually:
- Addresses the root cause, not symptoms
- Has an explicit trade-off (not "free lunch")
- Would survive a senior engineer's code review
- Matches the constraint stated in the question

---

## The Architect's Golden Rules

*In this section*: rules that decide most questions.

```
1. Every design decision has a trade-off. Know it.
2. Reliability > features. Design for failure.
3. Measure what matters. Add metrics before you need them.
4. Escalation is not failure. It's good design.
5. Tool description quality = agent behavior quality.
6. Context is expensive. Don't waste it.
7. Parallelism reduces latency, not cost.
8. RAG grounding reduces hallucination. Always cite sources.
9. CLAUDE.md is infrastructure. Treat it like code.
10. Single agents first. Multi-agent only when justified.
```

---

## Good luck. Trust your preparation.

*In this section*: last advice for exam day.

```
Read each question fully.
Identify the constraint (cost | latency | accuracy | scale).
Map to a decision framework.
Eliminate 2, choose between 2.
Move on — don't over-analyze.
```

---

## Files in this folder

*In this section*: what each page in these notes covers.

```
00-exam-overview.md         ← exam format, roadmap
01-agentic-architecture.md  ← 27%
02-claude-code-workflows.md ← 20%
03-prompt-engineering.md    ← 20%
04-tool-design-and-mcp.md   ← 18%
05-context-management.md    ← 15%
06-practice-scenarios.md    ← 6 scenarios + wrong answer analysis
07-decision-frameworks.md   ← when to use what (highest ROI)
08-cheat-sheet.md           ← this file
09-hooks-and-plugins.md     ← Claude Code hooks + plugins deep dive
```

## Further reading

*In this section*: links to go deeper, starting with the official docs.

- [Claude documentation: Intro](https://docs.claude.com/en/docs/intro) (official docs)
- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents) (article)
- [Model Context Protocol](https://modelcontextprotocol.io/) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) — treating the context window as a scarce budget: compaction, note-taking, just-in-time retrieval, sub-agents
- [Writing effective tools for AI agents](https://www.anthropic.com/research/writing-tools-for-agents) — naming, descriptions, response size and evaluating tools with realistic tasks
- [Claude Code best practices](https://code.claude.com/docs/en/best-practices) — CLAUDE.md, explore → plan → code → commit, and working with sub-agents
