# Decision Frameworks — Cross-Domain Guide

> **Purpose**: The CCA exam tests decision-making, not knowledge. This file gives you clear "choose X when Y" rules across all domains. When facing an [MCQ](../ai-glossary.md#mcq-multiple-choice-question) (Multiple-Choice Question), map the scenario to one of these frameworks.

---

## How to Use This File

*In this section*: how to apply these frameworks to a question.

Every exam question is a decision under constraints. The pattern is:

1. Identify the constraint (latency, cost, accuracy, scale, complexity)
2. Match to the relevant framework below
3. Pick the answer that fits the constraint

This file is the highest-ROI study material per page — read it repeatedly.

---

## Framework 1: Single Agent vs Multi-Agent

*In this section*: one decision, as a short flow you can run in your head.

```
Is the task decomposable into independent subtasks?
├── NO → Single agent with tools
└── YES
    ├── Do subtasks need different expertise/tools?
    │   ├── NO → Single agent, more tools
    │   └── YES → Multi-agent (hierarchical)
    ├── Do subtasks need to run in parallel?
    │   ├── NO → Single agent with loop
    │   └── YES → Multi-agent (fan-out)
    └── Is cost the primary constraint?
        ├── YES → Single agent (orchestration has overhead)
        └── NO → Multi-agent where parallelism helps
```

**Choose single agent when**:
- Task fits in one context window
- Debugging is important
- Cost is constrained
- Steps are strictly sequential

**Choose multi-agent when**:
- Independent subtasks benefit from parallelism
- Different subtasks need specialized prompts/tools
- Scale > 1,000 concurrent tasks

---

## Framework 2: Sequential vs Parallel Execution

*In this section*: one decision, as a short flow you can run in your head.

| Signal in the question | Answer |
|---|---|
| "Tasks depend on each other's output" | Sequential |
| "Tasks are independent" | Parallel |
| "Reduce latency" + independent tasks | Parallel |
| "Cost concern" | Parallel calls ≈ same cost; parallel *agents* cost more (each has its own context) |
| "Simple to debug" | Sequential |
| "One failure shouldn't stop others" | Parallel with partial results |

**Key**: Parallelization doesn't reduce cost — it reduces latency. Same tokens, faster wall clock.

Precisely: firing the same N independent requests concurrently instead of one by one costs exactly the same. Splitting a task across N *agents* usually costs more, because every agent re-reads its own instructions and context and an orchestrator reads all their outputs (Anthropic reported its multi-agent research system used about 15× the tokens of a chat). Either way, parallelism never makes things cheaper.

---

## Framework 3: Stateless vs Stateful Agents

*In this section*: one decision, as a short flow you can run in your head.

| Signal | Stateless | Stateful |
|---|---|---|
| "Single-turn task" | ✅ | |
| "Multi-turn conversation" | | ✅ |
| "User returns after days" | | ✅ |
| "Batch processing" | ✅ | |
| "User resumes previous session" | | ✅ |
| "Scale to 10,000+ concurrent" | ✅ (easier) | |
| "Needs context from previous steps" | | ✅ |

---

## Framework 4: When to Use RAG vs Include Directly vs Fine-tuning

*In this section*: one decision, as a short flow you can run in your head.

```
How big is the knowledge base?
├── Small (a few K tokens) → Include directly in system prompt
├── Up to roughly 200K tokens (~500 pages) → Include whole, with prompt caching
└── Larger, or too costly to send every request → RAG

Does knowledge change frequently?
├── YES → RAG (not fine-tuning)
└── NO → Include directly or fine-tune

Is citation/traceability required?
├── YES → RAG (tracks source documents)
└── NO → Either

Is latency critical (<500ms)?
├── YES → Avoid RAG (retrieval adds latency)
└── NO → RAG fine

Do you need to teach Claude new reasoning patterns?
├── YES → Fine-tuning
└── NO → RAG or prompt (fine-tuning for facts is rarely worth it)
```

The size thresholds are rules of thumb, not official limits. Anthropic's own guidance is that a knowledge base under about 200,000 tokens can often go straight into the prompt, made affordable by prompt caching; context windows are now larger, but cost and latency still grow with every token you send, so measure. Also note that fine-tuning is not a self-serve option on the Claude API (it has been offered only for specific models on specific cloud platforms) — on the exam, "fine-tune Claude to learn our facts" is almost always the trap answer.

**When NOT to use [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation)** (this is tested!):
- Knowledge fits easily in context window
- Task is creative (doesn't need factual retrieval)
- Latency is the primary constraint
- Retrieval quality is uncertain (bad retrieval = bad answers)
- Task is code generation (codebase context ≠ knowledge retrieval)

---

## Framework 5: Prompt Engineering Method Selection

*In this section*: one decision, as a short flow you can run in your head.

```
What type of output do you need?

JSON / structured data:
├── Will it feed a database or parser? → Structured outputs / strict tool use (schema guaranteed)
├── One-off, low-stakes → Describe JSON in prompt
└── Complex nested structure → Tool use with schema

Text output:
├── Complex pattern hard to describe? → Few-shot examples
├── Simple, clear task? → Plain instructions
└── High-accuracy requirement? → Multi-pass review

Need deep reasoning?
├── YES, latency OK → Extended thinking
└── NO, or latency critical → Standard mode
```

**Few-shot vs Schema vs Tool calling**:
| Factor | Few-shot | Schema in prompt | Tool use schema |
|---|---|---|---|
| Reliability | Medium | Medium-High | Highest |
| Token cost | Higher | Lower | Medium |
| Flexibility | Highest | High | Lower |
| Parse guarantee | No | No | Yes, with `strict: true` or `output_config.format` |

---

## Framework 6: When to Use Extended Thinking

*In this section*: one decision, as a short flow you can run in your head.

**Use extended thinking when**:
- Multi-step reasoning required (math, logic, analysis)
- Architecture trade-off analysis
- Answer quality >> response time
- Debugging complex agent behavior

**Don't use extended thinking when**:
- Simple factual queries
- High-volume batch processing (expensive at scale)
- Latency-sensitive applications (<2s requirement)
- Routine text generation

**How it is configured on current models**: instead of a fixed `budget_tokens`, you enable *adaptive* thinking (`thinking={"type": "adaptive"}`) and choose an **effort** level (`output_config={"effort": "low" | "medium" | "high" | "xhigh" | "max"}`). Low effort for high-volume or latency-sensitive routes, high or above for hard reasoning. Thinking tokens are billed as output tokens, so effort is also a cost dial.

---

## Framework 7: Sync API vs Batch API vs Message Batches

*In this section*: one decision, as a short flow you can run in your head.

("Batch API" and "Message Batches API" are the same thing — Anthropic's asynchronous, 50%-off endpoint.)

```
Is real-time response required?
├── YES → Synchronous API
└── NO
    ├── Volume > 100 requests? → Batch API (50% cheaper)
    └── Volume < 100 requests → Synchronous (simpler)

Is cost the primary constraint?
├── YES → Batch API where latency allows
└── NO → Synchronous

Processing window available?
├── Up to 24 hours OK → Message Batches API
└── Must complete in minutes → Synchronous
```

---

## Framework 8: Prompt Caching Decision

*In this section*: one decision, as a short flow you can run in your head.

**Cache when**:
- System prompt is large (above the model's minimum cacheable length — roughly 1,000 to 4,000 tokens depending on the model) and stable
- Same large documents sent on every request
- Few-shot examples are reused across many calls

**Don't cache when**:
- Content is dynamic per request
- Very short prompts (caching overhead not worth it)
- Content changes more than every 5 minutes
- The same prefix is rarely reused within the cache lifetime (you pay the write premium and never read it back)

**Cost model**: Cached tokens = ~10% of regular price. Cache lasts ~5 minutes of inactivity.

Full picture: a cache **read** costs ~0.1× the input price, a cache **write** costs ~1.25× (5-minute TTL) or ~2× (1-hour TTL), and the 5 minutes restart on every hit. Break-even is therefore about two uses of the same prefix within the TTL. Caching is a prefix match: put stable content (tools, system prompt, reference docs) first and per-request content last.

---

## Framework 9: MCP vs Direct Tool Definition

*In this section*: one decision, as a short flow you can run in your head.

```
Will multiple Claude apps use these tools?
├── YES → MCP (build once, use everywhere)
└── NO → Direct tool definition

Is standardization and discoverability important?
├── YES → MCP
└── NO → Direct

Are you prototyping?
├── YES → Direct (faster iteration)
└── NO → MCP for production

Single tool, single app?
├── YES → Direct (MCP overkill)
└── NO → Consider MCP
```

**[MCP](../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol) Pattern Selection**:
| Situation | Pattern |
|---|---|
| Wrapping existing [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) | Adapter |
| Service-specific tools | Sidecar |
| Many tools in one endpoint | Facade |
| MCP handles workflow logic | Orchestrator |

---

## Framework 10: Error Handling Strategy

*In this section*: one decision, as a short flow you can run in your head.

```
Did the tool call fail?
├── Is retry_safe = false? → Surface to user/escalate
└── Is retry_safe = true?
    ├── Attempt < max_retries (3)? → Feed error to Claude, retry
    └── At max_retries → Escalate with full context

Is the error transient (rate limit, timeout)?
├── YES → Exponential backoff: 1s, 2s, 4s + jitter
└── NO → Don't retry, escalate immediately

Did agent hit max iterations?
├── YES → Return partial results + resumption context, escalate
└── NO → Continue
```

---

## Framework 11: CLAUDE.md Configuration Hierarchy

*In this section*: one decision, as a short flow you can run in your head.

```
Is this a personal preference (applies to all my work)?
├── YES → ~/.claude/CLAUDE.md (global)
└── NO

Is this for all team members on this project?
├── YES → /project-root/CLAUDE.md (commit to version control)
└── NO

Is this for a specific directory/service only?
└── YES → /project-root/service/CLAUDE.md (directory-level)
```

**Rule**: More specific overrides more general. Directory > Project > Global.

Two refinements: (1) Claude Code actually loads *all* applicable CLAUDE.md files together (broadest first, so the specific one is read last); contradictions are not resolved reliably, so remove them rather than rely on order. (2) Personal preferences for one project go in `CLAUDE.local.md` (gitignored), and anything that must be **enforced** — "never touch `.env`", "never push to main" — belongs in `settings.json` permission rules or a `PreToolUse` hook, not in CLAUDE.md, which is guidance only.

---

## Framework 12: Context Management Strategy

*In this section*: one decision, as a short flow you can run in your head.

```
How big is the conversation history?
├── < 50% of context limit → No action needed
├── 50-80% of limit → Monitor, prepare compression
└── > 80% of limit → Compress now

Compression strategy:
├── Keep: first message (original task) + last 5-10 messages
├── Summarize: everything in between
└── Re-inject: key constraints every ~10 iterations

Is the same large document sent every request?
├── YES → Use prompt caching
└── NO → Include in context as needed
```

---

## Framework 13: Escalation Decision

*In this section*: one decision, as a short flow you can run in your head.

**Always escalate when**:
- Max iterations reached (never exceed without escalation)
- Agent confidence below threshold
- Sensitive/irreversible action required
- Same tool fails 3+ consecutive times
- Context window > 90% full

**Escalation response must include**:
1. What was accomplished (partial results)
2. Current state snapshot
3. Why escalation was triggered
4. Instructions for a human to resume

---

## Framework 14: Tool Description Quality Check

*In this section*: one decision, as a short flow you can run in your head.

Before shipping a tool, verify the description answers:
- [ ] What does it do? (1 sentence)
- [ ] When should Claude use it vs similar tools?
- [ ] When should Claude NOT use it?
- [ ] Does it mutate data? Is it reversible?
- [ ] What does the response look like?
- [ ] What are the limits/constraints?

If any checkbox is empty → the description is incomplete.

---

## The "Architect vs User" Mental Model

*In this section*: a filter for spotting the architect's answer.

Every exam question can be filtered through: "Is this what a user would do, or what an architect would design?"

| User thinking | Architect thinking |
|---|---|
| "Use a bigger model" | "Redesign the feedback loop" |
| "Add more retries" | "Fix the root cause of failures" |
| "Cache everything" | "Cache stable content, don't cache dynamic" |
| "Make all checks blocking" | "Block on critical, advise on non-critical" |
| "Build one giant agent" | "Decompose into appropriate components" |

---

## Quick Framework Reference Card

*In this section*: every framework on one card.

```
PARALLELISM:  Independent tasks → parallel. Dependent tasks → sequential.
AGENTS:       1 agent unless parallelism or specialization needed.
STATE:        Stateless for batch/single-turn. Stateful for conversations.
RAG:          Use for large/dynamic KB. Skip for small/stable KB or latency-critical.
OUTPUT:       Structured outputs/strict > tool use schema > prompt schema > few-shot.
BATCH API:    Non-urgent + high-volume = 50% savings, up to 24h.
CACHING:      Stable large prompts → cache. Dynamic content → don't cache.
MCP:          Multi-app reuse → MCP. Single-app → direct tools.
THINKING:     Complex reasoning → extended. Volume/speed → standard.
ESCALATE:     Max iter | low confidence | sensitive action | repeated failures.
```

---

## Related Topics

*In this section*: what to read before and after this page.

- **All domain notes**: `01` through `05`
- **Practice application**: `06-practice-scenarios.md`
- **Last-day review**: `08-cheat-sheet.md`

## Further reading

*In this section*: links to go deeper, starting with the official docs.

- [Claude documentation: Intro](https://docs.claude.com/en/docs/intro) (official docs)
- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents) (article)
- [Model Context Protocol](https://modelcontextprotocol.io/) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Models overview (Claude docs)](https://platform.claude.com/docs/en/models/overview) — current model families, context windows and pricing to compare tiers

**OpenAI — useful to compare approaches**

- [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/) — OpenAI's take on when to build an agent, single vs multi-agent, and guardrails

**Independent practitioners, papers and standards**

- [Eugene Yan — Patterns for building LLM-based systems & products](https://eugeneyan.com/writing/llm-patterns/) — evals, RAG (retrieval-augmented generation), fine-tuning, caching, guardrails, defensive UX and feedback in one catalogue
