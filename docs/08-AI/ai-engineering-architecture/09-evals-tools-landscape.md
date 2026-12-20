# Eval Tools Landscape

> **Before You Start**: read [Evals deep dive — the eval loop and its levers](./09-evals-deep-dive-tools-and-levers.md) first. That page explains **what** to do at each step of an eval; this page is the **reference** for which products help with each step. Use it when you are choosing a stack, comparing vendors, or reading a job description full of tool names.

**What you will be able to do after this page**

- Place any eval product into one of four categories and say which step of the eval loop it helps with.
- Pick a sensible starting stack for a team, and justify it in terms of data residency, cost and the framework already in use.
- Decide what to build yourself and what to buy.

**How to read this page**: start with the map, then read only the category you need. Each category opens with a short *In this section* note. Product details change quickly, so check current docs before you commit; **the categories matter more than the brand names**.

---

## Table of Contents

1. [The map: four kinds of tool](#the-map-four-kinds-of-tool)
2. [Open-source eval frameworks](#open-source-eval-frameworks)
3. [Observability and eval platforms](#observability-and-eval-platforms)
4. [Cloud-native evaluation](#cloud-native-evaluation)
5. [Red-teaming and safety](#red-teaming-and-safety)
6. [Choosing a stack](#choosing-a-stack)
7. [Build or buy](#build-or-buy)
8. [Common mistakes](#common-mistakes)
9. [Self-check](#self-check)

---

## The map: four kinds of tool

*In this section*: one diagram that links each tool category to the steps of the eval loop it supports. After this, you can read any vendor page and know where it fits.

```mermaid
flowchart LR
    subgraph LOOP["The eval loop"]
        direction TB
        L1["Read failures"] --> L2["Build dataset"] --> L3["Grade"] --> L4["Gate in CI"] --> L5["Watch production"]
    end
    FW["Open-source<br/>eval frameworks"] --> L3
    FW --> L4
    OBS["Observability +<br/>eval platforms"] --> L1
    OBS --> L2
    OBS --> L5
    CLOUD["Cloud-native<br/>evaluation"] --> L3
    RT["Red-team<br/>tools"] --> L2
```

**Diagram label mapping**

| Label in diagram | What it means |
|---|---|
| Read failures → Build dataset → Grade → Gate in CI → Watch production | The eval loop from the [deep-dive page](./09-evals-deep-dive-tools-and-levers.md#the-eval-loop-in-one-picture), shortened |
| Open-source eval frameworks | Libraries you run in code: they hold test cases, call the model and apply graders; they plug into [CI](../ai-glossary.md#ci-continuous-integration) (Continuous Integration) |
| Observability + eval platforms | Services that record every production request as a **trace**, let people annotate traces, and turn them into dataset rows |
| Cloud-native evaluation | Managed eval jobs inside AWS, Azure or Google Cloud, next to the models you already call there |
| Red-team tools | Generators of attack inputs (jailbreaks, prompt injection) that become adversarial dataset cases |

**What a team typically ends up with**: one framework for CI, one observability platform, a red-team tool run on a schedule, and a human annotation loop. Details in [Choosing a stack](#choosing-a-stack).

---

## Open-source eval frameworks

*In this section*: libraries that run your test cases and graders in code. Choose one of these first; it is what blocks a bad change in CI.

| Tool | What it is | Best for |
|---|---|---|
| **promptfoo** | [CLI](../ai-glossary.md#cli-command-line-interface) (Command-Line Interface) with a [YAML](../ai-glossary.md#yaml-yaml-aint-markup-language) config: test cases × prompts × providers, with code, regex and model-graded assertions; also has a red-team mode | Comparing prompts or models in CI; quick start ([example file](./09-evals-deep-dive-tools-and-levers.md#step-7--gate-releases-and-automate)) |
| **DeepEval** | Pytest-style tests for [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) apps, with ready-made metrics such as G-Eval (a judge that scores against criteria you write), faithfulness and tool correctness | Teams that want evals to look like unit tests |
| **Ragas** | [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) metrics: faithfulness, answer relevancy, context precision and recall; test-set generation | RAG pipelines |
| **Inspect** (UK AI Security Institute) | Python framework of tasks, solvers and scorers, strong on sandboxed agent evals | Agent and safety evals; research-grade rigour |
| **OpenAI Evals** | Framework and registry of eval templates | Model-graded and templated evals |
| **lm-evaluation-harness** (EleutherAI), **[HELM](../ai-glossary.md#helm-holistic-evaluation-of-language-models)** (Holistic Evaluation of Language Models, Stanford) | Standard academic benchmarks across many tasks | Comparing **base models**, not your app's quality |
| **TruLens**, **Giskard** | Feedback functions for groundedness (TruLens); scans for vulnerabilities and bias (Giskard) | Groundedness tracking; vulnerability scans |

**When not to add a framework**: if your graders are a few Python functions and your cases fit in a JSON file, plain `pytest` is enough. Add a framework when you need provider matrices, caching of model calls or built-in judges.

---

## Observability and eval platforms

*In this section*: services that record production traffic and turn it into eval data. You need one of these once real users arrive, because Step 1 (reading failures) and dataset freshness depend on easy access to traces.

| Tool | What it is | Best for |
|---|---|---|
| **LangSmith** | Tracing, datasets, experiments and annotation queues; tight with LangChain and LangGraph | Teams already on LangChain or LangGraph |
| **Langfuse** | Open-source tracing, prompt management, datasets and judge evaluators; can self-host | Self-hosting or data-residency requirements |
| **Arize Phoenix** | Open-source tracing built on OpenTelemetry (OTel, a vendor-neutral tracing standard), with evals and RAG analysis | OTel-native teams; RAG debugging |
| **Braintrust** | Experiments, datasets, scorers, prompt playground, online scoring | Product teams iterating quickly on prompts |
| **W&B Weave** (Weights & Biases), **Comet Opik**, **MLflow LLM evaluate** | Tracing and evals inside existing [ML](../ai-glossary.md#ml-machine-learning) (Machine Learning) platforms | Teams already on W&B, Comet or MLflow |

**What to check before buying**: where traces are stored (they contain [PII](../ai-glossary.md#pii-personally-identifiable-information), Personally Identifiable Information), whether you can self-host, price per million traces at your volume, and whether datasets can be exported if you leave. Online scoring and A/B testing with these platforms are covered on [Online evals](./12-online-evals-experiments-and-feedback-loops.md).

---

## Cloud-native evaluation

*In this section*: managed eval services from the big clouds. Consider them when your models already run there and your security team prefers data to stay inside that account.

| Service | Best for |
|---|---|
| **Amazon Bedrock model evaluation** (automatic, LLM-as-judge, human, and RAG evaluation for Knowledge Bases) | Teams on Bedrock wanting managed eval jobs |
| **Azure AI Foundry evaluation** (now branded Microsoft Foundry; quality, safety and agent evaluators; [SDK](../ai-glossary.md#sdk-software-development-kit) (Software Development Kit) and portal) | Azure OpenAI teams; built-in safety evaluators |
| **Vertex AI Gen AI evaluation service** (pointwise and pairwise, computed and model-based metrics) | Google Cloud teams |
| **Claude Console evaluation tool** and the Claude test-and-evaluate docs | Prompt iteration and test-case generation for Claude |

**When not to rely on them alone**: their built-in metrics are generic. You will still write graders for your own failure types (Step 3 of the deep dive), and their judges need the same calibration as any other.

---

## Red-teaming and safety

*In this section*: tools that generate attacks against your app. Their output becomes the adversarial part of your dataset. Run them on a schedule and before major releases; the method is on [Red teaming and responsible AI](./16-red-teaming-and-responsible-ai.md).

| Tool | What it does |
|---|---|
| **garak** (NVIDIA) | LLM vulnerability scanner: probes for prompt injection, jailbreaks, data leakage and toxicity |
| **PyRIT** (Microsoft) | Python framework for automated, multi-turn red-teaming |
| **promptfoo red team** | Generates attacks tailored to your app's purpose and runs them in CI |
| Safety classifiers (for example Llama Guard) | Score inputs and outputs against policy categories, either as a grader or as a live guardrail |

---

## Choosing a stack

*In this section*: a decision tree from "what do you need now?" to a tool category, then a default stack that suits most teams.

```mermaid
flowchart TD
    S["What do you need now?"] --> Q1{"Compare prompts or models<br/>in CI, quickly?"}
    Q1 -->|yes| PF["promptfoo or DeepEval"]
    Q1 -->|no| Q2{"RAG quality:<br/>retrieval vs generation?"}
    Q2 -->|yes| RG["Ragas metrics<br/>+ traces in Phoenix or Langfuse"]
    Q2 -->|no| Q3{"Agents with tools,<br/>sandboxing, safety?"}
    Q3 -->|yes| IN["Inspect<br/>or platform agent evaluators"]
    Q3 -->|no| Q4{"Production traces, datasets,<br/>human annotation, online evals?"}
    Q4 -->|yes| Q5{"Must self-host or<br/>keep data in region?"}
    Q5 -->|yes| LF["Langfuse or Phoenix<br/>self-hosted"]
    Q5 -->|no| SaaS["LangSmith · Braintrust ·<br/>Weave · cloud-native eval"]
    Q4 -->|no| RT["Security testing?<br/>garak · PyRIT · promptfoo red team"]
```

**Diagram label mapping**

| Label in diagram | What it means |
|---|---|
| Compare prompts or models in CI | You change prompts often and want each change tested automatically before merge |
| RAG quality: retrieval vs generation | You need to know whether a bad answer came from fetching the wrong documents or from misusing the right ones |
| Agents with tools, sandboxing, safety | The system takes actions; tests need fake tools and state checks |
| Production traces, datasets, human annotation, online evals | You have real users and want to learn from their traffic |
| Must self-host or keep data in region | Legal or customer contracts say traces can't leave your infrastructure or country |
| SaaS | Software as a Service: a vendor hosts the platform for you |
| Security testing | Looking for jailbreaks, injection and data leaks rather than quality |

**Default stack for most teams**

1. **One CI runner** (promptfoo, DeepEval or plain pytest) gating every prompt, model and retrieval change.
2. **One observability platform** (Langfuse, Phoenix, LangSmith or Braintrust) that turns production traces into dataset rows.
3. **A red-team tool** on a schedule and before major releases.
4. **A human annotation loop** to calibrate judges and label new failure types.

**Criteria that decide between platforms**: data residency and self-hosting; the agent framework you already use; whether you need online scoring and annotation queues; cost at your trace volume; and how easily you can export your data if you switch.

---

## Build or buy

*In this section*: which parts of an eval system are worth writing yourself.

| Part | Build or buy | Why |
|---|---|---|
| Graders specific to your domain | **Build** | Nobody else knows your business rules (e.g. "never promise a refund amount") |
| Golden set content | **Build** | It comes from your traffic and your experts |
| Test runner and CI integration | Buy or open source | Solved problem; frameworks handle caching, parallel calls and reports |
| Trace storage, annotation UI, dataset versioning | Buy or open source | A lot of work to build well |
| Statistics (intervals, paired tests) | Build (a few lines) | See the [runnable script](./09-evals-deep-dive-tools-and-levers.md#step-5--read-the-numbers-honestly); many tools still report bare averages |

**Why not buy everything**: platform lock-in, and traces full of customer data leaving your control. **Why not build everything**: you will spend months on annotation screens instead of on the graders that matter.

---

## Common mistakes

*In this section*: tool-selection mistakes that cost teams months.

| Mistake | Better approach |
|---|---|
| Choosing a platform before reading any failures | Do [Step 1](./09-evals-deep-dive-tools-and-levers.md#step-1--read-failures-before-measuring-anything) with a spreadsheet; you will then know what the tool must do |
| Trusting a tool's built-in "hallucination" or "helpfulness" metric without checking it | Calibrate it against your experts like any other judge ([Step 4](./09-evals-deep-dive-tools-and-levers.md#step-4--make-the-judge-trustworthy)) |
| Sending production traces to a SaaS tool without a residency review | Check storage region, retention and PII redaction first, or self-host |
| Using an academic benchmark harness to judge your product | Benchmarks compare models in general; your golden set judges your app |
| Running three overlapping platforms | One CI runner and one observability platform is enough for most teams |

---

## Self-check

<details>
<summary>1. A bank's legal team says traces may not leave the bank's cloud account. Which category and tools fit?</summary>

A self-hosted observability platform (Langfuse or Phoenix) or the cloud-native evaluation service of the cloud the bank already uses, plus an open-source CI framework. Avoid SaaS platforms unless they offer in-account deployment.

</details>

<details>
<summary>2. Your team uses LangGraph and wants annotation queues and experiments with no hosting effort. What is the natural first choice, and what would you check?</summary>

LangSmith, since it integrates tightly with LangChain and LangGraph. Check data residency, price at your trace volume and how to export datasets.

</details>

<details>
<summary>3. Which part of the eval system should you always build yourself?</summary>

The graders for your own failure types and the golden-set content. Runners, trace storage and annotation tools can be bought or taken from open source.

</details>

---

## Navigation

**Previous:** [Evals deep dive — the eval loop and its levers](./09-evals-deep-dive-tools-and-levers.md) · **Next:** [Caching for LLM systems](./10-caching-for-llm-systems.md)

**Related:** [Online evals, experiments and feedback loops](./12-online-evals-experiments-and-feedback-loops.md) · [Red teaming and responsible AI](./16-red-teaming-and-responsible-ai.md) · [AI platforms, low-code and build vs buy](./03-ai-platforms-low-code-build-vs-buy.md)

---

## Further reading

### Frameworks

- [promptfoo docs](https://www.promptfoo.dev/docs/intro/) · [promptfoo assertions reference](https://www.promptfoo.dev/docs/configuration/expected-outputs/) · [promptfoo red teaming](https://www.promptfoo.dev/docs/red-team/)
- [DeepEval (GitHub)](https://github.com/confident-ai/deepeval) · [Ragas docs](https://docs.ragas.io/) · [Inspect (UK AISI)](https://inspect.aisi.org.uk/)
- [OpenAI Evals (GitHub)](https://github.com/openai/evals) · [lm-evaluation-harness (GitHub)](https://github.com/EleutherAI/lm-evaluation-harness) · [Stanford HELM](https://crfm.stanford.edu/helm/) · [TruLens](https://www.trulens.org/)

### Observability and eval platforms

- [LangSmith docs](https://docs.smith.langchain.com/) · [Langfuse docs](https://langfuse.com/docs) · [Arize Phoenix docs](https://arize.com/docs/phoenix) · [Braintrust docs](https://www.braintrust.dev/docs)
- [W&B Weave](https://weave-docs.wandb.ai/) · [Comet Opik](https://www.comet.com/docs/opik/) · [MLflow LLM evaluate](https://mlflow.org/docs/latest/llms/llm-evaluate/index.html)

### Cloud-native

- [Amazon Bedrock evaluation](https://docs.aws.amazon.com/bedrock/latest/userguide/evaluation.html) · [Azure AI Foundry evaluation](https://learn.microsoft.com/en-us/azure/ai-foundry/concepts/evaluation-approach-gen-ai) · [Vertex AI Gen AI evaluation](https://cloud.google.com/vertex-ai/generative-ai/docs/models/evaluation-overview)
- [Claude docs — Console evaluation tool](https://platform.claude.com/docs/en/test-and-evaluate/eval-tool)

### Red-teaming

- [garak (GitHub)](https://github.com/NVIDIA/garak) · [PyRIT (GitHub)](https://github.com/Azure/PyRIT)

### Practice

- Install promptfoo, run its starter example, then replace the prompts with two versions of one of your own.
- Self-host Langfuse or Phoenix with Docker, send ten traces from a script, and annotate three of them.
