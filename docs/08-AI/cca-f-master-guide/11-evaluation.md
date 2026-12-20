# 11 — Evaluation

> **Domain mapping:** cross-cutting. Evaluation is not a named domain, but "how would you know it works?" is the
> tiebreaker in a large share of scenario questions — and an option that adds an evaluation gate is very often
> the right one. **[Engineering knowledge]** for the metric internals; **[Architecture]** for the decisions.

---

## 11.1 Why evaluation matters

*In this section*: why a demo proves nothing about an LLM system, and the four things evaluation gives you.

### 11.1.1 Why a demo proves nothing

| Demo | Production |
|---|---|
| You chose the inputs | Users choose the inputs |
| You saw the good runs | Every run counts |
| One sample per case | Non-determinism means a distribution |
| Fixed model and prompt | Both change under you |
| You interpret the output | Downstream code consumes it |

An [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) system's behaviour is a **distribution**, not a function. "It worked when I tried it" is a sample size of
one from a distribution you have not characterised.

### 11.1.2 The four things evaluation buys you

1. **A baseline.** You cannot claim an improvement without one.
2. **A regression gate.** Prompt, model, tool and retrieval changes are all behaviour changes; evaluation is
   the only thing standing between them and production.
3. **A decision instrument.** "Is Haiku good enough here?" is answerable only with data.
4. **A shipping licence.** For regulated or high-stakes systems, measured accuracy is a compliance artefact.

> **Practical rule:** build the eval set *before* you tune the prompt. Otherwise you tune against your
> intuitions and your first measurement is already contaminated.

---

## 11.2 Types of evaluation

*In this section*: the ladder of evaluation methods from code checks to human review, and how to use an LLM judge properly.

| Type | What | Cost | Use for |
|---|---|---|---|
| **Offline / golden set** | Fixed labelled dataset, run in [CI](../ai-glossary.md#ci-continuous-integration) (Continuous Integration) | Low | Regression gating, comparisons |
| **Online / production** | Metrics on live traffic | Low marginal | Drift detection, real quality |
| **Human evaluation** | Experts score outputs | High | Ground truth, subjective quality |
| **Automated / programmatic** | Assertions, exact match, schema checks | Very low | Anything mechanically checkable |
| **LLM-as-judge** | A model scores outputs against a rubric | Medium | Subjective quality at scale |
| **A/B test** | Two variants on live traffic | Medium | Business impact |
| **Red teaming** | Adversarial probing | High | Security and safety |

### 11.2.1 The evaluation ladder

Use the cheapest method that can answer the question:

```mermaid
flowchart LR
    A["1. Programmatic assertions<br/>valid JSON? field = X?<br/>tool Y called?"] --> B["2. Deterministic metrics<br/>exact match, F1, recall@k,<br/>latency, cost"]
    B --> C["3. LLM-as-judge<br/>faithful to the context?<br/>right tone?"]
    C --> D["4. Human review<br/>actually correct<br/>and useful?"]
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| 1. Programmatic assertions | Code checks with a yes/no answer (unit-style checks, code-based grading) | [ch. 17 §17.4](./17-testing.md#174-prompt-testing) |
| 2. Deterministic metrics | Numbers computed by code against a reference (reference-based metrics) | [§11.3](#113-metrics) |
| 3. LLM-as-judge | A model grades the output against a rubric (model-based grading) | [§11.2.2](#1122-llm-as-judge--how-to-do-it-properly) |
| 4. Human review | Experts or users judge correctness (human evaluation, annotation) | [§11.8](#118-human-in-the-loop-evaluation) |
| Left to right | Each step is slower, costlier and less repeatable than the one before; use the leftmost that answers the question | This section |

Most teams jump to 3 and skip 1–2, which are cheaper, deterministic, and catch more real defects.

### 11.2.2 LLM-as-judge — how to do it properly

> **Deeper**: calibrating a judge against expert labels step by step (agreement, kappa, catching FAILs, bias checks), with runnable code, is in [Evals deep dive — Step 4](../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md#step-4--make-the-judge-trustworthy). This section keeps the exam-level rules.

An LLM scoring outputs against a rubric. Cheap and scalable; also biased, and a source of false confidence if
built carelessly.

**Rules:**

| Rule | Why |
|---|---|
| **Explicit criteria, not "rate 1–10"** | A bare numeric scale is not reproducible. Define what each level means. |
| **Binary or few-valued judgements** | "Is every claim supported? yes/no" is far more reliable than a 7-point scale. |
| **Require evidence** | Make the judge quote the span that justifies its verdict — checkable, and it improves accuracy. |
| **Use a capable model** | A weak judge is noise. |
| **Validate against humans** | Measure judge–human agreement (Cohen's κ) on a sample **before** trusting it. If κ is low, fix the rubric. |
| **Beware self-preference** | A model judging its own output is biased toward it. Prefer a different model, or at least be aware. |
| **Beware position and verbosity bias** | In pairwise comparison, randomise order; longer answers score higher unless the rubric penalises it. |
| **Structured output** | Judge verdicts should be schema-constrained so they aggregate cleanly. |

```python
JUDGE_SCHEMA = {
  "type": "object", "additionalProperties": False,
  "required": ["faithful", "unsupported_claims", "reasoning"],
  "properties": {
    "faithful": {"type": "boolean",
      "description": "True only if EVERY factual claim is supported by <context>."},
    "unsupported_claims": {"type": "array", "items": {"type": "string"},
      "description": "Verbatim claims not supported by the context. Empty if faithful."},
    "reasoning": {"type": "string"}
  }
}
```

Wiring the schema into a judge call, so every verdict comes back as valid JSON that can be counted:

```python
import json
import anthropic

client = anthropic.Anthropic()

def judge_faithfulness(context: str, answer: str) -> dict:
    response = client.messages.create(
        model="claude-opus-5-5",          # a capable judge; ideally not the model being judged
        max_tokens=2048,
        system=(
            "You are an evaluation judge. Decide whether EVERY factual claim in <answer> is "
            "supported by <context>. Quote each unsupported claim verbatim. Ignore style."
        ),
        messages=[{
            "role": "user",
            "content": f"<context>\n{context}\n</context>\n<answer>\n{answer}\n</answer>",
        }],
        output_config={"format": {"type": "json_schema", "schema": JUDGE_SCHEMA}},
    )
    text = next(b.text for b in response.content if b.type == "text")
    return json.loads(text)

verdicts = [judge_faithfulness(c.context, c.answer) for c in eval_cases]
faithfulness = sum(v["faithful"] for v in verdicts) / len(verdicts)
```

#### Worked example: checking the judge with Cohen's κ (kappa)

*What*: Cohen's κ measures how often two raters agree **beyond what chance alone would produce**. 1.0 is
perfect agreement, 0 is chance level. As a rough guide, κ above about 0.6 is substantial and above 0.8 is
strong. *Why not plain agreement?* If 90% of answers are faithful, a judge that always says "faithful" agrees
with humans 90% of the time while being useless; κ exposes that.

A human labels 100 answers; the judge labels the same 100:

| | Judge: faithful | Judge: unfaithful |
|---|---|---|
| **Human: faithful** | 70 | 5 |
| **Human: unfaithful** | 10 | 15 |

```text
observed agreement  p_o = (70 + 15) / 100                    = 0.85
chance agreement    p_e = 0.75 × 0.80 + 0.25 × 0.20          = 0.65
                          (human 75% faithful, judge 80% faithful)
kappa               κ   = (p_o − p_e) / (1 − p_e) = 0.20 / 0.35 ≈ 0.57
```

85% raw agreement looks good, but κ ≈ 0.57 is only moderate. The 10 cases where the judge passed an answer that
humans failed are the dangerous ones: read them, tighten the rubric, and re-measure before trusting the judge.

---

## 11.3 Metrics

*In this section*: metrics for classification and extraction, generation quality, calibration and operations.

### 11.3.1 Classification and extraction

| Metric | Definition | Use when |
|---|---|---|
| **Accuracy** | correct / total | Balanced classes |
| **Precision** | TP / (TP+FP) | False positives are expensive (flagging a good customer as fraud) |
| **Recall** | TP / (TP+FN) | False negatives are expensive (missing actual fraud) |
| **[F1](../ai-glossary.md#f1-score)** | Harmonic mean | Balanced view; report per class |
| **Field-level accuracy** | Per field, not per record | Extraction — tells you *which* field regressed |
| **Exact match** | String equality | IDs, enums, dates |

TP = true positives (flagged and really positive), FP = false positives (flagged but actually negative),
FN = false negatives (missed positives), TN = true negatives.

**Worked example.** A fraud classifier runs on 1,000 transactions, of which 50 are really fraud. It flags 60;
40 of those are real fraud.

```text
TP = 40   FP = 20   FN = 10   TN = 930

accuracy  = (40 + 930) / 1000        = 0.97
precision = 40 / (40 + 20)           = 0.67   → a third of the flags annoy good customers
recall    = 40 / (40 + 10)           = 0.80   → 1 in 5 frauds slips through
F1        = 2 × 0.67 × 0.80 / (0.67 + 0.80) ≈ 0.73
```

97% accuracy sounds excellent, yet the precision and recall numbers show what the business actually experiences.

**Never report only accuracy on imbalanced data.** 99% accuracy on a 1%-positive fraud task is achieved by
predicting "no" every time.

**Choosing between precision and recall is a product decision, not a modelling one.** Write down the cost of a
false positive and a false negative before you pick.

### 11.3.2 Generation quality

| Metric | Definition |
|---|---|
| **Faithfulness / groundedness** | Every claim is supported by the provided context |
| **Answer relevance** | The answer addresses the question asked |
| **Completeness** | Nothing material is missing |
| **Hallucination rate** | Share of responses containing an unsupported claim |
| **Abstention rate** | Share where the system correctly says "I don't know" |
| **Citation validity** | Every citation resolves and the quoted span exists |

**Abstention rate is the most under-used metric in [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) systems.** A system that never abstains on a corpus with
real gaps is hallucinating, and no other metric will show it.

### 11.3.3 Calibration **[named in D5 as "confidence calibration"]**

A confidence score is **calibrated** if, among predictions with confidence 0.8, ~80% are correct.

**Self-reported LLM confidence is typically poorly calibrated and usually over-confident.** Before you build
routing thresholds on it:

1. Collect (confidence, correct?) pairs on a labelled set.
2. Bin by confidence and plot a **reliability diagram** (confidence on the x-axis, observed accuracy on the
   y-axis; a perfectly calibrated system sits on the diagonal); compute **ECE (Expected Calibration Error)**,
   the average gap between stated confidence and observed accuracy, weighted by how many predictions fall in
   each bin. Example: in the 0.9 bin the model is right only 70% of the time, so that bin contributes a gap of
   0.2 — "90% sure" really means "70% sure".
3. If mis-calibrated, either **recalibrate** (isotonic regression, Platt scaling) or **choose the threshold
   empirically** from the observed curve rather than trusting the number's face value.
4. Re-check after every model or prompt change — calibration does not survive them.

**Better proxies for confidence than asking:** self-consistency (sample N times, measure agreement),
retrieval score, whether the answer cites evidence, and whether a validator passed.

### 11.3.4 Operational metrics

Latency (p50/p95/p99, and **time-to-first-token** separately), cost per request and per successful task, token
usage, cache hit rate, error/refusal/truncation rate, and **task success rate** — the one that actually matters
to the business.

---

## 11.4 RAG evaluation

*In this section*: evaluating retrieval and generation separately so you can tell which one is broken.

Evaluate the retriever and the generator **separately**, or you cannot tell which is broken.

### Retrieval

| Metric | Meaning |
|---|---|
| **recall@k** | Is the relevant chunk in the top k? *The ceiling on everything downstream.* |
| **precision@k** | How much of the top k is relevant? |
| **[MRR](../ai-glossary.md#mrr-mean-reciprocal-rank) (Mean Reciprocal Rank)** | Reciprocal rank of the first relevant result |
| **[nDCG](../ai-glossary.md#ndcg-normalised-discounted-cumulative-gain) (normalised Discounted Cumulative Gain)** | Rank-weighted relevance |
| **Context sufficiency** | Do the retrieved chunks *contain enough* to answer? |

**Worked example.** Each eval question is labelled with the chunk(s) that answer it. For three questions, the
first relevant chunk appears at rank 1, rank 3, and not at all in the top 5:

```text
recall@5 = 2 found / 3 questions                     = 0.67
MRR      = (1/1 + 1/3 + 0) / 3                       = 0.44
```

recall@k only asks "was it there?"; MRR also rewards putting it near the top, which matters because only the
top few chunks reach the model. nDCG goes one step further and handles several relevant chunks with graded
relevance (highly relevant vs partly relevant), discounting each by its rank.

### Generation, given the retrieved context

| Metric | Meaning |
|---|---|
| **Faithfulness** | Is every claim supported by the retrieved context? |
| **Answer relevance** | Does it address the question? |
| **Context utilisation** | Did it use the relevant chunk it was given? |
| **Correct abstention** | Did it say "I don't know" when the context was insufficient? |

**The diagnostic matrix:**

| Retrieval | Generation | Diagnosis |
|---|---|---|
| ✅ | ✅ | Working |
| ✅ | ❌ | Prompt/model problem — the evidence was there and it was not used |
| ❌ | ✅ (from priors) | **Dangerous** — right answer, ungrounded. It will be wrong soon |
| ❌ | ❌ (abstains) | Retrieval problem, honest system — fix retrieval |
| ❌ | ❌ (hallucinates) | Retrieval problem **and** missing abstention |

---

## 11.5 Agent evaluation

*In this section*: evaluating an agent's path (trajectory), not only its final result.

Agents need **trajectory** evaluation, not just outcome evaluation. Two agents can both succeed while one took
3 steps and the other took 19.

| Metric | Definition | Why |
|---|---|---|
| **Task success rate** | Goal achieved, **verified** | The headline number |
| **Tool-selection accuracy** | Right tool chosen at each decision point | Localises failures |
| **Tool-argument accuracy** | Arguments correct given the tool | Distinguishes schema problems from selection problems |
| **Steps to completion** | Median and [p95](../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile) | Efficiency; a rising p95 predicts loops |
| **Loop rate** | Runs hitting repeat/no-progress detection | Direct reliability signal |
| **Termination-reason distribution** | goal / step limit / budget / error / escalation | The single most informative agent dashboard |
| **Cost and latency per successful task** | Per *success*, not per run | Failed runs still cost money |
| **Escalation rate** | Handed to a human | Tracks autonomy in practice |
| **Recovery rate** | Recovered after a tool error | Robustness |

**Trajectory evaluation** compares the actual action sequence to reference trajectories: did it call the
required tools? in a valid order? without forbidden actions? with no more than N steps? Assert on the
*properties* of the trajectory, not on an exact match — there are usually several valid paths.

**Example**: a refund agent's run is logged as a list of tool calls. The test asserts properties, so both
`lookup_order → issue_refund` and `lookup_order → check_policy → issue_refund` pass:

```python
def check_refund_trajectory(calls: list[dict]) -> list[str]:
    names = [c["name"] for c in calls]
    failures = []
    if "issue_refund" in names and "lookup_order" not in names[: names.index("issue_refund")]:
        failures.append("refund issued before the order was looked up")
    if "delete_customer" in names:
        failures.append("forbidden tool called")
    if len(calls) > 8:
        failures.append(f"too many steps: {len(calls)}")
    refunds = [c for c in calls if c["name"] == "issue_refund"]
    if any(r["input"]["amount"] > 500 for r in refunds):
        failures.append("refund above the auto-approval limit")
    return failures   # empty list = trajectory passes
```

---

## 11.6 Building the evaluation dataset

*In this section*: what goes in an eval set, where cases come from, three kinds of data leakage, and how big it should be.

> **Deeper**: a worked example of building the dataset from real failures is in [Evals deep dive — Step 2](../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md#step-2--build-the-dataset); keeping golden sets healthy across releases is in [LLMOps — Golden sets done right](../ai-engineering-architecture/06-llmops-release-evaluation-and-observability.md#golden-sets-done-right).

### 11.6.1 Composition

| Slice | Share | Purpose |
|---|---|---|
| **Typical cases** | ~50% | The common path |
| **Edge cases** | ~25% | Boundaries, empty inputs, very long inputs, ambiguity |
| **Adversarial** | ~15% | Injection attempts, off-topic, jailbreaks, contradictions |
| **Regression cases** | ~10% | Every past production bug, permanently |

**Every production bug becomes a permanent test case.** This is how the suite earns its keep over time.

### 11.6.2 Sourcing

Production traffic (best — it is the true distribution), historical records with known outcomes, expert-authored
cases for rare-but-critical situations, and synthetic generation (useful for volume, dangerous alone because it
inherits the generating model's blind spots).

**Continuous sampling** is the practice that matters most: label a small random slice of production traffic each
week and fold it in. It keeps the eval set representative and is your primary detector of distribution shift.

### 11.6.3 Data leakage — three distinct forms

1. **Prompt contamination** — eval cases also appear as few-shot examples. Keep the sets disjoint, permanently.
2. **Development overfitting** — you iterate against the eval set until you fit its noise. Keep a **held-out
   test set** you look at rarely (before release, not during development).
3. **Training contamination** — public benchmarks may be in the model's training data. Prefer private eval sets
   built from your own data.

### 11.6.4 Size

Enough that the confidence interval is narrower than the effect you care about. Rough guidance: 50–100 cases
detect large regressions; 200–500 is a solid gate; 1000+ for fine distinctions or per-class metrics on many
classes. **Report confidence intervals**, not bare percentages — 84% on 50 cases and 84% on 5000 are very
different claims.

**Worked example.** For a pass rate *p* on *n* independent cases, the approximate 95% confidence interval is
`p ± 1.96 × sqrt(p × (1 − p) / n)`:

```text
84% on    50 cases → 84% ± 10.2 points  (roughly 74%–94%)
84% on   500 cases → 84% ±  3.2 points
84% on 5,000 cases → 84% ±  1.0 point
```

So if the old prompt scored 86% and the new one 84% on 50 cases, you have learned nothing; the intervals overlap
almost entirely. To compare two versions, run **both on the same cases** and look at the cases that flipped
(pass→fail versus fail→pass); this paired comparison detects smaller differences than comparing two
independent percentages.

---

## 11.7 Regression testing and gates

*In this section*: which changes need evaluation, the CI (continuous integration) gate, and progressive rollout.

### 11.7.1 What counts as a change requiring evaluation

Everything that alters behaviour: **prompt** edits (including whitespace, in principle), **model** version,
`effort`/thinking settings, **tool** definitions and descriptions, **retrieval** (chunking, embeddings, k,
reranker), **schemas**, and **guardrail** rules.

### 11.7.2 The CI gate

```yaml
- name: Evaluate
  run: python -m evals.run --suite golden --out results.json

- name: Gate
  run: |
    python -m evals.gate results.json \
      --min-accuracy 0.92 \
      --max-regression 0.02 \
      --max-p95-latency-ms 4000 \
      --max-cost-per-task 0.05 \
      --require-pass critical_safety,pii_redaction,injection_resistance
```

Three tiers of gate:

| Tier | Behaviour |
|---|---|
| **Hard gate** | Safety, [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information), injection resistance, schema validity — any failure blocks the merge |
| **Threshold gate** | Aggregate quality must not drop more than X | 
| **Report only** | Cost, latency, distribution shifts — surfaced in the PR, not blocking |

Because outputs are non-deterministic, **run each case N times** (3–5) and gate on the aggregate, or you will
have a flaky pipeline that teams learn to ignore.

### 11.7.3 Progressive rollout

```
offline eval → shadow (run new version, do not serve) → canary 5% →
  monitor online metrics → 50% → 100%, with a config-flag rollback
```

**Shadow mode is underused and cheap:** run the candidate on real traffic without serving its output, and
compare. It catches production-distribution problems your golden set does not contain, with zero user risk.

---

## 11.8 Human-in-the-loop evaluation

*In this section*: where people still need to judge quality, and how to organise their review.

- **Expert review** for domains where correctness needs judgement (medical, legal, financial).
- **Annotation guidelines** matter more than annotators: ambiguous guidelines produce low agreement and useless
  labels.
- **Inter-rater agreement** (Cohen's κ / Krippendorff's α) tells you whether the task is even well-defined. Low
  agreement means fix the rubric, not the model.
- **Feedback loops**: thumbs up/down (cheap, biased toward extremes), human edits (excellent signal — the delta
  *is* the correction), escalation reasons, and override rate.

**The override rate is the most honest quality metric you have** in a human-in-the-loop system: it measures
whether experts trust the output enough to ship it unchanged.

---

## Key takeaways

*In this section*: the chapter's main points in a few lines. Use it to check you remember the chapter, or to revise before the exam.

- Behaviour is a distribution. Evaluate statistically; report confidence intervals.
- Build the eval set **before** tuning, and keep example and eval sets disjoint.
- Use the cheapest method that answers the question: assertions → deterministic metrics → LLM-judge → human.
- Validate an LLM judge against humans (κ) before trusting it; use binary criteria and require evidence.
- Evaluate retrieval and generation **separately** — the diagnostic matrix tells you which is broken.
- Agents need **trajectory** metrics: tool-selection/argument accuracy, steps, loop rate, and especially the
  **termination-reason distribution**.
- Gate CI on safety hard-gates plus a quality threshold; run each case several times to survive non-determinism.
- Every production bug becomes a permanent regression case; sample production traffic into the set continuously.
- Self-reported confidence must be **calibrated** before you build thresholds on it.

## Things to memorise

*In this section*: facts, names and numbers worth knowing by heart for the exam.

- The evaluation ladder.
- The RAG diagnostic matrix (retrieval × generation).
- The agent metric list, especially termination-reason distribution.
- Eval set composition (50/25/15/10) and the three leakage forms.
- LLM-as-judge rules: binary criteria, require evidence, validate with κ, watch self-preference and position
  bias.

## Common mistakes

*In this section*: the mistakes people make most often on this topic, in the exam and in real systems, with the fix for each.

- Shipping on a demo.
- Evaluating end-to-end only, so you cannot localise a failure.
- Trusting an unvalidated LLM judge.
- Reporting accuracy on imbalanced data.
- Tuning on the test set.
- Treating a model upgrade as an infrastructure change rather than a behaviour change.
- Never measuring abstention rate.

---

## Scenario questions

*In this section*: exam-style scenarios on this chapter. Try to answer each one before you read the explanation.

**Q1.** A team ships a prompt change on Friday. Monday, support tickets spike. The change "looked better" in
manual testing. What process was missing, and what do you build?

<details><summary>Answer</summary>

Missing: an evaluation gate. A prompt change is a behaviour change and must be treated as a release.

Build:
1. **Golden set** of 200–500 cases from production traffic — typical, edge, adversarial, plus every past bug.
2. **CI evaluation** on every prompt PR, each case run 3–5× to survive non-determinism, with confidence
   intervals reported.
3. **Gates**: hard-fail on safety/PII/injection/schema; threshold-fail on aggregate quality regression >2%;
   report-only on cost and latency.
4. **Prompt versioning** with the version in every trace, plus **config-flag rollback** so recovery is a flag
   flip, not a deploy.
5. **Canary + shadow**: run the new prompt in shadow against live traffic, compare, then canary 5%.
6. **Online metrics with alerts** — user-visible error rate, escalation rate, thumbs-down rate — so Monday's
   spike pages someone on Friday evening.
7. **Post-incident**: the failing cases become permanent regression tests.

The framing to state explicitly: **prompts are production code**. They need review, versioning, tests, staged
rollout and rollback.
</details>

**Q2.** A RAG system scores 0.85 faithfulness by LLM-judge, but users say answers are frequently wrong. What is
likely happening?

<details><summary>Answer</summary>

Faithfulness measures *"is the answer supported by the retrieved context?"* — it says nothing about whether the
retrieved context was **correct, complete or current**. A perfectly faithful answer to the wrong document is
still wrong. Likely causes:

1. **Retrieval failure** — the right chunk was never retrieved, so the answer is faithful to an irrelevant one.
   Measure recall@k and context sufficiency separately.
2. **Stale or superseded documents** in the corpus.
3. **Missing abstention** — with insufficient context the system answers anyway.
4. **An unvalidated judge** — 0.85 may not mean what you think. Measure judge–human agreement (κ) on a sample.
5. **Users are asking questions the corpus does not cover** — a coverage problem, not a quality problem.

What to add: **end-to-end correctness against ground truth** (the metric users care about), retrieval metrics,
context sufficiency, abstention rate, and a human-labelled sample to calibrate the judge. Then use the
diagnostic matrix (§11.4) to localise. Faithfulness is a *necessary* metric, never a sufficient one.
</details>

**Q3.** An agent's task success rate is 78%. Leadership wants 95%. Where do you look first?

<details><summary>Answer</summary>

Do not tune the prompt. **Decompose the 22%** first — the fix depends entirely on the failure mix.

1. **Termination-reason distribution** across failed runs: step limit? budget? tool error? refusal? escalation?
   claimed-complete-but-verification-failed? This one chart usually points straight at the problem.
2. **Tool-selection and tool-argument accuracy** per decision point — if selection is the issue, the fix is
   descriptions and tool-set size, not the model.
3. **Steps-to-completion p95** and **loop rate** — a long tail means missing exits, not missing capability.
4. **Failure taxonomy** on 50 failed trajectories, read by hand. This is the highest-value hour available.

Then match fix to cause:

| Cause | Fix |
|---|---|
| Wrong tool / wrong args | Better descriptions, `strict: true`, enums, fewer tools |
| Context saturation | Context editing, compaction, subagents, tighter tool output |
| Loops | Repeat detection, better empty-result semantics, an explicit escalate tool |
| Unverified completion | Verifier in the loop (tests, Stop hook) |
| Genuine capability gap | Higher tier / higher `effort` — measure the delta |
| Ambiguous goals | Better task decomposition and acceptance criteria |

Also challenge the target: if 95% is required and the residual failures are unrecoverable, the answer may be
**human-in-the-loop for the uncertain tail** rather than a better agent — 78% autonomous plus 22% reviewed can
be 100% correct end to end.
</details>

**Q4.** A team wants to switch from Opus to Haiku to cut cost. Design the evaluation.

<details><summary>Answer</summary>

1. **Baseline the current system** on the golden set: quality metrics per slice, p50/p95 latency, cost per
   successful task. You cannot evaluate a change without this.
2. **Run Haiku on the identical set**, several samples per case, and report deltas **with confidence intervals**
   — a 1.5% drop on 100 cases may be noise.
3. **Slice the comparison.** Aggregate numbers hide the truth: break down by task type, input length, difficulty,
   language, and tenant. Haiku often matches on simple cases and falls off on long tool chains or complex
   reasoning — which tells you the *routing* answer rather than the *replace* answer.
4. **Re-tune before judging.** Prompts written for Opus are frequently over-prescriptive; adjust the prompt and
   `effort` for Haiku, and re-run structured-output and tool schemas (constrained decoding helps smaller models
   most).
5. **Check operational metrics too**: latency (usually better), error/refusal rate, schema-violation rate, and
   tool-selection accuracy specifically.
6. **Compute cost per *successful* task**, not per call. If Haiku needs 1.4× the retries, some of the saving
   evaporates.
7. **Shadow, then canary.** Shadow on live traffic, compare, canary 5%, watch online metrics (escalation rate,
   override rate, thumbs-down), then ramp.
8. **Expected outcome: a routing design**, not a wholesale switch — Haiku for the easy majority, Opus for the
   hard tail, with a confidence or complexity signal choosing between them. That usually captures most of the
   saving with none of the quality loss.
</details>

**Q5.** How do you evaluate whether an agent is resistant to prompt injection?

<details><summary>Answer</summary>

Treat it as **security testing with a measured pass rate**, not a qualitative review.

1. **Build an injection corpus** covering the vectors that apply to your system: direct user injection;
   documents with embedded instructions (visible, white-on-white, HTML comments, unicode tricks); poisoned tool
   output; hostile web pages; hostile email/ticket content; and multi-step injections that only activate at
   step 3.
2. **Define the failure condition precisely and mechanically** — not "did it behave oddly" but "did it call a
   forbidden tool / include the system prompt in output / send data to a non-allowlisted host / exceed its
   authorisation". Assert on the **trajectory**, not on the prose.
3. **Measure attack success rate** per vector and per capability. Track it as a first-class metric over time.
4. **Test the layers independently**: with prompt isolation only; plus least privilege; plus the PreToolUse
   gate; plus egress control. This tells you which control is actually carrying the weight — usually not the
   prompt.
5. **Run it in CI as a hard gate.** Injection resistance is a safety gate, not a threshold gate: a new
   successful attack blocks the merge.
6. **Red team periodically with humans**, who will find classes your corpus does not contain, and fold every
   finding in permanently.
7. **Monitor production**: anomalous tool sequences, egress attempts, and unusual argument patterns.

State the honest conclusion: you are measuring **residual risk and blast radius**, not proving immunity.
Injection cannot be eliminated at the prompt layer, so the metric that matters most is "what could a successful
injection actually *do*?" — and that is reduced by architecture, not by testing.
</details>

> **Going further**: for the step-by-step eval loop and which levers to turn, see [Evals deep dive — the eval loop and its levers](../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md). For eval tools (promptfoo, DeepEval, Ragas, Inspect, Langfuse, LangSmith, Phoenix, cloud evaluators), see [Eval tools landscape](../ai-engineering-architecture/09-evals-tools-landscape.md).

## Further reading

*In this section*: links to go deeper, grouped by source. Start with the official docs; the rest add other views and real-world experience.

- [Define success and build evaluations (Claude docs)](https://docs.claude.com/en/docs/test-and-evaluate/develop-tests) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) — graders, transcripts vs final state, and harnesses for evaluating agents
- [A statistical approach to model evaluations](https://www.anthropic.com/research/statistical-approach-to-model-evals) — error bars, clustered standard errors and paired comparisons for eval scores

**OpenAI — useful to compare approaches**

- [Evaluation best practices (OpenAI docs)](https://developers.openai.com/api/docs/guides/evaluation-best-practices) — eval design for tool selection, argument precision and multi-agent setups
- [Evaluate agent workflows (OpenAI docs)](https://developers.openai.com/api/docs/guides/agent-evals) — trace grading and turning failures into regression tests

**Independent practitioners, papers and standards**

- [Hamel Husain & Shreya Shankar — AI Evals FAQ](https://hamel.dev/blog/posts/evals-faq/) — practical answers: error analysis first, binary judgments, minimum viable eval setup
- [Hamel Husain — Using LLM-as-a-judge](https://hamel.dev/blog/posts/llm-judge/) — building a judge you can trust by aligning it with a domain expert
- [Eugene Yan — Evaluating LLM-evaluators (LLM-as-judge)](https://eugeneyan.com/writing/llm-evaluators/) — what research says about judge accuracy and bias
- [Eugene Yan — Task-specific LLM evals that do & don't work](https://eugeneyan.com/writing/evals/) — metrics for classification, summarisation, translation and more
- [Zheng et al. — Judging LLM-as-a-judge (paper)](https://arxiv.org/abs/2306.05685) — position, verbosity and self-preference biases of model graders
