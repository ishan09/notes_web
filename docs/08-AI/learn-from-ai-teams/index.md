---
title: Learn from AI Teams — Study Guide
slug: /AI/learn-from-ai-teams
---

# Learn from AI Teams — Study Guide

> **Before You Start**: this section assumes you know the basics from [LLM and Claude foundations](../cca-f-master-guide/01-llm-and-claude-foundations.md). Every abbreviation is explained in the [AI Glossary](../ai-glossary.md).

**What you will be able to do after this page**

- Name twelve teams whose public engineering work is worth studying, and say what each one teaches.
- Use a repeatable method to study any team's write-up: what they built, what broke, how they measured it, and what you would copy.
- Find where each lesson is explained in depth elsewhere on this site.

**How to read this page**: read *Why study real teams* and *How to study a team*, then use the map to pick a page. Each topic page has a card per team (what they built, the key ideas, numbers from their own write-ups, what to copy, what to be careful about), one runnable example and a short build exercise.

---

## Why study real teams

*In this section*: what case studies give you that textbooks don't, and the caveats.

Textbooks explain techniques; engineering write-ups show **which techniques survived contact with real users**, what they cost, and how the team knew they worked. The twelve below come from a widely shared list of "how these teams build, evaluate, deploy and scale AI systems". They are a good list: between them they cover the whole lifecycle of an AI system.

**Caveats**:

- Write-ups are partly marketing. Prefer posts with **measurements** (an eval, an A/B test, a before/after number) and treat unmeasured claims as hypotheses.
- Numbers belong to the team's data and scale. Re-measure on yours before copying a design.
- Products change fast. Each card says what was current when it was written and links the primary source so you can check what changed.

---

## How to study a team

*In this section*: a five-question method, and the "build one small system" approach.

For every write-up, answer five questions:

| Question | Why it matters |
|---|---|
| **1. What problem were they solving, at what scale?** | A design for 200 million queries a day is not a design for 200 a day |
| **2. What did they build?** The architecture, in one diagram | Forces you to understand it, not just recognise the words |
| **3. What broke, or what did they try first?** | The most useful part of any write-up is the approach that failed |
| **4. How did they measure it?** Evals, A/B tests, offline benchmarks | Without measurement it is an opinion |
| **5. What would I copy, and what wouldn't fit my situation?** | Turns reading into a decision you can defend in an interview |

**The approach that works best**: build **one small system** (for example, a support assistant that searches your own documents and uses one or two tools), then study each team **at the point where your system breaks**: retrieval quality (Perplexity), evaluation coverage (OpenAI), latency and cost (NVIDIA), orchestration (Anthropic, LangChain, Microsoft). The write-up then answers a question you actually have.

---

## The map: twelve teams, six topics

*In this section*: what each team is known for, which page covers it, and where the underlying technique is explained on this site.

```mermaid
flowchart LR
    B["Build<br/>context, agents, SDKs"] --> E["Evaluate<br/>evals, graders"]
    E --> D["Deploy<br/>search, voice, ML in production"]
    D --> S["Scale<br/>inference, cost"]
    S -.->|"production data<br/>feeds new evals"| E
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Teams that teach it |
|---|---|---|
| Build | Designing prompts, context, tools and agent workflows; choosing frameworks | Anthropic, LangChain, Microsoft, Vercel, Hugging Face, Cursor |
| Evaluate | Measuring quality before and after every change (evals, graders, A/B tests) | OpenAI, Cursor, Perplexity |
| Deploy | Running the system for real users: search, voice, fraud scoring | Perplexity, ElevenLabs, Stripe |
| Scale | Serving fast and cheaply at volume (inference optimisation, capacity) | NVIDIA, DeepMind |
| production data feeds new evals (dotted) | The flywheel: failures seen in production become new eval cases | All of them |

| Team | Known for | Page | The technique in depth |
|---|---|---|---|
| **Anthropic** | Context engineering; multi-agent research system | [Context engineering and agent orchestration](./01-context-engineering-and-agent-orchestration.md) | [CCA-F ch. 8](../cca-f-master-guide/08-context-engineering.md), [ch. 9](../cca-f-master-guide/09-agent-architecture.md) |
| **LangChain** | Agent orchestration with LangGraph | [Context engineering and agent orchestration](./01-context-engineering-and-agent-orchestration.md) | [CCA-F ch. 9 §9.8](../cca-f-master-guide/09-agent-architecture.md#98-agent-orchestration) |
| **Microsoft** | AutoGen and multi-agent systems (now Microsoft Agent Framework) | [Context engineering and agent orchestration](./01-context-engineering-and-agent-orchestration.md) | [CCA-F ch. 9 §9.6](../cca-f-master-guide/09-agent-architecture.md#96-multi-agent-architecture-explicitly-tested-coordinatorsubagent-hub-and-spoke) |
| **OpenAI** | Eval-driven development | [Eval-driven development](./02-eval-driven-development.md) | [CCA-F ch. 11](../cca-f-master-guide/11-evaluation.md), [evals deep dive](../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) |
| **Cursor** | AI coding agents: semantic search, a model trained with RL | [Coding agents and algorithm discovery](./03-coding-agents-and-algorithm-discovery.md) | [Coding agent walkthrough](../ai-engineering-architecture/11-ai-system-design-walkthroughs/03-coding-agent-platform.md) |
| **Google DeepMind** | AlphaEvolve: an evolutionary coding agent | [Coding agents and algorithm discovery](./03-coding-agents-and-algorithm-discovery.md) | [RL with verifiable rewards](../cca-f-master-guide/01-llm-and-claude-foundations.md#119-foundation-models-and-reinforcement-learning) |
| **Perplexity** | RAG and search architecture at web scale | [Search and RAG at scale](./04-search-and-rag-at-scale.md) | [CCA-F ch. 10](../cca-f-master-guide/10-rag-and-knowledge.md) |
| **Vercel** | The AI SDK for TypeScript apps | [App SDKs, open source and voice](./05-app-sdks-open-source-and-voice.md) | [Platforms and build vs buy](../ai-engineering-architecture/03-ai-platforms-low-code-build-vs-buy.md) |
| **Hugging Face** | The open-source model and dataset ecosystem | [App SDKs, open source and voice](./05-app-sdks-open-source-and-voice.md) | [Choosing an open-weight model](../ai-engineering-architecture/15-inference-capacity-planning.md#choosing-an-open-weight-model) |
| **ElevenLabs** | Voice agents | [App SDKs, open source and voice](./05-app-sdks-open-source-and-voice.md) | [Voice and multimodal systems](../ai-engineering-architecture/14-voice-and-multimodal-systems.md) |
| **Stripe** | AI-powered fraud detection (Radar) | [Production ML and inference](./06-production-ml-and-inference.md) | [Classic ML basics](../ai-engineering-architecture/18-classic-ml-basics-for-ai-engineers.md) |
| **NVIDIA** | Inference optimisation | [Production ML and inference](./06-production-ml-and-inference.md) | [Inference capacity planning](../ai-engineering-architecture/15-inference-capacity-planning.md) |

---

## A suggested order

*In this section*: the order to read the pages in if you are starting from zero.

1. **Context engineering and agent orchestration**: how modern AI systems are put together.
2. **Eval-driven development**: how you know any of it works. Read this before building anything serious.
3. **Search and RAG at scale**: the most common production pattern.
4. **App SDKs, open source and voice**: the tools you will actually build with.
5. **Coding agents and algorithm discovery**: agents with tight feedback loops.
6. **Production ML and inference**: what changes at scale, and where classic ML still wins.

---

## Further reading

*In this section*: where to find more write-ups like these.

- [Anthropic engineering blog](https://www.anthropic.com/engineering): agents, context, evals and tool design from the team that builds Claude
- [OpenAI cookbook](https://cookbook.openai.com/): runnable notebooks, including eval-driven system design
- [CCA-F enterprise case studies](../cca-f-master-guide/19-enterprise-case-studies.md) and [AI system design walkthroughs](../ai-engineering-architecture/11-ai-system-design-walkthroughs/index.md) on this site: worked designs in the same spirit
