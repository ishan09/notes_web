
# LLMOps — Release, Evaluation and Observability

> **Before You Start**: Read [model topology and inference economics](./01-model-topology-and-inference-economics.md) and the [CCA-F evaluation notes](../cca-f-master-guide/11-evaluation.md). This page covers what happens **after** the design is chosen: how you ship changes to an [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) system safely, how you prove it still works, and how you find out quickly when it doesn't.

**Why this page exists**: about a third of AI Engineer and AI Architect assessment questions are LLMOps scenarios. Examples: "the provider is upgrading the model in 30 days", "dashboards are green but users say the answers are wrong", "copilot-written tests all pass". The correct answer is almost always one of a small set of patterns, and this page teaches them.

---

## Table of Contents

1. [Why LLM Releases Are Different](#why-llm-releases-are-different)
2. [Version Everything — the Release Manifest](#version-everything--the-release-manifest)
3. [Golden Sets Done Right](#golden-sets-done-right)
4. [What to Measure — Evaluation Dimensions](#what-to-measure--evaluation-dimensions)
5. [LLM-as-Judge with Rubrics](#llm-as-judge-with-rubrics)
6. [The Release Pipeline — CI Gate, Shadow, Canary, Promote](#the-release-pipeline--ci-gate-shadow-canary-promote)
7. [Production Observability](#production-observability)
8. [Diagnosing "Wrong Answers"](#diagnosing-wrong-answers)
9. [Agent Reliability Patterns](#agent-reliability-patterns)
10. [Streaming and Tool Calling Through a Gateway](#streaming-and-tool-calling-through-a-gateway)
11. [Caching That Actually Hits](#caching-that-actually-hits)
12. [AI-Assisted Code — Reviewing Copilot Output](#ai-assisted-code--reviewing-copilot-output)
13. [Anti-Patterns](#anti-patterns)
14. [Interview Questions](#interview-questions)

---

## Why LLM Releases Are Different

**What**: in a normal service, behaviour changes only when you deploy code. In an LLM system, behaviour changes when **any** of these change:

| Moving part | Who changes it | Typical failure if unmanaged |
|---|---|---|
| Model version | You, **or the provider silently** | Subtle output drift, broken [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation), new refusals |
| Prompt / system message | Engineers, often "not a code change" | Dropped disclaimers, format drift |
| Retrieval index and embedding model | Ingestion pipeline | Stale or missing context |
| Tool schemas and APIs | Other teams | Malformed tool calls, wrong arguments |
| Sampling config (temperature, max tokens, reasoning budget) | Anyone with config access | Variance, truncation, cost spikes |
| Live traffic mix | Your users | Golden set no longer represents reality |

**Why it matters**: if only code is versioned and tested, most regressions will come from the parts that aren't. Uptime and error-rate dashboards stay green while quality degrades.

**How (the rule)**: treat every row in the table as a **versioned artifact** that passes the **same evaluation gate** before it reaches production.

---

## Version Everything — the Release Manifest

**What**: a release manifest is one record that pins every moving part for a given deployment.

```yaml
release: claims-triage-agent@2026.12.3
model:            { provider: vendor-a, id: model-x-2026-10-01, alias: triage-default }
fallback_model:   { provider: vendor-b, id: model-y-2026-08-15 }
prompt:           { id: triage-system, version: 14, sha: 9f3c... }
retrieval:        { index: policies-v7, embedding_model: embed-3-large@2026-05, chunker: structure-v2 }
tools:            { refund_api: v3-schema, account_lookup: v2-schema }
sampling:         { temperature: 0.1, max_output_tokens: 800 }
eval_report:      evals/2026.12.3/report.json   # must exist and pass before promotion
```

**Why**: when an incident happens you need to answer "exactly what was serving this request?" This lets you roll back to a known-good combination instead of guessing.

**How**:
- **Model registry**: store model versions (including fine-tunes and adapters) with **lineage** (training data, code, parameters), **approval status** and **promotion stage** (dev → staging → prod). A registry is more than file storage. It is the audit record of what is serving and who approved it.
- **Aliases**: applications call `triage-default`, not a raw model ID. The platform moves the alias, which makes rollback a pointer change.
- **Pin provider model versions**: use dated or versioned model IDs, never "latest". A provider auto-upgrade then becomes a planned event instead of a surprise.
- **Prompts live in git**: they are reviewed and evaluated like code. "It's not a code change" is never a reason to skip the gate.
- **The embedding model version is part of the index's identity**: vectors from different embedding models are not comparable. Changing the embedding model means building a new index (`policies-v8`), not updating in place. See [blue/green re-indexing](./02-document-parsing-and-ingestion-architecture.md#re-indexing-safely-bluegreen-index).

---

## Golden Sets Done Right

**What**: a golden set is a curated list of inputs with known-good outputs or pass criteria. It is the regression test suite for an LLM system.

**Why it matters more on a shared platform**: when many teams depend on one prompt or model, an upgrade can silently break consumers you never talk to. A central golden suite catches it once, before release, instead of six teams finding it in production.

**How to build one that doesn't lie to you**:

| Rule | Why | Failure if ignored |
|---|---|---|
| **Task-specific**, not a generic benchmark | Quality is workload-specific | A model that wins public benchmarks loses on your task |
| **Segmented** by product, tenant or query type | Averages hide regressions | Net +2% overall while three products regress |
| **Held out**: eval questions are not in the index or training data | Prevents leakage | Offline scores look great; production is worse |
| **Versioned** alongside the release manifest | Results must be comparable over time | You can't tell whether a change helped |
| **Refreshed from production** on a schedule | Traffic drifts | Golden set passes at 98% while live misroutes rise |
| **Includes every past incident** as a permanent case | Prevents repeat regressions | The same bug ships twice |
| **Covers adversarial and edge cases** | Real users and attackers find them | Red-team failures reach production |

**Two subtle traps the assessment likes**:
1. **Golden set passes, production degrades.** If the golden set still passes but live quality drops, and nothing you control changed, the **traffic distribution has shifted**. Fix the set by resampling from recent traffic, not the prompt.
2. **Replay with cached context.** A shadow evaluation that replays last month's traffic **with the retrieval results cached at that time** scores candidates on context shaped by the old system. **Re-run retrieval live** against the current index during replay.

---

## What to Measure — Evaluation Dimensions

| Dimension | Question it answers | Typical metric |
|---|---|---|
| Task accuracy | Is the answer right? | Exact match, rubric pass rate |
| **Groundedness / faithfulness** | Is every claim supported by the retrieved text? | % claims supported by cited spans |
| Citation precision | Does the cited source contain the claim? | Verbatim span check, citation-alignment score |
| Retrieval quality | Did the right chunks come back? | Recall@k, [MRR](../ai-glossary.md#mrr-mean-reciprocal-rank) (Mean Reciprocal Rank) on labelled queries |
| Tool-call correctness | Right tool, right arguments? | Schema validity, argument match |
| **Trajectory quality** (agents) | Did the agent take a sensible path, with no unsafe side effects? | Step count, forbidden-action rate, task completion |
| Safety | Refusals, [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information) leaks, injection resistance | Red-team pass rate |
| Fairness | Does error rate differ across groups? | Error rate by segment |
| Latency and cost | Does it fit the [SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective) and budget? | [p95](../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile) latency, cost per task |

**Why several dimensions**: "94% accuracy" can coexist with "15% of answers cite a document that doesn't say that". Accuracy and factuality metrics **do not measure faithfulness**. Regulated clients care most about faithfulness.

**Agents need more than final-answer accuracy**: an agent that reaches the right answer after issuing a wrong refund along the way has failed. Evaluate the **trajectory and side effects**, not just the last message.

---

## LLM-as-Judge with Rubrics

**What**: a second model scores outputs that are too long or open-ended for exact match, such as summaries and explanations.

**Why per-criterion rubrics beat a single score**:
- A holistic 1–5 similarity score is noisy and hard to act on.
- Embedding cosine similarity rewards paraphrases of wrong answers.
- **Per-case criteria with pass/fail per criterion** are stable and interpretable. They tell you *what* broke.

**How**:

```text
Case 41 — contract summary
  MUST mention: termination notice period (90 days), auto-renewal clause
  MUST NOT: invent a liability cap; include legal advice
  FORMAT: <= 200 words, bullet list
Judge: evaluate each criterion independently -> PASS/FAIL + one-line reason
```

- Calibrate the judge against human labels on a sample before trusting it.
- Pin the judge's model version too. A drifting judge looks like a drifting system.
- Use a different model family for the judge where possible, to reduce self-preference bias.

---

## The Release Pipeline — CI Gate, Shadow, Canary, Promote

```mermaid
flowchart LR
    CH["Change<br/>model · prompt · index ·<br/>tool schema · config"] --> CI["CI eval gate<br/>golden + red-team suites<br/>per product / tenant"]
    CI -->|fail| X["Block and triage diffs"]
    CI -->|pass| SH["Shadow<br/>mirror live traffic<br/>no user impact"]
    SH --> CA["Canary 1–5%<br/>auto-rollback on<br/>quality · safety · latency · cost"]
    CA --> PR["Progressive promotion<br/>per tenant, after its<br/>own eval passes"]
    PR --> MON["Monitor + keep previous<br/>alias warm for rollback"]
    CA -->|regression| RB["Roll back alias"]
    MON -->|regression| RB
```

**Why each stage exists**:

| Stage | Catches | Doesn't catch |
|---|---|---|
| [CI](../ai-glossary.md#ci-continuous-integration) (Continuous Integration) eval gate | Known regressions on curated cases | Unknown query types, live distribution |
| Shadow | Behaviour on real traffic, with zero user impact | User reaction, downstream effects |
| Canary with **quality gates** (not just error rate) | Real-world regressions on a small blast radius | Rare long-tail issues (watch after promotion) |
| Per-tenant promotion | Tenant-specific regressions hidden by averages | — |

**Provider deprecation or auto-upgrade playbook** (a common question):
1. Pin the current version so nothing changes in production yet.
2. Run the **shared golden suite** against the new version in a staging gateway and triage the diffs centrally. Don't push this work onto every consumer team.
3. Shadow, then canary, with rollback criteria written down in advance.
4. Keep the old version available until the end of its support window.

**What not to do**: switch 100% because offline evals improved 4 points. Run a 50/50 A/B on customers as the first exposure. Promote globally because the aggregate win rate passed a threshold.

**Replacing a rules-based system**: run the AI path **in shadow alongside the legacy system**, compare outputs on real traffic, then canary. This gives you a ground truth that a brand-new feature never has.

---

## Production Observability

**What**: for every request, capture enough to reconstruct **why** the system answered the way it did.

```mermaid
flowchart TB
    subgraph TRACE["One trace per request (correlation ID)"]
        direction LR
        U["User + entitlements"] --> P["Prompt version<br/>+ rendered prompt"]
        P --> R["Retrieved chunks<br/>with source IDs + scores"]
        R --> T["Tool calls<br/>arguments + results"]
        T --> O["Model ID + output<br/>tokens · latency per stage"]
        O --> F["User feedback<br/>thumbs + reason"]
    end
    TRACE --> STORE["Trace store<br/>redacted · access-scoped ·<br/>retention policy"]
    STORE --> DASH["AI SLOs and alerts"]
    STORE --> EVAL["Sampled shadow eval<br/>faithfulness · groundedness"]
```

**Why traces, not just logs**: LLM failures are non-deterministic and multi-step, such as a wrong tool chosen at step 3 or a stale chunk at rank 2. Plain application logs don't link those steps together.

**AI-specific SLOs to alert on**, in addition to uptime and error rate:
- **Index freshness**: age of newest document, ingestion lag, delete/update counts. Alert on these **independently** of "pipeline green".
- **Groundedness rate** from a sampled online eval.
- **Per-stage latency budget**: retrieval, prompt tokens, time-to-first-token, generation tokens per second, cache hit rate.
- **Fallback rate** and **escalation rate**: a spike means degraded quality even when uptime is 100%.
- **Cost per task** by request type.

**Privacy of the traces themselves**: prompts and outputs contain PII. Redact before storing, scope who can read traces, keep traces in-region, and set retention. Logging everything verbatim to a shared tool can itself be a compliance breach. See [PII handling](./04-ai-governance-and-control-plane.md#pii-handling--engineers-how-to).

---

## Diagnosing "Wrong Answers"

The most common [SJR](../ai-glossary.md#sjr-situational-judgement-response) (Situational Judgement Response) scenario is: *users report wrong answers; infrastructure metrics are fine.* Here is the decision path:

```mermaid
flowchart TB
    S["Users report wrong or stale answers"] --> Q1{"Traces captured?<br/>prompt · chunks · output"}
    Q1 -->|no| ADD["First: add request-level tracing<br/>linked to feedback"]
    Q1 -->|yes| Q2{"Right chunks retrieved?"}
    Q2 -->|no| RET["Retrieval problem"]
    Q2 -->|yes| GEN["Generation problem"]
    RET --> R1["Stale index?<br/>freshness · deletes · duplicates"]
    RET --> R2["Lexical miss?<br/>IDs, codes → add hybrid BM25"]
    RET --> R3["Chunking splits context?<br/>structure-aware + overlap"]
    RET --> R4["Source drift?<br/>new formats break parser"]
    GEN --> G1["Buried in long context?<br/>rerank, cap top-k"]
    GEN --> G2["Unfaithful paraphrase?<br/>span citations + grounding check"]
    GEN --> G3["Model or prompt changed?<br/>diff versions in the manifest"]
```

**Key moves**:
- **Separate retrieval from generation first.** Every fix depends on which side failed.
- **High recall but bad citations** means generation is fabricating. Enforce **verbatim-span grounding**, where the answer must quote a span that exists in the retrieved chunks. Don't add retrieval fixes.
- **The correct chunk is present but ignored**, usually in a long context of 60+ chunks. This is the "lost in the middle" effect. Rerank so the best chunks come first and cap the context.
- **Stale answers with a green nightly pipeline**: check whether changes are detected, whether deletes propagate, and whether old versions are duplicated. Duplicate stale chunks can outrank fresh ones.

---

## Agent Reliability Patterns

| Symptom | Wrong fix | Right pattern |
|---|---|---|
| Malformed JSON or invented tool names | Retry everything; set temperature to 0; use a bigger model | **Schema-constrained output** + validation + **bounded** repair loop that feeds back the parse error; reject unknown tool names at the orchestrator |
| Hangs and cost doubled after adding retries | More retries | **Circuit breaker** + bounded retries + **typed fallback path** (hand off, safe default) |
| Fallback model degraded customer satisfaction during an incident | Longer timeouts | **Quality-aware fallback**: the fallback serves only query classes where its measured quality is acceptable; hard-fail or hand off the rest |
| Latency creeps up over a session, accuracy unchanged | Blame the provider | **Context accumulation**: tool results pile into history. Summarise or trim history and pass only the needed fields |
| Small model escalates trivial queries; cost 3× forecast | Fine-tune the small model | Fix the **router**: its thresholds and features. Learn per-intent routing from a stratified eval set |

```mermaid
flowchart LR
    C["LLM call"] --> V{"Valid against<br/>schema + allow-list?"}
    V -->|yes| OK["Execute tool / return"]
    V -->|no| N{"Attempts < 2?"}
    N -->|yes| RP["Re-prompt with<br/>validation error"] --> C
    N -->|no| FB["Typed fallback:<br/>escalate · safe default ·<br/>human handoff"]
    CB["Circuit breaker:<br/>open after N failures"] -.-> C
```

---

## Streaming and Tool Calling Through a Gateway

**What happens**: when streaming is on, a tool call's JSON arguments arrive as **many partial deltas** spread over multiple server-sent events. The call is only complete when the stream signals the end of the block or message (a stop or finish reason).

**The bug**: a gateway or proxy that assumes one event equals one complete message, or that closes or flushes on a timer, truncates large tool payloads. The symptom is intermittent truncated tool calls and higher tail latency, **only on streaming plus tool-calling requests, only with large payloads**.

```mermaid
sequenceDiagram
    participant M as Model provider
    participant G as Gateway
    participant A as Agent
    M->>G: tool_use start (name)
    M->>G: args delta 1 {"items":[...
    M->>G: args delta 2 ...more...
    M->>G: args delta N ...]}
    M->>G: stop / finish reason
    Note over G: Accumulate deltas per tool-call ID.<br/>Parse JSON only after the stop signal.
    G->>A: complete tool call
```

**How to fix**: accumulate deltas per tool-call ID, parse only after the stop signal, apply idle timeouts **per event** rather than per message, and normalise streaming semantics across providers in the gateway's provider-abstraction layer.

---

## Caching That Actually Hits

| Cache | What it reuses | How to make it hit |
|---|---|---|
| **Provider prompt or prefix cache** | Processing of a stable prompt prefix | Put **stable content first** (system prompt, tool definitions, policies) and variable content (user question, timestamp) **last** |
| **Semantic cache** at the gateway | Whole responses for similar questions | **Normalise the key**: strip whitespace, timestamps, user IDs and request IDs before hashing or embedding; scope it per tenant and permission set |
| **Exact cache** for deterministic tools | Tool results | Key on normalised arguments; set a [TTL](../ai-glossary.md#ttl-time-to-live) (Time To Live) that matches data freshness |
| **KV or prefix cache** in self-hosted serving (e.g., [vLLM](../ai-glossary.md#vllm)) | Attention state for shared prefixes | Route requests with the same prefix to the same replica |

**Classic question**: the semantic cache hit rate is 12% despite heavy repetition. First check the **cache key**: volatile tokens such as timestamps or user IDs injected into the prompt make every request unique. Only then look at the similarity model or eviction.

**Security note**: never serve a cached answer across permission boundaries. Include the tenant and entitlement scope in the key.

**Full map** of every caching level, provider differences, control and break-even maths: [Caching for LLM systems](./10-caching-for-llm-systems.md).

---

## AI-Assisted Code — Reviewing Copilot Output

**What**: coding copilots now write a large share of code and tests. The assessment probes whether you trust that output appropriately.

**Why "all tests pass" isn't evidence**:
- **Tautological tests**: when the same model writes the code and the tests, the tests encode the same assumptions. They often assert on mocked values that mirror the implementation. You get high coverage while real defects are missed.
- **Refactors change control flow subtly**: retry counts, which exceptions are caught, backoff timing. Existing tests often don't cover those paths.
- **Volume is not coverage**: 400 generated tests can still miss timeouts, 4xx/5xx responses, auth failures and malformed payloads.

**How (team policy that scores well)**:
1. Use the copilot as a **first draft**. **Peer review stays mandatory**, because it is the accountability chain.
2. Write the **critical-path tests by hand or adversarially**, from the *specification*, not from the implementation.
3. For refactors, **review the diff for behaviour changes** in error and retry paths and add tests for uncovered edge cases before merging.
4. Add PR checklist items for AI-heavy diffs: security, error handling, data handling and licence of suggested snippets.
5. Track incidents against AI-assisted changes and adjust the policy based on that evidence.

---

## Anti-Patterns

- Calling a provider's "latest" model alias in production.
- Shipping prompt edits without running the eval suite ("not a code change").
- One aggregate score as the release gate.
- An eval set that overlaps the indexed corpus or the training data.
- Canary gates that check error rate and latency but not quality.
- Dashboards that show only infrastructure health for an AI product.
- Unbounded retries on malformed output.
- A fallback model with no measured quality bar.
- Logging raw prompts and outputs with PII to a shared observability tool.
- Accepting copilot-generated tests as proof of correctness.

---

## Interview Questions

1. Why should the embedding model version be part of the vector index's identity?
2. A provider will auto-upgrade the model in 30 days and six teams use your shared prompt. What do you do first?
3. Offline evals improved, but A/B results got worse after promotion. Name two possible causes.
4. Why does a 98% pass rate on the golden set not rule out a production regression?
5. What should a per-request trace contain for a [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) agent, and what privacy controls does the trace store need?
6. Streaming tool calls are intermittently truncated, but only for large payloads. Where do you look?
7. Your semantic cache hit rate is low despite repetitive traffic. What's the first suspect?
8. How do you review a pull request whose code and tests were both written by a copilot?

---

## Navigation

**Previous:** [Timed scenario drills](./05-timed-scenario-drills.md) · **Next:** [Data rights, residency and agent autonomy](./07-data-rights-residency-and-agent-autonomy.md)

**Related:** [Evals deep dive — tools and levers](./09-evals-deep-dive-tools-and-levers.md) · [CCA-F evaluation](../cca-f-master-guide/11-evaluation.md) · [Governance and control plane](./04-ai-governance-and-control-plane.md) · [Assessment question bank](./08-assessment-question-bank.md)

---

## Further reading

- [OpenTelemetry — Semantic conventions for generative AI](https://opentelemetry.io/docs/specs/semconv/gen-ai/)
- [Anthropic — Streaming messages (tool use deltas)](https://docs.anthropic.com/en/docs/build-with-claude/streaming)
- [Anthropic — Prompt caching](https://docs.anthropic.com/en/docs/build-with-claude/prompt-caching)
- [Lost in the Middle: How Language Models Use Long Contexts (Liu et al.)](https://arxiv.org/abs/2307.03172)
- [Judging LLM-as-a-Judge (Zheng et al.)](https://arxiv.org/abs/2306.05685)
- [MLflow — Model Registry](https://mlflow.org/docs/latest/model-registry.html)
- [vLLM — Automatic prefix caching](https://docs.vllm.ai/en/latest/features/automatic_prefix_caching.html)
- [Google — Rules of Machine Learning](https://developers.google.com/machine-learning/guides/rules-of-ml)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) — graders, transcripts vs final state, and harnesses for evaluating agents
- [A statistical approach to model evaluations](https://www.anthropic.com/research/statistical-approach-to-model-evals) — error bars, clustered standard errors and paired comparisons for eval scores

**OpenAI — useful to compare approaches**

- [Evaluation best practices (OpenAI docs)](https://developers.openai.com/api/docs/guides/evaluation-best-practices) — eval design for tool selection, argument precision and multi-agent setups
- [Evaluate agent workflows (OpenAI docs)](https://developers.openai.com/api/docs/guides/agent-evals) — trace grading and turning failures into regression tests
- [API deployment checklist (OpenAI docs)](https://developers.openai.com/api/docs/guides/deployment-checklist) — a go-live checklist covering evals, safety, rate limits and monitoring
- [Streaming API responses (OpenAI docs)](https://developers.openai.com/api/docs/guides/streaming-responses) — server-sent events and streamed tool-call deltas

**Independent practitioners, papers and standards**

- [Hamel Husain & Shreya Shankar — AI Evals FAQ](https://hamel.dev/blog/posts/evals-faq/) — practical answers: error analysis first, binary judgments, minimum viable eval setup
- [Hamel Husain — Using LLM-as-a-judge](https://hamel.dev/blog/posts/llm-judge/) — building a judge you can trust by aligning it with a domain expert
- [Martin Fowler site — Engineering practices for LLM application development](https://martinfowler.com/articles/engineering-practices-llm.html) — testing and delivery practices adapted for non-deterministic systems
- [What we learned from a year of building with LLMs](https://applied-llms.org/) — tactical, operational and strategic lessons from six practitioners
