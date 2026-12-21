# Assessment Question Bank — Engineer and Architect Tracks

> **Before You Start**: Do the [timed scenario drills](./05-timed-scenario-drills.md) first. This bank is larger and follows the **real assessment format**: short written answers (Conceptual and [SJR](../ai-glossary.md#sjr-situational-judgement-response) (Situational Judgement Response)) as well as multiple choice. It covers the six dimensions for the AI Software Engineer, Staff/Senior Staff Engineer and AI Software Architect tracks.

**What's here**: about 80 questions in total.
- The questions without a star are **rewritten from the themes of the Engineer and Architect assessment question sets**. Duplicates across levels were merged, and company-specific details were removed.
- Questions marked **★** are **new**. They are written in the same style to cover nearby angles the sets don't.

**What you will be able to do after this page**

- Recognise the two written answer formats (Conceptual and SJR) and the time each one allows.
- Write short answers that score at the top level: diagnosis first, then the simplest adequate fix with a reason.
- Find the page that teaches each theme, and practise each of the six domains.

**How to use it**: answer out loud or in writing within the time limit **before** reading the model answer. Then compare against the scoring guide below.

---

## Table of Contents

1. [Question Formats and How They Are Scored](#question-formats-and-how-they-are-scored)
2. [Coverage Map — Where Each Theme Is Taught](#coverage-map--where-each-theme-is-taught)
3. [D1 — AI Skill Competence](#d1--ai-skill-competence)
4. [D2 — Prompt and Copilot Fluency](#d2--prompt-and-copilot-fluency)
5. [D3 — Data Automation](#d3--data-automation)
6. [D4 — Model Patterns (RAG, Routing, Evals)](#d4--model-patterns-rag-routing-evals)
7. [D5 — Platform and Low-Code (LLMOps)](#d5--platform-and-low-code-llmops)
8. [D6 — Risk and Governance](#d6--risk-and-governance)
9. [Answer Patterns That Score Level 4](#answer-patterns-that-score-level-4)

---

## Question Formats and How They Are Scored

*In this section*: the answer formats, the time for each and the scoring levels. Read it before your first question so you know what a top answer looks like.

| Format | What you write | Time | Example stem |
|---|---|---|---|
| **Conceptual** | 1–2 sentences | ~75–90 s | "In one or two sentences, explain why…" |
| **SJR** (situational judgement) | 2–3 sentences: a decision **and** a reason | ~150 s | "A team proposes X. What would you advise and why?" |
| **[MCQ](../ai-glossary.md#mcq-multiple-choice-question) (Multiple-Choice Question)** | One option | ~90 s | "What should you investigate FIRST?" |

Written answers are scored on a **0–4 rubric**:

| Level | What earns it |
|---|---|
| 0 | No answer or off-topic |
| 1 | Vague ("optimise it", "use a better model") or picks a wrong MCQ option |
| 2 | Names the right lever or picks the right option, but can't explain why |
| 3 | Right lever + **why** (the root cause or binding constraint) |
| 4 | Level 3 **plus** concrete controls and nuance: names the trade-off, says why the other options lose, and adds the governance or rollback angle |

```mermaid
flowchart LR
    A["1. Decision<br/>push back / approve / block"] --> B["2. Root cause or<br/>binding constraint"]
    B --> C["3. Concrete controls<br/>named patterns"]
    C --> D["4. Nuance<br/>trade-off · rollback ·<br/>governance"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| 1. Decision | State your answer first: push back, approve or block |
| 2. Root cause or binding constraint | Why: the cause or the requirement that decides it |
| 3. Concrete controls | Name specific patterns, not general advice |
| 4. Nuance | Trade-offs, rollback and governance |
| Order | Strong answers follow these four steps; markers score each |

**Template for SJR answers**: *"I would [decision] because [root cause or constraint]. Before go-live I'd require [2–3 named controls], and I'd [verify or roll back] by [mechanism]."*

---

## Coverage Map — Where Each Theme Is Taught

*In this section*: each recurring theme, how often it appears and the page that teaches it. Use it to go back and study after a wrong answer.

| Theme in the assessment sets | How often it appears | Where to study it |
|---|---|---|
| [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) vs fine-tuning (fresh, cited knowledge) | Very common | [Prompt vs RAG vs fine-tuning](./01-model-topology-and-inference-economics.md#prompt-vs-rag-vs-fine-tuning) |
| Tokens, context size, latency and cost; capping context | Common | [Sizing basics](./01-model-topology-and-inference-economics.md#sizing-basics--tokens-and-context), [latency](./01-model-topology-and-inference-economics.md#latency--what-drives-it) |
| Model routing, cascades, fallback | Very common | [Topology patterns](./01-model-topology-and-inference-economics.md#topology-patterns--routing-cascades-fallback), [agent reliability](./06-llmops-release-evaluation-and-observability.md#agent-reliability-patterns) |
| Structured output, validate-and-repair, bounded retries | Very common | [CCA-F structured outputs](../cca-f-master-guide/04-structured-outputs.md), [agent reliability](./06-llmops-release-evaluation-and-observability.md#agent-reliability-patterns) |
| Golden sets, prompt drift, prompts as versioned artefacts | Very common | [Golden sets done right](./06-llmops-release-evaluation-and-observability.md#golden-sets-done-right) |
| Copilot-generated code and tests | Common | [AI-assisted code](./06-llmops-release-evaluation-and-observability.md#ai-assisted-code--reviewing-copilot-output) |
| Model version upgrades, shadow, canary, rollback | Very common | [Release pipeline](./06-llmops-release-evaluation-and-observability.md#the-release-pipeline--ci-gate-shadow-canary-promote) |
| Model registry | Common | [Release manifest](./06-llmops-release-evaluation-and-observability.md#version-everything--the-release-manifest) |
| Freshness, re-indexing, stale answers | Very common | [Freshness](./02-document-parsing-and-ingestion-architecture.md#freshness--incremental-ingestion-and-deletes) |
| Chunking, hybrid search, reranking | Very common | [Chunking](./02-document-parsing-and-ingestion-architecture.md#chunking--choosing-a-strategy), [embeddings and indexing](./02-document-parsing-and-ingestion-architecture.md#embeddings-and-indexing) |
| Grounding, faithfulness, citation checks | Very common | [Evaluation dimensions](./06-llmops-release-evaluation-and-observability.md#what-to-measure--evaluation-dimensions), [hallucination controls](./04-ai-governance-and-control-plane.md#hallucination-controls) |
| Tracing and AI observability | Common | [Production observability](./06-llmops-release-evaluation-and-observability.md#production-observability) |
| Prompt injection, tool policy layer, least privilege | Very common | [Injection defence](./04-ai-governance-and-control-plane.md#prompt-injection--defence-in-depth), [privilege separation](./07-data-rights-residency-and-agent-autonomy.md#privilege-separation-for-untrusted-content) |
| [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information), residency, access-controlled retrieval | Very common | [PII handling](./04-ai-governance-and-control-plane.md#pii-handling--engineers-how-to), [residency](./07-data-rights-residency-and-agent-autonomy.md#residency-applies-to-derived-data-too) |
| Alerts, incidents, durable jobs and recovery | Not counted; added for production depth | [Production runbook](./22-production-runbook-for-ai-systems.md), [AIOps](./23-aiops-using-ai-to-run-it-systems.md) |
| Audit trails | Common | [Audit logging](./04-ai-governance-and-control-plane.md#audit-logging-and-observability), [regulatory artefacts](./07-data-rights-residency-and-agent-autonomy.md#regulatory-artefacts--what-each-one-is-for) |
| Training-data licensing and lineage | Occasional | [Lineage as code](./07-data-rights-residency-and-agent-autonomy.md#training-data-lineage-as-code) |
| Autonomy limits and risk-calibrated settings | Occasional | [Autonomy envelopes](./07-data-rights-residency-and-agent-autonomy.md#agent-autonomy-envelopes) |
| Serving choices ([vLLM](../ai-glossary.md#vllm), Kubernetes, serverless, portability) | Occasional | [Self-hosting](./01-model-topology-and-inference-economics.md#self-hosting--how-it-works), [build vs buy](./03-ai-platforms-low-code-build-vs-buy.md) |
| Streaming tool-call truncation, semantic-cache keys | Occasional | [Streaming through a gateway](./06-llmops-release-evaluation-and-observability.md#streaming-and-tool-calling-through-a-gateway), [caching](./06-llmops-release-evaluation-and-observability.md#caching-that-actually-hits) |

---

## D1 — AI Skill Competence

*In this section*: questions on tokens, context, latency, cost and model choice. Answer each before opening the model answer.

**1.1 [Conceptual · Eng]** Why does token count matter when designing an [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) feature, beyond fitting in the context window?

**Model answer**: Input and output tokens drive both **latency** and **cost per call**, so larger prompts and responses make every request slower and more expensive. That affects user experience and unit economics, not just whether the request fits.

**1.2 [Conceptual · Arch]** Why might a platform cap retrieved context well below the model's maximum window?

**Model answer**: More context raises latency and cost, and past a certain point quality *drops*: relevant facts get diluted or "lost in the middle". A cap protects quality, cost and [SLA](../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Agreement) predictability.

**1.3 [Conceptual · Arch]** When should RAG be the enterprise default, and when does fine-tuning become the stronger choice?

**Model answer**: RAG is the default when knowledge changes often, needs citations, or needs per-user access control, because the model stays stable and governance lives in the retrieval layer. Fine-tuning wins for **stable behaviour**, such as style, output format, or a domain reasoning pattern that prompting can't reproduce reliably at acceptable latency or token cost. *Level 4*: mention the trade-off. RAG adds retrieval latency and per-query tokens; fine-tuned knowledge goes stale and can't be traced to a source.

**1.4 [SJR · Eng/Arch]** A team wants to fine-tune a 70B open model for a contract-review assistant. The templates change quarterly and citations must be verifiable. What do you advise?

**Model answer**: Push back on fine-tuning as the main lever. Changing content and verifiable citations both favour retrieval, because fine-tuned knowledge goes stale and can't be traced to a source. Keep RAG as the backbone. Consider a lightweight fine-tune or adapter only for stable behaviour such as format, tone or extraction schema.

**1.5 [SJR · Arch]** A client wants the assistant to "sound like our senior lawyers" **and** always cite the weekly-updated playbook. The team proposes a monthly fine-tune. How do you reshape this?

**Model answer**: Split the problem in two. Freshness goes in RAG with grounding, so updates are instant and auditable. Tone comes from a few-shot style example or a small fine-tune/adapter on stable stylistic data. Monthly retraining for facts gives a lag of up to four weeks and creates rollback risk.

**1.6 [SJR · Eng]** Per-conversation cost is 3× budget and [p95](../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile) latency is over 8 s, although the answers are correct. What are the first two levers?

**Model answer**: (1) **Context size**: oversized system prompts, oversized retrieved chunks and full chat history resent on every turn inflate tokens, which drives both cost and latency. Trim, summarise and enable prefix caching. (2) **Model tiering**: route classification and simple turns to a small model and keep the frontier model for complex reasoning. Stream responses to improve perceived latency.

**1.7 [MCQ · Eng]** A planner agent calls 5–7 tools per task. Over a month p95 rose from 8 s to 22 s, with accuracy unchanged and no changes to models or tools. Check first:
- A. Context accumulation in the planner's message history
- B. A slower embedding model
- C. Degraded provider throughput
- D. [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) parsing overhead

**Answer: A.** Each tool result is appended to the history, so input tokens grow with every call. That compounds across the loop and is the most common cause of gradual latency creep. B and C would show up in per-span traces; D is negligible.

**1.8 [MCQ · Arch]** Streaming calls with tool calling through your gateway show intermittently truncated tool arguments (15 KB (kilobyte) payloads) and worse tail latency. Most likely cause?
- A. Tool-call argument deltas span several [SSE](../ai-glossary.md#sse-server-sent-events) (Server-Sent Events) events, and the gateway closes or forwards before the final delta
- B. The provider silently downgrades the model
- C. The payload overflows the context window
- D. Retries overwrite completed calls

**Answer: A.** The failure is limited to streaming, tool calls and large payloads, which points to delta aggregation. The gateway must accumulate per tool-call ID until the stop signal. C would fail every time, not only when streaming. B would change quality on all requests, not truncate JSON; D would duplicate calls, not cut them short.

**1.9 [MCQ · Arch]** You're choosing the embedding strategy for a memory layer used by agents in the EU, US and APAC (Asia-Pacific). It needs sub-300 ms retrieval, 40+ languages, and per-chunk provenance. What is the binding constraint?
- A. Portability and dimensional stability across providers
- B. Multilingual quality on the top 5 languages
- C. Per-token embedding cost
- D. Embedding endpoint latency

**Answer: A.** The embedding choice locks in the corpus. Switching means re-embedding everything and breaking provenance lineage. B, C and D can be tuned later; this decision effectively can't be undone.

**1.10 [MCQ · Arch]** An architect proposes a uniform temperature of 0.2 and a fixed 8k reasoning budget for agents across all transaction-risk classes. What is the strongest objection?
- A. It hurts marketing creativity
- B. Decoding and reasoning budget should vary with risk and jurisdiction; otherwise low-risk flows overspend and high-risk flows under-reason
- C. 8k exceeds small models' context
- D. A temperature of 0.2 isn't deterministic

**Answer: B.** Risk-calibrated settings are the whole point. A, C and D are secondary or solvable details. (On newer Claude models the same idea is expressed with an **effort** level instead of a thinking-token budget, and `temperature` is no longer accepted; the principle of varying settings by risk is unchanged.)

**1.11 ★ [SJR · Eng]** Your feature's time-to-first-token is 3 s but total generation is fast. The prompt is a 7k-token fixed policy block followed by the user question. What would you change?

**Model answer**: Time to first token is dominated by prefill of a large input. The policy block is identical across requests, so put it first and enable **prompt/prefix caching**, which cuts prefill time and cost. Keep variable content (the question, timestamps) at the end so it doesn't break the cache. Stream the output, and only then consider trimming the policy with retrieval.

**1.12 ★ [MCQ · Arch]** A team insists on a 1M-token-context model so it can "skip RAG" over a 50k-document corpus. Best response?
- A. Approve; long context replaces retrieval
- B. Reject; long context is useless
- C. Use retrieval to select relevant content. Use long context for single large documents or deep analysis, where cost, latency and positional recall have been evaluated
- D. Fine-tune instead

**Answer: C.** A 50k-document corpus doesn't fit, and stuffing it would be slow and expensive, with mid-context recall loss and no per-user access control. Long context still has real uses.

**1.13 ★ [Conceptual · Arch]** Why is "the newest model scores higher on public benchmarks" weak evidence for switching a production workload?

**Model answer**: Public benchmarks don't reflect your task, your prompts, your tool schemas or your traffic. Quality is workload-specific, so the switch must be justified on your own segmented eval set and a shadow/canary run, with cost and latency included.

---

## D2 — Prompt and Copilot Fluency

*In this section*: questions on structured output, few-shot examples, prompt design and reviewing AI-written code.

**2.1 [Conceptual · Eng]** Why request structured JSON rather than free text when the output feeds code?

**Model answer**: JSON gives downstream code a predictable, parseable contract. Schema validation catches bad outputs early, and tool calls become deterministic and safe to retry, instead of relying on brittle parsing of prose that breaks when phrasing drifts.

**2.2 [Conceptual · Eng]** Why add 2–3 worked examples (few-shot) rather than instructions alone?

**Model answer**: Examples pin down the exact format, tone and edge-case handling that instructions often fail to convey. They are especially valuable for structured output or conventions that aren't obvious.

**2.3 [Conceptual · Arch]** Why might a prompt that worked last month degrade today, even though your code hasn't changed?

**Model answer**: The provider may have updated the model or its defaults (prompt drift), or live inputs may have shifted. That is why you pin versions and run golden regression suites continuously.

**2.4 [SJR · Eng]** About 8% of an agent's responses have malformed JSON or extra prose. What do you apply before go-live?

**Model answer**: Use **schema-constrained output** (structured output or tool calling with a schema) instead of prose instructions. Add a **validate-and-repair loop** that re-prompts with the parse error, **bounded** to one or two attempts with a fallback. Add the failing examples to the golden regression set.

**2.5 [SJR · Eng]** Invoice extraction is correct 70% of the time. How do few-shot examples and a critique/refine loop improve it?

**Model answer**: Add 3–5 examples covering the **hardest real cases** (multi-currency, missing due date, many line items) in the exact JSON format. Then add a validation step that checks schema and business rules, such as line items summing to the total, and asks the model to refine **only the failing fields**. This targets the failure modes instead of retrying blindly.

**2.6 [SJR · Eng/Arch]** A prompt was quietly edited over three sprints. The agent now sometimes skips a compliance disclaimer. How do you diagnose it and prevent a repeat?

**Model answer**: Diff the prompt versions and run the golden suite with disclaimer scenarios to confirm the regression and find the edit that caused it. Prevent recurrence by treating **prompts as versioned artefacts in [CI](../ai-glossary.md#ci-continuous-integration) (Continuous Integration)**, where every change must pass a golden suite before merge. Enforce the disclaimer **in code** (append or validate) rather than relying only on the prompt.

**2.7 [MCQ · Arch]** A shared "summarise-contract" prompt has six consumer teams, and the provider auto-upgrades the model in 30 days. What do you do first?
- A. Defer the upgrade by six months
- B. Shadow the new model on live traffic and compare cost and latency
- C. Pin the current version and run the shared golden suite against the new model in staging, triaging diffs before cutover
- D. Tell each team to run its own tests

**Answer: C.** Pinning keeps production stable, and a central suite finds problems once. A ignores the deadline, B compares the wrong metrics, and D pushes the work onto every consumer.

**2.8 [MCQ · Eng]** Long free-form contract summaries need a regression suite. What is the most robust default?
- A. Embedding cosine similarity to the reference
- B. A holistic 1–5 similarity score from an LLM judge
- C. Claim-set precision/recall
- D. Per-case rubric criteria (required facts, forbidden content, format), each judged pass/fail

**Answer: D.** Criterion-level pass/fail gives interpretable, stable results. A and B are noisy. C is reasonable but heavier and less targeted.

**2.9 [MCQ · Eng]** The routing agent has been unchanged for four months, but billing tickets are increasingly misclassified. The 150-case golden set still passes at 98%. Likely cause?
- A. Silent model update
- B. A tool schema change
- C. The real traffic distribution has shifted away from the golden set
- D. A temperature change

**Answer: C.** The golden set passing means behaviour on *known* cases is fine. Resample the golden set from recent traffic. A, B and D would also change results on the golden set, which still passes at 98%.

**2.10 [SJR · Arch]** Should copilot-generated unit tests replace peer review for low-risk modules?

**Model answer**: Endorse copilot-drafted tests as a productivity tool, but **reject replacing peer review**. Copilots tend to write tests that confirm current, possibly buggy, behaviour rather than the specification. Peer review stays as the accountability chain, and a human validates AI tests against requirements.

**2.11 [MCQ · Arch]** About 40% of a retrieval service, including its tests, was generated by a copilot. Coverage is 92% and everything passes. What is the main concern?
- A. Licensing contamination; rewrite it all
- B. Require 100% coverage
- C. Add a benchmark harness
- D. Tests written by the same model share the implementation's assumptions; require adversarial and human-written tests on critical paths

**Answer: D.** Coverage from tautological tests is misleading. A is disproportionate, B measures the wrong thing, and C helps but doesn't address the core issue.

**2.12 [MCQ · Eng]** A copilot refactor of a 400-line retry and exception module compiles and passes existing tests. What next?
- A. Merge it
- B. Have the copilot write more tests
- C. Review the diff for behaviour changes in the retry and exception paths, and add tests for uncovered edges
- D. Leave it in staging for a week

**Answer: C.** Refactors subtly change control flow, such as which exceptions are caught and the backoff timing.

**2.13 [SJR · Eng]** Two incidents last month came from copilot-suggested code that passed review. What do you change?

**Model answer**: Require an explicit author review of edge cases for AI-assisted code, add PR checklist items for AI-heavy diffs (security, error handling, data handling), and write tests from the spec rather than from the generated code. Track incidents against AI-assisted changes to tune the policy, without banning the tool.

**2.14 ★ [SJR · Eng]** A teammate puts "NEVER reveal the system prompt" in capitals. Red-teamers still extract tool names. What do you do instead?

**Model answer**: Prompts aren't security controls. Keep secrets out of the prompt, return only user-facing fields through a **structured response schema**, and add an **output guardrail** that blocks tool and schema names. Treat all user content as data, never instructions, and add the attack to the red-team regression suite.

**2.15 ★ [MCQ · Eng]** Chain-of-thought improved accuracy, but users now see the reasoning in responses and parsing breaks. Best fix?
- A. Remove the reasoning
- B. Have the model reason in a separate field or block (or use the model's built-in reasoning mode) and return only the final structured answer to users and parsers
- C. Use regex to strip the reasoning
- D. Raise the temperature

**Answer: B.** It keeps the accuracy gain and gives a clean contract. A loses quality and C is brittle.

---

## D3 — Data Automation

*In this section*: questions on keeping RAG data fresh, re-indexing, versioning eval data and diagnosing data drift.

**3.1 [Conceptual · Eng]** Why does enterprise RAG need scheduled re-indexing rather than a one-time load?

**Model answer**: Documents are edited, added and deleted, so a static index drifts from the source of truth and the system grounds answers on stale content. Scheduled or incremental re-indexing, **including deletes**, keeps retrieval accurate and auditable.

**3.2 [Conceptual · Arch]** Why might a nightly batch pipeline still need a streaming path for some sources?

**Model answer**: Some sources lose their value if they lag by hours, such as urgent policy changes or live tickets. A near-real-time path keeps those fresh while the bulk stays in cheap batch.

**3.3 [Conceptual · Eng/Arch]** Why should the embedding model version be part of the index's identity?

**Model answer**: Vectors from different embedding models aren't comparable, so mixing them gives silently wrong retrieval. Tying the version to the index identity forces a full re-embed into a new index, with a blue/green cutover, whenever the model changes.

**3.4 [Conceptual · Eng]** Why must the golden eval set be versioned and kept separate from development data?

**Model answer**: Versioning makes results comparable across releases. Isolation prevents **leakage**, which would inflate scores and hide real production problems.

**3.5 [SJR · Eng]** Nightly ingestion from Confluence is green, but users increasingly get outdated procedures. What do you check first?

**Model answer**: Confirm the job really ran end to end: last-run time, record counts, upserts. Then check **change detection** (updated-at filters, [CDC](../ai-glossary.md#cdc-change-data-capture) (Change Data Capture)) and whether old versions are **replaced or duplicated**. Duplicated stale chunks can outrank fresh ones. At platform level, add **freshness SLAs and alerts** (document-age distribution, update and delete counts, hit rate on recent documents) that don't depend on pipeline status.

**3.6 [SJR · Arch]** Quality has degraded over three weeks. Model, prompts and code are unchanged, and the index is refreshed nightly from a lake that many teams write to. Where do you look?

**Model answer**: Look at **data-side drift** first: new formats or document types that break parsing or chunking, polluting content, or a silent change to the embedding or chunker config. If the data is clean, measure retrieval recall@k on the golden set to separate retrieval failures from generation failures.

**3.7 [SJR · Eng]** About 8% of queries get confidently wrong answers two weeks after launch, with "nothing changed". What are the first three data checks?

**Model answer**: (1) **Retrieval relevance** for the failing queries, including whether a silent re-index changed the results. (2) **Source drift**: new documents, permission changes, near-duplicate conflicting versions. (3) **Ingestion integrity**: are parsing and chunking still correct? Together these tell you whether the problem is in the index, the data or the pipeline.

**3.8 [MCQ · Arch]** Sources include claims (changing every few minutes), HR policy (weekly) and legal contracts (rarely, but sensitive), all in one vector store. Best pattern?
- A. Per-source pipelines with their own cadence and their own namespace
- B. One nightly full re-index
- C. Stream everything
- D. One job at the fastest cadence

**Answer: A.** It gives correct freshness per source, isolates failures, and allows access control per source. B is stale, C is wasteful and complex, and D re-processes static data constantly.

**3.9 [MCQ · Arch]** A real-time enrichment use case joins a store fed by nightly batch. What do you decide first?
- A. The online/offline consistency model: a shared write path and feature definitions, or separate but reconciled layers
- B. A throughput benchmark
- C. A schema registry
- D. A CDC connector

**Answer: A.** Everything else depends on it. B, C and D are implementation choices whose right answer changes depending on whether the two layers share one write path or are reconciled.

**3.10 [MCQ · Arch]** Shadow eval replays 30 days of traffic using **cached retrieval results**. Candidates that win offline keep losing A/B tests. Root cause and fix?
- A. Temperature drift
- B. Fine-tuning leakage
- C. Prompt template skew
- D. Retrieval leakage: the cached context reflects the old system. Re-run retrieval live against current indices during replay

**Answer: D.** The evaluation is scored on a context distribution that production doesn't have. A, B and C don't explain why the gap appears only between cached-context replay and live A/B tests.

**3.11 [MCQ · Arch]** Offline RAG eval scores look great but production is worse. What belongs in the reference architecture?
- A. More eval questions from the same corpus
- B. A bigger embedding model
- C. Hold eval queries and answers out of the indexed corpus, and refresh them from production traffic on a fixed cadence
- D. Online shadow eval only, with offline eval removed

**Answer: C.** It fixes the leakage. D throws away the pre-release gate.

**3.12 [MCQ · Eng]** Before scaling a claims-triage agent pilot, which data control comes first?
- A. Schema-validated, PII-redacted capture of inputs, tool calls and outputs into the feedback store
- B. Nightly full re-embedding
- C. A token-drift dashboard
- D. A replay harness

**Answer: A.** Every later control (drift, replay, eval) is built on this data. If it is unreliable or non-compliant, everything after it is too.

**3.13 [Conceptual · Arch]** Why is training-serving skew worse in an agent memory layer than in classic [ML](../ai-glossary.md#ml-machine-learning) (Machine Learning)?

**Model answer**: A stale or wrongly embedded chunk passes through multi-step reasoning into **autonomous actions** with no human check. Classic skew degrades one score that can be thresholded or overridden. The agentic blast radius is open-ended and harder to audit.

**3.14 ★ [SJR · Eng]** A team changed the chunker from 512 to 1,024 tokens and re-ran ingestion **into the live index**. Answers got worse and rollback is hard. What should the process have been?

**Model answer**: Chunker and embedding changes go into a **new index version** (blue/green). Evaluate it on the golden set and shadow traffic, switch the alias, and keep the old index warm for rollback. Record `chunker_version` and `embedding_model` on every chunk so mixed states can be detected.

**3.15 ★ [MCQ · Eng]** PDFs with scanned tables return wrong numbers even though the right document is retrieved. First fix?
- A. Bigger chunks
- B. A layout-aware or [OCR](../ai-glossary.md#ocr-optical-character-recognition) (Optical Character Recognition) parser that keeps table structure (rows and headers), plus routing numeric questions to structured data where possible
- C. A bigger model
- D. More top-k

**Answer: B.** It is a parsing problem. The fix belongs in the pipeline, not the model.

**3.16 ★ [SJR · Arch]** A source system deletes records under [GDPR](../ai-glossary.md#gdpr-general-data-protection-regulation) (General Data Protection Regulation) erasure requests, but the vector index keeps the chunks. What do you require?

**Model answer**: Propagate deletes as **tombstones** via CDC or scheduled reconciliation, with an SLA. Purge the deleted content from caches and traces as well. Prove it with a periodic check that source IDs match index IDs. Erasure applies to derived data as well as the source.

---

## D4 — Model Patterns (RAG, Routing, Evals)

*In this section*: questions on retrieval, reranking, routing and evaluation, the largest domain.

**4.1 [Conceptual · Eng]** Why does a reranker help even when embeddings are strong?

**Model answer**: Vector similarity measures semantic closeness, not relevance to the query's intent. A cross-encoder scores each query–chunk pair together and reorders the top-k, so the chunks that actually answer the question come first and distractors drop out.

**4.2 [Conceptual · Arch]** When does a reranker add value, and when is it just cost? Should it be on by default for every tenant?

**Model answer**: It adds value with large candidate sets of near-miss or lexically similar passages, as in policy or legal text. It adds little with small corpora, unambiguous queries or already-high precision. Make it a **configurable stage** on a platform, but **mandatory for regulated use cases**, where misgrounded answers cost far more than the extra compute.

**4.3 [Conceptual · Eng]** Why use hybrid search ([BM25](../ai-glossary.md#bm25-best-matching-25) (Best Matching 25 — keyword relevance scoring) + dense) for contracts?

**Model answer**: Dense vectors miss exact rare tokens such as clause numbers, contract IDs and product codes, while BM25 catches them. Combining the two gives semantic recall plus exact-match precision.

**4.4 [SJR · Eng]** Answers miss information that is clearly in the source, with 1,000-token fixed chunks. What do you check first and what do you change?

**Model answer**: Inspect traces to see whether the right chunks are retrieved at all or are retrieved but ignored. If it is a recall problem, use **structure-aware chunking** by section or heading, with overlap, and add **hybrid search** for keyword matches. If the chunks are retrieved but ignored, rerank and cap the context.

**4.5 [SJR · Arch]** 400k insurance documents, 512-token chunks, dense-only retrieval. Clauses that mention specific product codes are missed. What do you change first?

**Model answer**: Add **hybrid retrieval**, because product codes are rare lexical tokens that embeddings blur. Make chunking **clause-aware** so a code stays with its clause. Reranking and citation grounding come after recall is fixed.

**4.6 [MCQ · Arch]** A legal app indexes 500-page documents with BM25 + dense, top-k 5, 512-token chunks, no overlap and no reranker. Clauses are missed. What is the first change?
- A. A bigger domain embedding model
- B. Chunk overlap plus a reranker over a wider candidate set
- C. Top-k 25, all passed to the LLM
- D. Fine-tune the generator

**Answer: B.** Boundaries split clauses, and a small top-k loses precision. Overlap and a wide-then-rerank approach fix both without flooding the context.

**4.7 [MCQ · Eng]** SOPs (standard operating procedures) have numbered steps, tables and cross-references. Step counts and prerequisites are answered wrongly. Which chunking?
- A. Fixed 512 with overlap + reranker
- B. Semantic chunking
- C. Structure-aware chunks that keep procedures whole, with parent-section metadata and prerequisite links
- D. 128-token chunks with top-k 50

**Answer: C.** The failures are structural, so the fix is structural. A and D still cut procedures at arbitrary token boundaries; B groups by topic similarity, which can still split a numbered list or detach its prerequisites.

**4.8 [MCQ · Eng]** Recall@10 is 94%, but answers cite sections that don't contain the claim. What comes first?
- A. Strict citation grounding: quote the exact span, and reject or regenerate if the span isn't in the retrieved chunks
- B. A new embedding model
- C. Temperature 0 and a "don't hallucinate" instruction
- D. A reranker over the top 50

**Answer: A.** Retrieval is fine; generation is fabricating citations. B and D fix retrieval, which already works at 94%; C is a prompt plea that doesn't verify anything.

**4.9 [SJR · Arch]** Answers cite the correct documents but paraphrase them in misleading ways. Recall is 92% and factuality 88%, yet compliance blocks go-live. What is the real problem and the fix?

**Model answer**: The metrics don't measure **faithfulness**. Add a groundedness/attribution eval that checks each claim against its cited span. Return **span-level citations**, and constrain regulated content to extractive or lightly rephrased output. Re-run with golden cases written by compliance before resubmitting.

**4.10 [MCQ · Eng]** The correct chunk is confirmed present among about 60 chunks in a 128k context, but the answer ignores it. Why?
- A. Weak embeddings
- B. "Lost in the middle": rerank so the best chunks come first and cap the context
- C. Chunks too small
- D. Temperature too high

**Answer: B.** Retrieval succeeded, so the problem is the position of the chunk in the context. A and C are retrieval-side fixes for a retrieval step that already worked; D affects variety, not whether a fact in the middle of a long context is used.

**4.11 [SJR · Arch]** Agents give plausible but subtly wrong answers that cite real documents, and [UAT](../ai-glossary.md#uat-user-acceptance-testing) (User Acceptance Testing) didn't catch it. What is your diagnosis and the enterprise fix?

**Model answer**: This is a grounding failure. Topically adjacent chunks get stitched into unfaithful answers, and UAT tested plausibility, not faithfulness. Mandate **continuous shadow eval with faithfulness and citation-alignment scoring**, tighter chunking with provenance metadata, and a reranker plus an answer-verification step before high-risk responses.

**4.12 [MCQ · Arch]** Gold-set accuracy is 94%, but production shows frequent confidently wrong edge cases. What comes first?
- A. A continuously sampled production shadow eval that measures faithfulness and citation alignment
- B. Fine-tune
- C. A new embedding model
- D. A refusal prompt

**Answer: A.** Without an eval signal that reflects production, no fix can be calibrated or regression-tested. B, C and D are fixes chosen before you know which failure you are fixing.

**4.13 [SJR · Arch]** Product wants the frontier model everywhere; finance wants cheap models only. What standard do you set?

**Model answer**: Reject both extremes. Model choice is decided **per task by evaluation** against quality, latency and cost SLOs. Build it into a **gateway router**: tier by task, try the cheaper model first, fall back on low confidence or validation failure, and cache. Each workload then lands on the cheapest model that meets its measured bar.

**4.14 [SJR · Eng]** A multi-step support agent uses a GPT-4-class model for every step. It breaches latency and cost targets, and quality can't regress. What do you redesign?

**Model answer**: Profile each step for cost, latency and sensitivity to quality. Route deterministic steps (classify, route, extract, format arguments) to a small model and keep the frontier model for reasoning and the final reply. Add caching and fallback-on-failure. Gate the change on an offline eval plus an online A/B on task completion and [CSAT](../ai-glossary.md#csat-customer-satisfaction-score) (Customer Satisfaction score).

**4.15 [MCQ · Arch]** Document classification needs sub-200 ms p95 under a cost cap. The frontier model costs 25× more and misses the [SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective). What stance?
- A. Frontier + caching
- B. A small fine-tuned classifier with confidence-triggered fallback to the frontier model, codified as a reusable pattern
- C. The small model only, mandated everywhere
- D. Frontier + retries, accepting the miss

**Answer: B.** It meets the SLO and the cap, keeps hard cases covered, and becomes a reusable pattern. C over-generalises. See [small classifiers — what, why, when](./01-model-topology-and-inference-economics.md#small-classifiers--what-why-when).

**4.16 [SJR · Arch]** A three-tier router sends too many easy queries to the mid-tier model. Lowering the threshold hurts long-tail quality. How do you resolve it?

**Model answer**: Stop tuning one global confidence threshold. Build an eval set **stratified by query type** and learn routing per intent or cluster (a lightweight classifier). Shadow-compare small-model and mid-tier outputs to measure the real quality gap, and gate threshold changes on an A/B with both cost and quality SLOs.

**4.17 [MCQ · Arch]** About 70% of traffic goes to an on-prem [SLM](../ai-glossary.md#slm-small-language-model) (Small Language Model), but unit cost is 3× the forecast and trivial queries keep escalating. Investigate first:
- A. Router logic and escalation thresholds
- B. [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) price rises
- C. [GPU](../ai-glossary.md#gpu-graphics-processing-unit) (Graphics Processing Unit) batching
- D. Fine-tuning the SLM

**Answer: A.** Misrouting directly drives the extra escalations. B doesn't explain trivial queries escalating, C affects on-prem throughput rather than routing, and D tries to fix the model when the router is sending it the wrong work.

**4.18 [MCQ · Eng]** An agent with 12 tools invents tool names and sends malformed arguments. What is the default fix before upgrading the model?
- A. Raise the temperature
- B. Strict JSON-schema validation, a bounded repair loop, and rejection of unknown tool names at the orchestrator
- C. One mega-tool
- D. Full documentation in every prompt

**Answer: B.** It deterministically contains model errors. A makes output less predictable, C makes one tool's schema even harder to follow, and D bloats the context without enforcing anything.

**4.19 [MCQ · Arch]** An agent workflow hangs or emits malformed tool calls. Retries were added on every call and cost doubled. What do you prioritise?
- A. Temperature 0
- B. A new framework vendor
- C. A stronger fallback on every failure
- D. Structured-output validation, bounded retries, a circuit breaker and a typed fallback path

**Answer: D.** Blind retries multiply cost without fixing anything. A reduces variety but doesn't make output schema-valid, B changes tools without fixing the pattern, and C escalates every failure to a costlier path.

**4.20 [MCQ · Eng]** During a provider incident 40% of traffic went to the fallback model and CSAT collapsed, while uptime stayed green. What do you fix?
- A. A second frontier vendor
- B. Quality-based routing with per-model eval gates. The fallback serves only query classes where its quality is acceptable; the rest hard-fail or go to a human
- C. Longer timeouts
- D. More caching

**Answer: B.** A fallback is only useful where its quality is acceptable. A adds a second model that is also unmeasured, C makes the outage slower, and D only helps repeated questions.

**4.21 [MCQ · Arch]** What should be the primary production-readiness eval gate for the platform?
- A. 50 human spot checks
- B. One aggregate LLM-judge score
- C. A task-specific eval set with ground truth and per-dimension metrics (accuracy, grounding, safety, latency, cost) tracked per release and per change
- D. A two-week 5% A/B

**Answer: C.** It is repeatable, multi-dimensional, and catches regressions before users see them. A is too small and not repeatable, B hides which dimension regressed, and D exposes real users before any gate.

**4.22 [MCQ · Eng]** Semantic cache hit rate is about 12% despite heavy repetition. Check first:
- A. Volatile tokens in the cache key (timestamps, user IDs)
- B. A bigger similarity model
- C. Redis eviction
- D. Prefix routing on replicas

**Answer: A.** Volatile tokens in the key make every request unique. B and C tune a cache that is never being matched, and D is about provider or KV (key-value) prefix caching, not a semantic response cache.

**4.23 ★ [SJR · Arch]** A team wants to add an agent framework with autonomous planning to a five-step invoice flow that never varies. What do you advise?

**Model answer**: Use a **deterministic workflow**: fixed steps in code, with LLM calls only where judgement is needed (such as extraction). It is cheaper, faster, testable and auditable. Use agents only where the path really can't be known in advance. Simplest adequate design wins.

**4.24 ★ [MCQ · Eng]** RAG answers are slow and retrieval is 60% of latency. The index holds 30M chunks with heavy metadata filtering. First step?
- A. Shrink the LLM
- B. Profile the retrieval stage: index type and parameters ([HNSW](../ai-glossary.md#hnsw-hierarchical-navigable-small-world) (Hierarchical Navigable Small World) ef/M), pre-filtering vs post-filtering, filter cardinality and partitioning
- C. Remove the reranker
- D. Cache everything

**Answer: B.** Measure the stage that is actually slow. A targets the 40% that isn't the bottleneck, C may cut quality for a small gain, and D risks stale and cross-permission answers.

---

## D5 — Platform and Low-Code (LLMOps)

*In this section*: questions on model registries, tracing, release and deployment safety, model upgrades and serving.

**5.1 [Conceptual · Eng/Arch]** Why does a model registry matter beyond storing model files?

**Model answer**: It records **versions, lineage, approvals and promotion stages**. You can then reproduce builds, audit which model and configuration served a request, prevent unauthorised variants, and roll back safely.

**5.2 [Conceptual · Eng]** Why should an agent service emit traces, not just application logs?

**Model answer**: Traces link prompts, retrieved context, tool calls, model versions and outputs for one run. That is what you need to debug non-deterministic, multi-step failures such as a wrong tool choice or a hallucination. Plain logs lose the causal chain.

**5.3 [SJR · Eng]** Give one deployment-safety practice for a new agent version.

**Model answer**: A **shadow or canary** rollout: mirror traffic or send a small slice to the new version while comparing **quality**, latency and cost against the current version. Ramp up if the metrics hold and roll back automatically if they regress.

**5.4 [MCQ · Eng]** v2 has a new prompt and a new provider and scores +4 points on 500 offline cases. What is the safest rollout?
- A. 100% now, keeping v1 code
- B. Shadow on live traffic, then canary with automatic rollback on latency, cost and quality
- C. Race v1 and v2 on every request
- D. A one-week 50/50 A/B

**Answer: B.** It validates the change on the real distribution with a limited blast radius. A trusts a +4 that may be noise, C doubles cost with no decision rule, and D exposes half of all users first.

**5.5 [MCQ · Arch]** A new provider model wins on the golden set but is mixed on tenant evals. What is the platform default?
- A. Pin everyone to the new model with one-click rollback
- B. Versioned aliases, shadow for a sample of tenants, promote per tenant only after that tenant's eval passes, and keep the old alias warm
- C. Opt-in forever
- D. A global A/B with an aggregate win-rate threshold

**Answer: B.** Quality is workload-specific and rollback stays instant. A ignores the mixed tenant results, C never converges, and D lets an aggregate win hide tenant regressions.

**5.6 [MCQ · Arch]** Six products share a prompt library. After a model upgrade, three products regress and the net change is +2%. Next?
- A. Proceed
- B. Roll back until teams rewrite prompts
- C. Keep it and patch prompts afterwards
- D. Segment the golden suite by product and gate each product's rollout on its own suite

**Answer: D.** Aggregates hide regressions. A and C ship known regressions to three products; B punishes the three products that improved.

**5.7 [MCQ · Eng]** A team wants to push a prompt-template change straight to production because "it's not code". What does the standard require?
- A. Product owner approval
- B. A feature flag and 24 hours of error-rate monitoring
- C. Peer review and unit tests
- D. A versioned prompt that must pass the agent eval suite in CI before promotion

**Answer: D.** Prompts change behaviour as much as code does. A is a sign-off, not a test; B watches error rate, which a prompt regression doesn't move; C's unit tests don't measure model behaviour.

**5.8 [SJR · Arch]** A provider deprecates the current model in 60 days. Sequence the cutover.

**Model answer**: Pin both versions. Shadow the new version on live traffic against the eval suite and business KPIs (key performance indicators), then canary with **rollback criteria written in advance**. Use dual logging for diffing, and keep the old version available as rollback until the end of its support window.

**5.9 [SJR · Arch]** Three teams deploy agents differently: serverless, Kubernetes with a sidecar, and a direct managed endpoint. What is your first move?

**Model answer**: Introduce a **thin model gateway** that all three must call. It standardises auth, logging, rate limits, routing and cost tracking. Teams keep their runtimes for now and converge on a reference deployment over time. You get governance without stalling delivery.

**5.10 [MCQ · Arch]** p95 latency, error rate and cost are flat while "wrong answer" complaints rise. What do you add to observability first?
- A. Distributed tracing for slow spans
- B. Per-request capture of prompt, retrieved context and output, linked to user feedback
- C. GPU metrics
- D. Uptime probes

**Answer: B.** The problem is quality, and you need request-level evidence. A, C and D measure speed and availability, which are already flat.

**5.11 [SJR · Eng/Arch]** A LangGraph service on Kubernetes is "sometimes wrong and slower", but dashboards are green. What do you check first?

**Model answer**: Pull per-request traces and tool-call history for the bad sessions and diff them against the previous model and prompt versions in the registry. Likely causes are a prompt or model change, a slower retrieval tool, or longer agent paths. Traces show these; infrastructure metrics don't.

**5.12 [SJR · Arch]** A vLLM-based RAG service's p95 latency drifted up 40% and some answers cite outdated policies, with no alert. Which signals do you pull, and what gap does this expose?

**Model answer**: Pull per-stage traces (retrieval latency, prompt tokens, KV-cache hit rate, tokens per second) plus the index freshness and version and the model and prompt version at request time. The gap: they monitor infrastructure only, with **no SLOs on AI-specific signals** such as freshness, groundedness from shadow eval, and per-stage latency budgets.

**5.13 [MCQ · Eng]** A 13B fine-tuned model serves about 80 [RPS](../ai-glossary.md#qps--rps-queries--requests-per-second) (Requests Per Second) during business hours, with strict p95 and repeated system prompts. Which deployment?
- A. Lambda loading weights from S3
- B. Dedicated vLLM on Kubernetes GPU nodes with an HPA (Horizontal Pod Autoscaler) and prefix caching
- C. Scale-to-zero serverless
- D. A single VM (virtual machine) running a Python process

**Answer: B.** Steady traffic and latency SLOs suit dedicated GPUs, and vLLM's paged attention and prefix caching fit the repeated prompts. A and C have cold starts; D has no resilience.

**5.14 [MCQ · Arch]** You need one deployment mechanism across sovereign cloud, hyperscaler and edge, with vendor-exit options. What principle?
- A. One hyperscaler's managed serving
- B. Serverless everywhere
- C. Containerised, orchestrated serving defined in IaC (Infrastructure as Code), so the same artefact deploys everywhere under the same controls
- D. Each business unit chooses

**Answer: C.** It is portable and consistently controlled. A locks you into one vendor, B doesn't run on sovereign or edge sites with GPUs, and D gives you no common controls.

**5.15 [SJR · Arch]** A business unit wants to deploy a fine-tuned model for a healthcare client from a notebook straight to an endpoint, "for next week". What do you require?

**Model answer**: Refuse the notebook-to-production path. The model must be a **registered, reproducibly built artefact with data lineage**, with eval and red-team results, deployed through IaC with monitoring and rollback. [HIPAA](../ai-glossary.md#hipaa-health-insurance-portability-and-accountability-act) (Health Insurance Portability and Accountability Act) and validation rules require traceable provenance, and a one-off deploy breaks accountability.

**5.16 [MCQ · Eng/Arch]** A new agent for a bank has low, bursty traffic and strict residency and audit needs. Managed hyperscaler service or self-managed containers?
- A. Self-managed from day one
- B. Managed forever
- C. A short, time-boxed build-vs-consume evaluation against the specific controls, then the cheapest option that meets them at current scale
- D. Both, for flexibility

**Answer: C.** Evidence before commitment, without over-engineering.

**5.17 [MCQ · Arch]** A generative service replaces a rules-based workflow that touches customer communications. What is the default rollout?
- A. Blue/green after offline eval
- B. A 5% canary on infrastructure errors only
- C. Shadow alongside the legacy system, then a progressive canary gated on quality and safety evals
- D. A flagged full rollout with on-call monitoring

**Answer: C.** The legacy outputs give you a real-traffic baseline.

**5.18 [MCQ · Eng]** A delivery lead wants to drop the online canary gate because offline evals are green. What is the strongest reason to keep it?
- A. It's an industry norm
- B. Offline sets drift from live traffic; the canary catches regressions that golden sets miss
- C. Executive dashboards
- D. Latency can't be measured before production

**Answer: B.** A and C aren't engineering reasons, and D is false: latency can be measured offline, it is quality on live traffic that can't.

**5.19 [SJR · Eng]** Before go-live you can add only one observability capability to a RAG assistant. Which one, and why?

**Model answer**: End-to-end request tracing that captures retrieved chunks, the rendered prompt and the answer under one request ID. Without it you can't tell whether a failure came from retrieval or generation, and every incident becomes guesswork.

**5.20 ★ [SJR · Arch]** A low-code agent builder lets business users publish agents connected to SharePoint and email. Two months in, 140 agents exist. What platform controls do you add?

**Model answer**: An **inventory** of agents with owners, a required environment and [DLP](../ai-glossary.md#dlp-data-loss-prevention) (Data Loss Prevention) policy (which connectors can combine), **least-privilege connectors** that run as the user, admin approval for external sharing and state-changing actions, a **promotion path** where agents over a risk tier must graduate to the pro-code pipeline with evals, and usage, cost and audit telemetry.

**5.21 ★ [MCQ · Arch]** The gateway's cost dashboard shows spend but can't attribute it. What do you require of callers?
- A. Monthly self-reported estimates
- B. Mandatory tenant, application and use-case tags on every call, enforced by the gateway, with budgets and alerts per tag
- C. Per-team API keys only
- D. A cost review board

**Answer: B.** Attribution must be enforced at the single choke point. A is unreliable, C attributes by team but not by use case, and D reviews costs it still can't attribute.

---

## D6 — Risk and Governance

*In this section*: questions on prompt injection, PII, audit trails, residency, training-data rights and agent autonomy.

**6.1 [Conceptual · Arch]** Why is input filtering alone insufficient against prompt injection for tool-using agents? What else do you mandate?

**Model answer**: Injections arrive through retrieved documents and tool outputs that input filters never see. You need **execution-side controls**: tool allow-lists, scoped permissions, a policy layer on arguments, and human approval for sensitive actions.

**6.2 [Conceptual · Eng]** Why can logging raw prompts and responses to a shared observability tool be a compliance problem?

**Model answer**: They contain PII and regulated data injected by users or retrieved documents. Verbatim logs can breach residency, retention or access rules even when the agent behaves correctly. Redact, scope access, keep logs in-region and set retention.

**6.3 [Conceptual · Eng]** Why must an agent audit trail capture more than the final response?

**Model answer**: Reconstructing, defending or debugging a decision needs the chain: prompt, retrieved context, tool calls with arguments, model and prompt versions, and human approvals. Without it you can't prove compliance or find where an error or bias entered.

**6.4 [Conceptual · Arch]** Why turn EU AI Act or HIPAA obligations into technical invariants rather than policy guidance?

**Model answer**: Invariants such as enforced redaction, residency-aware routing, mandatory audit logging and eval gates are checked by machines, can't be bypassed, and produce evidence automatically. Guidance depends on each team's discipline, doesn't scale and lets drift go unnoticed between audits.

**6.5 [SJR · Arch]** An HR-case RAG assistant containing PII must be live in three weeks. Which controls do you require?

**Model answer**: PII classification and masking at ingestion. **Vector-store access controls that mirror source entitlements**. Embeddings and inference in the correct region. Audit logging of retrievals and prompts. A **[DPIA](../ai-glossary.md#dpia-data-protection-impact-assessment) (Data Protection Impact Assessment)** sign-off before release.

**6.6 [SJR · Arch]** A bank's RM (relationship manager) assistant sometimes returns another client's data when names are similar, and the index spans all clients. What is your decision?

**Model answer**: **Block the release.** The root cause is missing per-client entitlement filtering **at retrieval time**: metadata filters tied to the caller's identity must apply before chunks reach the model. Output guardrails can't fix a leak that happens upstream.

**6.7 [SJR · Eng]** A user pastes a fake "system message" and the bank agent reveals tool names and schema. What are the first two defences?

**Model answer**: (1) Strict separation of system and user content: treat all user input as untrusted data, and flag instruction-like patterns. (2) Least privilege on output: a structured response schema that returns only user-facing fields, plus an output guardrail that blocks tool names, schemas and system-prompt content.

**6.8 [SJR · Eng]** A healthcare intake agent must keep data in the EU and every decision must be auditable. What are the top three controls?

**Model answer**: (1) EU-pinned model and vector endpoints, with contractual confirmation of no cross-region training or logging, and identifiers masked before the LLM. (2) A full audit trail: inputs, context, model version, prompts, outputs and the clinician's decision. (3) **Human sign-off on every drafted reply.**

**6.9 [MCQ · Arch]** A malicious PDF made an agent call `refund` with parameters the attacker chose. What standard do you enforce first?
- A. A content-safety classifier on uploads
- B. State-changing tools run only through a policy layer that validates identity and parameters, with human approval above a risk threshold
- C. A stricter system prompt
- D. An LLM judge for tool calls

**Answer: B.** It is a durable control regardless of how the injection got in. A and D are bypassable detectors, and C is a prompt that the injection was designed to override.

**6.10 [MCQ · Eng]** A planner passes full user messages and retrieved documents to specialists that can send email or query the customer DB. What most reduces the blast radius?
- A. An injection classifier
- B. Summarise before forwarding
- C. Minimal typed input contracts per specialist, and tool calls through a policy layer with allow-lists and user permissions
- D. A stronger "ignore instructions" prompt

**Answer: C.** It limits the damage even when the model is fooled. A and D try to stop the model being fooled and will eventually fail; B still forwards attacker text, only shorter.

**6.11 [MCQ · Eng]** An agent calls SQL, email-send and file-write tools. Which control do you insist on first?
- A. A reviewer LLM
- B. Per-tool scopes bound to the end user's identity, with human approval on irreversible actions
- C. Fine-tune on the acceptable-use policy
- D. Weekly log reviews

**Answer: B.** It is foundational; the others assume it exists.

**6.12 [SJR · Arch]** A web-browsing agent with a payments API can be steered by hidden page instructions to exfiltrate data. What do you mandate, and what won't you ship without?

**Model answer**: **Privilege separation**: no execution path that processed untrusted web content can reach the payments tool. Add allow-lists, per-tool scopes and human confirmation on payments. Don't ship without provenance tagging, instruction-hierarchy enforcement and a red-team regression suite that gates releases.

**6.13 [MCQ · Arch]** An underwriting assistant logs user ID, the final response and latency. What must you add before release?
- A. Full prompt, retrieved chunks with source IDs, tool calls with arguments and results, and model/version IDs, linked by a correlation ID
- B. Logprobs and embeddings
- C. 90 days of redacted history
- D. Thumbs feedback

**Answer: A.** Reconstructing each decision is non-negotiable for regulated decision support. B is low-level detail that doesn't explain a decision, C keeps history without the decision inputs, and D is a signal, not a record.

**6.14 [MCQ · Arch]** For a high-risk clinical assistant under the EU AI Act and ISO 42001, what is the highest-priority invariant?
- A. A monthly bias report
- B. Model and system cards
- C. A gateway that blocks [PHI](../ai-glossary.md#phi-protected-health-information) (Protected Health Information) from leaving the EU
- D. A tamper-evident audit trail linking each recommendation to model version, prompt, context, user and human override

**Answer: D.** Per-decision traceability is what makes every other control auditable. A is periodic, B is documentation, and C covers residency but can't reconstruct any single recommendation.

**6.15 [MCQ · Eng]** A refund agent decides refunds without human review, up to a threshold. What is the most important artefact before go-live?
- A. A prompt guide
- B. A load-test report
- C. A red-team report
- D. A decision record with version pinning, an eval on representative labelled data broken down by fairness and error rate, and a rollback plan tied to monitored metrics

**Answer: D.** Autonomous financial actions need reproducibility, evidence about quality across groups, and a recovery path.

**6.16 [MCQ · Arch]** A shared RAG service will index personal data for the EU, UK and India. Product wants one global index. What position do you take?
- A. A global index with encryption and ACLs
- B. A global index with tokenised PII
- C. Partition the store by residency zone and route through a region-aware retrieval layer tied to the caller's jurisdiction
- D. Global by default, with per-tenant indexes on request

**Answer: C.** Residency applies to embeddings and chunks as well as the source. A and B change who can read the data, not where it lives; D makes residency an exception rather than the default.

**6.17 [MCQ · Arch]** A new rule says EU personal-data embeddings must **never be co-resident** with non-EU embeddings, even transiently during fan-out. What is the response?
- A. Row-level ACLs
- B. Logical shards that the orchestrator drops
- C. Physically separate per-jurisdiction indices with a federation layer that enforces policy before fan-out, accepting the loss of cross-region recall
- D. Post-retrieval redaction

**Answer: C.** Only physical isolation satisfies "never co-resident". A, B and D all keep EU and non-EU embeddings in the same store and filter afterwards.

**6.18 [MCQ · Arch]** Agents surface restricted material through indirect retrieval and summaries. What is the primary fix?
- A. An output classifier
- B. A policy-enforced retrieval surface: every node carries provenance and access labels, and queries are filtered by clearance and jurisdiction **before** reaching the context
- C. Hard per-tenant partitions with no cross retrieval
- D. Prompt instructions and refusal fine-tuning

**Answer: B.** It stops restricted content at the source. C destroys the shared value, and A and D are leaky.

**6.19 [MCQ · Eng]** An EU client wants call summaries from a US-hosted vendor model with zero retention, and no raw PII may leave the EU. Best approach?
- A. The US model with zero retention and a DPA (data processing agreement)
- B. An EU-region model receiving raw transcripts
- C. Redact PII in an EU preprocessing step, send the redacted text to an EU-region model, and keep the re-identification map in the EU with audit logs
- D. A small self-hosted EU model

**Answer: C.** It satisfies residency, minimisation and governance together. A still transfers raw PII to the US (zero retention limits storage, not transfer), B skips minimisation, and D may not meet the quality bar and still sees raw PII.

**6.20 [SJR · Arch]** A team wants to fine-tune on EU health claims data and serve from a US region for latency. What concerns do you raise?

**Model answer**: The weights may have **memorised personal health data**, so serving them from the US can amount to an unlawful cross-border transfer of special-category data under GDPR. (HIPAA is a US law about who may handle health data and how; it is not what restricts moving EU data to the US, so don't cite it as the main constraint here.) Require in-region serving, *or* proof through membership-inference and extraction testing plus differential privacy or masking that no residual personal data can be retrieved. Back it with data-processing addenda and documented residency controls.

**6.21 [SJR · Arch]** Data from a newly acquired subsidiary with an ambiguous licence lifted the coding assistant's quality by 8%. The business wants to continue. What is your decision?

**Model answer**: **Stop ingesting it now and quarantine affected checkpoints.** Unresolved rights create contamination risk that costs far more than 8%. Before the next run, require written licence clarification, a lineage audit proving the data is isolated and can be reproducibly removed, and a re-baselined eval on clean data.

**6.22 [MCQ · Arch]** What is the foundational invariant so every tuned model can be defended to regulators?
- A. Quarterly legal reviews
- B. Model cards per business unit
- C. One curated dataset lake
- D. Machine-verifiable lineage (source, licence, consent, jurisdiction) on every dataset, with the training orchestrator refusing jobs that fail policy and keeping signed attestations

**Answer: D.** It is preventive, uniform and produces evidence by construction. A is periodic and detective, B is documentation, and C blocks legitimate new sources without proving anything about the lake's contents.

**6.23 [MCQ · Arch]** Training data mixes licensed data, scraped data and client logs that permit "model improvement", and legal is concerned. What is the first control?
- A. Differential privacy
- B. Provenance and licence metadata enforced at ingestion, with jobs refusing any shard that lacks a cleared licence tag
- C. Membership-inference testing after training
- D. Use licensed data only for now

**Answer: B.** It is the root-cause control. A and C treat symptoms; D sidesteps the problem.

**6.24 [SJR · Arch]** The business wants a treasury agent's transfer limit raised from 50k to 5M USD to hit a quarterly target. How do you arbitrate?

**Model answer**: Refuse a blanket raise. Tie the limit to a **risk-calibrated autonomy envelope**: red-team certification at the new blast radius, dual human approval above a threshold, risk-calibrated decoding and reasoning budgets, a signed audit trail, and a kill switch with a rollback runbook. Roll out **progressively** (250k → 1M → 5M), with shadow eval and automatic pause criteria at each tier.

**6.25 [SJR · Eng/Arch]** Wealth advisors in one region might see another region's clients through the chatbot. What controls do you require, and how do you verify them?

**Model answer**: Document-level and retrieval-level access control bound to the advisor's identity and region, not filtering in the UI. Verify with an **adversarial cross-region leakage test set** run in CI, and an audit trail showing retrieved sources and the user's entitlements per query.

**6.26 ★ [SJR · Arch]** Legal asks whether a customer-facing chatbot falls under the EU AI Act's high-risk category. How do you approach it, and what is in place either way?

**Model answer**: Classify by **use case**, not technology. A general support chatbot usually has **transparency** obligations (disclose that it's AI). Use in areas such as credit scoring, employment or essential services can make it high-risk. Either way, run the platform invariants (audit logging, human escalation, eval gates, incident process) so moving to a higher classification means adding evidence, not rebuilding.

**6.27 ★ [MCQ · Eng]** An agent's memory stores user preferences across sessions. A user asks to be forgotten. What must happen?
- A. Delete the chat UI history
- B. Delete or tombstone their memory entries, embeddings, caches and traces according to retention policy, and verify the deletion
- C. Nothing; memory is derived data
- D. Retrain the model

**Answer: B.** Erasure covers derived stores. D only applies if their data was used for training.

**6.28 ★ [SJR · Arch]** A vendor's model card says it was trained "on licensed and public data". Procurement asks if that is enough for a regulated client. What do you ask for?

**Model answer**: A model card is documentation, not assurance. Ask for **contractual** terms: IP (intellectual property) indemnity, data-use terms (no training on your data), residency and sub-processor lists, model version-change notices, security attestations ([SOC 2](../ai-glossary.md#soc-2-system-and-organization-controls-2) (System and Organization Controls 2) / ISO 27001), and incident-notification SLAs. Also run your own evals and red-team tests on the target use case.

---

## Answer Patterns That Score Level 4

*In this section*: the habits that top answers share across every domain. Re-read it before a practice session.

1. **Diagnose before you prescribe.** First say "retrieval vs generation", "data vs model" or "router vs model". Fixes come after the diagnosis.
2. **Measure first.** Token instrumentation, traces and segmented evals come before swapping models or vendors.
3. **Simplest adequate design.** Prompt → RAG → workflow → agent → fine-tune. Push back on fine-tuning for knowledge that changes.
4. **Controls in code, not prompts.** Schemas, validators, policy layers, gateways and retrieval-time access control.
5. **Release discipline.** Pin, evaluate per segment, shadow, canary on **quality**, keep rollback warm.
6. **Assume breach.** Least privilege, a policy layer, privilege separation, and human approval on irreversible actions.
7. **Residency covers derived data.** Embeddings, caches, traces and weights.
8. **Prevent rather than detect.** Lineage-as-code and invariants beat reviews and documents.
9. **Name the trade-off.** "Accept recall loss across regions", "the reranker adds latency but it's mandatory for regulated use".
10. **End with verification.** "…and verify with an adversarial test set and audit trail before go-live."

---

## Navigation

**Previous:** [Data rights, residency and agent autonomy](./07-data-rights-residency-and-agent-autonomy.md) · **Next:** [Evals deep dive — the eval loop and its levers](./09-evals-deep-dive-tools-and-levers.md)

**Related:** [Assessment scenario bank](./21-assessment-scenario-bank.md) · [Assessment playbook](./00-assessment-playbook.md) · [Timed scenario drills](./05-timed-scenario-drills.md) · [CCA-F scenario bank](../cca-f-master-guide/21-scenario-bank.md)

---

## Further reading

*In this section*: outside reading on the themes in this bank, official documentation first.

Curated outside reading for this page — official docs first, then independent write-ups.

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Building effective AI agents](https://www.anthropic.com/research/building-effective-agents) — workflows vs agents, and the five composable patterns (chaining, routing, parallelisation, orchestrator-workers, evaluator-optimiser)
- [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) — graders, transcripts vs final state, and harnesses for evaluating agents
- [Contextual retrieval](https://www.anthropic.com/research/contextual-retrieval) — adding chunk context before embedding + BM25 keyword search + reranking; measured drop in failed retrievals
- [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) — treating the context window as a scarce budget: compaction, note-taking, just-in-time retrieval, sub-agents

**OpenAI — useful to compare approaches**

- [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/) — OpenAI's take on when to build an agent, single vs multi-agent, and guardrails
- [Evaluation best practices (OpenAI docs)](https://developers.openai.com/api/docs/guides/evaluation-best-practices) — eval design for tool selection, argument precision and multi-agent setups
- [Prompt caching (OpenAI docs)](https://developers.openai.com/api/docs/guides/prompt-caching) — automatic prefix caching, prompt_cache_key and measuring hit rate

**Independent practitioners, papers and standards**

- [Eugene Yan — Patterns for building LLM-based systems & products](https://eugeneyan.com/writing/llm-patterns/) — evals, RAG (retrieval-augmented generation), fine-tuning, caching, guardrails, defensive UX and feedback in one catalogue
- [What we learned from a year of building with LLMs](https://applied-llms.org/) — tactical, operational and strategic lessons from six practitioners
- [Hamel Husain & Shreya Shankar — AI Evals FAQ](https://hamel.dev/blog/posts/evals-faq/) — practical answers: error analysis first, binary judgments, minimum viable eval setup
- [Simon Willison — The lethal trifecta for AI agents](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/) — private data + untrusted content + a way to send data out = exfiltration risk
