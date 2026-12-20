# Leading AI Engineering at Staff Level

A staff engineer's job is to make **many teams** better, not to build every feature. With AI that means:
- setting the technical direction;
- building the **paved road**: shared platform pieces that make the safe path the easy path;
- making evaluation a habit;
- handling AI-specific incidents;
- telling leaders honestly what AI can and cannot do, including saying no.

This page applies the general leadership notes in this section
([influence](./01-technical-leadership-and-influence.md), [strategy](./04-strategy-to-technical-vision.md),
[AI adoption](./05-leading-ai-augmented-development.md)) to **building AI products**. For the technical depth
behind each point, follow the links into the [AI section](../08-AI/ai-glossary.md).

---

## Table of Contents

1. [What changes for staff engineers with AI](#what-changes-for-staff-engineers-with-ai)
2. [The AI design doc](#the-ai-design-doc)
3. [AI platform strategy: the paved road](#ai-platform-strategy-the-paved-road)
4. [Building an eval culture across teams](#building-an-eval-culture-across-teams)
5. [AI incidents and postmortems](#ai-incidents-and-postmortems)
6. [Communicating model risk to executives](#communicating-model-risk-to-executives)
7. [Saying no to bad AI projects](#saying-no-to-bad-ai-projects)
8. [Interview talking points and STAR prompts](#interview-talking-points-and-star-prompts)
9. [Further reading](#further-reading)

---

## What changes for staff engineers with AI

| Area | Traditional software | AI features | What a staff engineer does about it |
|---|---|---|---|
| Correctness | Tests pass or fail | Outputs vary; quality is a **distribution** | Insists on eval sets and statistical thinking before launch |
| Releases | Code changes | Prompt, model, retrieval and data changes all change behaviour | Treats every one of them as a release with a gate ([LLMOps](../08-AI/ai-engineering-architecture/06-llmops-release-evaluation-and-observability.md)) |
| Dependencies | Libraries you pin | Models that providers update and retire | Plans model migrations; keeps evals ready to compare models |
| Cost | Mostly fixed infrastructure | Per-token, grows with usage and prompt size | Puts cost per task in every design and dashboard |
| Failure | Crashes and errors | **Silent** quality drift; confident wrong answers | Builds online monitoring of quality, not just uptime |
| Risk | Security and availability | Plus data leakage, prompt injection, harmful output, regulation | Builds controls into the platform rather than each app |

---

## The AI design doc

An AI design doc is a normal design doc (RFC, request for comments) plus the sections that AI projects most often
skip. **Make these sections required in design review.**

### Template

| Section | Questions it must answer |
|---|---|
| 1. Problem and user | Who has the problem, how do they solve it today, and what does it cost them? |
| 2. Why AI | Why not rules, search or a form? What is the simplest thing that could work? |
| 3. **Success metrics** | One primary product metric (for example resolution rate), leading indicators, guardrails (cost, latency, safety) ([metrics](../08-AI/ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md#which-metrics-product-model-and-guardrail)) |
| 4. **Eval plan** | Golden set (size, source, who labels), graders, release gate thresholds, online scoring ([evals deep dive](../08-AI/ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md)) |
| 5. Design | Architecture, model choice and why, retrieval, tools, prompts as versioned artefacts |
| 6. **Data rights** | Which data is sent to which provider and region; retention; consent; can it be used for training? ([data rights](../08-AI/ai-engineering-architecture/07-data-rights-residency-and-agent-autonomy.md)) |
| 7. **Cost model** | Tokens per task × volume × price, with caching and routing; cost per successful task; budget alarms |
| 8. Risks | Wrong answers, injection, leakage, harmful content, over-reliance; controls for each |
| 9. Rollout | Shadow → canary → A/B; who decides; which metric moves to the next stage |
| 10. **Kill switch and fallback** | How to turn it off in minutes, and what users get instead |
| 11. Ownership | Who owns the eval set, the prompts, the on-call rota and model migrations |

### Filled-in example (short)

> **Support answer assistant**, from [Design 1](../08-AI/ai-engineering-architecture/11-ai-system-design-walkthroughs/01-customer-support-copilot.md)
>
> 1. **Problem:** 40% of support tickets are questions already answered in the help centre; average first reply is 6 hours.
> 2. **Why AI:** Search alone fails on paraphrased questions; a rules bot covers about 10% of intents.
> 3. **Metrics:** primary: resolved without a human and no repeat contact in 7 days. Guardrails: CSAT (customer satisfaction) not lower than human-handled; cost below $0.02 per conversation; p95 first token below 2 s.
> 4. **Eval plan:** 400 real questions labelled by two support leads (Cohen's kappa ≥ 0.7). Gates: ≥ 85% correct and grounded, 0 policy violations. 2% of traffic judged online every week.
> 5. **Design:** RAG over help-centre articles, Sonnet 5.5, cached system prompt, handoff tool.
> 6. **Data rights:** conversation text goes to the model provider under a zero-retention agreement, in the EU region. No personal data in logs beyond a pseudonymous ID.
> 7. **Cost:** about 2M calls a month at about $0.015 each ≈ $29K a month with caching, against about $900K a month of agent time saved.
> 8. **Risks:** wrong refund policy (control: answers only from retrieved articles, citations, a grounding check); prompt injection (no tools with side effects).
> 9. **Rollout:** shadow for 2 weeks; 5% canary; A/B test for 2 weeks; then everyone.
> 10. **Kill switch:** feature flag, back to the human queue in under 5 minutes.
> 11. **Owners:** support-AI team for prompts and evals; platform team for the gateway.

---

## AI platform strategy: the paved road

**The idea.** Each team building its own model access, logging, evals and safety checks is slow, inconsistent and
risky. A platform team provides **shared, well-designed defaults**. Teams can leave the road, but only by
choosing to and justifying it. The paved road works when it is **easier** than the alternative, not because it
is mandated.

```mermaid
flowchart TD
    APPS["Product teams' AI features"] --> TPL["Golden-path templates: RAG app, agent, batch job"]
    TPL --> SDK["Internal SDK"]
    SDK --> GW["AI gateway: keys, quotas, routing, logging"]
    SDK --> PR[("Prompt and config registry")]
    SDK --> EV["Eval harness: datasets, graders, CI gate"]
    SDK --> OBS["Tracing and online scoring"]
    GW --> PROV["Model providers and self-hosted models"]
    POL["Policy: data classes, approved models"] --> GW
    POL --> EV
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Golden-path templates | Starter projects that already include logging, evals, a kill switch and the gateway: a team gets a working, compliant skeleton in an hour |
| Internal SDK | A thin library that wires apps to the platform pieces with sensible defaults |
| AI gateway | One controlled path to all models ([Design 5](../08-AI/ai-engineering-architecture/11-ai-system-design-walkthroughs/05-internal-ai-gateway.md)) |
| Prompt and config registry | Prompts, model choices and parameters stored and versioned like code, so every release is traceable |
| Eval harness | Shared tooling to run golden sets and graders in CI (continuous integration) and block bad releases |
| Tracing and online scoring | Production traces and sampled quality scoring ([online evals](../08-AI/ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md)) |
| Policy | Which data may go to which models and regions; which models are approved; enforced in the gateway and checked in the eval gate |

### Build vs buy for each layer

| Layer | Usually | Why |
|---|---|---|
| Models | Buy (hosted API) plus some open-weight models | Training frontier models is not your business; self-host only for clear cost, latency or privacy reasons |
| Gateway | Open-source or vendor core, company-specific policy built on top | Keys and routing are generic; data classes and cost attribution are yours |
| Eval harness | Open-source framework plus your own datasets and graders | The datasets **are** the asset; the runner is a commodity |
| Tracing and observability | Buy or open-source | Mature products exist |
| Prompt registry | Simple: git plus config | Fancy tools rarely beat version control and review |
| Golden-path templates | Build | They encode your standards |

See also [build vs buy for AI platforms](../08-AI/ai-engineering-architecture/03-ai-platforms-low-code-build-vs-buy.md).

### Adoption OKRs (examples)

OKRs are objectives and key results. Measure **adoption and outcomes**, not features shipped:

- **Objective:** make shipping a safe AI feature fast.
  - KR1: 90% of production model traffic goes through the gateway by Q3.
  - KR2: median time from "new AI feature idea" to first shadow deployment falls from 6 weeks to 2.
  - KR3: 100% of AI features in production have an eval gate in CI.
  - KR4: cost per resolved task is visible for every feature on one dashboard.

---

## Building an eval culture across teams

**The goal:** every team treats "how do we know it works?" as part of building the feature, not an afterthought.

| Practice | How it works |
|---|---|
| **No launch without an eval** | Design review rejects AI features without a golden set and release gate; the template makes it easy |
| **Shared datasets** | Common sets (safety, injection, personal data, tone) maintained centrally; each team adds its own task set |
| **Error-analysis sessions** | Weekly or fortnightly, each team reads 30–50 real traces together and names failure categories ([workflow](../08-AI/ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md#step-1--read-failures-before-measuring-anything)) |
| **Eval review** | Eval changes are reviewed like code: did someone weaken a threshold to get a release out? |
| **Model upgrade drills** | When a new model ships, every team runs its eval within a set time and reports results |
| **Visible scorecards** | Quality, cost and latency per feature on one page; leaders see trends, not anecdotes |

**Eval maturity levels** (useful for a quick assessment of a team):

| Level | What you see |
|---|---|
| 0 | "We tried it and it looked good" |
| 1 | A spreadsheet of test prompts, checked by hand before big releases |
| 2 | A golden set run automatically in CI, with thresholds |
| 3 | Plus online scoring of production samples and dashboards |
| 4 | Plus a working flywheel: production failures become eval cases every week ([data flywheel](../08-AI/ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md#the-data-flywheel)) |

**How a staff engineer moves teams up the levels:** ship the harness and templates, sit in on the first
error-analysis sessions, and celebrate the team that **caught** a regression, not just the one that shipped a
feature.

---

## AI incidents and postmortems

**What is different about AI incidents:**

| Difference | Example | Consequence for incident handling |
|---|---|---|
| **Silent quality drift** | Answers slowly get worse after a document re-index; no errors anywhere | Detection depends on quality monitoring, not uptime alerts |
| **Non-determinism** | The bad answer cannot be reproduced on the first try | Keep full traces (prompt, retrieved context, model version) so you can replay |
| **Changes you did not make** | A provider model update or retirement | Track provider changes; pin versions where possible; re-run evals on any change |
| **Many causes at once** | Prompt + retrieval + data + model each partly to blame | Postmortems look at the whole pipeline, not one commit |
| **Harm outside the system** | A wrong answer that a user acted on, or a screenshot on social media | Include user impact, communications and legal in the response |

**Severity examples:**
- **SEV1:** data leaked across users or tenants; harmful content shown at scale; an agent took a damaging action.
- **SEV2:** quality on a core intent dropped sharply, such as wrong policy answers; costs ran away.
- **SEV3:** a narrow quality regression found by monitoring before users noticed.

### Postmortem template (AI additions in bold)

1. Summary and impact: users affected, duration, harm.
2. Timeline: change, detection, mitigation, resolution.
3. **What changed:** prompt version, model version, retrieval index, data source, provider update (the release manifest).
4. **How it was detected:** monitoring, judge scores, user reports, social media. **How long until it was detected, and why?**
5. **Example traces:** 3–5 real failing interactions, with input, context and output.
6. Root causes: often several.
7. **Why the eval gate did not catch it:** missing case, threshold, wrong grader, slice not covered.
8. Actions:
   - **New eval cases added** (always);
   - monitoring changes;
   - process changes.
9. Blameless lessons ([postmortem culture](https://sre.google/sre-book/postmortem-culture/)).

---

## Communicating model risk to executives

Executives need **decisions, risks and numbers they can act on**, not model architecture. See also
[executive communication](./02-executive-communication.md).

**Principles:**
- **Speak in outcomes and rates.** Say "the assistant resolves 62% of questions with 1 wrong answer in about
  200; the human baseline is 1 in 150", not "it hallucinates sometimes".
- **Give ranges, not false precision.** "We expect 55–65% resolution in the first quarter, based on a 2-week
  test with 4,000 conversations."
- **Name the residual risk and its control.** "Some answers will be wrong. Every answer cites its source; refund
  questions always go to a human."
- **Show cost as cost per outcome.** Use cost per resolved ticket, not tokens.
- **Be explicit about what will change.** Models get updated and retired, so the plan includes re-evaluation and
  a migration budget.

**One-slide structure:** the decision needed → expected benefit (range) → main risks with controls → cost →
how we will know (metrics and the date of the next check) → what would make us stop.

---

## Saying no to bad AI projects

A staff engineer protects the organisation from projects that will fail expensively. Saying no works best as
**"not like this, but here is what would work"**.

**Warning signs:**

| Sign | Why it is a problem | Better alternative |
|---|---|---|
| No measurable success metric | Nobody will know if it worked | Agree one primary metric first |
| No data or no way to evaluate | Quality cannot be checked | Start by building a small labelled set |
| Errors are very costly and cannot be caught | Medical, legal or financial decisions without review | Human-in-the-loop design, or no AI for that step |
| A deterministic solution exists | Rules, search or a form would do | Build the simple thing |
| "Use AI" is the goal | A solution looking for a problem | Find the user problem first |
| The demo is the plan | A demo on 10 examples says little about 10,000 | Fund an eval-driven pilot with a go/no-go date |
| Data rights unclear | The data cannot legally be sent to a provider or used for training | Resolve with legal and data owners first |

**A script that keeps the relationship:**
> "I think the goal is right. With what we have today, we can't show it works or that it's safe, so I'd rather
> not commit to a launch date. What I propose instead: a four-week pilot that builds a 300-case eval set and
> tests the idea on real data. We'll come back with a go or no-go and a cost estimate."

---

## Interview talking points and STAR prompts

STAR is a way to structure an answer: **S**ituation, **T**ask, **A**ction, **R**esult. Prepare one story for
each prompt, with numbers.

| Prompt | What the interviewer listens for |
|---|---|
| "Tell me about an AI feature you shipped that didn't work at first." | You measured it, found out why, and changed course |
| "How did you get several teams to adopt a shared AI platform or standard?" | Influence without authority; making the paved road easier, not mandated |
| "Describe a time you stopped or reshaped an AI project." | Judgement, evidence, keeping the relationship |
| "How did you decide between prompting, RAG and fine-tuning?" | Evidence from evals; cost and maintenance thinking ([fine-tuning page](../08-AI/ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md)) |
| "Tell me about an AI incident." | Detection, response, the eval case you added, the process you changed |
| "How do you explain AI risk to leadership?" | Rates, ranges, controls and a decision |
| "How did you raise the eval maturity of a team?" | Concrete practices and a measurable change |

**Talking points to have ready:**
- Your default architecture for a new AI feature, and why ([system design walkthroughs](../08-AI/ai-engineering-architecture/11-ai-system-design-walkthroughs/index.md)).
- How you would roll out an AI gateway and get teams onto it.
- What "no launch without an eval" looks like in practice.
- How you plan for model updates and retirements.
- A cost story: one change that cut cost per task, and how you measured it.

---

## Further reading

- [Will Larson: How should you adopt LLMs?](https://lethain.com/llm-adoption-strategy/): an engineering strategy for LLM adoption across a company (article)
- [InfoQ: Platform engineering playbook for production LLMs](https://www.infoq.com/articles/platform-engineering-playbook-production-llms/) (article)
- [InfoQ: DoorDash's GenAI platform architecture](https://www.infoq.com/presentations/doordash-genai-platform-architecture/) (talk)
- [Chip Huyen: Building a generative AI platform](https://huyenchip.com/2024/07/25/genai-platform.html) (article)
- [Martin Fowler: Engineering practices for LLM application development](https://martinfowler.com/articles/engineering-practices-llm.html) (article)
- [Anthropic: Building effective agents](https://www.anthropic.com/research/building-effective-agents) (article)
- [Google SRE book: Postmortem culture](https://sre.google/sre-book/postmortem-culture/) (book chapter)
- [AI Incident Database](https://incidentdatabase.ai/): real AI failures to learn from (database)
- [NIST AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework) (framework)
- [StaffEng: Staff archetypes](https://staffeng.com/guides/staff-archetypes/) (guide)
