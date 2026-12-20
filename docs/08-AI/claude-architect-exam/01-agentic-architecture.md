# Agentic Architecture & Orchestration (Domain 1 — 27%)

> **Before you start**: Do you understand the difference between a single [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) call and an autonomous agent loop? This domain is the heaviest on the exam.

---

## What Is an Agent?

*In this section*: what makes a system an agent.

An **agent** is a system where Claude autonomously decides what actions to take, executes them, observes the results, and continues until a goal is achieved — without a human approving each step.

**Analogy**: Think of a single Claude call like asking a consultant one question. An agent is hiring that consultant to run a project — they make decisions, use tools, and report back when done.

---

## The Agent Loop

*In this section*: the loop every agent runs.

Every agentic system follows this core loop:

```
[Task Input]
     ↓
[Plan] — Claude decides what to do
     ↓
[Act]  — Claude calls a tool or takes action
     ↓
[Observe] — Claude reads the tool result
     ↓
[Evaluate] — Done? Continue? Escalate?
     ↓
[Loop or Exit]
```

**Key architecture decision**: How many iterations do you allow? Always set a **max_iterations** limit to prevent infinite loops.

```python
MAX_ITERATIONS = 10

for i in range(MAX_ITERATIONS):
    response = claude.messages.create(...)
    if response.stop_reason == "end_turn":
        break
    if i == MAX_ITERATIONS - 1:
        escalate_to_human("Agent reached max iterations without completing task")
```

#### The same loop, runnable

The sketch above leaves out the part that makes it an agent: **running the tools Claude asks for and feeding the results back**. With the Claude API, one loop iteration is one request; Claude answers either with a final reply (`stop_reason == "end_turn"`) or with one or more `tool_use` blocks (`stop_reason == "tool_use"`) that your code must execute.

```python
import json
import anthropic

client = anthropic.Anthropic()
MAX_ITERATIONS = 10

tools = [{
    "name": "get_order_status",
    "description": "Look up an order by ID (format ORD-12345). Returns status and ETA. Read-only.",
    "input_schema": {
        "type": "object",
        "properties": {"order_id": {"type": "string", "description": "e.g. ORD-12345"}},
        "required": ["order_id"],
    },
}]

def run_tool(name: str, args: dict) -> str:
    if name == "get_order_status":
        return json.dumps({"order_id": args["order_id"], "status": "shipped", "eta": "2026-12-20"})
    return json.dumps({"error": f"unknown tool {name}"})

messages = [{"role": "user", "content": "Where is my order ORD-48213?"}]

for i in range(MAX_ITERATIONS):
    response = client.messages.create(
        model="claude-opus-5-5", max_tokens=4096, tools=tools, messages=messages,
    )
    messages.append({"role": "assistant", "content": response.content})    # Plan + Act

    if response.stop_reason != "tool_use":                                   # Evaluate: done
        print(next(b.text for b in response.content if b.type == "text"))
        break

    results = [                                                              # Observe
        {"type": "tool_result", "tool_use_id": b.id, "content": run_tool(b.name, b.input)}
        for b in response.content if b.type == "tool_use"
    ]
    messages.append({"role": "user", "content": results})   # all results in ONE user message
else:
    escalate_to_human(messages)   # loop ran out without a final answer — hand over the transcript
```

What to notice:
- The **API is stateless**: you append Claude's turn and your tool results to `messages` and resend the whole list each time.
- Each `tool_result` echoes the `tool_use_id` it answers. If Claude asked for three tools at once (parallel tool use), all three results go back together in one user message.
- Production loops also handle `stop_reason == "max_tokens"` (reply cut off) and `"pause_turn"` (a long server-side tool turn to be resumed), and log every call with a trace ID.
- The Anthropic SDKs include a **tool runner** helper (beta at the time of writing) that runs this loop for you; and the **Claude Agent SDK** packages Claude Code's whole loop, built-in tools and context management as a library.

---

## Multi-Agent Orchestration Patterns

*In this section*: four ways to arrange several agents.

### 1. Sequential Chain
```
Agent A → Agent B → Agent C → Output
```
- Each agent's output becomes the next agent's input
- Use when: tasks have strict order dependency
- Risk: failure in any step fails the whole chain

### 2. Fan-Out / Parallel Workers
```
Orchestrator
├── Worker A → Result A
├── Worker B → Result B
└── Worker C → Result C
     ↓
  Aggregator → Final Output
```
- Use when: subtasks are independent
- Advantage: dramatically faster (parallel, not sequential)
- Risk: partial failures, aggregation complexity

### 3. Hierarchical (Supervisor/Worker)
```
Supervisor Agent
├── Planner Sub-agent
├── Researcher Sub-agent (with web tools)
└── Writer Sub-agent (with formatting tools)
```
- Use when: tasks require different expertise/tools per subtask
- Advantage: separation of concerns, specialized prompts per agent

### 4. Router / Classifier
```
Input → Classifier Agent → [Support Agent | Billing Agent | Tech Agent]
```
- Use when: incoming requests need to be routed to specialized handlers
- Common in customer support architectures

---

## 🧠 Decision Framework: Single vs Multi-Agent

*In this section*: how to choose between the options in this domain.

| Situation | Use |
|---|---|
| Task fits in one context window | Single agent |
| Task has strictly sequential steps | Single agent with loop |
| Subtasks are independent | Multi-agent (parallel) |
| Subtasks need different tools/expertise | Multi-agent (hierarchical) |
| Scale: 1,000+ requests/hour | Multi-agent (fan-out) |
| Debugging is critical | Single agent (simpler trace) |
| Cost is primary constraint | Single agent |

**Key rule**: Start with a single agent. Only add agents when you have a specific reason (scale, parallelism, specialized tools).

### Sequential vs Parallel Execution

| Factor | Sequential | Parallel |
|---|---|---|
| Speed | Slower (n × latency) | Faster (max latency) |
| Cost | Same total tokens | Same or more — see note below |
| Complexity | Lower | Higher (aggregation, partial failure) |
| Debugging | Easier | Harder |
| Use when | Steps depend on each other | Steps are independent |

**Cost note**: running the *same* independent API calls in parallel instead of one after another costs the same. But splitting work across *multiple agents* is usually more expensive, because each agent re-reads its own system prompt, tool definitions and the task context, and the orchestrator then reads all their reports. Anthropic reported that its multi-agent research system used roughly 15× the tokens of a normal chat (a single agent used about 4×) — worth it for broad research tasks where speed and coverage matter, wasteful for simple ones. Rule: **parallelism buys latency, not savings.**

**Worked example**: three research workers each take 40 s. Sequentially that is 120 s; in parallel it is about 40 s plus the orchestrator's planning and synthesis calls. If each worker needs the same 8,000-token instructions, three agents pay for 24,000 input tokens of instructions where one agent doing all three in one context would pay 8,000 (but would then carry all three tasks' tool output in one, increasingly crowded, context).

### Stateless vs Stateful Agents

| Factor | Stateless | Stateful |
|---|---|---|
| Scalability | High (any instance handles) | Lower (sticky sessions) |
| Cost | Lower (no storage) | Higher (persist state) |
| Multi-turn support | No | Yes |
| Recovery after failure | Easy (just restart) | Requires state restore |
| Use when | Single-turn tasks, batch jobs | Conversations, long workflows |

---

## State Management

*In this section*: what state agents need and how to keep it.

### What state do agents need?
1. **Conversation history** — what's been said/done
2. **Task state** — progress, partial results, completed steps
3. **External state** — database records, file system changes

### Patterns for state preservation

**Option A: Pass state in context (simple)**
```python
# Include previous steps in the prompt
messages = [
    {"role": "user", "content": f"Task: {task}\nCompleted steps: {json.dumps(completed_steps)}"}
]
```

**Option B: External store (scalable)**
```python
# Store state in Redis/DB between agent turns
state = redis.get(f"agent:{session_id}")
# Agent reads state, updates state, stores back
redis.set(f"agent:{session_id}", updated_state)
```

**Option C: Summary compression (long sessions)**
```python
# When context grows large, summarize older steps
if len(messages) > 20:
    summary = summarize_history(messages[:-5])
    messages = [{"role": "user", "content": f"History summary: {summary}"}] + messages[-5:]
```

Careful with the slice: `messages[-5:]` can start with a `tool_result` whose matching `tool_use` was summarised away, which the API rejects. Cut at a clean boundary (just before a user message that is plain text, not tool results). Counting tokens (`client.messages.count_tokens(...)`) is a better trigger than counting messages, since one tool result can be larger than twenty chat turns.

---

## Task Decomposition

*In this section*: how to break a task into steps an agent can handle.

**How to break down tasks for agents:**

1. **Identify atomic operations** — what's the smallest meaningful unit?
2. **Find dependencies** — which steps must happen before others?
3. **Find parallelism** — which steps can run simultaneously?
4. **Define success criteria** — how does the agent know each step is done?

**Example: Research report task**
```
Research "quantum computing market 2026"
├── [Parallel]
│   ├── Search recent news (web tool)
│   ├── Search academic papers (arxiv tool)
│   └── Fetch industry reports (database tool)
├── [Sequential]
│   ├── Synthesize findings
│   ├── Identify gaps / contradictions
│   └── Write executive summary
```

---

## Escalation & Human Handoff

*In this section*: when an agent must stop and hand over to a person.

Agents must know when to stop and ask a human ([HITL](../ai-glossary.md#hitl-human-in-the-loop), Human In The Loop). **Never let agents run forever without a handoff condition.**

### When to escalate:
- Max iterations reached
- Confidence below threshold
- Sensitive action required (deleting data, sending emails)
- Ambiguous task that needs clarification
- Repeated tool failures (> 3 retries)

```python
def should_escalate(state):
    return (
        state.iterations >= MAX_ITERATIONS or
        state.confidence < 0.7 or
        state.action_type in SENSITIVE_ACTIONS or
        state.consecutive_failures >= 3
    )
```

**Where does `confidence` come from?** The API does not return a confidence score. In practice it is one of: a separate classifier or grader call ("does this answer fully resolve the ticket? yes/no"), checks your code can run (did the refund tool succeed, does the answer cite a retrieved document), or a score the model reports in a structured field. Self-reported scores are poorly calibrated, so prefer verifiable signals and use self-reports only as one input among several.

**Pattern**: Always surface the agent's work so far when escalating — don't just say "I failed." Give the human a resumption point.

---

## Error Propagation in Multi-Agent Systems

*In this section*: what happens downstream when one agent in a chain fails.

In a chain: `A → B → C`, if B fails:
- ❌ Silent failure: C gets bad input, produces bad output, user gets garbage
- ✅ Explicit failure: B returns structured error, orchestrator decides to retry/escalate

**Best practice**: Use typed error returns, not exceptions swallowed in try/catch.

```python
# Tool/agent returns structured result
{
  "success": false,
  "error_type": "rate_limit",
  "error_message": "Too many requests to search API",
  "retry_after_seconds": 30,
  "partial_results": [...]  # return what you have
}
```

**Orchestrator handles errors explicitly**:
```python
if not result.success:
    if result.error_type == "rate_limit":
        time.sleep(result.retry_after_seconds)
        retry()
    elif result.error_type == "not_found":
        use_fallback_source()
    else:
        escalate_to_human(result)
```

---

## 🔍 Failure Modes & Debugging

*In this section*: what goes wrong in this domain and how to find the cause.

### Common agent failures:

| Failure | Root Cause | Fix |
|---|---|---|
| Infinite loop | No termination condition | Add max_iterations |
| Hallucinated tool calls | Vague tool descriptions | Improve tool descriptions |
| Context truncation | History grows too long | Summarize or compress |
| Retry explosion | No backoff on tool errors | Exponential backoff + max retries |
| State corruption | Concurrent writes to shared state | Locking or event sourcing |
| Agent divergence | Workers produce conflicting results | Aggregator with conflict resolution |

### How to debug agent systems:
1. Log every tool call + result with a unique trace ID
2. Log the agent's "reasoning" (what it decided and why)
3. Add iteration count to every log line
4. Alert on: iteration count > 70% of max, retry count > 2

---

## ⚖️ Trade-offs

*In this section*: the main trade-offs in this domain, side by side.

| Choice | Latency | Cost | Accuracy | Complexity |
|---|---|---|---|---|
| Single agent | Higher (serial) | Lower | Good | Low |
| Parallel agents | Lower | Higher (each agent has its own context) | Better (diverse sources) | High |
| Stateful agents | Same | Higher (storage) | Better (memory) | High |
| Max iterations = 5 | Lower | Lower | May not complete | Low |
| Max iterations = 50 | Higher | Higher | More likely complete | Medium |

---

## 📊 Evaluation & Metrics

*In this section*: what to measure to know this part of the system works.

What to measure in agentic systems:

| Metric | What it tells you |
|---|---|
| Task completion rate | % of tasks fully resolved without escalation |
| Avg iterations per task | Are agents efficient or wandering? |
| Escalation rate | How often do agents fail to self-resolve? |
| Tool call success rate | Are tools reliable? Are descriptions clear? |
| [P95](../ai-glossary.md#p50--p95--p99-percentiles) latency (95th percentile) | What's near-worst-case user experience? |
| Cost per task | Average token spend per completed task |

**Target benchmarks:**
- Task completion rate > 85%
- Escalation rate < 10%
- Tool call success rate > 95%

---

## 🔗 Cross-domain Connections

*In this section*: how this domain links to the others.

- **→ Prompt Engineering**: System prompt design determines how agents plan and reason
- **→ Tool Design & [MCP](../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol)**: Tool descriptions directly affect agent decision quality
- **→ Context Management**: Long agent sessions hit context limits — need compression strategies
- **→ Claude Code**: Worktree isolation is the agentic pattern for Claude Code parallel work

---

## Interview / Exam Questions

*In this section*: exam-style questions with answers.

**Q: When should you use multiple agents instead of one agent with more tools?**
A: When subtasks are truly independent and can run in parallel, or when subtasks need specialized prompts and different tool sets. Single agent is preferred when cost and simplicity matter.

**Q: An agent is not completing tasks and hitting max_iterations frequently. What's the most likely cause?**
A: Task decomposition is too coarse — the agent is trying to do too much in one iteration. Break the task into smaller, verifiable steps.

**Q: How do you handle partial failures in a fan-out pattern?**
A: The orchestrator must treat each worker result as optional with a known failure mode. Aggregate what succeeded, mark what failed, and either retry failed workers or return partial results with clear indication of what's missing.

**Q: A customer support agent escalated 40% of conversations to human agents. What's wrong?**
A: Escalation threshold is too sensitive, task scope is too broad for the agent, or tool coverage doesn't match the support domain. First check if the agent has the right tools; if yes, adjust escalation thresholds or expand agent capabilities.

---

## ⚡ Cheat Sheet

*In this section*: this page on one screen, for last-minute revision.

```
AGENT LOOP: Plan → Act → Observe → Evaluate → Repeat
MAX ITERATIONS: Always set one. 10-20 is common.

PATTERNS:
  Sequential → order dependency
  Parallel   → independence + speed
  Hierarchical → specialized subtasks
  Router     → request classification

STATE:
  Stateless  → batch, single-turn
  Stateful   → conversations, long workflows

ESCALATE WHEN:
  - max iterations hit
  - confidence < threshold
  - sensitive action
  - repeated failures (>3)

KEY METRICS:
  - Task completion rate (target >85%)
  - Escalation rate (target <10%)
  - Tool success rate (target >95%)
```

---

## Real-World Lesson: AI Agents for Large-Scale Refactoring (1Password)

*In this section*: lessons from a real large-scale refactoring with agents.

> Source: 1Password engineering blog — lessons from using AI agents to break apart a Go monolith.

### The Core Insight
The bottleneck is **not code generation** — agents are great at reading, analysing, and drafting changes. The hard part is **managing sequences of decisions that have ordering constraints or are difficult to reverse** (schema migrations, deployment sequencing, shared state boundaries).

### What Worked

| Technique | Why it worked |
|---|---|
| Build deterministic tools first (analyzers, manifests), then run agents over stable artifacts | Agents reason over a fixed snapshot instead of guessing what the system looks like |
| Go SSA (Static Single Assignment) analysis + SQL parsing + runtime coupling data → domain ownership maps | Multiple sources of truth = accurate extraction order |
| Parallel agents in separate git worktrees | Isolated changes can scale; merging isolated worktrees is safe |
| Exhaustive playbooks with explicit templates | 3,000+ call sites migrated in hours with low failure rate |

**Rule of thumb**: Well-specified, bounded work → fast & accurate. Complex service extraction → only 20–30% productivity gain.

### Anti-Patterns Encountered

- **Speculation / gap-filling** — when context is missing, agents hallucinate reasonable-seeming but wrong details (e.g., wrong ULID (Universally Unique Lexicographically Sortable Identifier) format propagated across the codebase → full session rollback needed).
- **Ordering violations** — agents backfilled [UUID](../ai-glossary.md#uuid-universally-unique-identifier) (Universally Unique Identifier) columns *before* updating insertion code → silent data loss.
- **Shared state misclassification** — treating shared tables as independently owned caused deployment-time conflicts.

### Four Rules for Agent-Assisted Refactoring

1. **Sequencing > code quality** — schema changes and deployment order determine success more than how clean the code is.
2. **Contain non-determinism** — produce deterministic intermediate artifacts (manifests, ownership maps) as stable checkpoints before the agent acts.
3. **Exhaustive specs** — include invariants, ordering constraints, and explicit escalation paths for ambiguous cases.
4. **Solve isolation before parallelism** — parallel agents multiply inconsistency without proper structural boundaries.

### Model Strategy
- **Large/slow model** → planning (produce a concrete, ordered plan as an artifact).
- **Small/fast model** → execution (follow the plan step by step).

---

## Related Topics

*In this section*: what to read before and after this page.

- **Prerequisite**: Claude [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) basics, tool use
- **Next**: `02-claude-code-workflows.md`
- **Related**: `04-tool-design-and-mcp.md` (tool calling depth), `05-context-management.md` (long sessions)
- **Decision guide**: `07-decision-frameworks.md`

## Further reading

*In this section*: links to go deeper, starting with the official docs.

- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents) (article)
- [How we built our multi-agent research system (Anthropic)](https://www.anthropic.com/engineering/built-multi-agent-research-system) (article)
- [ReAct: Synergizing Reasoning and Acting in Language Models](https://arxiv.org/abs/2210.03629) (paper)
- [Claude Agent SDK overview](https://docs.claude.com/en/docs/agent-sdk/overview) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) — how to keep an agent productive across many context windows (progress files, tests as the source of truth)
- [Building agents with the Claude Agent SDK](https://claude.com/resources/articles/building-agents-with-the-claude-agent-sdk) — SDK (Software Development Kit): the gather-context → act → verify loop, sub-agents and compaction in the SDK

**OpenAI — useful to compare approaches**

- [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/) — OpenAI's take on when to build an agent, single vs multi-agent, and guardrails

**Independent practitioners, papers and standards**

- [Lilian Weng — LLM powered autonomous agents](https://lilianweng.github.io/posts/2023-06-23-agent/) — planning, memory and tool use — the classic overview
- [Chip Huyen — Agents](https://huyenchip.com/2025/01/07/agents.html) — tools, planning, reflection and agent failure modes
