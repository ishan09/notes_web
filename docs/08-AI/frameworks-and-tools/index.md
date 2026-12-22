---
title: Frameworks & Tools
slug: /AI/frameworks-and-tools
---

# Frameworks & Tools

> **Before You Start**: these pages teach the *tools*. The ideas behind them, such as [tool use](../cca-f-master-guide/05-tool-use.md), [agents](../cca-f-master-guide/09-agent-architecture.md) and [RAG](../cca-f-master-guide/10-rag-and-knowledge.md) (retrieval-augmented generation), have their own pages. If you have never called an [LLM](../ai-glossary.md#llm-large-language-model) (large language model) from code, start with [Claude API fundamentals](../cca-f-master-guide/02-claude-api-fundamentals.md).

**What you will be able to do after this page**

- Say what each kind of tool does: framework, runtime, harness, vector database, gateway, tracing tool, model server.
- Decide whether you need a framework at all.
- Pick a starting tool for a job, and know what would make you change it.

**How to read this page**: read [Do you need a framework?](#do-you-need-a-framework) first. Then use the [job table](#which-tool-for-which-job) to find your tool, and [the sections](#the-sections-in-this-part) to see what is ready to read.

---

## The kinds of tool

*In this section*: seven kinds of tool that are often mixed up, and how they stack. Read it if "LangChain or a vector database?" sounds like a fair question. It isn't: they do different jobs.

```mermaid
flowchart TB
    A["Your application"] --> H["Harness"]
    A --> F["Framework"]
    H --> R["Runtime"]
    F --> R
    F --> V["Vector database"]
    F --> G["Gateway"]
    G --> P["Hosted model"]
    G --> S["Model server"]
    F -.-> T["Tracing and evals"]
    G -.-> T
```

**Diagram label mapping**

| Label | What it does | Examples |
|---|---|---|
| Harness | A ready-made agent with tools, planning and context handling | Claude Agent SDK, Deep Agents |
| Framework | Common building blocks: models, tools, the agent loop | LangChain, LlamaIndex, OpenAI Agents SDK |
| Runtime | Keeps long work alive: saves state, pauses, resumes | LangGraph, Temporal |
| Vector database | Finds text by meaning | pgvector, Qdrant, Chroma |
| Gateway | One door to all models: keys, limits, cost, logs | LiteLLM |
| Hosted model | A model you call over the internet | Claude, GPT, Gemini |
| Model server | Runs an open model on your own machines | vLLM, Ollama |
| Tracing and evals | Shows what happened, and measures how good it was | LangSmith, Langfuse, Phoenix |

Solid arrows are calls. Dotted arrows are records of those calls.

---

## Do you need a framework?

*In this section*: when plain code is better, and when a framework earns its place. Decide this before you compare frameworks.

A framework saves you code on the first day. After that, it is one more thing to upgrade, debug and explain.

| Your situation | Start with |
|---|---|
| One prompt in, one answer out | The provider's SDK (software development kit) |
| A fixed series of steps | Plain functions that call the SDK |
| One provider, a few tools, a short loop | The SDK's own tool loop |
| Several providers, or many ready-made connectors | **A framework** |
| An agent with approval, memory, retries and limits | **A framework**, so that you don't rebuild them |
| Work that lasts hours and must survive a restart | **A runtime**, with or without a framework |

**Three questions before you add one:**

1. **What would we have to write without it?** If the answer is under about 200 lines, write them.
2. **Can we see the exact request it sends?** If you can't, you can't debug a bad answer.
3. **Can we leave?** Keep prompts, tools and business rules in your own modules, and let only a thin layer import the framework.

---

## Which tool for which job

*In this section*: a first choice for common jobs. Treat it as a place to start, then test it on your own data.

| Job | Start with | Change when |
|---|---|---|
| Agent with tools and approvals | LangChain | You need branches, loops or parallel steps that you control: [LangGraph](./02-langgraph/01-graphs-and-state.md) |
| Multi-step work that must survive a crash | LangGraph | The work is mostly not AI, or you already run a workflow engine: Temporal |
| Search over your documents | PostgreSQL with [pgvector](./03-vector-databases/02-pgvector-how-to.md), if you already run PostgreSQL | Search load or filters outgrow it: a [dedicated vector database](./03-vector-databases/01-choosing-and-first-search.md#which-one-should-you-choose) |
| Many document formats and index types | LlamaIndex | You only need one simple index: a few functions |
| Coding or file-based agent | [Claude Agent SDK](./05-agent-sdks/02-claude-agent-sdk-how-to.md) | You need a different model provider |
| A small typed agent inside a web service | Pydantic AI, or the OpenAI Agents SDK if you only use OpenAI models: see [one task, four SDKs](./05-agent-sdks/01-one-task-four-sdks.md) | You need many ready-made connectors: LangChain |
| Many teams sharing models and budgets | LiteLLM | You need features of a paid gateway |
| Seeing and scoring what agents did | See the [eval tools landscape](../ai-engineering-architecture/09-evals-tools-landscape.md) | — |
| Running an open model on a laptop | Ollama | You serve real traffic: vLLM |

---

## The sections in this part

*In this section*: what is ready, and what is planned. Planned sections have no pages yet.

Each section follows the same path: **building blocks → how-to recipes → testing and production → a staff-level project** that you can build and defend in an interview.

| # | Section | Covers | Status |
|---|---|---|---|
| 1 | **LangChain** | [1. Building blocks](./01-langchain/01-building-blocks.md) · [2. Agents and middleware](./01-langchain/02-agents-and-middleware.md) · [3. RAG, testing and production](./01-langchain/03-rag-testing-and-production.md) · [4. Staff project](./01-langchain/04-staff-project.md) | **Ready** |
| 2 | **LangGraph** | [1. Graphs and state](./02-langgraph/01-graphs-and-state.md) · [2. Persistence and interrupts](./02-langgraph/02-persistence-and-interrupts.md) · [3. Multi-agent, testing and production](./02-langgraph/03-multi-agent-and-production.md) · [4. Staff project](./02-langgraph/04-staff-project.md) | **Ready** |
| 3 | **Vector databases** | [1. Choosing one, and your first search](./03-vector-databases/01-choosing-and-first-search.md) · [2. pgvector how-to](./03-vector-databases/02-pgvector-how-to.md) · [3. Qdrant how-to](./03-vector-databases/03-qdrant-how-to.md) · [4. Operations and benchmarks](./03-vector-databases/04-operations-and-benchmarks.md) · [5. Staff project](./03-vector-databases/05-staff-project.md) | **Ready** |
| 4 | LlamaIndex | Loading, indexing and querying documents | Planned |
| 5 | **Agent SDKs** | [1. One task, four SDKs](./05-agent-sdks/01-one-task-four-sdks.md) · [2. Claude Agent SDK how-to](./05-agent-sdks/02-claude-agent-sdk-how-to.md) · [3. Staff project](./05-agent-sdks/03-staff-project.md) | **Ready** |
| 6 | Gateways | LiteLLM: routing, budgets, keys, fallbacks | Planned |
| 7 | Tracing and evals in practice | LangSmith, Langfuse and Phoenix set up on one app | Planned |
| 8 | Model serving | Ollama and vLLM | Planned |

---

## How to keep up without rewriting every month

*In this section*: habits that protect you from fast-moving libraries. Read it before you copy a tutorial.

- **Check the date and the major version** of any tutorial. Much LangChain code on the web was written for versions before 1.0 and no longer runs.
- **Pin exact versions**, and upgrade on purpose, with tests.
- **Check that the library knows your model.** A new model can need changes in the library before it works well. The [LangChain building blocks page](./01-langchain/01-building-blocks.md) shows a real case.
- **Look at the real request** at least once for every feature you use.
- **Read the migration guide before the changelog.** It tells you what will break.

---

## Navigation

**Next:** [LangChain 1: Building blocks](./01-langchain/01-building-blocks.md)

**Related:** [AI Engineering & Architecture](../ai-engineering-architecture/index.md) · [Build vs buy](../ai-engineering-architecture/03-ai-platforms-low-code-build-vs-buy.md) · [AI & Claude — Start Here](../index.md) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: sources on choosing between these tools.

- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents): why to start without a framework
- [Runtimes, frameworks and harnesses (LangChain docs)](https://docs.langchain.com/oss/python/concepts/products)
