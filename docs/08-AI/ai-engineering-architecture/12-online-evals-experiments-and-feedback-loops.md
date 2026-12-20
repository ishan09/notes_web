# Online Evals, Experiments and Feedback Loops

> **Before You Start**: this page assumes you know **offline** evaluation: golden sets, graders, [LLM-as-judge](../ai-glossary.md#llm-as-judge) and how many cases you need ([evals deep dive](./09-evals-deep-dive-tools-and-levers.md), [LLMOps release pipeline](./06-llmops-release-evaluation-and-observability.md)). This page is about what happens **after launch**:
> - how to tell whether an AI feature **helped the business**
> - how to run a fair **experiment** (A/B test) on a non-deterministic feature
> - how to collect **feedback** from users
> - how production traffic feeds back into **better evals and better models** (the data flywheel)

**What you will be able to do after this page**

- Say what offline evals cannot tell you, and which product, model and guardrail metrics to watch online.
- Log the right event for every model interaction from day one.
- Collect explicit and implicit feedback, and score a sample of real traffic with graders.
- Size and run an A/B test for an LLM feature, and choose between canary, A/B, interleaving and bandits.
- Turn production traces into new eval cases through a data flywheel, without trusting biased signals blindly.

**How to read this page**: read the first three sections in order; they set up what to measure and what to log. The experiment sections (A/B, sample size, other methods) build on each other. The last sections close the loop back to offline evals. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [Offline vs online evaluation](#offline-vs-online-evaluation)
2. [Which metrics: product, model and guardrail](#which-metrics-product-model-and-guardrail)
3. [Instrumentation from day one](#instrumentation-from-day-one)
4. [Feedback capture: explicit and implicit](#feedback-capture-explicit-and-implicit)
5. [Online scoring: judging a sample of real traffic](#online-scoring-judging-a-sample-of-real-traffic)
6. [A/B testing LLM features](#ab-testing-llm-features)
7. [Worked example: sample size for an A/B test](#worked-example-sample-size-for-an-ab-test)
8. [Canary, A/B, interleaving and bandits](#canary-ab-interleaving-and-bandits)
9. [The data flywheel](#the-data-flywheel)
10. [Production labels are signals, not ground truth](#production-labels-are-signals-not-ground-truth)
11. [Anti-patterns](#anti-patterns)
12. [Interview questions](#interview-questions)

---

## Offline vs online evaluation

*In this section*: what offline and online evaluation each answer, and why you need both. Read it first.

**What.**
- **Offline evaluation** runs a fixed set of test cases (a golden set) against a new prompt or model **before**
  release, and scores the answers.
- **Online evaluation** measures the system **on real traffic after release**: what users do, what it costs, and
  how a sample of real answers scores.

**Why you need both.** Offline scores answer "is version B better than version A **on the cases we thought of**?"
Production answers a different question: "did users get their job done?" The two disagree more often than
people expect:

| Reason offline scores fail to predict production | Example |
|---|---|
| **The golden set is not the real traffic mix** | The set has 20% billing questions; production is 45% billing, where the new prompt is weaker |
| **New kinds of input appear** | A product launch brings questions the set has never seen |
| **Users react to the change** | A shorter answer scores the same offline, but users now ask more follow-ups |
| **The judge measures the wrong thing** | The judge rewards thorough answers; users wanted the one-line fix |
| **Effects outside the answer** | A slower model scores higher but more users give up before it responds |

**When offline is enough.** Internal tools with few users, changes that cannot change behaviour (logging,
refactors), and safety regressions, which you block offline and do not experiment with on users.

**When you need online.** Any change you expect to move a **business metric** (resolution, conversion, time
saved), and any change where the offline gain is small enough that real traffic could reverse it.

```mermaid
flowchart LR
    CH["Change: prompt, model, retrieval"] --> OFF["Offline gate: golden set, safety suite"]
    OFF -->|"pass"| SH["Shadow: run on real inputs, no users see it"]
    SH --> CAN["Canary: small % of users, watch guardrails"]
    CAN --> AB["A/B test: measure product metrics"]
    AB -->|"wins"| SHIP["Ship to everyone"]
    AB -->|"loses or neutral"| BACK["Roll back, learn"]
    SHIP --> MON["Online monitoring + sampled scoring"]
    MON --> OFF
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Offline gate | The release gate from the [LLMOps page](./06-llmops-release-evaluation-and-observability.md#the-release-pipeline--ci-gate-shadow-canary-promote): golden set, safety suite, cost and latency checks |
| Shadow | The new version answers real inputs in the background; answers are logged and scored but never shown ([glossary](../ai-glossary.md#shadow-deployment)) |
| Canary | A small share of users gets the new version, mainly to catch errors, latency and cost problems early ([glossary](../ai-glossary.md#canary-release)) |
| A/B test | A controlled experiment: users are split at random between versions and **product** metrics are compared ([section](#ab-testing-llm-features)) |
| Online monitoring + sampled scoring | After shipping: dashboards on product and guardrail metrics, plus a judge scoring a sample of real answers ([section](#online-scoring-judging-a-sample-of-real-traffic)) |
| Arrow back to Offline gate | Failures found in production become new golden-set cases ([the flywheel](#the-data-flywheel)) |

---

## Which metrics: product, model and guardrail

*In this section*: the three families of online metrics and who cares about each. Use it to choose what a launch review shows.

Three families. A good launch review shows all three.

| Family | What it measures | Examples | Who cares |
|---|---|---|---|
| **Product (outcome) metrics** | Did the user get their job done? | Task success, [deflection / resolution rate](../ai-glossary.md#deflection-rate--resolution-rate), suggestion **acceptance rate**, **edit rate**, time saved, [CSAT](../ai-glossary.md#csat-customer-satisfaction-score), retention | Product, business |
| **Model (quality) metrics** | Is the answer good? | Judge score for correctness or groundedness, citation validity, format errors, refusal rate | AI engineers |
| **Guardrail metrics** | Did we break something while improving? | Cost per task, [p95](../ai-glossary.md#p50--p95--p99-percentiles) latency, safety flags, escalations, complaint rate | Everyone; a breach stops the launch |

**Leading vs lagging indicators.**
- **Lagging** metrics are what the business finally cares about, such as retention, revenue and churn. They move
  slowly and are noisy.
- **Leading** metrics move within days and predict the lagging ones, such as acceptance rate, follow-up rate and
  thumbs-down rate.
- Run experiments on leading metrics, and check now and then that they still predict the lagging ones.

**Pick one primary metric per experiment.** It is called the **[OEC](../ai-glossary.md#oec-overall-evaluation-criterion)**, overall evaluation criterion: the single
number that decides the result. Guardrails can veto a win but cannot create one. Without a pre-agreed primary
metric, someone will find a metric that went up and call it a win.

**Examples by product type:**

| Feature | Primary metric | Guardrails |
|---|---|---|
| Support chatbot | Resolution without a human, confirmed by no repeat contact within 7 days | CSAT, cost per conversation, escalation for safety topics |
| Code completion | Acceptance rate **and** share of accepted code still present after 30 minutes (accepted then deleted does not count) | Latency p95, build-break rate |
| Document Q&A | Answer marked useful **or** citation clicked, per question | No-answer rate, wrong-permission incidents (must be 0) |
| Drafting emails | Sent with small edits (low **edit distance** between draft and sent text) | Time to send, thumbs down |

---

## Instrumentation from day one

*In this section*: the event to log for every model interaction and the IDs that let you join it to feedback and outcomes later. Do this before launch; you cannot add it afterwards for past traffic.

You cannot evaluate online what you did not record. Most teams discover this a week after launch.

**Log one event per model interaction, with IDs that let you join everything later:**

```python
# One record per model call, written asynchronously (never block the response on logging)
interaction = {
    "trace_id": "tr_8f2c…",           # one per user request; shared by every model/tool call it triggers
    "session_id": "se_41aa…",         # the conversation
    "user_id_hash": "u_93be…",        # pseudonymous; needed for per-user randomisation and analysis
    "experiment": {"name": "answer-style-v2", "arm": "B"},
    "release": {"prompt_version": "support-2026-12-10", "model": "claude-sonnet-5-5",
                "retrieval_version": "idx-2026-12-01"},
    "cohort": {"plan": "enterprise", "locale": "de-DE", "channel": "web"},
    "usage": {"input_tokens": 6210, "cache_read_input_tokens": 3000, "output_tokens": 288},
    "latency_ms": {"first_token": 840, "total": 2950},
    "outcome": None,                  # filled in later from feedback and downstream events
}

# Feedback and outcome events arrive later and point back at the same trace_id
feedback = {"trace_id": "tr_8f2c…", "type": "thumbs_down", "reason": "wrong_info", "ts": "…"}
outcome  = {"trace_id": "tr_8f2c…", "type": "ticket_reopened", "ts": "…"}
```

**Why each field matters:**
- **`trace_id`** joins an answer to the feedback and outcomes that arrive minutes or days later.
- **`experiment` and `release`** let you compare versions. Without them, a quality drop after a model upgrade
  cannot be traced.
- **`cohort`** lets you find the slice that got worse, for example "German enterprise users on mobile".
- **`usage` and `latency_ms`** are guardrail metrics for free.

**Privacy.** Storing prompt and response text is often necessary to debug and to build eval cases. Decide
retention, access and redaction up front ([PII handling](./04-ai-governance-and-control-plane.md#pii-handling--engineers-how-to)).
Store pseudonymous user IDs, not names.

---

## Feedback capture: explicit and implicit

*In this section*: the kinds of user feedback, from thumbs to edits and abandonment, with the strength and weakness of each.

| Type | What | Strength | Weakness |
|---|---|---|---|
| **Explicit** | Thumbs up/down, star ratings, "was this helpful?", free-text comments | Direct statement of the user's view; reasons can be attached | **Sparse** (often 1–5% of interactions) and **biased** towards very happy or very annoyed users |
| **Implicit** | What users **do**: copy the answer, accept a suggestion, edit it, regenerate, rephrase the question, abandon, escalate to a human, come back with the same problem | Available for almost every interaction; reflects real behaviour | Ambiguous: a copy can mean "useful" or "I'll fix it elsewhere"; needs interpretation |

**Implicit signals and what they usually mean:**

| Signal | Usually means | Watch out |
|---|---|---|
| Accept / copy / insert | Useful | Accepted then deleted soon after is a failure |
| **Edit distance** between AI draft and what was sent | Small: good draft; large: weak draft | Users who always rewrite in their own style |
| Regenerate | First answer was unsatisfying | Some users regenerate to see options |
| Rephrased question within 1 minute | Answer missed the point | Natural follow-ups look similar; cluster them |
| Asked for a human / escalated | Not solved | Some topics must escalate; exclude them |
| Same problem again within 7 days | Not really solved | Needs a stable user or account ID |
| Session abandoned mid-answer | Slow or unhelpful | Users also leave because they got what they needed |

**Design tips:**
- **Ask at the right moment and keep it to one click.** Attach an optional reason picker to thumbs-down, with
  options such as wrong, incomplete, unsafe, too long.
- **Correct for the bias.** Never report "92% thumbs up" as quality. Compare thumbs rates **between versions**,
  where the bias is similar on both sides, and rely on implicit signals for coverage.
- **Make feedback useful to the user**, for example "regenerate shorter", so they have a reason to give it.

---

## Online scoring: judging a sample of real traffic

*In this section*: how to run graders on a sample of production interactions, and how big the sample should be.

**What.** Run graders on a **sample** of real production interactions: an LLM judge, code checks and
occasionally humans. This gives quality scores on the true traffic mix, including new kinds of input, without
waiting for users to complain.

**How.**
1. **Sample** a fixed share, e.g. 1–5% of interactions, plus **all** interactions with negative signals
   (thumbs-down, escalation, regenerate).
2. **Score** each with cheap code checks (format, citation exists, length) and an LLM judge for the hard criteria
   (grounded in the retrieved text? answered the question?).
3. **Aggregate** by release, cohort and topic; alert when a score drops.
4. **Send** the low-scoring and disputed ones to **human review**. The judge's job is to focus scarce human
   attention, not to replace it.

```python
import anthropic, json

client = anthropic.Anthropic()

JUDGE_SCHEMA = {
    "type": "object",
    "properties": {
        "grounded": {"type": "string", "enum": ["yes", "partly", "no"]},
        "answered_question": {"type": "boolean"},
        "reason": {"type": "string"},
    },
    "required": ["grounded", "answered_question", "reason"],
    "additionalProperties": False,
}

def judge(question: str, context: str, answer: str) -> dict:
    """Score one sampled production answer. The judge never sees which release produced it."""
    r = client.messages.create(
        model="claude-sonnet-5-5",
        max_tokens=400,
        system=(
            "You grade customer-support answers. 'grounded' means every factual claim is supported by "
            "the CONTEXT. 'answered_question' means the answer addresses what the user asked. "
            "Give a one-sentence reason."
        ),
        output_config={"format": {"type": "json_schema", "schema": JUDGE_SCHEMA}},
        messages=[{"role": "user", "content":
            f"<question>{question}</question>\n<context>{context}</context>\n<answer>{answer}</answer>"}],
    )
    return json.loads(r.content[0].text)
```

**Rules that keep online scoring honest:**
- **Calibrate the judge on human labels first** and re-check its agreement every month, using
  [Cohen's kappa](./09-evals-deep-dive-tools-and-levers.md#step-4--make-the-judge-trustworthy).
  An uncalibrated judge on production traffic gives precise-looking numbers that mean nothing.
- **Hide the arm.** The judge must not know which version produced the answer.
- **Batch it.** Online scoring is not urgent, so use the [Batch API](../ai-glossary.md#batch-api) at about half
  price.
- **Budget it.** Judging 2% of 2M interactions a month is 40K judge calls, a small fraction of the feature's
  own cost.

---

## A/B testing LLM features

*In this section*: how a controlled experiment works for an AI feature, and the pitfalls that are specific to non-deterministic systems.

**What.** An **[A/B test](../ai-glossary.md#ab-test-controlled-experiment)** (controlled experiment) splits users at random into a control group (A, the current
version) and a treatment group (B, the new version), then compares the primary metric. Random assignment is what
lets you say B **caused** the difference, rather than a holiday, a marketing campaign or a change in who is
using the product.

**When to run one.**
- The change is expected to affect **user behaviour or business outcomes**: a new model, a new answer style,
  retrieval changes, a new feature.
- The offline gain is real but small, so production could reverse it.

**When not to.**
- **Safety and compliance fixes.** You do not show the unsafe version to half the users. Fix, gate offline,
  ship.
- **Too little traffic** to detect the effect you care about (see the [worked example](#worked-example-sample-size-for-an-ab-test)).
  Use offline evals plus a canary, and be honest that the effect is not measured.
- **Obvious bugs.** Just fix them.

**What is different for LLM features:**

| Issue | Why it matters | What to do |
|---|---|---|
| **Unit of randomisation** | If you randomise per request, one user sees both styles in one conversation and the experience is incoherent | Randomise by **user** (or account, for B2B: business-to-business); keep assignment sticky |
| **Correlated observations** | Ten conversations from one user are not ten independent data points | Analyse by user, or inflate the sample size by the **design effect** (below) |
| **Noisy outputs** | Non-deterministic answers add variance on top of user variance | Larger samples; avoid metrics that need many samples per user to settle |
| **Novelty effect** | Users try a new feature more in week 1, or distrust it at first | Run at least 1–2 full weeks; compare week 1 with week 2 |
| **Cost and latency are part of the result** | B can win on quality and lose on cost | Guardrail metrics with pre-agreed limits |
| **Network and B2B effects** | Colleagues in one company talk to each other and share answers | Randomise by **account** |
| **Peeking** | Checking daily and stopping when it looks good inflates false wins | Fix the duration in advance, or use a sequential testing method built for peeking |
| **Sample-ratio mismatch** | 50/50 was planned but 52/48 arrived: assignment or logging is broken | Check the split before reading any metric |

---

## Worked example: sample size for an A/B test

*In this section*: a calculation, with code, of how many conversations you need to detect a 3-point improvement. Use it before you promise an experiment's timeline.

**Question.** A support bot resolves 60% of conversations without a human. A new prompt looks better offline.
How many conversations do we need to detect an improvement to **63%** (+3 points)?

**Inputs:**
- baseline rate p₁ = 0.60, hoped-for rate p₂ = 0.63;
- significance level α = 0.05 (two-sided): a 5% risk of a false win;
- **[power](../ai-glossary.md#statistical-power)** = 80%: an 80% chance of detecting the improvement if it is real.

The standard formula for comparing two proportions:

```text
n per arm = (z_α/2 + z_β)² × [p₁(1 − p₁) + p₂(1 − p₂)] / (p₂ − p₁)²
          = (1.96 + 0.84)² × [0.60 × 0.40 + 0.63 × 0.37] / 0.03²
          = 7.84 × 0.4731 / 0.0009
          ≈ 4,126 conversations per arm  →  ~8,250 in total
```

**Correct for users with several conversations.** If we randomise by user, and each user has about m = 5
conversations with an intra-cluster correlation of ICC = 0.1, the **[design effect](../ai-glossary.md#design-effect--icc-intra-cluster-correlation)** is
1 + (m − 1) × ICC = 1.4. The ICC (intra-cluster correlation) measures how similar one user's conversations are
to each other.

```text
4,126 × 1.4 ≈ 5,776 conversations per arm  →  ~11,600 in total
```

**What it means in practice.**
- At 2,000 conversations a day, the test needs ~6 days. Run **two full weeks** anyway to cover weekly patterns
  and novelty.
- To detect +1 point (60% → 61%) you would need ~37,500 per arm **before** the design effect. Small effects need
  a lot of traffic, so decide the **smallest effect worth knowing about** before you start.

```python
from statistics import NormalDist

def n_per_arm(p1: float, p2: float, alpha: float = 0.05, power: float = 0.8,
              convs_per_user: float = 1, icc: float = 0.0) -> int:
    z = NormalDist().inv_cdf(1 - alpha / 2) + NormalDist().inv_cdf(power)
    n = z**2 * (p1 * (1 - p1) + p2 * (1 - p2)) / (p2 - p1) ** 2
    design_effect = 1 + (convs_per_user - 1) * icc
    return round(n * design_effect)

print(n_per_arm(0.60, 0.63))                               # 4126
print(n_per_arm(0.60, 0.63, convs_per_user=5, icc=0.1))    # 5776
print(n_per_arm(0.60, 0.61))                               # 37510
```

For a dedicated tool, see [Evan Miller's sample-size calculator](https://www.evanmiller.org/ab-testing/sample-size.html).
Experimentation platforms do this for you, but you should be able to do it on a whiteboard.

---

## Canary, A/B, interleaving and bandits

*In this section*: four ways to expose a change to real users, the question each answers, and when not to use each.

| Method | Question it answers | When to use | When not |
|---|---|---|---|
| **Canary** | "Is B broken?" (errors, latency, cost, safety) | Every release, before anything else | It does not prove B is **better**: too few users, not randomised for that purpose |
| **A/B test** | "Does B improve the product metric?" | Changes expected to move user outcomes | Low traffic; safety fixes |
| **Interleaving** | "Which ranking do users prefer?" | Search and retrieval: mix results from A and B in one list and see which side gets clicked | Generated answers, which cannot be interleaved easily |
| **Side-by-side preference** | "Which answer do people prefer?" | Show two answers to raters or opt-in users and ask which is better | It measures preference, not task success |
| **Multi-armed bandit** | "Send more traffic to whichever is winning" | Many variants, short-lived content, when earning during the test matters more than a precise answer | When you need a clean, trustworthy effect size for a decision |

**[Interleaving](../ai-glossary.md#interleaving)** needs far less traffic than A/B for ranking changes, because every user compares both systems
directly. It is a good fit for testing a new retriever or reranker inside a RAG (retrieval-augmented generation)
system, where you interleave the retrieved documents.

---

## The data flywheel

*In this section*: how production use feeds back into better evals and better models, step by step.

**What.** A [data flywheel](../ai-glossary.md#data-flywheel) is a loop where production use makes the system better over time:
**traces → sampled scoring → failure analysis → new eval cases and training data → better release → more
traces**. Each turn of the loop is cheaper and faster when it is built in rather than done by hand.

```mermaid
flowchart TD
    PROD["Production traffic"] --> TR[("Traces + feedback + outcomes, joined by trace ID")]
    TR --> SAMP["Sample: random share + all negative signals"]
    SAMP --> SCORE["Score: code checks + calibrated judge"]
    SCORE --> REV["Human review of low scores"]
    REV --> CLUST["Cluster failures into named categories"]
    CLUST --> FIX["Fix: prompt, retrieval, tools, data"]
    CLUST --> GOLD[("Golden set: new cases")]
    CLUST --> TRAIN[("Training data: corrected examples")]
    GOLD --> GATE["Offline gate for next release"]
    FIX --> GATE
    TRAIN --> GATE
    GATE --> PROD
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Traces + feedback + outcomes | The interaction records from [instrumentation](#instrumentation-from-day-one), joined with later feedback and downstream events |
| Sample | A random share keeps the view unbiased; adding all negative-signal cases makes sure failures are seen |
| Score | [Online scoring](#online-scoring-judging-a-sample-of-real-traffic): code checks plus an LLM judge calibrated on human labels |
| Cluster failures | Error analysis: read failures and group them, e.g. "wrong plan limits", "ignores the attached file". The categories are what you fix and count ([error analysis workflow](./09-evals-deep-dive-tools-and-levers.md#step-1--read-failures-before-measuring-anything)) |
| Golden set: new cases | Every real failure that matters becomes a regression case, so it cannot come back silently |
| Training data | Human-corrected answers can later be used for few-shot examples, fine-tuning or distillation |
| Offline gate | The next release must pass the larger golden set before it reaches users |

**A real-world example.** Meta's **CharacterFlywheel** report describes improving the chat models in
Instagram, WhatsApp and Messenger over **15 model generations** with this kind of loop:
- They curated data from real traffic and evaluated offline.
- Each new model shipped through a **7-day A/B test**; 7 of the 8 newly deployed models showed a positive lift in
  engagement.
- Instruction following rose from 59% to 85% over the period.

[Read the report](https://arxiv.org/abs/2603.01973).

**Weekly ritual (small team version):**
1. Monday: review the scored sample from last week, 30–60 minutes, two people.
2. Name new failure categories; count the old ones.
3. Add 10–30 new golden cases.
4. Choose one category to fix this week.
5. Ship through the offline gate, then canary.

---

## Production labels are signals, not ground truth

*In this section*: why feedback, implicit signals and judge scores are biased, and how to use them anyway.

Feedback, implicit signals and judge scores are **evidence**, not labels you can train or gate on blindly:

- **Thumbs are biased.** Unhappy users vote more; some users click thumbs-down when they dislike the
  **policy**, not the answer ("I can't get a refund").
- **Implicit signals are ambiguous.** No follow-up can mean "solved" or "gave up".
- **Judges make systematic mistakes.** They prefer longer answers, are fooled by confident tone and miss
  domain-specific errors.
- **Feedback loops can mislead.** If you train on what users accepted, you may teach the model to be agreeable
  rather than right.

**What to do:**
- Use production signals to **find** candidates; have **humans confirm** before a case enters the golden set or
  the training data.
- Track the **agreement** between each signal and human judgement, for example "thumbs-down agrees with human
  'bad' 70% of the time", and weight signals by it.
- Keep a **holdout** of human-labelled, randomly sampled interactions each month. It is the reference that every
  automated signal is checked against.

---

## Anti-patterns

*In this section*: common mistakes in online evaluation. Use it to review a launch plan.

- **"Offline score went up, ship it."** No online check means you never learn whether users noticed.
- **Reporting thumbs-up rate as quality.** It measures who bothers to click.
- **Randomising per request** in a conversational product.
- **No primary metric agreed in advance**, then choosing the metric that moved.
- **Peeking daily** and stopping the test the first time it looks good.
- **Logging without join keys**, so feedback cannot be linked to the answer, release or experiment.
- **An uncalibrated judge on production traffic.**
- **A flywheel with no humans in it.** Automated signals feed automated training, and the system drifts towards
  what is easy to measure.

---

## Interview questions

*In this section*: questions interviewers ask on this topic. Try to answer each using the sections above before you look anything up.

1. Your new prompt scores 4 points higher on the golden set, but resolution rate in production did not move.
   Give three possible reasons and how you would check each.
2. Design the metrics for an AI email-drafting feature: primary metric, two leading indicators, three
   guardrails.
3. Why randomise by user (or account) rather than by request? What does that do to the sample size?
4. Baseline task success is 60%. How many users do you need to detect +3 points? Walk through the formula.
5. Thumbs-down rate doubled after a model upgrade. How do you decide whether quality really dropped?
6. When would you **not** run an A/B test on an AI change?
7. Describe a data flywheel for a support bot. Where do humans sit in it, and why?
8. How do you keep an LLM judge used on production traffic trustworthy over time?

<details><summary>Short answers</summary>

1. The golden set does not match the traffic mix; the gain is in topics that are rare in production; users
   behave differently (more follow-ups); the judge rewards something users do not value. Check by slicing
   offline results by production topic weights, sampling and scoring real traffic, and reading 50 real
   conversations.
2. Primary: share of drafts sent with small edits. Leading: acceptance rate, edit distance. Guardrails: time to
   send, thumbs-down rate, cost per draft (plus a safety flag rate).
3. To avoid an incoherent experience and contaminated comparisons, and because one user's conversations are
   correlated. The sample size grows by the design effect, 1 + (m − 1) × ICC.
4. About 4,100 conversations per arm at α = 0.05 and 80% power, before correcting for clustering; see the
   [worked example](#worked-example-sample-size-for-an-ab-test).
5. Check the sample ratio and logging first. Then compare scored samples and human review between old and new
   on the same topics. Check whether the thumbs-down reasons changed (for example "too long"), and whether
   implicit signals agree.
6. Safety or compliance fixes; too little traffic for the effect size that matters; obvious bug fixes.
7. Traces → sampled scoring → human review → failure clusters → golden cases, fixes and training data → gated
   release. Humans confirm failures and labels, because production signals are biased and judges drift.
8. Calibrate on human labels, re-check agreement monthly on a fresh random sample, hide which release produced
   each answer, and monitor the judge's score distribution for sudden shifts.
</details>

---

## Navigation

**Previous:** [AI system design walkthroughs](./11-ai-system-design-walkthroughs/index.md)

**Related:** [Evals deep dive](./09-evals-deep-dive-tools-and-levers.md) · [LLMOps, release evaluation and observability](./06-llmops-release-evaluation-and-observability.md) · [CCA-F evaluation](../cca-f-master-guide/11-evaluation.md) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: write-ups and documentation on online evaluation and experimentation.

**Papers, guides and documentation**

- [Statsig: LLM optimisation through online experimentation](https://statsig.com/blog/llm-optimization-online-experimentation)
- [Kinde: Online evals and A/B tests for AI features](https://kinde.com/learn/ai-for-software-engineering/ai-devops/online-evals-ab-for-ai-features-safely-ship-prompt-changes/)
- [Microsoft Research: Experimentation Platform (ExP) publications](https://www.microsoft.com/en-us/research/group/experimentation-platform-exp/)
- [exp-platform.com: Kohavi et al., papers on trustworthy online controlled experiments](https://exp-platform.com/)
- [Evan Miller: sample-size calculator](https://www.evanmiller.org/ab-testing/sample-size.html)
- [CharacterFlywheel (Meta et al., arXiv 2603.01973)](https://arxiv.org/abs/2603.01973)

### More from Anthropic, OpenAI and independent writers

**Anthropic**

- [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents): offline and online evaluation for agents, and how they fit together

**Independent practitioners**

- [Hamel Husain: Your AI product needs evals](https://hamel.dev/blog/posts/evals/): the case for error analysis and a tight feedback loop
- [Hamel Husain: Evals FAQ](https://hamel.dev/blog/posts/evals-faq/): practical answers on judges, sampling and production traces
- [Hamel Husain: A field guide to rapidly improving AI products](https://hamel.dev/blog/posts/field-guide/): looking at data, building simple review tools, and the improvement loop
- [GitHub Blog: How to evaluate LLMs before production](https://blog.github.com/ai-and-ml/llms/how-to-evaluate-llms-before-production/): how GitHub combines offline evals with production signals
- [Applied LLMs (applied-llms.org)](https://applied-llms.org/): lessons from a year of building, including evaluation and monitoring
- [Eugene Yan: Patterns for building LLM-based systems and products](https://eugeneyan.com/writing/llm-patterns/): includes "collect user feedback" as a core pattern

**Practice**

- Re-run the sample-size script with your own baseline rate and the smallest lift you care about; note how the users needed grow as the lift shrinks.
- Write the metric plan (one primary metric, two leading indicators, three guardrails) for an AI feature you use every day.
