# AI System Design Walkthroughs

> **Before You Start**: this page puts the rest of the section together into **interview-style designs**. It assumes the building blocks are familiar, or at least that you know where they are explained:
> - [RAG and knowledge](../../cca-f-master-guide/10-rag-and-knowledge.md): retrieval, hybrid search, reranking, metadata, citations
> - [Model topology and inference economics](../01-model-topology-and-inference-economics.md): cost maths, routing and cascades
> - [Evals deep dive](../09-evals-deep-dive-tools-and-levers.md), [LLMOps release and observability](../06-llmops-release-evaluation-and-observability.md), [Caching](../10-caching-for-llm-systems.md), [Governance and control plane](../04-ai-governance-and-control-plane.md)
>
> **New to the vocabulary?** Terms such as [RAG](../../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), [QPS](../../ai-glossary.md#qps--rps-queries--requests-per-second) (Queries Per Second), [p95](../../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile latency) and [SLO](../../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective) are in the [AI glossary](../../ai-glossary.md).

**Why this page exists.** GenAI system-design rounds are now a standard part of AI engineer interviews. Common
prompts are a support chatbot, document Q&A, a coding agent and a voice assistant. At **staff** level the
diagram is the easy part. What interviewers listen for is whether you **lead the trade-off discussion**: cost per
token, latency, risk, how you would know it works, and what breaks at ten times the scale.

**What you will be able to do after this page**

- Run a 45-minute AI system design interview with a fixed nine-step plan.
- Do back-of-envelope maths that turns user numbers into requests per second, tokens and dollars.
- Say what separates a staff-level answer from a senior one.
- Pick the design page that matches an interview prompt.

**How this section is organised.** This page holds the framework, the maths and what a staff answer looks like. Each of the six designs has its own page, listed under [The six designs](#the-six-designs). Further topics are tracked in the
[Staff AI Engineer TODO](../../../00-root/AI_STAFF_ENGINEER_TODO.md).

---

## Table of Contents

1. [The framework: a 45-minute plan](#the-framework-a-45-minute-plan)
2. [Back-of-envelope maths for LLM systems](#back-of-envelope-maths-for-llm-systems)
3. [What separates a staff answer](#what-separates-a-staff-answer)
4. [The six designs](#the-six-designs)
5. [Further reading](#further-reading)

---

## The framework: a 45-minute plan

*In this section*: the nine steps to walk through out loud, with the time for each. Every design page follows this order.

**What.** A fixed sequence of steps you walk through out loud, so you cover everything an interviewer scores,
in an order that lets later decisions follow from earlier ones.

**Why.** Candidates usually fail AI design rounds in one of two ways. Some jump straight to "vector DB + LLM"
before they know what "good" means. Others run out of time before evaluation and rollout, which is exactly where
staff-level signal lives.

```mermaid
flowchart LR
    A["1 Restate the product"] --> B["2 Requirements and non-goals"]
    B --> C["3 Back-of-envelope numbers"]
    C --> D["4 Architecture"]
    D --> E["5 Eval plan"]
    E --> F["6 Rollout"]
    F --> G["7 Failure modes"]
    G --> H["8 What breaks at 10x"]
    H --> I["9 Trade-off summary"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Restate the product | User, task, risk, source of truth — in your own words |
| Requirements and non-goals | Functional, quality, latency, cost, compliance; and what you will *not* build |
| Back-of-envelope numbers | Traffic, tokens per request, $ per month, latency budget |
| Eval plan | How you will know it works: offline before launch, online after |
| Rollout | Shadow → assist mode → canary → full, with rollback triggers |
| What breaks at 10x | Rate limits, cost, latency, data freshness, operations at ten times the load |

| Step | Time | What to say | Questions to ask the interviewer |
|---|---|---|---|
| 1. Restate the product | 3 min | Who the user is, what task they do, what happens if the AI is wrong, where the truth lives | "Who is the user?", "What does a wrong answer cost?", "What is the source of truth?" |
| 2. Requirements and non-goals | 5 min | Functional scope; quality bar; latency target; cost ceiling; compliance (PII, residency); explicit non-goals | "Is there a budget per conversation?", "Which regions and regulations?" |
| 3. Numbers | 5 min | Users → requests → QPS (average and peak) → tokens per request → $ per month; latency budget per step | "How many users? How often do they ask?" |
| 4. Architecture | 12 min | Components, data flow, model choice, where state lives, how tools and permissions work | — |
| 5. Eval plan | 7 min | Golden set, metrics, release gate; online metrics and feedback | "What does success mean to the business?" |
| 6. Rollout | 3 min | Shadow, assist mode, canary, kill switch | — |
| 7. Failure modes | 4 min | Hallucination, stale data, injection, outages, cost runaway — and the control for each | — |
| 8. 10× scale | 3 min | What hits a limit first and how you would change the design | — |
| 9. Trade-offs | 3 min | The 3–4 decisions you made, what you gave up, and what would change your mind | — |

**How to use it.** You do not need to say every row in full. You *do* need to show that you thought about each
one. When time is short, compress the architecture and protect the eval plan and trade-offs.

---

## Back-of-envelope maths for LLM systems

*In this section*: the quick estimates interviewers expect, with formulas and a worked example.

**What.** Quick estimates that turn "10 million users" into requests per second, tokens and dollars.

**Why.** Cost and latency are usually what decide an LLM design, and interviewers expect you to produce them in
about two minutes. The numbers need to be roughly right, not exact.

**The chain:**

```text
users  ×  share who use the feature  ×  sessions per month  ×  model calls per session
       = model calls per month
calls per month ÷ (30 × 86,400)                              = average QPS     (peak ≈ 3–10× average)
tokens per call = system prompt + tools + retrieved context + history + user message   (input)
                + answer (+ thinking)                                                    (output)
$ per call      = uncached input × input price + cached input × cache-read price + output × output price
```

**Rules of thumb** (check current prices at design time; see [§1.2.1 of CCA-F ch. 1](../../cca-f-master-guide/01-llm-and-claude-foundations.md#121-families-and-positioning)):

| Fact | Why it matters |
|---|---|
| Output tokens cost ~5× input tokens and are generated one at a time | Long answers cost money **and** latency; cap them |
| Cached input costs ~10% of normal input | A stable system prompt plus tools can be nearly free on repeat calls ([caching](../10-caching-for-llm-systems.md)) |
| Retrieved context is usually the biggest input item | Reranking to fewer, better chunks cuts cost and improves quality ([§10.7](../../cca-f-master-guide/10-rag-and-knowledge.md#107-reranking)) |
| Model tiers differ by ~20–40× in price | Model choice and routing dominate cost ([cascading](../../cca-f-master-guide/01-llm-and-claude-foundations.md#when-does-cascading-pay-off)) |
| Time to first token ≈ input processing; total time ≈ TTFT + output tokens ÷ speed | Streaming hides most of the wait; long outputs cannot be hidden |

---

## What separates a staff answer

*In this section*: senior and staff answers side by side, so you can hear the difference.

| Senior answer | Staff answer |
|---|---|
| Draws a good RAG diagram | Starts from **what a wrong answer costs** and designs the controls around it |
| Picks a model | Picks a model **with a number**: "Sonnet at ~$29K/month; Haiku would be ~$1.5K but fails our eval on policy questions" |
| "We'll evaluate it" | Names the **golden set, metrics, release gate, and the online metric** the business cares about |
| Ships it | Plans **assist mode → canary → full**, with rollback triggers and a kill switch |
| Handles errors | Lists **failure modes with an owner and a control** for each |
| Scales it | Says **what breaks first at 10×** and what they would change |
| Describes the system | Summarises **the trade-offs made and what would change their mind** |
| Thinks about this team | Thinks about **reuse**: "the retrieval service and eval harness become a platform for the next three assistants" |

The leadership side of the role (AI design docs, the paved-road platform, eval culture, AI incidents, saying no) is on
[Leading AI engineering at staff level](../../../06-leadership/06-leading-ai-engineering-at-staff-level.md).

---

## The six designs

*In this section*: the six worked designs, each with its interview prompt and a link to its page. Pick the one closest to your interview prompt.

Each design walks through all nine steps and ends with follow-up questions and answers. Each page then adds a tested worked example in Python, the variants an interviewer may switch to, common mistakes, a self-check and its own further reading (real-world write-ups, how-to guides and practice). Work through them in order the first time: later designs assume the patterns from earlier ones (routing and evals in Design 1, permission-aware retrieval in Design 2).

### Design 1: Customer-support copilot

> **Prompt.** "Design a customer-support assistant for a SaaS company with 10 million users. It should answer
> questions from our help-centre articles and account data, and hand off to a human when needed."

→ **[Read Design 1](./01-customer-support-copilot.md)**

### Design 2: Enterprise document Q&A

> **Prompt.** "Design an assistant that answers employees' questions from their company's documents —
> PDFs with tables, scanned pages and charts — for a B2B SaaS product used by hundreds of companies. Users
> must only ever see answers from documents they are allowed to open."

→ **[Read Design 2](./02-enterprise-document-qa.md)**

### Design 3: Coding-agent platform

> **Prompt.** "Design an internal platform where engineers hand small coding tasks to an AI agent — fix this bug,
> add tests, bump this dependency — and get back a pull request. 2,000 engineers, hundreds of repositories."

→ **[Read Design 3](./03-coding-agent-platform.md)**

### Design 4: Document-extraction pipeline

> **Prompt.** "An insurance company receives 2 million invoices and claim forms a month: PDFs, scans and phone
> photos. Today people type the fields into the finance system by hand. Design a system that extracts the fields
> automatically."

→ **[Read Design 4](./04-document-extraction-pipeline.md)**

### Design 5: Internal AI gateway

> **Prompt.** "We are a 40,000-person company. About 150 internal apps call LLMs directly, through several
> providers and with their own API keys. Nobody knows the total spend, sensitive data goes who knows where, and an
> outage at one provider breaks things. Design the platform that fixes this."

→ **[Read Design 5](./05-internal-ai-gateway.md)**

### Design 6: Voice assistant for a contact centre

> **Prompt.** "An airline gets 1 million phone calls a month: flight status, changes and rebooking after
> disruptions. Design an AI voice agent that answers the phone, solves what it can and hands the rest to people."

→ **[Read Design 6](./06-voice-assistant-contact-centre.md)**

---

## Further reading

*In this section*: the write-ups the designs draw on, grouped by topic.

- [Anthropic: Building effective agents](https://www.anthropic.com/research/building-effective-agents) — workflows vs agents; why the support copilot is a workflow
- [Chip Huyen: Building a generative AI platform](https://huyenchip.com/2024/07/25/genai-platform.html) — the components every design here reuses: gateway, context, guardrails, cache, observability
- [Eugene Yan: Patterns for building LLM-based systems and products](https://eugeneyan.com/writing/llm-patterns/) — evals, RAG, guardrails, defensive UX, user feedback
- [applied-llms.org: What we learned from a year of building with LLMs](https://applied-llms.org/) — practitioner lessons on evals, RAG and operations
- [Hamel Husain: Your AI product needs evals](https://hamel.dev/blog/posts/evals/) — building the eval loop described in Step 5
- [GenAI system design interview: worked examples and framework](https://myengineeringpath.dev/genai-engineer/system-design-interview/) — more practice prompts and a senior/staff framing
- [DataTalks.Club: LLM system design interview](https://datatalks.club/wiki/llm-system-design-interview) — restating the product (user, task, risk, source of truth) and common prompts
- [a16z: Emerging architectures for LLM applications](https://a16z.com/emerging-architectures-for-llm-applications/) — the reference stack most designs start from

---

**Next:** [Design 1: Customer-support copilot](./01-customer-support-copilot.md)
