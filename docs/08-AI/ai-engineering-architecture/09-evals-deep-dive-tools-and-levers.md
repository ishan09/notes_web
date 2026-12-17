# Evals Deep Dive — Tools and Levers

> **Before You Start**: [CCA-F chapter 11 — Evaluation](../cca-f-master-guide/11-evaluation.md) teaches the concepts: the eval ladder, metrics, [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) and agent evals, datasets and leakage. [LLMOps — release, evaluation and observability](./06-llmops-release-evaluation-and-observability.md) shows where evals sit in the release pipeline. This page is the practitioner's view: **which tools exist, what each is for, when to choose it, and which levers to turn** when results are noisy, misleading or bad.

---

## Table of Contents

1. [The Eval Stack in One Picture](#the-eval-stack-in-one-picture)
2. [Grader Types — What, Why, When](#grader-types--what-why-when)
3. [Tools Landscape](#tools-landscape)
4. [Choosing Tools — Decision Guide](#choosing-tools--decision-guide)
5. [Levers on the Eval Itself](#levers-on-the-eval-itself)
6. [Statistics — How Many Cases Is Enough?](#statistics--how-many-cases-is-enough)
7. [Judge Levers — Making LLM-as-Judge Trustworthy](#judge-levers--making-llm-as-judge-trustworthy)
8. [Levers on the System — Failure to Fix](#levers-on-the-system--failure-to-fix)
9. [Agent Eval Levers](#agent-eval-levers)
10. [Workflow — Error Analysis First](#workflow--error-analysis-first)
11. [Anti-Patterns](#anti-patterns)
12. [Interview Questions](#interview-questions)

---

## The Eval Stack in One Picture

```mermaid
flowchart TB
    subgraph DATA["1 · Data"]
        direction LR
        GS["Golden set<br/>curated + labelled"] ~~~ PT["Production samples<br/>refreshed"] ~~~ ADV["Adversarial / red-team<br/>cases"]
    end
    subgraph GRADE["2 · Graders"]
        direction LR
        CODE["Code checks<br/>exact · schema · regex"] ~~~ JUDGE["LLM-as-judge<br/>rubric · pairwise"] ~~~ HUM["Human review<br/>calibration · gold labels"]
    end
    subgraph RUN["3 · Runners"]
        direction LR
        OFF["Offline in CI<br/>every change"] ~~~ ON["Online<br/>shadow · canary · sampled prod"]
    end
    subgraph ACT["4 · Decisions"]
        direction LR
        GATE["Release gate<br/>thresholds per segment"] ~~~ TRIAGE["Error analysis<br/>which lever to turn"]
    end
    DATA ~~~ GRADE ~~~ RUN ~~~ ACT
```

**What**: an eval is **data + a grader + a runner + a decision rule**. Tools differ mostly in which of these four layers they give you.

**Why it helps to think this way**: most "our evals are useless" problems sit in one layer. Typical causes are a stale dataset, a miscalibrated judge, too few runs, or a threshold that nobody acts on.

---

## Grader Types — What, Why, When

| Grader | What it checks | Why choose it | When | Weakness |
|---|---|---|---|---|
| **Exact / code-based** | Equality, [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) schema, regex, numeric tolerance, SQL result match, unit tests on generated code | Fast, free, deterministic | Classification, extraction, structured output, code generation | Can't judge open-ended text |
| **Reference-based similarity** | BLEU/ROUGE, embedding cosine to a reference answer | Cheap and automatic | Translation, quick smoke tests | Rewards paraphrases of wrong answers; poor correlation with quality |
| **LLM-as-judge (pointwise)** | Scores one output against a rubric (pass/fail per criterion) | Scales human-like judgement | Summaries, explanations, tone, policy compliance | Bias, drift, cost; must be calibrated |
| **LLM-as-judge (pairwise)** | "Is A or B better for this input?" | More reliable than absolute scores for comparing versions | Choosing between prompts or models | Position bias; doesn't give an absolute quality bar |
| **RAG-specific metrics** | Faithfulness, answer relevance, context precision and recall | Separates retrieval from generation | Any RAG system | Judge-based underneath; verify on your data |
| **Trajectory / agent checks** | Tool choice, arguments, step count, forbidden actions, final state | Agents fail mid-path, not only at the end | Tool-using agents | Needs sandboxed tools and state checks |
| **Human review** | Expert judgement | Ground truth for everything else | Calibrating judges, high-stakes domains, new failure modes | Slow and expensive; inconsistency between reviewers |

**Rule of thumb**: **use code wherever you can, a judge where you must, and humans to calibrate both.**

---

## Tools Landscape

> Tools change fast. Check the current docs before you commit to one. The categories matter more than the brand names.

### Open-source eval frameworks (run in code and CI)

| Tool | What it is | Best for |
|---|---|---|
| **promptfoo** | [CLI](../ai-glossary.md#cli-command-line-interface) (Command-Line Interface) and [YAML](../ai-glossary.md#yaml-yaml-aint-markup-language) config: test cases × prompts × providers, with assertions (code, regex, model-graded); also has a **red-team** mode | Prompt and model comparison in [CI](../ai-glossary.md#ci-continuous-integration) (Continuous Integration); quick start; red-teaming |
| **DeepEval** | Pytest-style unit tests for [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) apps with ready-made metrics (G-Eval, faithfulness, hallucination, tool correctness) | Teams that want evals to look like unit tests |
| **Ragas** | RAG metrics: faithfulness, answer relevancy, context precision and recall; test-set generation | RAG pipelines |
| **Inspect** (UK AI Security Institute) | Python framework of tasks, solvers and scorers; strong for agentic and sandboxed evals | Agent and safety evals, rigorous research-style runs |
| **OpenAI Evals** | Framework and registry of eval templates | Model-graded and templated evals |
| **lm-evaluation-harness** (EleutherAI), **[HELM](../ai-glossary.md#helm-holistic-evaluation-of-language-models) (Holistic Evaluation of Language Models)** (Stanford) | Standard academic benchmarks across many tasks | Comparing **base models**; not your app's quality |
| **TruLens**, **Giskard** | Feedback functions (TruLens), scanning for vulnerabilities and bias (Giskard) | Groundedness tracking; vulnerability scans |

### Observability + eval platforms (traces, datasets, online evals)

| Tool | What it is | Best for |
|---|---|---|
| **LangSmith** | Tracing, datasets, experiments and annotation queues; tight with LangChain and LangGraph | LangChain/LangGraph shops |
| **Langfuse** | Open-source tracing, prompt management, datasets, LLM-judge evaluators; can self-host | Self-hosted or data-residency needs |
| **Arize Phoenix** | Open-source tracing (OpenTelemetry-based) with evals and RAG analysis | OTel-native teams, RAG debugging |
| **Braintrust** | Experiments, datasets, scorers, prompt playground, online scoring | Product teams iterating fast on prompts |
| **W&B Weave**, **Comet Opik**, **MLflow LLM evaluate** | Tracing and eval in existing [ML](../ai-glossary.md#ml-machine-learning) (Machine Learning) platforms | Teams already on W&B, Comet or MLflow |

### Cloud-native evaluation

| Service | Best for |
|---|---|
| **Amazon Bedrock model evaluation** (automatic, LLM-as-judge, human, and RAG evaluation for Knowledge Bases) | Teams on Bedrock wanting managed eval jobs |
| **Azure AI Foundry evaluation** (quality, safety and agent evaluators; [SDK](../ai-glossary.md#sdk-software-development-kit) (Software Development Kit) and portal) | Azure OpenAI teams; safety evaluators |
| **Vertex AI Gen AI evaluation service** (pointwise and pairwise, computed and model-based metrics) | Google Cloud teams |
| **Anthropic Console** evaluation tool and the test-and-evaluate docs | Prompt iteration and test generation for Claude |

### Red-teaming and safety

| Tool | What it does |
|---|---|
| **garak** (NVIDIA) | LLM vulnerability scanner: probes for injection, jailbreaks, leakage and toxicity |
| **PyRIT** (Microsoft) | Python framework for automated, multi-turn red-teaming |
| **promptfoo red team** | Generates attacks for your app's purpose and runs them in CI |
| Safety classifiers (e.g., Llama Guard) | Score inputs and outputs for policy categories, as a grader or a guardrail |

---

## Choosing Tools — Decision Guide

```mermaid
flowchart TD
    S["What do you need now?"] --> Q1{"Compare prompts or models<br/>in CI, quickly?"}
    Q1 -->|yes| PF["promptfoo or DeepEval"]
    Q1 -->|no| Q2{"RAG quality —<br/>retrieval vs generation?"}
    Q2 -->|yes| RG["Ragas metrics<br/>+ traces in Phoenix / Langfuse"]
    Q2 -->|no| Q3{"Agents with tools,<br/>sandboxing, safety?"}
    Q3 -->|yes| IN["Inspect<br/>or platform agent evaluators"]
    Q3 -->|no| Q4{"Production traces, datasets,<br/>human annotation, online evals?"}
    Q4 -->|yes| Q5{"Must self-host /<br/>data residency?"}
    Q5 -->|yes| LF["Langfuse or Phoenix<br/>self-hosted"]
    Q5 -->|no| SaaS["LangSmith · Braintrust ·<br/>Weave · cloud-native eval"]
    Q4 -->|no| RT["Security testing?<br/>garak · PyRIT · promptfoo red team"]
```

**Practical stack for most teams**:
1. **One CI runner**, such as promptfoo, DeepEval or plain pytest, gating every prompt, model and retrieval change.
2. **One tracing and observability platform**, such as Langfuse, Phoenix, LangSmith or Braintrust, that turns production traces into dataset rows.
3. **A red-team tool** on a schedule and before major releases.
4. **A human annotation loop** to calibrate judges and label new failures.

**Why not build it all yourself**: datasets, versioning, trace-to-dataset links and annotation UIs are a lot of work. Build only the graders specific to your domain.
**Why not buy everything**: platform lock-in and data residency. Traces contain [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information), so check where the vendor stores them.

---

## Levers on the Eval Itself

These are the dials that make an eval **trustworthy**, before you use it to change the system.

| Lever | What to turn | Why | Turn it when |
|---|---|---|---|
| **Dataset coverage** | Add cases per intent, segment, language, edge case; include every past incident | Untested segments regress silently | New features, new tenants, post-incident |
| **Dataset freshness** | Re-sample from production on a schedule | Traffic drifts; the golden set ages | Golden set passes but users complain |
| **Stratification** | Report per segment, not one average | Averages hide regressions | Shared prompts or models across products |
| **Hold-out discipline** | Keep eval items out of the index, training data and prompt examples | Leakage inflates scores | Offline great, production poor |
| **Grader type** | Move from a judge to code wherever possible | Determinism, cost | Output can be made structured |
| **Rubric granularity** | Split "quality 1–5" into binary criteria | Lower noise, actionable failures | Judge scores jump around |
| **Number of runs** | Run each case k times (temperature > 0 or agents) | Outputs are non-deterministic | Flaky pass/fail on the same version |
| **Metric definition** | pass@k (any of k succeeds) vs pass^k (all k succeed) | Reliability matters for agents in production | Agents that "sometimes" work |
| **Thresholds and gates** | Absolute floor + "no worse than baseline by > x" per segment | Stops both bad and regressed releases | Setting CI gates |
| **Cost and latency of evals** | Smaller judge for screening; full judge on borderline cases; sample big suites | Evals that are too slow get skipped | CI time > 15 min, eval bills rising |

---

## Statistics — How Many Cases Is Enough?

**What**: an eval score is an **estimate** with uncertainty. With *n* cases and pass rate *p*, the 95% confidence interval is roughly:

```text
±  1.96 × sqrt( p × (1 − p) / n )

n = 100,  p = 0.85  →  ± 7.0 points
n = 500,  p = 0.85  →  ± 3.1 points
n = 2000, p = 0.85  →  ± 1.6 points
```

**Why it matters**: "v2 scores 3 points higher on 500 cases" may be **noise**. Many bad promotions and rollbacks come from treating small differences as real.

**Levers**:
- **Paired comparison**: run both versions on the **same cases** and count cases where only A passed vs only B passed (McNemar's test). This is far more sensitive than comparing two independent averages.
- **Report intervals**, not single numbers: "84% ± 3".
- **Repeat runs** to measure run-to-run variance (temperature, agent paths), and average over the runs.
- **Cluster-aware**: many questions from the same document aren't independent, so the real uncertainty is larger.
- **Size the set for the decision**: detecting ~5-point changes needs hundreds of cases; ~1-point changes need thousands, or a paired design.

---

## Judge Levers — Making LLM-as-Judge Trustworthy

```mermaid
flowchart LR
    H["Humans label<br/>100–200 cases"] --> J["Run judge<br/>on same cases"]
    J --> A{"Agreement with humans<br/>high enough?<br/>e.g., Cohen's kappa"}
    A -->|no| FIX["Turn judge levers:<br/>rubric · examples ·<br/>model · format"] --> J
    A -->|yes| USE["Use judge at scale"]
    USE --> RE["Re-check agreement<br/>monthly + on judge change"]
```

| Lever | Setting that works | Bias it fixes |
|---|---|---|
| **Binary per-criterion rubric** | "Mentions notice period? PASS/FAIL" | Scale drift, vagueness |
| **Reference answer or source** | Give the judge the gold answer or retrieved context | Judge's own knowledge overriding yours |
| **Reasoning before verdict** | Ask for a brief rationale, then the label | Snap judgements |
| **Pairwise with position swap** | Judge A-vs-B and B-vs-A; count only consistent wins | **Position bias** |
| **Length control** | Rubric penalises padding; compare at similar lengths | **Verbosity bias** |
| **Different model family** | Judge ≠ generator family where possible | **Self-preference bias** |
| **Few-shot judge examples** | Include borderline pass and fail examples | Inconsistent thresholds |
| **Pinned judge version** | Version the judge model + prompt like any artifact | Score drift that looks like system drift |
| **Calibration set** | Measure agreement with humans; re-check periodically | Silent judge degradation |

---

## Levers on the System — Failure to Fix

After error analysis tells you **where** it fails, this table tells you which lever to turn. Change **one lever at a time** and re-run the paired eval.

| Failure seen in evals | Layer | Levers to turn (in order) |
|---|---|---|
| Wrong format, invalid JSON | Output | Structured output / schema → validator + bounded repair → few-shot examples |
| Ignores instructions | Prompt | Clarify and reorder the instructions → examples of the edge case → split into steps → stronger model |
| Right chunk not retrieved | Retrieval | Hybrid ([BM25](../ai-glossary.md#bm25-best-matching-25) (Best Matching 25 — keyword relevance scoring)) for IDs and codes → chunking (structure-aware, overlap) → query rewriting → embedding model |
| Right chunk retrieved, ignored | Context | Rerank → reduce top-k / cap context → put key chunks first → quote-then-answer prompt |
| Unfaithful claims, wrong citations | Generation | Span citations + grounding check → extractive answers for regulated content → abstain path |
| Answers when it should refuse | Policy | Abstain criteria + examples → confidence threshold → guardrail |
| Too slow / too costly | Topology | Trim context and history → prompt caching → smaller model or [small classifier](./01-model-topology-and-inference-economics.md#small-classifiers--what-why-when) for easy steps → routing |
| Wrong tool or arguments | Agent | Tool descriptions and names → fewer tools per agent → schema-validated arguments → planner/executor split |
| Quality differs by segment | Data | Add segment cases → segment-specific prompts or routing → fine-tune for stable behaviour |
| Model upgrade regresses some tasks | Release | Per-segment gates → prompt variants per model → keep old alias for those segments |

**Order of levers, cheapest first**: data and prompt → retrieval and context → output constraints → topology and routing → model swap → fine-tuning.

---

## Agent Eval Levers

| Lever | What | Why |
|---|---|---|
| **End-state checks** | Assert the final state of a sandboxed system (DB rows, tickets created) | The final message can look right while the state is wrong |
| **Trajectory assertions** | Required tools called, forbidden tools never called, step count ≤ N | Catches unsafe or wasteful paths |
| **Sandboxed tools** | Fake or replayable APIs with fixed responses | Reproducible runs, no real side effects |
| **pass^k reliability** | Same task k times; all must pass | Production agents need consistency, not luck |
| **Simulated users** | An LLM plays the user in multi-turn tasks | Tests clarifying questions and recovery |
| **Cost and step budgets** | Fail the run when tokens or steps exceed budget | Catches loops and context bloat |
| **Injection cases** | Malicious tool outputs or documents in the sandbox | Verifies the policy layer and privilege separation hold |

---

## Workflow — Error Analysis First

```mermaid
flowchart LR
    T["Collect 100+ real traces<br/>incl. failures"] --> O["Open coding:<br/>read and note what went wrong"]
    O --> C["Cluster into failure<br/>categories, count them"]
    C --> P["Prioritise by<br/>frequency × impact"]
    P --> G["Write a targeted grader<br/>per top category"]
    G --> L["Turn ONE lever,<br/>paired re-run"]
    L --> R["Add cases to golden set;<br/>gate in CI"]
    R --> T
```

**Why first**: generic metrics like "helpfulness 4.2/5" rarely point to a fix. Reading real failures does. Most teams find that 3–5 failure categories account for most problems, and each one maps to a lever in the table above.

**When to stop adding evals**: when every category of failure that matters has a grader and a gate, and new production failures are rare and already covered.

---

## Anti-Patterns

- Choosing a tool before reading 100 failure traces.
- Treating a public benchmark ([MMLU](../ai-glossary.md#mmlu-massive-multitask-language-understanding) (Massive Multitask Language Understanding), HELM) as evidence of app quality.
- One holistic 1–10 judge score as the release gate.
- A judge that has never been compared with human labels.
- Declaring a 2-point win on 200 cases.
- Changing prompt, model and retrieval together, then not knowing which one helped.
- An eval suite so slow and expensive that engineers bypass it.
- Agents judged only on their final message.
- Production traces with PII sent to a [SaaS](../ai-glossary.md#saas-software-as-a-service) (Software as a Service) eval tool without a residency review.

---

## Interview Questions

1. What are the four layers of an eval system, and which tools cover which layers?
2. When would you use code-based graders, an LLM judge or human review?
3. v2 beats v1 by 3 points on 500 cases. Is that real? How would you check?
4. List three biases of LLM-as-judge and the lever that reduces each.
5. The right chunk is retrieved but the answer ignores it. Which levers do you turn, in what order?
6. How do you evaluate an agent beyond its final answer?
7. Your team picks Langfuse versus LangSmith versus a cloud-native evaluator. What criteria decide?
8. Describe error analysis and why it comes before choosing metrics.

---

## Navigation

**Previous:** [Assessment question bank](./08-assessment-question-bank.md) · **Next:** [Caching for LLM systems](./10-caching-for-llm-systems.md)

**Related:** [CCA-F evaluation](../cca-f-master-guide/11-evaluation.md) · [LLMOps — release, evaluation and observability](./06-llmops-release-evaluation-and-observability.md) · [Model topology and small classifiers](./01-model-topology-and-inference-economics.md#small-classifiers--what-why-when)

---

## Further reading

- [Hamel Husain — Your AI product needs evals](https://hamel.dev/blog/posts/evals/)
- [Eugene Yan — Evaluating the effectiveness of LLM-evaluators](https://eugeneyan.com/writing/llm-evaluators/)
- [Anthropic — A statistical approach to model evaluations](https://www.anthropic.com/research/statistical-approach-to-model-evals)
- [Adding Error Bars to Evals (Miller, 2024)](https://arxiv.org/abs/2411.00640)
- [Anthropic — Define success criteria and develop tests](https://docs.anthropic.com/en/docs/test-and-evaluate/develop-tests)
- [promptfoo docs](https://www.promptfoo.dev/docs/intro/) · [promptfoo red teaming](https://www.promptfoo.dev/docs/red-team/)
- [DeepEval (GitHub)](https://github.com/confident-ai/deepeval) · [Ragas docs](https://docs.ragas.io/) · [Inspect (UK AISI)](https://inspect.aisi.org.uk/)
- [OpenAI Evals (GitHub)](https://github.com/openai/evals) · [lm-evaluation-harness (GitHub)](https://github.com/EleutherAI/lm-evaluation-harness) · [Stanford HELM](https://crfm.stanford.edu/helm/)
- [LangSmith docs](https://docs.smith.langchain.com/) · [Langfuse docs](https://langfuse.com/docs) · [Arize Phoenix docs](https://arize.com/docs/phoenix) · [Braintrust docs](https://www.braintrust.dev/docs)
- [TruLens](https://www.trulens.org/) · [W&B Weave](https://weave-docs.wandb.ai/) · [Comet Opik](https://www.comet.com/docs/opik/) · [MLflow LLM evaluate](https://mlflow.org/docs/latest/llms/llm-evaluate/index.html)
- [Amazon Bedrock evaluation](https://docs.aws.amazon.com/bedrock/latest/userguide/evaluation.html) · [Azure AI Foundry evaluation](https://learn.microsoft.com/en-us/azure/ai-foundry/concepts/evaluation-approach-gen-ai) · [Vertex AI Gen AI evaluation](https://cloud.google.com/vertex-ai/generative-ai/docs/models/evaluation-overview)
- [garak (GitHub)](https://github.com/NVIDIA/garak) · [PyRIT (GitHub)](https://github.com/Azure/PyRIT)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) — graders, transcripts vs final state, and harnesses for evaluating agents

**OpenAI — useful to compare approaches**

- [Evaluation best practices (OpenAI docs)](https://developers.openai.com/api/docs/guides/evaluation-best-practices) — eval design for tool selection, argument precision and multi-agent setups
- [Evaluate agent workflows (OpenAI docs)](https://developers.openai.com/api/docs/guides/agent-evals) — trace grading and turning failures into regression tests
- [Model optimization (OpenAI docs)](https://developers.openai.com/api/docs/guides/model-optimization) — the eval → prompt → fine-tune loop and when each step pays off

**Independent practitioners, papers and standards**

- [Hamel Husain — Using LLM-as-a-judge](https://hamel.dev/blog/posts/llm-judge/) — building a judge you can trust by aligning it with a domain expert
- [Eugene Yan — Task-specific LLM evals that do & don't work](https://eugeneyan.com/writing/evals/) — metrics for classification, summarisation, translation and more
- [Databricks — Best practices for LLM evaluation of RAG](https://www.databricks.com/blog/LLM-auto-eval-best-practices-RAG) — how well LLM judges agree with humans, and grading scales
- [Zheng et al. — Judging LLM-as-a-judge (paper)](https://arxiv.org/abs/2306.05685) — position, verbosity and self-preference biases of model graders
