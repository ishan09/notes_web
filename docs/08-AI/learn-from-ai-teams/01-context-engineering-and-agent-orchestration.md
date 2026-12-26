# Context Engineering and Agent Orchestration — Anthropic, LangChain, Microsoft

> **Before You Start**: read the [study method](./index.md#how-to-study-a-team). The techniques are explained in depth in [CCA-F ch. 8 Context engineering](../cca-f-master-guide/08-context-engineering.md) and [ch. 9 Agent architecture](../cca-f-master-guide/09-agent-architecture.md).

**What you will be able to do after this page**

- Explain Anthropic's view of context as a limited "attention budget", and the techniques it recommends for long-running agents.
- Describe how Anthropic's multi-agent research system works, and use its token numbers to decide when multi-agent is worth the cost.
- Explain LangChain's distinction between workflows, agents and orchestration frameworks.
- Say what happened to Microsoft AutoGen and what replaced it.

**How to read this page**: one card per team, then a runnable cost example and a build exercise. Each card ends with *what to copy* and *be careful*.

---

## Table of Contents

1. [Anthropic: context engineering](#anthropic-context-engineering)
2. [Anthropic: the multi-agent research system](#anthropic-the-multi-agent-research-system)
3. [LangChain: agent orchestration](#langchain-agent-orchestration)
4. [Microsoft: AutoGen and the Agent Framework](#microsoft-autogen-and-the-agent-framework)
5. [Worked example: is multi-agent worth its tokens?](#worked-example-is-multi-agent-worth-its-tokens)
6. [Build exercise](#build-exercise)
7. [Further reading](#further-reading)

---

## Anthropic: context engineering

*In this section*: what context engineering is, the "attention budget", and Anthropic's main recommendations.

**The problem**: as agents run longer, their context fills with tool results, files and history. Anthropic's post argues that models have a finite **attention budget**: every token added draws on it, so more context is not automatically better. The job shifts from writing one good prompt (*prompt engineering*) to **curating everything the model sees at each step** (*context engineering*).

**Key ideas from the post**:

| Idea | What it means | Where to learn it here |
|---|---|---|
| **System prompts at the "right altitude"** | Between two failure modes: brittle, hard-coded if-then logic, and vague guidance that assumes shared context. Clear heuristics, organised in sections | [CCA-F ch. 3](../cca-f-master-guide/03-prompt-engineering.md) |
| **Small, clear tool sets** | Bloated or overlapping tools create ambiguous choices: "if a human engineer can't definitively say which tool should be used… an AI agent can't be expected to do better" | [CCA-F ch. 5](../cca-f-master-guide/05-tool-use.md) |
| **A few canonical examples** | Curate diverse, representative examples instead of stuffing in every edge case | [Prompting catalogue](../ai-engineering-architecture/20-prompting-techniques-catalogue.md) |
| **"Just in time" retrieval** | Instead of loading everything up front, the agent keeps lightweight references (file paths, queries, links) and loads data with tools when it needs it, discovering context progressively | [CCA-F ch. 8](../cca-f-master-guide/08-context-engineering.md), [ch. 10 §10.9.2](../cca-f-master-guide/10-rag-and-knowledge.md#1092-other-retrieval-types-beyond-text-chunks) |
| **Long-horizon techniques** | **Compaction** (summarise and restart the context), **structured note-taking** (the agent writes notes to memory outside the context), **sub-agents** (each explores in its own clean context and returns a summary) | [CCA-F ch. 8 §8.3](../cca-f-master-guide/08-context-engineering.md#83-context-management-mechanisms-claude-specific), [Agent memory design](../ai-engineering-architecture/17-agent-memory-design.md) |

**What to copy**: treat every token in the context as a cost to be justified; prefer tools that return compact, relevant results; give long tasks a memory file and a compaction strategy from day one.

**Be careful**: "just in time" retrieval is slower than pre-loaded retrieval, because the agent spends steps exploring. For simple, predictable questions, a fixed RAG pipeline is still cheaper and faster.

---

## Anthropic: the multi-agent research system

*In this section*: how Claude's Research feature uses an orchestrator and sub-agents, what Anthropic measured, and what it costs.

**What they built**: an **orchestrator–worker** system. A lead agent plans the research, saves its plan to memory, and spawns sub-agents that search different aspects **in parallel**, each in its own context window. Sub-agents return condensed findings; the lead agent decides whether more research is needed, then a citation step attributes claims to sources.

```mermaid
flowchart LR
    U[User query] --> L["Lead agent<br/>plans, saves plan to memory"]
    L --> S1["Sub-agent 1<br/>own context, searches"]
    L --> S2["Sub-agent 2"]
    L --> S3["Sub-agent 3"]
    S1 --> L2["Lead agent<br/>combines findings,<br/>more research?"]
    S2 --> L2
    S3 --> L2
    L2 -->|yes| L
    L2 -->|no| C["Citation step<br/>links claims to sources"]
    C --> A[Answer]
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Lead agent | The orchestrator (coordinator, planner) | [CCA-F §9.6](../cca-f-master-guide/09-agent-architecture.md#96-multi-agent-architecture-explicitly-tested-coordinatorsubagent-hub-and-spoke) |
| saves plan to memory | Persisting the plan outside the context so it survives if the context is truncated | [Agent memory design](../ai-engineering-architecture/17-agent-memory-design.md) |
| Sub-agent (own context) | A worker agent with a clean context window and its own search tools; returns a compressed summary | [CCA-F §9.6](../cca-f-master-guide/09-agent-architecture.md#96-multi-agent-architecture-explicitly-tested-coordinatorsubagent-hub-and-spoke) |
| more research? | The loop's stopping decision | [CCA-F §9.9 Agent termination](../cca-f-master-guide/09-agent-architecture.md#99-agent-termination-explicitly-tested) |
| Citation step | A separate pass that attaches sources to claims | [CCA-F §10.8.2](../cca-f-master-guide/10-rag-and-knowledge.md#1082-citations-claude-specific) |

**What they measured** (from Anthropic's post):

- On their internal research eval, a multi-agent system (Claude Opus 4 lead, Claude Sonnet 4 sub-agents) **outperformed a single Opus 4 agent by 90.2%**, mainly on breadth-first questions with independent directions.
- On a browsing benchmark, **token usage alone explained 80% of the performance variance**; tool-call count and model choice explained most of the rest. Multi-agent works largely because it lets the system **spend more tokens** in parallel.
- The cost: agents use about **4× the tokens** of a chat, and multi-agent systems about **15×**.
- Early failures included spawning 50 sub-agents for simple queries and searching endlessly for sources that didn't exist; they fixed these with prompt rules that scale effort to query complexity.

**What to copy**: parallel sub-agents with separate contexts for **broad, parallelisable** research; explicit effort rules in the lead prompt; a separate citation pass.

**Be careful**: Anthropic is explicit that multi-agent suits tasks where the value justifies the token cost, and fits poorly where agents must share a lot of context or depend on each other (most coding tasks). The worked example below does the arithmetic.

---

## LangChain: agent orchestration

*In this section*: LangChain's argument about workflows, agents and frameworks, and what LangGraph is for.

**The argument** (from LangChain's post *How to think about agent frameworks*):

- "The hard part of building reliable agentic systems is making sure the LLM has the appropriate context at each step", the same point Anthropic makes.
- Real systems are a mix of **workflows** (steps fixed in code) and **agents** (the model decides the next step), and "everything in between".
- Many frameworks are just **agent abstractions** (a prompt plus a tool loop). These are quick to start with but can hide what goes into the context, which makes failures hard to fix.
- **LangGraph** is positioned as an **orchestration framework**: you define the steps and transitions as a graph (nodes are functions or model calls, edges are the control flow), with persistence, human-in-the-loop pauses, streaming and retries; agent abstractions are built on top.

| | Workflow | Agent | Orchestration framework (e.g. LangGraph) |
|---|---|---|---|
| **Who decides the next step** | Your code | The model | Your graph; nodes may be agents |
| **Strength** | Predictable, testable, cheap | Flexible on open-ended tasks | Mix both; durable state, pauses for human approval |
| **Weakness** | Rigid | Harder to test; can loop | Another dependency and concepts to learn |

**What to copy**: start with a workflow, add model-decided steps only where the path genuinely varies, and make the context at each step **inspectable**, whatever framework you use.

**Be careful**: you may not need a framework. Anthropic's *Building effective agents* recommends starting with direct API calls; adopt a framework when you need its durable state, pausing or tracing.

---

## Microsoft: AutoGen and the Agent Framework

*In this section*: what AutoGen introduced, its current status, and its successor.

**What AutoGen introduced** (Wu et al., 2023): multi-agent applications built as **conversations between agents**: an assistant agent writes code, a user-proxy agent executes it and reports results, and group chats let several specialised agents collaborate. It made multi-agent patterns easy to prototype and was very influential in research.

**Current status (check before you build)**: the AutoGen repository is now **archived**. Its documentation warns that it no longer receives maintenance or security fixes and points to a **migration guide to Microsoft Agent Framework**. Agent Framework brings AutoGen's multi-agent patterns together with Semantic Kernel's enterprise features. Its documentation describes:

- **Agents** that work with several model providers (including Anthropic, OpenAI and Azure OpenAI);
- **Workflows**: graph-based, explicit execution paths connecting agents and functions;
- Building blocks: sessions for state, context providers for memory, **middleware** to intercept agent actions, and **MCP** (Model Context Protocol) clients for tools.

**What to copy**: the conversation-between-roles pattern for prototyping (writer and critic, coder and executor); explicit workflows for production.

**Be careful**: don't start new projects on archived frameworks. This is a general lesson for the whole field: check a framework's maintenance status before adopting it.

---

## Worked example: is multi-agent worth its tokens?

*In this section*: Anthropic's 4× and 15× ratios turned into a cost per task and a break-even test.

```python
"""When is a multi-agent system worth its tokens? Uses Anthropic's published
ratios: agents ~4x the tokens of a chat, multi-agent systems ~15x.
Price is illustrative: $4 input / $20 output per million tokens."""
CHAT_TOKENS = 6_000                      # a typical chat turn: input + output
OUTPUT_SHARE = 0.15                      # most tokens are input (context re-read each step)
PRICE_IN, PRICE_OUT = 4 / 1e6, 20 / 1e6

def cost(multiplier):
    tokens = CHAT_TOKENS * multiplier
    return tokens * (1 - OUTPUT_SHARE) * PRICE_IN + tokens * OUTPUT_SHARE * PRICE_OUT

for name, mult in [("chat", 1), ("single agent", 4), ("multi-agent", 15)]:
    c = cost(mult)
    print(f"{name:<13} {CHAT_TOKENS * mult:>7,} tokens  ${c:.3f}/task  "
          f"${c * 10_000:,.0f} per 10,000 tasks")

# Break-even: the extra spend must buy more value than it costs.
extra = cost(15) - cost(4)
for value_per_task in (0.50, 5.00):
    verdict = "worth it" if value_per_task * 0.10 > extra else "not worth it"
    print(f"Task worth ${value_per_task:.2f}, multi-agent lifts success by 10 points: "
          f"gain ${value_per_task * 0.10:.3f} vs extra cost ${extra:.3f} -> {verdict}")
```

Output:

```text
chat            6,000 tokens  $0.038/task  $384 per 10,000 tasks
single agent   24,000 tokens  $0.154/task  $1,536 per 10,000 tasks
multi-agent    90,000 tokens  $0.576/task  $5,760 per 10,000 tasks
Task worth $0.50, multi-agent lifts success by 10 points: gain $0.050 vs extra cost $0.422 -> not worth it
Task worth $5.00, multi-agent lifts success by 10 points: gain $0.500 vs extra cost $0.422 -> worth it
```

**How to read it**: the same 10-point improvement is a loss on a cheap, high-volume task (a support reply worth $0.50) and a win on a valuable one (a research report worth $5). That is Anthropic's rule in numbers: multi-agent systems need "tasks where the value of the task is high enough to pay for the increased performance". Replace the illustrative figures with your own token counts, prices and measured success rates.

---

## Build exercise

*In this section*: a small project that makes the lessons concrete.

1. Build a single agent that answers research questions with one web or document search tool. Log the full context sent at every step.
2. Apply Anthropic's checklist: trim the system prompt to the right altitude, merge overlapping tools, make tool results compact. Measure tokens per task before and after.
3. Add an orchestrator with two parallel sub-agents for broad questions only. Compare quality (your eval set), tokens and latency against the single agent.
4. Write down which design you would ship, and why, using the break-even calculation above.

---

## Further reading

*In this section*: the primary sources for this page.

- [Anthropic — Effective context engineering for AI agents](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents)
- [Anthropic — How we built our multi-agent research system](https://www.anthropic.com/engineering/multi-agent-research-system)
- [Anthropic — Building effective agents](https://www.anthropic.com/engineering/building-effective-agents): workflows vs agents, and why to start simple
- [LangChain — How to think about agent frameworks](https://blog.langchain.com/how-to-think-about-agent-frameworks/) and the [LangGraph overview](https://docs.langchain.com/oss/python/langgraph/overview)
- [Wu et al. — AutoGen paper](https://arxiv.org/abs/2308.08155), the [AutoGen documentation](https://microsoft.github.io/autogen/stable/) (archived, with the migration guide) and the [Microsoft Agent Framework overview](https://learn.microsoft.com/en-us/agent-framework/overview/agent-framework-overview)
