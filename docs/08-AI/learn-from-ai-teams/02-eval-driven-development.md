# Eval-Driven Development — OpenAI

> **Before You Start**: read the [study method](./index.md#how-to-study-a-team). Evals are covered in depth in [CCA-F ch. 11 Evaluation](../cca-f-master-guide/11-evaluation.md) and the [evals deep dive](../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md).

**What you will be able to do after this page**

- Explain eval-driven development and the five-step eval workflow from OpenAI's guide.
- Say where evals belong in single-call, workflow and agent architectures.
- Name the anti-patterns OpenAI warns about, including "vibe-based evals".
- Build a tiny eval with slices and a CI (continuous integration) gate that blocks a regression.

**How to read this page**: the card first, then the workflow diagram, the runnable gate, and the build exercise.

---

## Table of Contents

1. [OpenAI: eval-driven development](#openai-eval-driven-development)
2. [The eval workflow](#the-eval-workflow)
3. [Where evals go in each architecture](#where-evals-go-in-each-architecture)
4. [Worked example: a CI gate that catches a regression](#worked-example-a-ci-gate-that-catches-a-regression)
5. [Build exercise](#build-exercise)
6. [Further reading](#further-reading)

---

## OpenAI: eval-driven development

*In this section*: the idea, OpenAI's principles and the anti-patterns.

**The problem**: generative AI is variable; the same input can give different outputs, so traditional unit tests are not enough. OpenAI's *evaluation best practices* guide answers this with **eval-driven development**: write evals before and alongside the system, and run them on every change, the way test-driven development uses tests.

**Principles from the guide**:

| Principle | In practice |
|---|---|
| **Adopt eval-driven development**: "Evaluate early and often. Write scoped tests at every stage." | An eval for each step of a workflow, not just the final answer |
| **Design task-specific evals** | Reflect your real use case, not generic benchmarks |
| **Save examples as you develop** | Interesting inputs from development and production become eval cases (replace personal details with placeholders first) |
| **Automate when possible** | Structure evals so they can be scored by code or a model grader |
| **It's a journey, not a destination** | Evaluation is continuous; the eval set grows |
| **Maintain agreement** | Use human feedback to **calibrate** automated graders |

**Anti-patterns it names**:

- **Overly generic metrics**: relying only on academic metrics such as perplexity or BLEU.
- **Biased design**: eval sets that don't reproduce production traffic.
- **Vibe-based evals**: "it seems like it's working", or waiting until after launch to write evals.
- **Ignoring human feedback**: never checking automated scores against human judgement.

**The cookbook's twist: start from the business**. OpenAI's cookbook example *eval-driven system design* (receipt inspection) starts with **very little labelled data**, builds evals alongside the system, and judges results against **business cost**: what the old process cost per receipt, what the new one costs, and which low-confidence cases go to a human. An eval score only matters through the business metric it moves.

**What to copy**: evals per step; graders calibrated against humans; every production failure becomes a test case; tie the eval to a cost or business KPI (key performance indicator).

**Be careful**: an eval set drifts out of date as traffic changes. Re-sample production regularly, and keep a hold-out set you never tune against.

---

## The eval workflow

*In this section*: the five steps from OpenAI's guide, as a loop.

```mermaid
flowchart LR
    O["1. Define the objective<br/>what does success mean?"] --> C["2. Collect a dataset<br/>production, synthetic,<br/>human-curated"]
    C --> M["3. Define metrics<br/>code checks, model graders,<br/>human review"]
    M --> R["4. Run and compare<br/>against targets and<br/>the previous version"]
    R --> CE["5. Continuous evaluation<br/>on every change,<br/>monitor production"]
    CE -->|"new failures become<br/>new test cases"| C
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Define the objective | The task and what a good output is, in testable terms (success criteria) | [CCA-F ch. 11](../cca-f-master-guide/11-evaluation.md) |
| Collect a dataset | Eval cases from production logs, synthetic generation, experts, historical data (golden set) | [Synthetic data](../ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md), [LLMOps golden sets](../ai-engineering-architecture/06-llmops-release-evaluation-and-observability.md) |
| Define metrics | How each case is scored: exact checks in code, an LLM as judge, human review | [Evals deep dive](../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) |
| Run and compare | Score the candidate and the current version on the same set, by slice | Worked example below |
| Continuous evaluation | Evals in CI on every prompt, model or code change, plus monitoring live traffic (CE) | [Online evals and feedback loops](../ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md) |
| new failures become new test cases | The loop that keeps the eval set current | [Online evals and feedback loops](../ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md) |

---

## Where evals go in each architecture

*In this section*: the guide's point that each architecture adds new places where things vary.

| Architecture | Where nondeterminism enters | What to evaluate |
|---|---|---|
| **Single-turn call** | The one model call | Is the output correct, relevant and complete for the input? |
| **Workflow** (several chained calls) | Each step | Each step's output **and** the final result; a wrong early step poisons the rest |
| **Single agent** (model picks tools) | Tool choice, arguments, when to stop | Right tool chosen? Arguments valid? Task finished in a reasonable number of steps? |
| **Multi-agent** | Hand-offs between agents | Was the right agent chosen? Did context survive the hand-off? |

---

## Worked example: a CI gate that catches a regression

*In this section*: a tiny eval with slices, a baseline and a gate.

A ticket classifier is changed. The overall score barely moves, but one **slice** (billing) breaks. The gate compares each slice with the baseline and blocks the change.

```python
"""Eval-driven development in miniature: a scoped eval set, an automated grader,
a baseline, and a CI gate that blocks a change that regresses any slice."""
eval_set = [  # (input, expected label, slice)
    ("Refund for order 1182, item arrived broken", "refund", "refunds"),
    ("I want my money back, wrong size",           "refund", "refunds"),
    ("Where is my parcel? Tracking says stuck",    "shipping", "shipping"),
    ("Package delivered to the wrong address",     "shipping", "shipping"),
    ("Cancel my subscription please",              "account", "account"),
    ("Change the email on my account",             "account", "account"),
    ("Charged twice for one order",                "billing", "billing"),
    ("Invoice shows the wrong VAT number",         "billing", "billing"),
]

def classifier_v1(text):          # baseline: keyword rules
    t = text.lower()
    if "refund" in t or "money back" in t: return "refund"
    if "parcel" in t or "package" in t:    return "shipping"
    if "charged" in t or "invoice" in t:   return "billing"
    return "account"

def classifier_v2(text):          # a "prompt change" that adds a rule and breaks one case
    t = text.lower()
    if "order" in t:                       return "refund"      # new, too broad
    return classifier_v1(text)

def run(clf):
    by_slice = {}
    for text, want, sl in eval_set:
        by_slice.setdefault(sl, []).append(clf(text) == want)
    return {sl: sum(r) / len(r) for sl, r in by_slice.items()}

base, cand = run(classifier_v1), run(classifier_v2)
print(f"{'slice':<9} {'baseline':>8} {'candidate':>9}")
for sl in base:
    flag = "  <- regression" if cand[sl] < base[sl] else ""
    print(f"{sl:<9} {base[sl]:>8.2f} {cand[sl]:>9.2f}{flag}")
print("CI gate:", "BLOCK" if any(cand[s] < base[s] for s in base) else "PASS")
```

Output:

```text
slice     baseline candidate
refunds       1.00      1.00
shipping      1.00      1.00
account       1.00      1.00
billing       1.00      0.50  <- regression
CI gate: BLOCK
```

**How to read it**: the candidate adds a broad rule ("anything mentioning an order is a refund"). Overall accuracy drops only from 100% to 94% (one case in eight), which "vibes" would miss, but the **billing** slice falls to 50%: "Charged twice for one order" is now called a refund. Scoring **by slice** and comparing with the **baseline** catches it, and the gate blocks the merge. Real systems do the same with hundreds of cases, model graders and a tolerance for noise ([statistical power](../ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md)).

---

## Build exercise

*In this section*: turn the lesson into a habit.

1. Take one AI feature you have built. Write 30 eval cases: 20 from real usage, 10 tricky ones you invent. Tag each with a slice.
2. Score them with code where possible and a model grader where not. Hand-label 20 outputs and check the grader agrees with you at least 80% of the time; fix the rubric if not.
3. Add the eval to CI with a per-slice gate like the one above.
4. For two weeks, add every user-reported failure as a new case. Notice which slices grow.

---

## Further reading

*In this section*: the primary sources for this page.

- [OpenAI — Evaluation best practices](https://developers.openai.com/api/docs/guides/evaluation-best-practices)
- [OpenAI cookbook — Eval-driven system design: from prototype to production (receipt inspection)](https://cookbook.openai.com/examples/partners/eval_driven_system_design/receipt_inspection)
- On this site: [CCA-F ch. 11 Evaluation](../cca-f-master-guide/11-evaluation.md), [Evals deep dive](../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md), [Evals tools landscape](../ai-engineering-architecture/09-evals-tools-landscape.md)
