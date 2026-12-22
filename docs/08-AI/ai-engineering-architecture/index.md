---
title: AI Engineering & Architecture
slug: /AI/ai-engineering
---

# AI Engineering & Architecture

> **Before You Start**: these pages are vendor-neutral and assume you know what an LLM (large language model) API call is. If not, read [LLM and Claude foundations](../cca-f-master-guide/01-llm-and-claude-foundations.md) first. Terms are explained in the [AI Glossary](../ai-glossary.md). For the whole AI section, including Claude-specific study guides, see [AI & Claude — Start Here](../index.md).

**What you will be able to do after this page**

- Tell the topic pages apart from the interview-prep pages in the sidebar.
- Follow a reading order where each page builds on the ones before it.
- Jump straight to the page for a question you have today.

**How to read this page**: the sidebar is in file order, which mixes interview-prep pages (00, 05, 08, 21) with topic pages and puts some evals pages apart. Use the order below instead. Each page opens with what you will be able to do and how to read it, and each section starts with an *In this section* note.

---

## Suggested reading order

*In this section*: the topic pages in an order where each one builds on the ones before, grouped into five stages. The page numbers match the sidebar.

| Stage | Order | Page | Read it to learn |
|---|---|---|---|
| **1. Foundations** | 1 | [01 Model topology and inference economics](./01-model-topology-and-inference-economics.md) | Model choice, cost maths, routing, cascades |
| | 2 | [20 Prompting techniques catalogue](./20-prompting-techniques-catalogue.md) | Every prompting technique, and defending prompts |
| | 3 | [02 Document parsing and ingestion](./02-document-parsing-and-ingestion-architecture.md) | Parsing, chunking, freshness, permissions |
| **2. Quality** | 4 | [06 LLMOps: release, evaluation and observability](./06-llmops-release-evaluation-and-observability.md) | Release manifests, CI (continuous integration) gates, canaries, tracing |
| | 5 | [09 Evals deep dive](./09-evals-deep-dive-tools-and-levers.md) | The eval loop: error analysis, judges, significance |
| | 6 | [09 Eval tools landscape](./09-evals-tools-landscape.md) | Which eval tool does what |
| | 7 | [12 Online evals, experiments and feedback loops](./12-online-evals-experiments-and-feedback-loops.md) | A/B tests, feedback, the data flywheel |
| | 8 | [13 Fine-tuning, distillation and synthetic data](./13-fine-tuning-distillation-and-synthetic-data.md) | When and how to train |
| **3. Scale** | 9 | [10 Caching for LLM systems](./10-caching-for-llm-systems.md) | Five caching levels and when each pays |
| | 10 | [15 Inference capacity planning](./15-inference-capacity-planning.md) | Concurrency, GPU memory, rate limits |
| | 11 | [17 Agent memory design](./17-agent-memory-design.md) | What agents remember and how |
| | 12 | [14 Voice and multimodal systems](./14-voice-and-multimodal-systems.md) | Speech, images and latency budgets (optional) |
| **4. Risk and organisation** | 13 | [16 Red teaming and responsible AI](./16-red-teaming-and-responsible-ai.md) | Attacking your own system, bias, model cards |
| | 14 | [04 AI governance and control plane](./04-ai-governance-and-control-plane.md) | Gateways, PII (personally identifiable information), injection, audit |
| | 15 | [07 Data rights, residency and agent autonomy](./07-data-rights-residency-and-agent-autonomy.md) | Lineage, residency, agent limits |
| | 16 | [03 AI platforms, low-code and build vs buy](./03-ai-platforms-low-code-build-vs-buy.md) | Build vs buy, platforms, TCO (total cost of ownership) |
| **5. Operations** | 17 | [22 Production runbook for AI systems](./22-production-runbook-for-ai-systems.md) | Deploying, alerting, incidents, durable workers, recovery |
| | 18 | [23 AIOps: using AI to run IT systems](./23-aiops-using-ai-to-run-it-systems.md) | Alert grouping, log patterns, diagnosis, safe automated fixes |
| **Background** | any time | [18 Classic ML basics](./18-classic-ml-basics-for-ai-engineers.md) | Machine learning (ML) metrics, thresholds, small models |

---

## Interview and assessment preparation

*In this section*: the pages that train you to answer questions, in the order to use them once you know the topics.

| Order | Page | What it is |
|---|---|---|
| 1 | [00 Assessment playbook](./00-assessment-playbook.md) | What is tested, study split, how to answer |
| 2 | [11 AI system design walkthroughs](./11-ai-system-design-walkthroughs/index.md) | Six full designs, interview style |
| 3 | [05 Timed scenario drills](./05-timed-scenario-drills.md) | Short scenarios under time pressure |
| 4 | [08 Assessment question bank](./08-assessment-question-bank.md) | Questions by domain with model answers |
| 5 | [21 Assessment scenario bank](./21-assessment-scenario-bank.md) | 26 longer cases with model answers and follow-up twists |
| 6 | [19 Portfolio projects and staying current](./19-portfolio-projects-and-staying-current.md) | Projects to build and how to keep up |

---

## Quick lookup: I need to…

*In this section*: jump straight to a page from a question you have today.

| I need to… | Go to |
|---|---|
| Cut the LLM bill | [01 Cost optimization](./01-model-topology-and-inference-economics.md#cost-optimization-playbook), [10 Caching](./10-caching-for-llm-systems.md) |
| Fix wrong or stale RAG (retrieval-augmented generation) answers | [06 Diagnosing wrong answers](./06-llmops-release-evaluation-and-observability.md#diagnosing-wrong-answers), [02 Freshness](./02-document-parsing-and-ingestion-architecture.md#freshness--incremental-ingestion-and-deletes) |
| Prove a prompt change is better | [09 Evals deep dive](./09-evals-deep-dive-tools-and-levers.md), [12 Online evals](./12-online-evals-experiments-and-feedback-loops.md) |
| Handle 429 rate-limit errors or plan GPU capacity | [15 Inference capacity planning](./15-inference-capacity-planning.md) |
| Handle an incident in an AI system | [22 Incident runbooks](./22-production-runbook-for-ai-systems.md#five-incident-runbooks) |
| Make a background agent survive a crash | [22 Durable agent workers](./22-production-runbook-for-ai-systems.md#durable-agent-workers) |
| Set alerts for answer quality | [22 Service targets](./22-production-runbook-for-ai-systems.md#service-targets-and-error-budgets) |
| Cut alert noise, or judge an AIOps product | [23 Grouping alerts](./23-aiops-using-ai-to-run-it-systems.md#grouping-alerts-from-hundreds-to-one), [23 Proving that it works](./23-aiops-using-ai-to-run-it-systems.md#proving-that-it-works) |
| Build a workflow that waits days for approval | [LangGraph: persistence and interrupts](../frameworks-and-tools/02-langgraph/02-persistence-and-interrupts.md), [staff project: Contract Desk](../frameworks-and-tools/02-langgraph/04-staff-project.md) |
| Choose, tune or operate a vector database | [Vector databases: choosing one](../frameworks-and-tools/03-vector-databases/01-choosing-and-first-search.md), [operations and benchmarks](../frameworks-and-tools/03-vector-databases/04-operations-and-benchmarks.md), [staff project: Tenant Search](../frameworks-and-tools/03-vector-databases/05-staff-project.md) |
| Choose an agent SDK, or build an agent that edits code | [One task, four SDKs](../frameworks-and-tools/05-agent-sdks/01-one-task-four-sdks.md), [Claude Agent SDK how-to](../frameworks-and-tools/05-agent-sdks/02-claude-agent-sdk-how-to.md), [staff project: Repo Keeper](../frameworks-and-tools/05-agent-sdks/03-staff-project.md) |
| Build with LangChain, or choose a framework | [Frameworks & Tools](../frameworks-and-tools/index.md) |
| Build a portfolio project that handles money safely | [Staff project: Returns Desk](../frameworks-and-tools/01-langchain/04-staff-project.md) |
| Stop prompt injection | [20 Defensive prompt engineering](./20-prompting-techniques-catalogue.md#defensive-prompt-engineering), [04 Defence in depth](./04-ai-governance-and-control-plane.md#prompt-injection--defence-in-depth) |
| Decide whether to fine-tune | [01 Prompt vs RAG vs fine-tuning](./01-model-topology-and-inference-economics.md#prompt-vs-rag-vs-fine-tuning), [13 Fine-tuning](./13-fine-tuning-distillation-and-synthetic-data.md) |
| Keep EU data in the EU | [07 Residency](./07-data-rights-residency-and-agent-autonomy.md#residency-applies-to-derived-data-too) |
