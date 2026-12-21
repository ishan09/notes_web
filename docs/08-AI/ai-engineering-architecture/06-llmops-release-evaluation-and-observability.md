
# LLMOps — Release, Evaluation and Observability

> **Before You Start**: Read [model topology and inference economics](./01-model-topology-and-inference-economics.md) and the [CCA-F evaluation notes](../cca-f-master-guide/11-evaluation.md). This page covers what happens **after** the design is chosen: how you ship changes to an [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) system safely, how you prove it still works, and how you find out quickly when it doesn't.

**Why this page exists**: about a third of AI Engineer and AI Architect assessment questions are LLMOps scenarios. Examples: "the provider is upgrading the model in 30 days", "dashboards are green but users say the answers are wrong", "copilot-written tests all pass". The correct answer is almost always one of a small set of patterns, and this page teaches them.

**What you will be able to do after this page**

- Explain why LLM behaviour can change without a code deploy, and pin every moving part in a release manifest.
- Build a golden set and an LLM-as-judge rubric that you can trust as a release gate.
- Run a change through a CI eval gate, shadow traffic, a canary and promotion, with rollback.
- Trace a request end to end and diagnose "users report wrong answers" step by step.
- Apply agent reliability patterns, stream tool calls safely through a gateway and review AI-written code.

**How to read this page**: the first sections (why releases differ, the manifest, golden sets, metrics, judges) define what you release and how you test it; the pipeline and observability sections show how it moves to production and how you watch it. The later sections are focused problems; jump to the one you have. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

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

*In this section*: the moving parts that change an LLM system's behaviour, including ones the provider changes for you. Read it first; it explains why the rest of the page exists.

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

**A mini scenario**: on Monday nobody deploys anything. On Tuesday the retrieval team re-embeds the policy corpus with a newer embedding model, and another team adds an optional field to the `refund_api` schema. By Thursday the refund agent sends the new field with invented values in 6% of calls. Every infrastructure dashboard is green, because no code in *your* service changed. Only an eval gate that runs whenever **any** of the six moving parts changes would have caught it before users did.

> **Sampling settings are changing on newer models.** Recent Claude models no longer accept `temperature`, `top_p` or `top_k` (the request is rejected), and the old fixed "thinking budget" (`budget_tokens`) has been replaced by adaptive thinking controlled with an **effort** level (`output_config.effort`: `low` to `max`). The principle is the same: whatever knobs your provider exposes (temperature on some, effort on others) are release-managed config. Check your provider's current docs for which parameters each model accepts.

---

## Version Everything — the Release Manifest

*In this section*: one file that pins the model, prompt, index, tools and configuration for a deployment, so any release can be reproduced and rolled back.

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

*In this section*: how to build a regression test set that reflects real traffic and does not lie to you. Read it before you trust any pass rate.

> **Deeper**: building and maintaining the dataset step by step, with a worked example, is in [Evals deep dive — Step 2](./09-evals-deep-dive-tools-and-levers.md#step-2--build-the-dataset). This section focuses on golden sets for a **shared platform**.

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

#### What a golden-set case looks like

Each case is one record, usually a line in a JSONL (JSON Lines) file kept in git next to the prompt. It holds the input, the segment it belongs to, and the **pass criteria** rather than one "perfect" answer, because the model can phrase a correct answer many ways.

```json
{"id": "refund-0412",
 "segment": "billing/refunds", "tenant": "retail-eu", "source": "incident-2026-11-03",
 "input": "I was charged twice for order 88123, can I get one refunded?",
 "expect": {
   "tool_called": "refund_api",
   "tool_args": {"order_id": "88123", "reason": "duplicate_charge"},
   "must_mention": ["refund", "3-5 business days"],
   "must_not": ["promise a refund amount above the order total"]
 }}
```

The `segment` and `tenant` fields let you report pass rates per product instead of one average. The `source` field records that this case came from a real incident, so nobody deletes it as "redundant" later.

---

## What to Measure — Evaluation Dimensions

*In this section*: the quality, safety, cost and latency dimensions to score, with a typical metric for each. Use it to choose what your release gate checks.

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

**Two metrics in plain words**: **Recall@k** asks "for labelled queries, was at least one correct chunk in the top *k* results?" (Recall@5 = 0.9 means 90% of queries had a right chunk in the top 5). **MRR** averages 1 ÷ (rank of the first correct chunk), so a right chunk at rank 1 scores 1.0, at rank 4 scores 0.25. Recall tells you whether the answer was findable; MRR tells you how high it ranked.

**Why several dimensions**: "94% accuracy" can coexist with "15% of answers cite a document that doesn't say that". Accuracy and factuality metrics **do not measure faithfulness**. Regulated clients care most about faithfulness.

**Agents need more than final-answer accuracy**: an agent that reaches the right answer after issuing a wrong refund along the way has failed. Evaluate the **trajectory and side effects**, not just the last message.

---

## LLM-as-Judge with Rubrics

*In this section*: how to use a second model as a grader with per-criterion rubrics, and how to keep it honest. Read it when outputs are too open-ended for exact matching.

> **Deeper**: calibrating a judge against experts (Cohen's kappa, FAIL recall, bias levers) is in [Evals deep dive — Step 4](./09-evals-deep-dive-tools-and-levers.md#step-4--make-the-judge-trustworthy). This section covers rubric design in the release pipeline.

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

#### Worked example: a per-criterion judge in code

The judge returns **one PASS/FAIL per criterion** as JSON, so the eval runner can count failures per criterion and per segment. Structured output (`output_config.format` with a JSON schema) guarantees the reply parses, so the runner never has to guess.

```python
import json
import anthropic

client = anthropic.Anthropic()
JUDGE_MODEL = "claude-opus-5-5"   # pinned like any other release artifact

criteria = [
    "Mentions the 90-day termination notice period",
    "Mentions the auto-renewal clause",
    "Does NOT state a liability cap",
    "Does NOT give legal advice",
    "Is a bullet list of at most 200 words",
]

def judge(source_text: str, summary: str) -> list[dict]:
    response = client.messages.create(
        model=JUDGE_MODEL,
        max_tokens=2000,
        system="You are a strict evaluator. Judge each criterion independently "
               "using only the source document. Give a one-line reason first, then the verdict.",
        messages=[{"role": "user", "content":
            f"<source>{source_text}</source>\n<summary>{summary}</summary>\n"
            f"Criteria:\n" + "\n".join(f"{i+1}. {c}" for i, c in enumerate(criteria))}],
        output_config={"format": {"type": "json_schema", "schema": {
            "type": "object",
            "properties": {"results": {"type": "array", "items": {
                "type": "object",
                "properties": {
                    "criterion": {"type": "integer"},
                    "reason": {"type": "string"},
                    "verdict": {"type": "string", "enum": ["PASS", "FAIL"]},
                },
                "required": ["criterion", "reason", "verdict"],
                "additionalProperties": False}}},
            "required": ["results"], "additionalProperties": False}}},
    )
    text = next(b.text for b in response.content if b.type == "text")
    return json.loads(text)["results"]
```

A typical result for a bad summary: `[{"criterion": 3, "reason": "Says liability is capped at $1M; source has no cap", "verdict": "FAIL"}, ...]`. That tells you exactly *what* broke, which a "3/5" score never does. The reason field also comes **before** the verdict, so the judge reasons before it decides.

---

## The Release Pipeline — CI Gate, Shadow, Canary, Promote

*In this section*: the path a change takes from commit to full traffic, with the check at each stage. This is the diagram to draw in an LLMOps interview.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Change | Anything that can change answers: model, prompt, index, tool schema or config |
| CI eval gate | Automated eval suites in continuous integration; a failure blocks the release |
| Shadow | Run the new version on copied live traffic without showing users |
| Canary 1–5% | Give the new version to a small share of users with automatic rollback |
| Progressive promotion | Widen to more tenants, each after its own eval passes |
| Monitor | Watch production and keep the previous version ready |
| Roll back alias | Point the alias back at the previous version |

**Why each stage exists**:

| Stage | Catches | Doesn't catch |
|---|---|---|
| [CI](../ai-glossary.md#ci-continuous-integration) (Continuous Integration) eval gate | Known regressions on curated cases | Unknown query types, live distribution |
| Shadow | Behaviour on real traffic, with zero user impact | User reaction, downstream effects |
| Canary with **quality gates** (not just error rate) | Real-world regressions on a small blast radius | Rare long-tail issues (watch after promotion) |
| Per-tenant promotion | Tenant-specific regressions hidden by averages | — |

**Shadow vs canary in one line each**: in **shadow** mode, the new version receives a copy of live requests, but its answers are only logged and scored, never shown to users. In a **canary**, a small slice of real users (1–5%) actually gets the new version's answers, so you see real-world effects with a small blast radius. See the glossary entries for [shadow deployment](../ai-glossary.md#shadow-deployment) and [canary release](../ai-glossary.md#canary-release).

#### Example: canary rollback criteria, written before the rollout

"Rollback criteria written in advance" means something concrete like this, checked automatically by the deployment controller against the **baseline** (the current production version serving the other 95–99%):

```yaml
canary: claims-triage-agent@2026.12.3
traffic: 5%            # ramp 5% -> 25% -> 50% -> 100%, min 24 h per step
min_requests_per_step: 2000
auto_rollback_if:      # any one condition triggers rollback of the alias
  groundedness_rate:   { below_baseline_by: 2 points }   # from sampled online judge
  task_success_rate:   { below_baseline_by: 3 points }
  safety_flags:        { above: 0.1% }
  p95_latency_ms:      { above_baseline_by: 20% }
  cost_per_task_usd:   { above_baseline_by: 15% }
  error_rate:          { above: 1% }
```

Note that only the last line is a classic infrastructure metric. The rest are **quality gates**, which is what separates an LLM canary from an ordinary one.

**Provider deprecation or auto-upgrade playbook** (a common question):
1. Pin the current version so nothing changes in production yet.
2. Run the **shared golden suite** against the new version in a staging gateway and triage the diffs centrally. Don't push this work onto every consumer team.
3. Shadow, then canary, with rollback criteria written down in advance.
4. Keep the old version available until the end of its support window.

**What not to do**: switch 100% because offline evals improved 4 points. Run a 50/50 A/B on customers as the first exposure. Promote globally because the aggregate win rate passed a threshold.

**Replacing a rules-based system**: run the AI path **in shadow alongside the legacy system**, compare outputs on real traffic, then canary. This gives you a ground truth that a brand-new feature never has.

### Worked example: manifest diff and canary decision

*In this section*: a script that diffs two release manifests (and blocks an unsafe embedding change) and then applies a canary rule written before the rollout.

```python
# release_gate.py: diff two release manifests, then decide whether a canary may be promoted
old = {"model": "model-x-2026-10-01", "prompt": "triage-system@14", "index": "policies-v7",
       "embedding_model": "embed-3-large@2026-05", "tools": "refund_api@v3", "max_output_tokens": 800}
new = {"model": "model-x-2026-10-01", "prompt": "triage-system@15", "index": "policies-v8",
       "embedding_model": "embed-4@2026-11", "tools": "refund_api@v3", "max_output_tokens": 800}

print("Manifest diff:")
for k in old:
    if old[k] != new[k]:
        print(f"  {k:<16} {old[k]}  ->  {new[k]}")
if old["embedding_model"] != new["embedding_model"] and old["index"] == new["index"]:
    print("  BLOCK: embedding model changed but index name did not (vectors are not comparable)")

# Canary rule, written down before the rollout: every guardrail must hold, or roll back.
RULES = {  # metric: (direction, allowed change versus control)
    "task_success":    ("higher_is_better", -0.01),   # may drop by at most 1 point
    "safety_flags":    ("lower_is_better",  0.000),   # no increase allowed
    "p95_latency_s":   ("lower_is_better",  0.30),
    "cost_per_req_usd":("lower_is_better",  0.002),
}
control = {"task_success": 0.912, "safety_flags": 0.004, "p95_latency_s": 3.1, "cost_per_req_usd": 0.0210}
canary  = {"task_success": 0.927, "safety_flags": 0.004, "p95_latency_s": 3.6, "cost_per_req_usd": 0.0215}

print("\nCanary (5% of traffic, 48 h) vs control:")
failed = []
for m, (direction, allowed) in RULES.items():
    delta = canary[m] - control[m]
    ok = delta >= allowed if direction == "higher_is_better" else delta <= allowed
    print(f"  {m:<17} control {control[m]:<7} canary {canary[m]:<7} change {delta:+.4f}  {'ok' if ok else 'FAIL'}")
    if not ok: failed.append(m)
print("Decision:", "PROMOTE to next stage" if not failed else f"ROLL BACK ({', '.join(failed)})")
```

Output:

```text
Manifest diff:
  prompt           triage-system@14  ->  triage-system@15
  index            policies-v7  ->  policies-v8
  embedding_model  embed-3-large@2026-05  ->  embed-4@2026-11

Canary (5% of traffic, 48 h) vs control:
  task_success      control 0.912   canary 0.927   change +0.0150  ok
  safety_flags      control 0.004   canary 0.004   change +0.0000  ok
  p95_latency_s     control 3.1     canary 3.6     change +0.5000  FAIL
  cost_per_req_usd  control 0.021   canary 0.0215  change +0.0005  ok
Decision: ROLL BACK (p95_latency_s)
```

**What it shows**:
- The diff makes the release reviewable: three parts changed, and the embedding change came with a new index name, so the check passes.
- The canary improved task success by 1.5 points but **rolled back** because p95 latency rose by 0.5 s against an allowed 0.3 s. Guardrails are pass/fail; a better primary metric does not buy an exception.
- The rule was fixed **before** the rollout, so nobody argues about thresholds after seeing the results. For small differences, also check statistical significance ([online evals](./12-online-evals-experiments-and-feedback-loops.md)).

---

## Production Observability

*In this section*: what to capture in one trace per request so you can explain any answer later. Use it to design logging and tracing.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| One trace per request | All steps of one request linked by a correlation ID |
| User + entitlements | Who asked and what they may see |
| Prompt version + rendered prompt | Which prompt template and the exact text sent |
| Retrieved chunks | What retrieval returned, with source IDs and scores |
| Tool calls | Arguments and results of each tool call |
| Model ID + output | Which model answered, tokens and latency per stage |
| User feedback | Thumbs up or down and the reason |
| Trace store | Where traces are kept, redacted, access-controlled and deleted on schedule |
| AI SLOs and alerts | Service level objectives (targets) for quality, latency and cost |
| Sampled shadow eval | Grade a sample of real traffic for faithfulness |

**Why traces, not just logs**: LLM failures are non-deterministic and multi-step, such as a wrong tool chosen at step 3 or a stale chunk at rank 2. Plain application logs don't link those steps together.

**What a trace looks like**: a trace is a tree of **spans**, one per step, all sharing one trace ID. OpenTelemetry (OTel, the open standard for traces, metrics and logs) has semantic conventions for generative AI, so tools agree on attribute names such as `gen_ai.request.model` and `gen_ai.usage.input_tokens`. A simplified trace for one RAG request:

```json
{"trace_id": "4bf92f35...", "user": "u-1842 (role: claims-agent, region: eu)",
 "spans": [
  {"name": "retrieve", "duration_ms": 180, "index": "policies-v7",
   "chunks": [{"id": "pol-221#4", "score": 0.83}, {"id": "pol-090#1", "score": 0.79}]},
  {"name": "chat claude-opus-5-5", "duration_ms": 2400,
   "gen_ai.request.model": "claude-opus-5-5", "prompt_version": "triage-system@14",
   "gen_ai.usage.input_tokens": 6120, "gen_ai.usage.output_tokens": 410,
   "cache_read_input_tokens": 5200, "time_to_first_token_ms": 620},
  {"name": "execute_tool refund_api", "duration_ms": 95,
   "args": {"order_id": "88123"}, "result": "ok"}],
 "feedback": {"thumbs": "down", "reason": "cited wrong policy"}}
```

With this record you can answer "was it retrieval or generation?" in one look: if `pol-221#4` is the wrong policy, it's retrieval; if it is right but the answer misquotes it, it's generation.

**AI-specific SLOs to alert on**, in addition to uptime and error rate:
- **Index freshness**: age of newest document, ingestion lag, delete/update counts. Alert on these **independently** of "pipeline green".
- **Groundedness rate** from a sampled online eval.
- **Per-stage latency budget**: retrieval, prompt tokens, time-to-first-token, generation tokens per second, cache hit rate.
- **Fallback rate** and **escalation rate**: a spike means degraded quality even when uptime is 100%.
- **Cost per task** by request type.

**Privacy of the traces themselves**: prompts and outputs contain PII. Redact before storing, scope who can read traces, keep traces in-region, and set retention. Logging everything verbatim to a shared tool can itself be a compliance breach. See [PII handling](./04-ai-governance-and-control-plane.md#pii-handling--engineers-how-to).

---

## Diagnosing "Wrong Answers"

*In this section*: a step-by-step decision diagram for the most common scenario: users say the answers are wrong. Follow it before changing the model.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Traces captured? | Without traces you can only guess, so add them first |
| Right chunks retrieved? | Splits the problem into retrieval vs generation |
| Retrieval problem: R1–R4 | Stale index, keyword misses (fix with BM25 keyword search), bad chunking, new document formats |
| Generation problem: G1–G3 | Answer lost in a long context, answer not faithful to sources, a changed model or prompt |
| manifest | The release manifest that records every version |

**Key moves**:
- **Separate retrieval from generation first.** Every fix depends on which side failed.
- **High recall but bad citations** means generation is fabricating. Enforce **verbatim-span grounding**, where the answer must quote a span that exists in the retrieved chunks. Don't add retrieval fixes.
- **The correct chunk is present but ignored**, usually in a long context of 60+ chunks. This is the "lost in the middle" effect. Rerank so the best chunks come first and cap the context.
- **Stale answers with a green nightly pipeline**: check whether changes are detected, whether deletes propagate, and whether old versions are duplicated. Duplicate stale chunks can outrank fresh ones.

---

## Agent Reliability Patterns

*In this section*: common agent failures with the wrong fix and the right pattern for each. Use it when an agent loops, hangs or produces bad tool calls.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| LLM call | The model produces a tool call or answer |
| Valid against schema + allow-list? | Code checks the shape and that the action is allowed |
| Execute tool / return | Valid output is used |
| Attempts < 2? | Limit retries |
| Re-prompt with validation error | Tell the model what was wrong and try again |
| Typed fallback | A defined safe result: escalate, safe default or hand to a person |
| Circuit breaker | Stops calling a failing model after N failures, so failures don't pile up |

---

## Streaming and Tool Calling Through a Gateway

*In this section*: why streamed tool-call arguments arrive in pieces, the gateway bug that truncates them, and how to fix it.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Model provider | The API streaming the response |
| Gateway | Your proxy between agents and providers |
| Agent | The code that runs the tool |
| args delta | Pieces of the tool call's JSON arguments as they stream |
| stop / finish reason | The signal that the tool call is complete |
| Note | Parsing partial JSON fails, so wait for the stop signal |

**How to fix**: accumulate deltas per tool-call ID, parse only after the stop signal, apply idle timeouts **per event** rather than per message, and normalise streaming semantics across providers in the gateway's provider-abstraction layer.

#### What the events actually look like (Claude Messages API)

On the Claude API the stream is a sequence of SSE (Server-Sent Events) events. A tool call opens with `content_block_start` (carrying the tool-use `id` and `name`), its arguments arrive as many `content_block_delta` events of type `input_json_delta` with a `partial_json` fragment, and `content_block_stop` closes the block. Deltas are keyed by the block's **`index`**, so a gateway maps index to tool-call ID when the block starts. `message_delta` later carries the `stop_reason` (for example `tool_use` or `max_tokens`).

```python
import json
import anthropic

client = anthropic.Anthropic()
buffers, calls = {}, {}           # index -> list of JSON fragments / tool metadata

stream = client.messages.create(model="claude-opus-5-5", max_tokens=16000,
                                tools=tools, messages=messages, stream=True)
for event in stream:              # raw events, one per SSE message
    if event.type == "content_block_start" and event.content_block.type == "tool_use":
        calls[event.index] = {"id": event.content_block.id, "name": event.content_block.name}
        buffers[event.index] = []
    elif event.type == "content_block_delta" and event.delta.type == "input_json_delta":
        buffers[event.index].append(event.delta.partial_json)   # NOT parseable yet
    elif event.type == "content_block_stop" and event.index in calls:
        raw = "".join(buffers.pop(event.index))
        calls[event.index]["input"] = json.loads(raw or "{}")   # parse only now
    elif event.type == "message_delta" and event.delta.stop_reason == "max_tokens":
        raise RuntimeError("Output cut off: tool arguments may be incomplete")
```

The bug in the scenario is a gateway that calls `json.loads` on each fragment, or forwards the call to the agent after a fixed number of events or milliseconds. Small payloads fit in one or two events, so tests pass; a 15 KB argument list spreads over hundreds of events and gets cut.

---

## Caching That Actually Hits

*In this section*: how to make provider prompt caches and gateway response caches actually hit. The full treatment is on the [caching page](./10-caching-for-llm-systems.md).

| Cache | What it reuses | How to make it hit |
|---|---|---|
| **Provider prompt or prefix cache** | Processing of a stable prompt prefix | Put **stable content first** (system prompt, tool definitions, policies) and variable content (user question, timestamp) **last** |
| **Semantic cache** at the gateway | Whole responses for similar questions | **Normalise the key**: strip whitespace, timestamps, user IDs and request IDs before hashing or embedding; scope it per tenant and permission set |
| **Exact cache** for deterministic tools | Tool results | Key on normalised arguments; set a [TTL](../ai-glossary.md#ttl-time-to-live) (Time To Live) that matches data freshness |
| **[KV cache](../ai-glossary.md#kv-cache-keyvalue-cache) (key-value cache) or prefix cache** in self-hosted serving (e.g., [vLLM](../ai-glossary.md#vllm)) | Attention state for shared prefixes | Route requests with the same prefix to the same replica |

**Classic question**: the semantic cache hit rate is 12% despite heavy repetition. First check the **cache key**: volatile tokens such as timestamps or user IDs injected into the prompt make every request unique. Only then look at the similarity model or eviction.

**Before and after, for the cache key**:

```text
BEFORE  key = hash("[2026-12-17T09:14:03Z][req-7f3a][user-1842] What is the refund window?")
        -> every request has a different timestamp and request ID -> 0% exact hits,
           and the embedding is pulled off-target by the noise

AFTER   key = hash(tenant="retail-eu", scope="customer", locale="en-GB",
                   prompt_v=14, model="model-x-2026-10-01",
                   text=normalise("What is the refund window?"))
        -> identical questions from the same tenant and permission scope now share one entry
```

**Security note**: never serve a cached answer across permission boundaries. Include the tenant and entitlement scope in the key.

**Full map** of every caching level, provider differences, control and break-even maths: [Caching for LLM systems](./10-caching-for-llm-systems.md).

---

## AI-Assisted Code — Reviewing Copilot Output

*In this section*: why "all tests pass" is weak evidence for code a coding assistant wrote, and what to check instead.

**What**: coding copilots now write a large share of code and tests. The assessment probes whether you trust that output appropriately.

**Why "all tests pass" isn't evidence**:
- **Tautological tests**: when the same model writes the code and the tests, the tests encode the same assumptions. They often assert on mocked values that mirror the implementation. You get high coverage while real defects are missed.
- **Refactors change control flow subtly**: retry counts, which exceptions are caught, backoff timing. Existing tests often don't cover those paths.
- **Volume is not coverage**: 400 generated tests can still miss timeouts, 4xx/5xx responses, auth failures and malformed payloads.

**A tautological test, side by side with a spec-based one**:

```python
# Copilot-written: mocks the function's own collaborator and asserts the mock's value.
# It passes whatever the retry logic does, so it proves nothing.
def test_fetch_retries(mocker):
    mocker.patch("client.http_get", return_value={"ok": True})
    assert fetch_with_retry("/orders") == {"ok": True}

# Spec-based: "on 503, make at most 3 attempts in total, then raise; never retry on 400".
def test_gives_up_after_three_attempts_on_503(mocker):
    get = mocker.patch("client.http_get", side_effect=[HTTP503()] * 4)
    with pytest.raises(UpstreamUnavailable):
        fetch_with_retry("/orders")
    assert get.call_count == 3

def test_does_not_retry_on_400(mocker):
    get = mocker.patch("client.http_get", side_effect=HTTP400())
    with pytest.raises(BadRequest):
        fetch_with_retry("/orders")
    assert get.call_count == 1
```

The first test raises coverage but would stay green after a refactor that silently drops retries. The other two fail the moment behaviour drifts from the specification.

**How (team policy that scores well)**:
1. Use the copilot as a **first draft**. **Peer review stays mandatory**, because it is the accountability chain.
2. Write the **critical-path tests by hand or adversarially**, from the *specification*, not from the implementation.
3. For refactors, **review the diff for behaviour changes** in error and retry paths and add tests for uncovered edge cases before merging.
4. Add PR checklist items for AI-heavy diffs: security, error handling, data handling and licence of suggested snippets.
5. Track incidents against AI-assisted changes and adjust the policy based on that evidence.

---

## Anti-Patterns

*In this section*: common LLMOps mistakes. Use it to review a release process.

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

*In this section*: questions interviewers ask about LLM releases and monitoring. Try to answer each using the sections above.

<details><summary>1. Why should the embedding model version be part of the vector index's identity?</summary>

Vectors from different embedding models live in different spaces and cannot be compared. If you change the model in place, new query vectors are searched against old document vectors and retrieval silently gets worse. Name the index after the model (`policies-v8`) and switch with a blue/green rebuild. See [Version everything](#version-everything--the-release-manifest).
</details>

<details><summary>2. A provider will auto-upgrade the model in 30 days and six teams use your shared prompt. What do you do first?</summary>

Pin the current dated model ID so the upgrade becomes a planned event, then run every team's eval suite against the new model, diff the failures and adjust the prompt per team where needed. Roll out with shadow and canary steps and keep the old alias for rollback. See [Version everything](#version-everything--the-release-manifest) and [The release pipeline](#the-release-pipeline--ci-gate-shadow-canary-promote).
</details>

<details><summary>3. Offline evals improved, but A/B results got worse after promotion. Name two possible causes.</summary>

The golden set does not match the real traffic mix (the gain is on rare topics), or the judge rewards something users do not value (for example longer answers). Also check latency and cost changes, which users notice even when quality is the same. See [Golden sets done right](#golden-sets-done-right).
</details>

<details><summary>4. Why does a 98% pass rate on the golden set not rule out a production regression?</summary>

The set is small and fixed, so it misses new kinds of input, long-tail topics and changes in user behaviour. A 2% failure rate on the set can also hide a large drop on one segment. Monitor production with sampled evals and slice results by segment. See [Golden sets done right](#golden-sets-done-right) and [Production observability](#production-observability).
</details>

<details><summary>5. What should a per-request trace contain for a RAG agent, and what privacy controls does the trace store need?</summary>

The user and their entitlements, the prompt version and rendered prompt, retrieved chunks with source IDs and scores, tool calls with arguments and results, the model ID, output, tokens and latency per stage, and user feedback, all under one correlation ID. The store needs PII redaction, access control and a retention policy. See [Production observability](#production-observability).
</details>

<details><summary>6. Streaming tool calls are intermittently truncated, but only for large payloads. Where do you look?</summary>

At the gateway or proxy. Tool-call arguments stream as many partial pieces; a gateway that treats one event as a complete message, or flushes on a timer, cuts large payloads. Accumulate pieces per tool-call ID and parse only after the stop signal. See [Streaming and tool calling through a gateway](#streaming-and-tool-calling-through-a-gateway).
</details>

<details><summary>7. Your semantic cache hit rate is low despite repetitive traffic. What's the first suspect?</summary>

The cache key. Timestamps, request IDs or user IDs inside the prompt make every request unique. Normalise the key (strip volatile tokens) and scope it by tenant and permissions; only then look at the similarity threshold or eviction. See [Caching that actually hits](#caching-that-actually-hits).
</details>

<details><summary>8. How do you review a pull request whose code and tests were both written by a copilot?</summary>

Treat the tests as weak evidence: the same model wrote both, so they share its assumptions. Review the diff for behaviour changes in error and retry paths, write critical-path tests from the specification yourself, and keep human peer review mandatory. See [AI-assisted code](#ai-assisted-code--reviewing-copilot-output).
</details>

---

## Navigation

**Put it into practice:** [Production runbook for AI systems](./22-production-runbook-for-ai-systems.md) · [AIOps: using AI to run IT systems](./23-aiops-using-ai-to-run-it-systems.md)

**Previous:** [Timed scenario drills](./05-timed-scenario-drills.md) · **Next:** [Data rights, residency and agent autonomy](./07-data-rights-residency-and-agent-autonomy.md)

**Related:** [Evals deep dive — the eval loop and its levers](./09-evals-deep-dive-tools-and-levers.md) · [CCA-F evaluation](../cca-f-master-guide/11-evaluation.md) · [Governance and control plane](./04-ai-governance-and-control-plane.md) · [Assessment question bank](./08-assessment-question-bank.md)

---

## Further reading

*In this section*: standards, provider documentation and papers referenced on this page.

- [OpenTelemetry — Semantic conventions for generative AI](https://opentelemetry.io/docs/specs/semconv/gen-ai/)
- [Claude docs — Streaming messages (tool use deltas)](https://platform.claude.com/docs/en/build-with-claude/streaming)
- [Claude docs — Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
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
