# AI Engineering Assessment Playbook — AI Engineer and AI Architect Tracks

> **New to the vocabulary?** Abbreviations and key terms ([RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), [ANN](../ai-glossary.md#ann-approximate-nearest-neighbour) (Approximate Nearest Neighbour), [BM25](../ai-glossary.md#bm25-best-matching-25) (Best Matching 25 — keyword relevance scoring), [RRF](../ai-glossary.md#rrf-reciprocal-rank-fusion) (Reciprocal Rank Fusion), [TTFT](../ai-glossary.md#ttft-time-to-first-token) (Time To First Token), [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information)…) are explained in the [AI Glossary](../ai-glossary.md).

> **Before You Start**: This page turns a six-domain AI engineering assessment playbook into a study plan, with links to the right notes on this site. It focuses on two roles: **AI Software Engineer** (builds RAG pipelines and agent workflows) and **AI Architect** (designs scalable multi-agent enterprise blueprints).

**In 3 sentences**:
- These assessments test **applied judgment**, not theory: choosing a pattern under latency, cost and privacy constraints, designing end-to-end systems (data, evals, governance), and making trade-offs quickly without looking things up.
- The six domains are the same for every role, but the **angle changes**: the engineer is tested on how to build it (schemas, chunking, evals), the architect on how it fits together at enterprise scale (model topology, orchestration, control plane).
- Spend the most time on Modern AI Patterns (25%) and Data Tooling (20%), and practise timed scenario questions until "constraint first, simplest solution that works" is a reflex.

**What you will be able to do after this page**

- Say what a scenario-based AI engineering assessment tests, and why theory-heavy preparation fails.
- Name the six domains and how the engineer and architect angles differ in each.
- Plan four weeks of study using the effort split and the page links on this site.
- Apply a four-step lens to any scenario question: constraint, simplest fix, governance, pacing.

**How to read this page**: read it top to bottom once to set up your plan, then come back to *Where to Study Each Domain* as your index and to *Test-Day Decision Lens* just before the exam. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [What the Assessment Tests](#what-the-assessment-tests)
2. [The Six Domains by Role](#the-six-domains-by-role)
3. [Study Effort Split](#study-effort-split)
4. [Where to Study Each Domain on This Site](#where-to-study-each-domain-on-this-site)
5. [Four-Stage Study Plan](#four-stage-study-plan)
6. [Test-Day Decision Lens](#test-day-decision-lens)
7. [Self-Check Before the Exam](#self-check-before-the-exam)

---

## What the Assessment Tests

*In this section*: what the assessment is, what people wrongly prepare for, and what it really measures. Read this first; it changes how you study everything else.

**What**: A proctored, timed assessment of scenario-based questions. Each question embeds a real enterprise bottleneck (cost blow-up, latency target, PII exposure, hallucinations, scale) and asks what you would do.

**Why experienced engineers still stumble**: they prepare for the wrong test.

| What people prepare for | What is actually tested |
|---|---|
| Model theory: transformer math, research papers | **Applied judgment**: picking a pattern under latency and cost limits |
| Isolated demos: a single-prompt chatbot | **End-to-end systems**: data pipelines, evaluations, governance |
| Deep knowledge of one framework | **Framework-neutral decisions**: timed trade-offs without searching |

**How to respond**: study patterns and trade-offs, not APIs. For every technique, be able to say *when you would not use it*.

---

## The Six Domains by Role

*In this section*: the six domains on one diagram, with the engineer's and the architect's angle side by side. Use it to see which half of each domain matters for your role.

```mermaid
flowchart TB
    subgraph D1["1. Gen AI Foundations"]
        direction LR
        E1["Engineer: model & token sizing"] ~~~ A1["Architect: model topology"]
    end
    subgraph D2["2. Prompt Fluency"]
        direction LR
        E2["Engineer: structured schemas"] ~~~ A2["Architect: system guardrails"]
    end
    subgraph D3["3. Data Tooling & Automation"]
        direction LR
        E3["Engineer: chunking & pipelines"] ~~~ A3["Architect: ingestion architecture"]
    end
    subgraph D4["4. Modern AI Patterns"]
        direction LR
        E4["Engineer: RAG, agents & evals"] ~~~ A4["Architect: agent orchestration"]
    end
    subgraph D5["5. AI Platform & Low-Code"]
        direction LR
        E5["Engineer: rapid prototyping"] ~~~ A5["Architect: enterprise stack fit"]
    end
    subgraph D6["6. Risk & Governance"]
        direction LR
        E6["Engineer: PII & injection handling"] ~~~ A6["Architect: control plane design"]
    end
    D1 ~~~ D2 ~~~ D3 ~~~ D4 ~~~ D5 ~~~ D6
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| 1–6 boxes | The six skill areas (domains) the assessment covers |
| Engineer: … | What an AI engineer is expected to do in that domain (hands-on building) |
| Architect: … | What an AI architect is expected to decide in that domain (system-level design) |
| Invisible links | Layout only; the domains have no order |

| Domain | AI Engineer is asked... | AI Architect is asked... |
|---|---|---|
| 1. Gen AI Foundations | Which model size fits? How many tokens will this cost? | Hosted or self-hosted? One model or a routed tier of models? |
| 2. Prompt Fluency | How do you get reliable [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) out? | Where do guardrails sit in the system, and who owns them? |
| 3. Data Tooling & Automation | How do you parse, chunk and embed these documents? | How does ingestion scale, stay fresh and respect permissions? |
| 4. Modern AI Patterns | Build RAG, tool calling and an eval set | Orchestrate multiple agents with state, failure handling and cost limits |
| 5. AI Platform & Low-Code | Prototype quickly with a platform or low-code tool | Does it fit the enterprise stack? Build or buy? |
| 6. Risk & Governance | Redact PII, defend against prompt injection in code | Design the control plane: gateway, policy, audit, compliance |

(The engineering manager track tests the same domains through inference economics, quality rubrics, data readiness, eval gates, build vs buy and compliance audits. Those topics appear on these pages too.)

---

## Study Effort Split

*In this section*: how much of your study time each domain deserves, and why patterns and data get almost half. Use it to budget your weeks.

```mermaid
pie showData
    title Recommended study effort (%)
    "Modern AI Patterns (RAG, agents, evals)" : 25
    "Data Tooling & Automation" : 20
    "Gen AI Foundations" : 15
    "Prompt Fluency" : 15
    "Risk & Governance" : 15
    "AI Platform & Low-Code" : 10
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Modern AI Patterns (RAG, agents, evals) | Retrieval-augmented generation (RAG), agents with tools and evaluation: the largest share because most scenario questions use them |
| Data Tooling & Automation | Parsing, chunking, embeddings and ingestion pipelines |
| Gen AI Foundations | Tokens, context windows, model choice and cost |
| Prompt Fluency | Writing clear prompts and structured output contracts |
| Risk & Governance | PII (personally identifiable information), prompt injection, audit and policy |
| AI Platform & Low-Code | Build vs buy, managed platforms and low-code tools |
| Numbers | Suggested percentage of study time; they add up to 100 |

**Why this split**: patterns and data together are almost half the weight because most production failures (bad retrieval, stale data, unevaluated changes) happen there, not in the model.

---

## Where to Study Each Domain on This Site

*In this section*: a map from each domain to the pages on this site that teach it, at core level and at architect level. Treat it as the index for your study plan.

| Domain | Core notes | Architect-level notes |
|---|---|---|
| 1. Gen AI Foundations | [LLM foundations](../cca-f-master-guide/01-llm-and-claude-foundations.md), [performance and cost](../cca-f-master-guide/14-performance-and-cost.md) | [Model topology and inference economics](./01-model-topology-and-inference-economics.md) |
| 2. Prompt Fluency | [Prompt engineering](../cca-f-master-guide/03-prompt-engineering.md), [structured outputs](../cca-f-master-guide/04-structured-outputs.md) | [Governance and control plane](./04-ai-governance-and-control-plane.md) (guardrail placement) |
| 3. Data Tooling & Automation | [RAG and knowledge](../cca-f-master-guide/10-rag-and-knowledge.md) (chunking, embeddings) | [Document parsing and ingestion architecture](./02-document-parsing-and-ingestion-architecture.md) |
| 4. Modern AI Patterns | [Tool use](../cca-f-master-guide/05-tool-use.md), [agent architecture](../cca-f-master-guide/09-agent-architecture.md), [evaluation](../cca-f-master-guide/11-evaluation.md) | [Architecture patterns](../cca-f-master-guide/15-architecture-patterns.md), [decision trees](../cca-f-master-guide/23-decision-trees.md) |
| 5. AI Platform & Low-Code | [Amazon Bedrock](../../05-aws/ai/01-amazon-bedrock.md) | [AI platforms, low-code and build vs buy](./03-ai-platforms-low-code-build-vs-buy.md) |
| 6. Risk & Governance | [LLM security](../cca-f-master-guide/13-security.md) | [Governance and control plane](./04-ai-governance-and-control-plane.md), [secure coding at scale](../../12-security/01-secure-coding-standards-at-scale.md) |
| LLMOps (cuts across 1, 4 and 5) | [CCA-F evaluation](../cca-f-master-guide/11-evaluation.md) | [LLMOps — release, evaluation and observability](./06-llmops-release-evaluation-and-observability.md) |
| Data rights and autonomy (cuts across 3 and 6) | [LLM security](../cca-f-master-guide/13-security.md) | [Data rights, residency and agent autonomy](./07-data-rights-residency-and-agent-autonomy.md) |
| Practice | [CCA-F scenario bank](../cca-f-master-guide/21-scenario-bank.md) | [Timed scenario drills](./05-timed-scenario-drills.md), [assessment question bank](./08-assessment-question-bank.md), [assessment scenario bank](./21-assessment-scenario-bank.md) |

---

## Four-Stage Study Plan

*In this section*: a four-week plan, one stage per week, with a small build project for each stage. Follow it if you want a ready-made schedule.

```mermaid
flowchart LR
    S1["Stage 1<br/>Foundations & prompts<br/>token economics,<br/>structured JSON contracts"] --> S2["Stage 2<br/>Data & tooling<br/>parsing, chunking,<br/>embeddings, ingestion"]
    S2 --> S3["Stage 3<br/>RAG, agents & evals<br/>hybrid search, tool calling,<br/>eval metrics"]
    S3 --> S4["Stage 4<br/>Platforms & governance<br/>low-code trade-offs, security,<br/>timed drills"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Stage 1 Foundations & prompts | Learn token costs and how to get reliable JSON (JavaScript Object Notation) output |
| Stage 2 Data & tooling | Turn raw documents into searchable chunks and embeddings |
| Stage 3 RAG, agents & evals | Combine search, tool calling and measurement into working systems |
| Stage 4 Platforms & governance | Choose platforms, secure the system, then practise under time pressure |
| Arrows | Do the stages in order; each builds on the one before |

Each stage is roughly a week if you study part-time. For each stage:

1. **Read** the linked notes (what and why).
2. **Build** a small piece (how). Suggested mini-projects:
   - Stage 1: a script that estimates the monthly cost of a workload for three models, and returns schema-validated JSON with a retry loop.
   - Stage 2: an ingestion job that parses PDFs (including a table), chunks them with metadata and re-indexes only changed files.
   - Stage 3: hybrid search + reranking over that index, one agent with two tools, and a 30-question eval set with a pass threshold.
   - Stage 4: put a gateway in front of it with PII redaction, rate limits, audit logs and a cost budget; then do the drills.
3. **Drill**: answer 5–10 scenario questions against the clock and write down *why* the wrong options are wrong.

---

## Test-Day Decision Lens

*In this section*: a four-step routine for answering any scenario question, plus rules of thumb that remove wrong options quickly. Re-read it the day before the exam.

**Scenario first, theory second.** Every question hides an operational constraint. Solve that first.

```mermaid
flowchart TD
    Q["Read the scenario"] --> C["1. Spot hidden constraints<br/>latency target? token cost? privacy/PII?<br/>scale? data freshness? regulation?"]
    C --> S["2. Prefer the simplest fix<br/>prompt → RAG → tools/agent → fine-tune<br/>(only move right when the left fails)"]
    S --> G["3. Check the governance angle<br/>PII masking, audit logs,<br/>hallucination controls, human review"]
    G --> P["4. Protect pacing<br/>time-box, mark, move on"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Read the scenario | Start of every question |
| Spot hidden constraints | Find the requirement that rules options out: latency, cost, privacy, scale, freshness or regulation |
| Prefer the simplest fix | Try options left to right (prompt, then RAG, then tools or an agent, then fine-tuning) and move right only if the left one cannot work |
| Check the governance angle | Make sure the answer handles PII, audit logs, made-up answers and human review |
| Protect pacing | Do not overrun: set a time limit, mark the question and move on |

Rules of thumb that eliminate wrong answers fast:
- **Reject over-engineering.** If better prompting or retrieval solves it, fine-tuning or a multi-agent system is wrong.
- **Knowledge problem → RAG. Behaviour/format problem → prompting, then fine-tuning.**
- **Measure before optimizing.** An answer that adds evaluation before changing models usually beats one that changes models blindly.
- **Deterministic beats probabilistic for hard rules.** Permissions, PII redaction and spend limits belong in code or a gateway, not in a prompt.
- **Cheapest model that passes the eval** — not the biggest model.

### Worked example — applying the lens to one question

> *"A support chatbot built on a large model costs $40k/month and answers 92% of questions correctly. Leadership wants costs halved without losing quality. What do you do first?"*
> A. Fine-tune a smaller model on past tickets · B. Build an eval set from real tickets, test a smaller model (and prompt caching) against it, and route the traffic that passes · C. Switch to a self-hosted open-weight model · D. Add "be concise" to the prompt

1. **Hidden constraints**: cost (halve it) *and* a quality bar (keep 92%). No privacy or residency constraint is mentioned, so self-hosting has no reason to exist here.
2. **Simplest fix**: measure first, then use cheap levers (a smaller model for easy traffic, caching of the stable prompt). That is **B**.
3. **Governance check**: B keeps an eval gate, so quality is proven before the switch.
4. **Why the others are wrong**: *A* jumps to fine-tuning without proving that prompting plus a smaller model fails. *C* adds GPU operations with no residency requirement and unknown savings at this volume. *D* cuts output tokens a little but does not reach 50% and is not measured.

This is the pattern behind most questions: name the constraint, eliminate options that are over-engineered or unmeasured, and pick the one that proves quality before changing anything.

---

## Self-Check Before the Exam

*In this section*: questions you should be able to answer without notes, with a worked model answer for the cost question. Use it to decide whether you are ready.

You are ready when you can answer these without notes:

1. Estimate the monthly cost of 1M requests at 2,000 input and 300 output tokens on two different model tiers.
2. Explain when you would self-host an open-weight model, and what it costs you operationally.
3. Choose a chunking strategy for contracts vs FAQs vs code, and justify it.
4. Design ingestion that keeps a vector index fresh and enforces document permissions.
5. Pick RAG metrics (retrieval and generation) and set a release gate.
6. Decide build vs buy for an internal assistant, and say what would change your mind.
7. Draw an AI gateway / control plane and list what it enforces.
8. Map a use case to EU AI Act risk levels and to the [OWASP](../ai-glossary.md#owasp-open-worldwide-application-security-project) (Open Worldwide Application Security Project) Top 10 for [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) applications.

**Model answer for question 1** (illustrative prices — check the provider's pricing page for real ones):

```
Volume: 1,000,000 requests × 2,000 input = 2,000M input tokens
        1,000,000 requests ×   300 output =   300M output tokens

Large tier  ($3 in / $15 out per 1M tokens):
  2,000 × $3  = $6,000   +   300 × $15 = $4,500   → ≈ $10,500 / month
Small tier  ($0.25 in / $1.25 out per 1M tokens):
  2,000 × $0.25 = $500   +   300 × $1.25 = $375   → ≈ $875 / month
```

Then say what changes the number: prompt caching (a cached prefix is billed at a fraction of the normal input price), batch processing for offline work (about half price on major providers), and routing only the hard share of traffic to the large tier. The full method is in [Cost Math — Worked Example](./01-model-topology-and-inference-economics.md#cost-math--worked-example).

---

## Navigation

**Next:** [Model topology and inference economics](./01-model-topology-and-inference-economics.md)

**Related:** [CCA-F Full Study Guide](../cca-f-master-guide/README.md) · [Free AI learning resources](../free-ai-courses.md)

---

## Further reading

*In this section*: outside reading that backs up this page, official documentation first.

Curated outside reading for this page — official docs first, then independent write-ups.

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Building effective AI agents](https://www.anthropic.com/research/building-effective-agents) — workflows vs agents, and the five composable patterns (chaining, routing, parallelisation, orchestrator-workers, evaluator-optimiser)
- [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) — treating the context window as a scarce budget: compaction, note-taking, just-in-time retrieval, sub-agents
- [Models overview (Claude docs)](https://platform.claude.com/docs/en/models/overview) — current model families, context windows and pricing to compare tiers

**OpenAI — useful to compare approaches**

- [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/) — OpenAI's take on when to build an agent, single vs multi-agent, and guardrails
- [API deployment checklist (OpenAI docs)](https://developers.openai.com/api/docs/guides/deployment-checklist) — a go-live checklist covering evals, safety, rate limits and monitoring

**Independent practitioners, papers and standards**

- [Eugene Yan — Patterns for building LLM-based systems & products](https://eugeneyan.com/writing/llm-patterns/) — evals, RAG (retrieval-augmented generation), fine-tuning, caching, guardrails, defensive UX and feedback in one catalogue
- [What we learned from a year of building with LLMs](https://applied-llms.org/) — tactical, operational and strategic lessons from six practitioners
- [Chip Huyen — Building LLM applications for production](https://huyenchip.com/2023/04/11/llm-engineering.html) — ambiguity, cost, latency and composing tasks — prototype-to-production problems
- [Martin Fowler site — Emerging patterns in building GenAI products](https://martinfowler.com/articles/gen-ai-patterns/) — RAG, guardrails, evals and fine-tuning described as engineering patterns
- [Latent Space — The rise of the AI engineer](https://latent.space/p/ai-engineer/) — what the AI-engineer role is and how it differs from ML (machine learning) engineering
