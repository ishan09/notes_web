# Fine-Tuning, Distillation and Synthetic Data

> **Before You Start**: read [Prompt vs RAG vs Fine-Tuning](./01-model-topology-and-inference-economics.md#prompt-vs-rag-vs-fine-tuning) for the short version of the decision, and the [evals deep dive](./09-evals-deep-dive-tools-and-levers.md), because every customization project lives or dies on its eval. This page goes deeper:
> - when changing the **model's weights** is worth it, and when it is the wrong tool
> - the methods in plain words: [SFT](../ai-glossary.md#sft-supervised-fine-tuning), [LoRA / QLoRA](../ai-glossary.md#lora-low-rank-adaptation), preference tuning ([DPO](../ai-glossary.md#dpo-direct-preference-optimisation), [RLHF](../ai-glossary.md#rlhf-reinforcement-learning-from-human-feedback)), reinforcement fine-tuning
> - **distillation**: teaching a small model to do one job a large model does
> - **synthetic data**: generating training and test data with a model, safely
> - fine-tuning **embedding models and rerankers** for retrieval
> - what providers actually offer **at the time of writing (December 2026)**

**What you will be able to do after this page**

- Decide whether fine-tuning is the right fix, using a decision ladder that starts with prompting and retrieval.
- Explain full fine-tuning, LoRA, preference tuning and distillation in plain words, and work out what LoRA saves.
- Compare distilling a small model with simply calling a smaller hosted model, with costs.
- Generate and filter synthetic data, and fine-tune an embedding model or reranker when retrieval is the weak step.
- Curate training data and evaluate a tuned model fairly against the best prompted baseline.

**How to read this page**: start with the decision ladder; most projects should stop on a lower rung. The methods and worked examples come next, then data, evaluation and provider options. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [The decision ladder](#the-decision-ladder)
2. [Methods in plain words](#methods-in-plain-words)
3. [Worked example: what LoRA saves](#worked-example-what-lora-saves)
4. [Distillation](#distillation)
5. [Worked example: distil or just use a smaller hosted model?](#worked-example-distil-or-just-use-a-smaller-hosted-model)
6. [Synthetic data](#synthetic-data)
7. [Fine-tuning embedding models and rerankers](#fine-tuning-embedding-models-and-rerankers)
8. [Data curation and labelling](#data-curation-and-labelling)
9. [Evaluating a fine-tuned model](#evaluating-a-fine-tuned-model)
10. [Provider options at the time of writing](#provider-options-at-the-time-of-writing)
11. [Anti-patterns](#anti-patterns)
12. [Interview questions](#interview-questions)

---

## The decision ladder

*In this section*: the order in which to try prompting, retrieval and the different kinds of tuning, climbing only when evals say the lower rung is not enough. Read it first.

**The rule.** Climb one rung at a time, and only when the eval says the rung below is not enough:

```mermaid
flowchart TD
    START["Problem found by the eval"] --> Q1{"Missing or changing facts?"}
    Q1 -->|"yes"| RAG["RAG: retrieve the facts at query time"]
    Q1 -->|"no"| P["Better prompt: instructions, examples, structured output"]
    P --> Q2{"Still failing on the eval?"}
    Q2 -->|"no"| SHIP["Ship"]
    Q2 -->|"yes"| Q3{"Is the failure behaviour, format or style, and stable over time?"}
    Q3 -->|"yes"| FT["Fine-tune"]
    Q3 -->|"no"| ARCH["Change the design: tools, decomposition, a stronger model"]
    SHIP --> Q4{"Volume huge, latency tight, or data must stay on-premises?"}
    Q4 -->|"yes"| DIS["Distil to a small model you host"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Problem found by the eval | Start from measured failures, not a hunch ([error analysis first](./09-evals-deep-dive-tools-and-levers.md#step-1--read-failures-before-measuring-anything)) |
| RAG | [Retrieval-augmented generation](../ai-glossary.md#rag-retrieval-augmented-generation): facts live in documents you can update and cite, not in weights |
| Better prompt | Clear instructions, a few worked examples (few-shot), [structured output](../ai-glossary.md#structured-output) |
| Behaviour, format or style, and stable | The things fine-tuning is good at: a fixed output style, a narrow classification, a domain's way of writing |
| Change the design | Many "the model can't do it" problems are really task design problems: split the task, give it a tool, or use a stronger model |
| Distil | Train a small model on a large model's outputs for one narrow task ([section](#distillation)) |

**What fine-tuning is good for:**

| Good reason | Example |
|---|---|
| A consistent **format or style** that prompts do not hold reliably | Clinical notes in a hospital's exact template; a brand voice |
| A **narrow, high-volume task** where a small tuned model matches a large prompted one | Routing tickets into 40 categories |
| **Latency or cost** at very high volume | Millions of short classifications a day |
| **Data must stay in your environment** | An open-weight model tuned and hosted on-premises |
| Teaching the model a **domain's language** for understanding, not facts | Reading insurance claim jargon |

**What it is the wrong tool for:**
- **Adding facts.** Facts change, tuned-in knowledge is hard to update, and the model cannot cite where it came
  from. Use RAG.
- **Fixing a bad prompt.** If nobody has written clear instructions and examples, fine-tuning hides the problem
  in the weights.
- **Small data.** A few dozen examples rarely beat good few-shot prompting.
- **Fast-moving requirements.** Every change in the desired behaviour means a new dataset and a new training run.
- **Chasing the newest models.** A tuned older model can be overtaken by the next general model release, which
  then needs the whole project repeated.

**Rule of thumb for data.** Expect to need **hundreds to a few thousand high-quality examples** for supervised
fine-tuning of a narrow task. Quality and coverage of the hard cases matter more than raw count. Start with a
small pilot (say 200–500 examples), measure, and grow the set only if the curve is still rising.

---

## Methods in plain words

*In this section*: each tuning method, what it changes, what it needs and what it costs, side by side.

| Method | What changes | What you need | Typical use | Cost and effort |
|---|---|---|---|---|
| **Full fine-tuning** | All of the model's weights | Lots of GPU memory; thousands of examples or more | Open-weight models, when adapters are not enough | High |
| **[SFT](../ai-glossary.md#sft-supervised-fine-tuning)** (supervised fine-tuning) | Weights (full or adapter), trained on **input → ideal output** pairs | Labelled examples of the ideal answer | Format, style, narrow tasks, distillation | Medium |
| **[LoRA](../ai-glossary.md#lora-low-rank-adaptation)** (low-rank adaptation) | Small **adapter** matrices added to some layers; base weights frozen | Same data as SFT; much less GPU memory | The default way to fine-tune open-weight models | Low–medium |
| **QLoRA** (quantised LoRA) | LoRA on a base model stored at 4-bit precision | Even less memory: an 8B model fits on one 24 GB GPU | Fine-tuning on a single GPU | Low |
| **Preference tuning: [DPO](../ai-glossary.md#dpo-direct-preference-optimisation)** (direct preference optimisation) | Weights, trained on pairs of **better and worse** answers to the same prompt | Preference pairs, from people or a judge | Tone, helpfulness, "answer like this, not like that" | Medium |
| **[RLHF](../ai-glossary.md#rlhf-reinforcement-learning-from-human-feedback)** (reinforcement learning from human feedback) | Weights, using a reward model trained on human preferences | Preference data plus a reward model and RL (reinforcement learning) training | What labs do to make assistants; rarely needed by product teams | High |
| **Reinforcement fine-tuning** (RL with graders) | Weights, rewarded by a **grader** that scores each attempt | A task with a checkable answer, plus a grader | Reasoning tasks where correctness can be checked by code | Medium–high |

**How to choose:**
- You can show the ideal output → **SFT**, usually with LoRA.
- You can only say which of two outputs is better → **DPO**.
- You can check correctness automatically but writing ideal answers is hard → **reinforcement fine-tuning**,
  where offered.

---

## Worked example: what LoRA saves

*In this section*: the arithmetic of how much smaller a LoRA (Low-Rank Adaptation) update is than full fine-tuning, on one weight matrix.

**Setup.** One weight matrix in a mid-sized model has shape 4,096 × 4,096.

```text
Full fine-tuning updates   4,096 × 4,096           = 16.8M parameters in this matrix
LoRA with rank r = 16 trains two thin matrices:
   A: 4,096 × 16  and  B: 16 × 4,096  →  2 × 4,096 × 16 = 131K parameters   (≈ 0.8% of 16.8M)
```

The update is A × B, a 4,096 × 4,096 change built from only 131K trained numbers. That is why it is called
**low-rank**: the change is restricted to a small number of directions, which is usually enough for one task.

**Memory, rule of thumb** for an 8-billion-parameter model:

| Approach | Rough GPU memory for training | Fits on |
|---|---|---|
| Full fine-tuning, 16-bit weights with the Adam optimiser (~16 bytes per parameter) | ≈ 130 GB + activations | Several 80 GB GPUs |
| LoRA on a 16-bit base | ≈ 16 GB base + small adapters + activations | One 40–80 GB GPU |
| QLoRA on a 4-bit base | ≈ 5 GB base + adapters + activations | One 24 GB GPU |

**Serving bonus.** One base model can serve many LoRA adapters (one per customer or task), swapping them per
request. Serving engines such as vLLM support this.

A minimal LoRA run with Hugging Face [TRL](https://huggingface.co/docs/trl/index) (Transformer Reinforcement
Learning library):

```python
# pip install trl peft datasets
from datasets import load_dataset
from peft import LoraConfig
from trl import SFTConfig, SFTTrainer

# Each line: {"messages": [{"role": "user", "content": "..."}, {"role": "assistant", "content": "<ideal output>"}]}
data = load_dataset("json", data_files={"train": "train.jsonl", "eval": "eval.jsonl"})

trainer = SFTTrainer(
    model="meta-llama/Llama-3.1-8B-Instruct",       # an open-weight base model you are licensed to tune
    train_dataset=data["train"],
    eval_dataset=data["eval"],
    args=SFTConfig(output_dir="ticket-router-lora", num_train_epochs=3,
                   learning_rate=2e-4, per_device_train_batch_size=8),
    peft_config=LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05,
                           target_modules="all-linear", task_type="CAUSAL_LM"),
)
trainer.train()
trainer.save_model()   # saves only the adapter: megabytes, not gigabytes
```

---

## Distillation

*In this section*: how a small student model learns one narrow task from a large teacher, and when it pays off.

**What.** **[Distillation](../ai-glossary.md#distillation)** trains a small "student" model to imitate a large
"teacher" model **on one narrow task**:
1. Run the teacher on many real inputs.
2. Check and clean its outputs.
3. Fine-tune the student on them (SFT).

**Why.** A small model you host can be faster, cheaper per call at very high volume, and can run where data must
stay inside your environment, or even on a device.

**When it pays:**
- A narrow, stable task with very high volume.
- Hard latency limits: on-device, real-time, or a large share of a voice-agent latency budget.
- Data that cannot leave your environment.
- And the student reaches the quality bar on the eval.

**When not:**
- A smaller **hosted** model already meets the bar at an acceptable price. See the worked example below. This is
  the most common reason distillation projects should not start.
- The task changes often.
- You do not have the people to run training, hosting and re-evaluation.

**Licence and terms of use.** Before using a provider's outputs to train another model, read the provider's
current terms. Many restrict using outputs to develop competing models. Check the student model's licence for
commercial use, and get legal sign-off. Record this in the project's data lineage
([data rights page](./07-data-rights-residency-and-agent-autonomy.md#training-data-lineage-as-code)).

**Generating teacher labels cheaply** with the [Batch API](../ai-glossary.md#batch-api):

```python
import anthropic

client = anthropic.Anthropic()

LABEL_PROMPT = "Classify the support ticket into exactly one category from this list: ... Reply with the category only."

batch = client.messages.batches.create(requests=[
    {
        "custom_id": t["id"],
        "params": {
            "model": "claude-sonnet-5-5",          # teacher
            "max_tokens": 20,
            "system": LABEL_PROMPT,
            "messages": [{"role": "user", "content": t["text"]}],
        },
    }
    for t in tickets            # e.g. 20,000 real, de-identified tickets
])
print(batch.id)   # poll until processing has ended, then match results to tickets by custom_id
```

Then have people **review a sample** of the teacher's labels, focusing on disagreements and rare categories,
before any of them become training data. A student learns its teacher's mistakes too.

---

## Worked example: distil or just use a smaller hosted model?

*In this section*: a cost comparison on a 5-million-tickets-a-month task. Use it before you commit to training anything.

**Task.** Classify 5M support tickets a month. Each ticket plus instructions is ~1,500 input tokens; the answer
is ~50 tokens. Illustrative prices per million tokens at the time of writing.

| Option | Per ticket | Per month | Notes |
|---|---|---|---|
| Sonnet 5.5 prompted ($2 in, $10 out) | ≈ $0.0035 | ≈ $17.5K | Best quality, no training |
| **Haiku 5.5 prompted** ($0.10 in, $0.50 out) | ≈ $0.000175 | **≈ $875** | Check whether it meets the eval bar first |
| Distilled 8B open model, self-hosted on one GPU (~$1.50 per hour × 730 h) | — | ≈ $1.1K compute | Plus training runs, the teacher labelling (~$35 for 20K tickets via Batch), engineering time, monitoring and retraining |

**Reading it.**
- If the small hosted model is good enough, **distilling to save money makes no sense**: it is already cheaper
  than the GPU, with no training or hosting to run.
- Distillation wins when volume is **much** larger, latency must be very low, the data cannot leave your
  environment, or no hosted small model reaches the bar but a tuned one does.
- **Always compare against the cheapest capable hosted model**, not against the biggest one.

---

## Synthetic data

*In this section*: how to generate training and test data with a model, and how to filter it so it helps rather than harms.

**What.** **[Synthetic data](../ai-glossary.md#synthetic-data)** is training or test data generated by a model
rather than collected from users. Common uses:
- covering rare cases: unusual languages, edge cases, adversarial inputs;
- creating eval questions from documents;
- making query–passage pairs for retrieval training;
- augmenting a small human-labelled set.

```mermaid
flowchart LR
    SEED["Seed: real examples + a taxonomy of cases"] --> GEN["Generate: varied prompts, personas, difficulty"]
    GEN --> FIL["Filter: code checks + judge + rules"]
    FIL --> DED["Deduplicate: exact and near-duplicate"]
    DED --> DEC["Decontaminate: remove anything close to the eval set"]
    DEC --> HUM["Human spot-check a sample"]
    HUM --> SET[("Versioned dataset")]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Seed | Real examples and a list of the case types you need (topics, difficulty, languages) keep generation anchored to reality |
| Generate | Vary prompts, personas and difficulty on purpose; otherwise the model produces many near-copies of the same thing |
| Filter | Drop outputs that fail format checks, that a judge scores as wrong, or that break rules (for example, leaked personal data) |
| Deduplicate | Remove exact copies and near-duplicates, for example by embedding similarity |
| Decontaminate | Make sure no training example is a near copy of an eval case; otherwise eval scores look better than reality |
| Human spot-check | People review a random sample; if the error rate is high, fix the pipeline, not the samples |
| Versioned dataset | Store with the generator model, prompt and filter versions, so the set can be reproduced and audited |

**Risks and how to handle them:**

| Risk | What happens | Control |
|---|---|---|
| **Homogeneity** | Generated data is less varied than real data; the model learns a narrow style | Seed with real examples, vary personas and difficulty, measure diversity |
| **Errors baked in** | The generator's mistakes become "truth" | Filters, judges and human spot-checks; prefer tasks where answers can be checked by code |
| **Eval contamination** | Training data overlaps the test set, so scores are inflated | Decontaminate against the eval set; keep a human-written holdout set |
| **Model collapse** | Training repeatedly on model-generated data, generation after generation, loses the rare cases | Always mix in real data; use synthetic data as **augmentation**, not replacement |
| **Terms and privacy** | Generated data can still copy personal data from seeds | Scrub seeds; check outputs for personal data |

---

## Fine-tuning embedding models and rerankers

*In this section*: when retrieval, not generation, is the weak step, and how tuning the embedding model or reranker fixes domain vocabulary.

**When.** Retrieval is the weak step: [recall@k](../ai-glossary.md#recall-and-recallk) is low on your eval
**because of domain vocabulary**. Internal product names, legal or medical terms, and abbreviations can mean
nothing to a general [embedding](../ai-glossary.md#embedding) model. Check the cheaper fixes first:
- [hybrid search with BM25](../cca-f-master-guide/10-rag-and-knowledge.md#bm25-card-what-why-when-how-alternatives);
- a [reranker](../cca-f-master-guide/10-rag-and-knowledge.md#reranking-card-what-why-when-how-alternatives);
- query rewriting;
- better chunking.

**How.**
1. Build **(query, relevant passage)** pairs. Use real queries with clicked or cited passages, or synthetic
   queries generated from passages.
2. Add **[hard negatives](../ai-glossary.md#hard-negatives)**: passages that look relevant but are not, for
   example ones the current model ranks high that a human marked wrong. They teach the model the fine
   distinctions.
3. Train with a contrastive loss: pull the query towards its passage and push it away from the negatives.
4. **Measure recall@k before and after** on a held-out set, and re-embed the corpus with the new model
   ([migration through a dual index](./11-ai-system-design-walkthroughs/02-enterprise-document-qa.md#follow-up-questions-an-interviewer-may-ask)).

```python
# pip install sentence-transformers datasets
from datasets import Dataset
from sentence_transformers import SentenceTransformer, SentenceTransformerTrainer, losses

model = SentenceTransformer("BAAI/bge-base-en-v1.5")            # an open embedding model
train = Dataset.from_dict({
    "anchor":   queries,          # "how do I void a POS refund"
    "positive": passages,         # the passage that answers it
    "negative": hard_negatives,   # a similar-looking passage that does not
})
loss = losses.MultipleNegativesRankingLoss(model)   # other rows' positives also act as negatives
SentenceTransformerTrainer(model=model, train_dataset=train, loss=loss).train()
model.save("bge-base-retail-ft")
```

**Illustrative result to report:** recall@10 on the held-out set rises from 0.71 to 0.84, re-embedding the corpus
costs X, and answer accuracy on the end-to-end golden set rises by Y. Report the **end-to-end** gain, not only
retrieval. [Sentence Transformers training overview](https://www.sbert.net/docs/sentence_transformer/training_overview.html).

---

## Data curation and labelling

*In this section*: the process that takes most of the work in a fine-tuning project: guidelines, labelling, agreement checks and cleaning.

Most of the work in a fine-tuning project is the data. A workable process:

1. **Write labelling guidelines.** Define each label or what an ideal answer looks like, with examples and
   counter-examples for the hard cases.
2. **Pilot with two or more labellers** on the same 100 items and measure agreement with
   [Cohen's kappa](./09-evals-deep-dive-tools-and-levers.md#step-4--make-the-judge-trustworthy).
   Low agreement means the guidelines are unclear; fix them before labelling more.
3. **Cover the hard cases on purpose.** Use failure clusters from production
   ([the data flywheel](./12-online-evals-experiments-and-feedback-loops.md#the-data-flywheel)), not just random
   samples.
4. **Split carefully.** Keep train, validation and test sets apart **by customer or by document**, so near-copies
   do not leak across splits.
5. **Version everything**: dataset version, guideline version, who labelled what, and the source of each example
   (human, teacher model, synthetic).
6. **Keep the eval set human-labelled** and never train on it.

---

## Evaluating a fine-tuned model

*In this section*: the checks that show a tuned model really beats the best prompted baseline without new regressions.

Compare the tuned model with the **best prompted baseline** on the same golden set, not with a weak prompt:

| Check | Why |
|---|---|
| Task metric on the golden set, per slice | The reason for the project; slices catch a gain on easy cases hiding a loss on hard ones |
| **General-ability regression** | Fine-tuning can make a model worse at things it used to do (**[catastrophic forgetting](../ai-glossary.md#catastrophic-forgetting)**): run a small general and safety suite |
| Format and refusal behaviour | Tuned models sometimes stop following instructions outside the training format |
| Cost and latency per request | Including hosting, not just tokens |
| Robustness | Paraphrased and noisy inputs; inputs from new customers |
| Overfitting | Training loss falls while validation quality stalls or drops: stop earlier, add data, lower the learning rate |

**Ship only if** the tuned model beats the prompted baseline by enough to cover its **total cost of ownership**:
training, hosting, monitoring, and retraining every time the base model or the task changes
([TCO](../ai-glossary.md#tco--roi-total-cost-of-ownership--return-on-investment)).

---

## Provider options at the time of writing

*In this section*: which providers offer which kinds of tuning. Check the current documentation before relying on it.

These change often. **Check current documentation before you plan a project.** Situation in December 2026:

| Provider | What is offered | Notes |
|---|---|---|
| **Anthropic (Claude API)** | No self-serve fine-tuning of current Claude models | Customize with prompting, few-shot examples, [Skills](../ai-glossary.md#skills-agent-skills), RAG and tools |
| **Amazon Bedrock** | Fine-tuning for Amazon Nova models and several Meta Llama models; the only Claude model listed for fine-tuning is the older Claude 3 Haiku | [Supported models for fine-tuning](https://docs.aws.amazon.com/bedrock/latest/userguide/custom-model-supported.html) |
| **OpenAI** | The **self-serve fine-tuning API and dashboard shut down on 15 December 2026**; existing fine-tuned models keep working until their base models are retired | [OpenAI supervised fine-tuning guide](https://developers.openai.com/api/docs/guides/supervised-fine-tuning) (shutdown notice) |
| **Google (Gemini on Google Cloud)** | Supervised fine-tuning, preference tuning and reinforcement-learning fine-tuning for Gemini models; tuning and distillation for open models; embedding-model tuning | [Gemini tuning documentation](https://docs.cloud.google.com/gemini/platform/models/capabilities/tuning) |
| **Open-weight models** (Llama, Qwen, Mistral, Gemma and others) | Full control: SFT, LoRA/QLoRA, DPO with libraries such as [TRL](https://huggingface.co/docs/trl/index) and [Unsloth](https://unsloth.ai/docs); you host the result | Check each model's licence |

**What this means for architecture.** For the largest hosted models, customization now happens mostly
**outside the weights**: prompts, examples, retrieval, tools and skills. Fine-tuning has become mainly an
**open-weight** and **small-model** activity. It is chosen for cost, latency, privacy or a narrow task, which
makes the [decision ladder](#the-decision-ladder) even more important.

---

## Anti-patterns

*In this section*: common fine-tuning mistakes. Use it to review a proposal.

- **Fine-tuning to add knowledge.** Use RAG.
- **No prompted baseline.** "The tuned model scores 85%" means nothing without the best prompt's score next to it.
- **Training on the eval set**, or on synthetic data generated from it.
- **Distilling before checking the cheapest hosted model.**
- **Unreviewed teacher labels.** The student learns the teacher's mistakes at scale.
- **No plan for the next base-model release.** A tuned model needs retraining and re-evaluation when its base
  changes or is retired.
- **Ignoring terms of use and licences** for teacher outputs and student models.

---

## Interview questions

*In this section*: questions interviewers ask on this topic. Try to answer each using the sections above before you look anything up.

1. A team wants to fine-tune a model on the company wiki so it "knows our products". What do you recommend, and why?
2. When does distillation pay off? Give a worked comparison.
3. Explain LoRA to a product manager. Why is it cheaper than full fine-tuning?
4. SFT vs DPO vs reinforcement fine-tuning: what data does each need, and when would you choose each?
5. How do you generate synthetic training data without fooling yourself on the eval?
6. Retrieval misses domain-specific queries. What do you try before fine-tuning the embedding model, and how do
   you measure the result?
7. Your fine-tuned model beats the baseline on the task but users report it "got worse at everything else".
   What happened and how do you catch it earlier?
8. Your main provider no longer offers fine-tuning. How does that change your customization strategy?

<details><summary>Short answers</summary>

1. RAG over the wiki, with citations. Facts change and fine-tuned knowledge cannot be updated cheaply or cited.
   Fine-tune only for style or format if prompting fails.
2. When volume is very large, latency or privacy rules out hosted calls, or no hosted small model meets the bar.
   Compare against the cheapest capable hosted model; in the worked example a prompted small hosted model was
   cheaper than self-hosting a distilled one.
3. The original model is frozen; you train a small add-on that changes its behaviour in a few directions. It
   trains far fewer numbers (often under 1%), so it needs much less GPU memory, and one base can serve many
   add-ons.
4. SFT: ideal outputs. DPO: better/worse pairs. Reinforcement fine-tuning: a grader that can score attempts.
   Choose by what data you can produce.
5. Seed with real data, vary generation, filter and deduplicate, decontaminate against the eval set, spot-check
   with humans, and keep a human-written holdout.
6. Hybrid search, a reranker, query rewriting and better chunking. Then fine-tune with hard negatives and compare
   recall@k and end-to-end accuracy on a held-out set.
7. Catastrophic forgetting or overfitting to the training format. Run a general-ability and safety suite in the
   release gate, and use LoRA, lower learning rates and mixed data.
8. Customize outside the weights (prompts, examples, RAG, tools, skills), and keep fine-tuning for open-weight
   or small models where it is clearly justified. Avoid designs that depend on one provider's tuning feature.
</details>

---

## Navigation

**Previous:** [Online evals, experiments and feedback loops](./12-online-evals-experiments-and-feedback-loops.md)

**Related:** [Model topology: Prompt vs RAG vs Fine-Tuning](./01-model-topology-and-inference-economics.md#prompt-vs-rag-vs-fine-tuning) · [Small classifiers](./01-model-topology-and-inference-economics.md#small-classifiers--what-why-when) · [Evals deep dive](./09-evals-deep-dive-tools-and-levers.md) · [CCA-F decision making](../cca-f-master-guide/16-decision-making.md) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: the papers and documentation behind the methods on this page.

**Papers, guides and documentation**

- [Hu et al.: LoRA, low-rank adaptation of large language models (paper)](https://arxiv.org/abs/2106.09685)
- [Dettmers et al.: QLoRA, efficient fine-tuning of quantized LLMs (paper)](https://arxiv.org/abs/2305.14314)
- [Rafailov et al.: Direct Preference Optimization (paper)](https://arxiv.org/abs/2305.18290)
- [Ouyang et al.: Training language models to follow instructions with human feedback (InstructGPT, paper)](https://arxiv.org/abs/2203.02155)
- [Wang et al.: Self-Instruct, aligning language models with self-generated instructions (paper)](https://arxiv.org/abs/2212.10560)
- [Shumailov et al.: The curse of recursion, training on generated data makes models forget (paper)](https://arxiv.org/abs/2305.17493)
- [Little Giants: synthesizing high-quality embedding data at scale (paper)](https://arxiv.org/abs/2410.18634)
- [Hugging Face TRL documentation](https://huggingface.co/docs/trl/index)
- [Sentence Transformers: training overview](https://www.sbert.net/docs/sentence_transformer/training_overview.html)

### More from Anthropic, OpenAI and independent writers

**Providers**

- [Amazon Bedrock: supported models for fine-tuning](https://docs.aws.amazon.com/bedrock/latest/userguide/custom-model-supported.html): which models can be tuned, by Region
- [Google Cloud: tuning Gemini models](https://docs.cloud.google.com/gemini/platform/models/capabilities/tuning): supervised, preference and reinforcement-learning tuning
- [OpenAI: supervised fine-tuning guide](https://developers.openai.com/api/docs/guides/supervised-fine-tuning): useful concepts, plus the notice that the self-serve fine-tuning API shut down on 15 December 2026

**Independent practitioners**

- [BigData Boutique: Fine-tuning LLMs when RAG isn't enough](https://bigdataboutique.com/blog/fine-tuning-llms-when-rag-isnt-enough): a practitioner's view of the decision
- [Unsloth documentation](https://unsloth.ai/docs): fast, memory-efficient LoRA and QLoRA fine-tuning on a single GPU

**Practice**

- Run the LoRA example on a small open model with 200 of your own examples, and compare it with a few-shot prompt on a held-out set of 50.
- Label 100 examples with the teacher-labelling script (Batch API), read 20 of the labels yourself, and count how many you would keep before training on them.
