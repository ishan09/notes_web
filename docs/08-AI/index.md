---
title: AI & Claude — Start Here
slug: /AI
---

# AI & Claude — Start Here

> **Before You Start**: no AI background is needed. Every abbreviation is spelled out on first use and explained in the [AI Glossary](./ai-glossary.md). If you have never used a large language model (LLM) API, start with [LLM and Claude foundations](./cca-f-master-guide/01-llm-and-claude-foundations.md).

**What you will be able to do after this page**

- Say what each of the five sub-sections is for and which one to open first.
- Pick a reading track for your goal: learning Claude, becoming a production AI engineer, or preparing for interviews.
- Find the glossary and free courses when you meet an unfamiliar term.

**How to read this page**: read *The five sub-sections*, then pick **one** track and follow it in order. Each page in a track opens with what you will be able to do and a "How to read this page" note, and every section starts with a short *In this section* note, so you can skip what you already know.

---

## The five sub-sections

*In this section*: what each part of the AI section covers, who it is for and how long it is.

| Sub-section | What it is | Use it when | Size |
|---|---|---|---|
| [CCA-F — Full Study Guide](./cca-f-master-guide/00-exam-blueprint.md) | A complete course on building with Claude: API, prompting, tools, MCP (Model Context Protocol), agents, RAG (retrieval-augmented generation), evals, security, cost. Written for the Claude Certified Architect – Foundations (CCA-F) exam but useful on its own | You want to **learn Claude properly**, in order | 27 long chapters |
| [CCA-F — Quick Revision Notes](./claude-architect-exam/00-exam-overview.md) | The same ground, condensed to one page per domain, with scenarios and a cheat sheet | You **already studied** and want to revise before an exam or interview | 10 short pages |
| [AI Engineering & Architecture](./ai-engineering-architecture/index.md) | Vendor-neutral production topics: model choice and cost, ingestion, evals, caching, governance, capacity, fine-tuning, voice, memory, red teaming, plus system design walkthroughs and interview drills | You want to **run AI systems in production** or prepare for AI engineer and architect interviews | 20+ pages and 6 design walkthroughs |
| [Learn from AI Teams](./learn-from-ai-teams/index.md) | How twelve leading teams build, evaluate, deploy and scale AI: Anthropic, OpenAI, Cursor, Perplexity, Vercel, LangChain, ElevenLabs, DeepMind, Stripe, Hugging Face, Microsoft, NVIDIA. Each card links the team's own write-up and the matching technique pages here | You know the basics and want to see **how real systems are built**, or need examples for interviews | 6 topic pages |
| [Frameworks & Tools](./frameworks-and-tools/index.md) | How-to guides for the libraries: building blocks, recipes, tests and a staff-level project for each. LangChain, LangGraph, vector databases and agent SDKs are ready; others are planned | You want to **build with a framework**, or choose one | 16 long pages so far |

Two reference pages sit beside them: the [AI Glossary](./ai-glossary.md) (every term and abbreviation) and [Free AI Learning Resources](./free-ai-courses.md) (courses to go further).

---

## Track 1: Learn Claude

*In this section*: the order for someone who wants to build with Claude from scratch.

Read the [CCA-F Full Study Guide](./cca-f-master-guide/00-exam-blueprint.md) in order, chapter by chapter. The chapters build on each other: foundations and the API first, then prompting, structured outputs and tools, then MCP, Claude Code, context, agents and RAG, then evaluation, reliability, security and cost. When you finish a chapter, check yourself with the matching page in the [Quick Revision Notes](./claude-architect-exam/00-exam-overview.md).

For prompting in particular, the [Prompting techniques catalogue](./ai-engineering-architecture/20-prompting-techniques-catalogue.md) compares every common technique on one page.

---

## Track 2: Become a production AI engineer

*In this section*: the order for someone who will design, ship and run AI features. Each step names the question the page answers.

| Step | Page | The question it answers |
|---|---|---|
| 1 | [Model topology and inference economics](./ai-engineering-architecture/01-model-topology-and-inference-economics.md) | Which model, hosted or self-hosted, and what will it cost? |
| 2 | [Prompting techniques catalogue](./ai-engineering-architecture/20-prompting-techniques-catalogue.md) | Which prompting technique fixes which failure, and how do I defend a prompt? |
| 3 | [Document parsing and ingestion](./ai-engineering-architecture/02-document-parsing-and-ingestion-architecture.md) | How do documents become searchable chunks, kept fresh and permission-aware? |
| 4 | [LLMOps: release, evaluation and observability](./ai-engineering-architecture/06-llmops-release-evaluation-and-observability.md) | How do I ship changes safely and see what production is doing? |
| 5 | [Evals deep dive](./ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) and [eval tools landscape](./ai-engineering-architecture/09-evals-tools-landscape.md) | How do I measure quality and choose eval tools? |
| 6 | [Online evals, experiments and feedback loops](./ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md) | How do I test changes on real users? |
| 7 | [Fine-tuning, distillation and synthetic data](./ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md) | When is training worth it, and how? |
| 8 | [Caching for LLM systems](./ai-engineering-architecture/10-caching-for-llm-systems.md) | Where can I cache, and when does it pay? |
| 9 | [Inference capacity planning](./ai-engineering-architecture/15-inference-capacity-planning.md) | How many users can my setup serve, and what are the rate limits? |
| 10 | [Agent memory design](./ai-engineering-architecture/17-agent-memory-design.md) | What should an agent remember, and how? |
| 11 | [Red teaming and responsible AI](./ai-engineering-architecture/16-red-teaming-and-responsible-ai.md) | How do I find failures before users or attackers do? |
| 12 | [AI governance and control plane](./ai-engineering-architecture/04-ai-governance-and-control-plane.md) | How do 50 teams use AI safely through one gateway? |
| 13 | [Data rights, residency and agent autonomy](./ai-engineering-architecture/07-data-rights-residency-and-agent-autonomy.md) | Where may data go, and how much may an agent do alone? |
| 14 | [AI platforms, low-code and build vs buy](./ai-engineering-architecture/03-ai-platforms-low-code-build-vs-buy.md) | Should we build, buy or use low-code? |
| 15 | [Production runbook for AI systems](./ai-engineering-architecture/22-production-runbook-for-ai-systems.md) | How do I deploy, alert on, repair and recover an AI service? |
| 16 | [AIOps: using AI to run IT systems](./ai-engineering-architecture/23-aiops-using-ai-to-run-it-systems.md) | How can AI reduce alert noise and help fix incidents safely? |

To build these ideas with a library, continue with [Frameworks & Tools](./frameworks-and-tools/index.md), starting with [LangChain](./frameworks-and-tools/01-langchain/01-building-blocks.md), then [LangGraph](./frameworks-and-tools/02-langgraph/01-graphs-and-state.md), [vector databases](./frameworks-and-tools/03-vector-databases/01-choosing-and-first-search.md) and [agent SDKs](./frameworks-and-tools/05-agent-sdks/01-one-task-four-sdks.md).

Optional, by need: [Voice and multimodal systems](./ai-engineering-architecture/14-voice-and-multimodal-systems.md) and [Classic ML basics](./ai-engineering-architecture/18-classic-ml-basics-for-ai-engineers.md) (machine learning metrics and small models).

---

## Track 3: Prepare for interviews

*In this section*: the order for an AI engineer or AI architect interview or assessment in the next few weeks.

1. [Assessment playbook](./ai-engineering-architecture/00-assessment-playbook.md): what is tested, how to split your study time and how to answer.
2. [AI system design walkthroughs](./ai-engineering-architecture/11-ai-system-design-walkthroughs/index.md): six full designs worked through the way an interview expects.
3. [Timed scenario drills](./ai-engineering-architecture/05-timed-scenario-drills.md): practise answering under time pressure.
4. [Assessment question bank](./ai-engineering-architecture/08-assessment-question-bank.md): questions by domain with model answers.
5. [Assessment scenario bank](./ai-engineering-architecture/21-assessment-scenario-bank.md): 26 longer, vendor-neutral cases, each with a twist.
6. [Portfolio projects and staying current](./ai-engineering-architecture/19-portfolio-projects-and-staying-current.md): projects that prove the skills and how to keep up.

Fill gaps from Track 2 as the drills expose them; every topic page ends with interview questions and answers.
