# Production ML and Inference — Stripe, NVIDIA

> **Before You Start**: read the [study method](./index.md#how-to-study-a-team). Related pages: [classic ML basics for AI engineers](../ai-engineering-architecture/18-classic-ml-basics-for-ai-engineers.md) and [inference capacity planning](../ai-engineering-architecture/15-inference-capacity-planning.md).

**What you will be able to do after this page**

- Explain how Stripe Radar scores payments for fraud, how its architecture evolved, and its three lessons.
- Choose a decision threshold by **cost**, not accuracy, and show the trade-off with numbers.
- Explain NVIDIA's main inference optimisations: prefill vs decode, batching, KV cache management, parallelism, model compression and disaggregated serving.
- Show with a simulation why in-flight batching nearly doubles GPU throughput.

**How to read this page**: two cards, each with a runnable example, then a build exercise. Stripe shows that **classic ML** is still the right tool for many AI problems; NVIDIA shows what it takes to **serve** large models efficiently.

---

## Table of Contents

1. [Stripe: AI-powered fraud detection](#stripe-ai-powered-fraud-detection)
2. [Worked example: choosing a fraud threshold by cost](#worked-example-choosing-a-fraud-threshold-by-cost)
3. [NVIDIA: inference optimisation](#nvidia-inference-optimisation)
4. [Worked example: static vs in-flight batching](#worked-example-static-vs-in-flight-batching)
5. [Build exercise](#build-exercise)
6. [Further reading](#further-reading)

---

## Stripe: AI-powered fraud detection

*In this section*: what Radar does, how its models evolved, and the three lessons from Stripe's write-up.

**What it does**: for every payment, Radar assesses **more than 1,000 characteristics** and decides in **under 100 milliseconds** whether to allow it, block it, or divert it to additional security checks. Its biggest advantage is data from the whole **Stripe network**: a card seen misbehaving at one business informs decisions at others.

**How the model evolved** (from *How we built it: Stripe Radar*):

| Stage | Model | Why they moved on |
|---|---|---|
| Early | Simple models such as logistic regression | Network and data grew; more capacity paid off |
| Then | **Wide and deep**: XGBoost (memorisation) plus a deep neural network (generalisation) | XGBoost blocked newer techniques (transfer learning, embeddings) and slowed training |
| Now | **DNN-only, multi-branch** architecture inspired by ResNeXt | Simply removing XGBoost would have cost **1.5% recall**, "an unacceptably large regression"; the new design recovered it, and cut training time by **over 85%** (to under two hours) |

**Their three lessons**:

1. **Don't get too comfortable with your ML architecture.** Each architectural jump brought a jump in performance, and faster training meant several experiments a day instead of one overnight.
2. **Never stop searching for new features.** Feature engineering is one of the biggest levers; they research new fraud patterns (including weekly reviews of new trends) and prototype features quickly. Not every idea works: a feature flagging "business under a distributed fraud attack" added little, because the model had already learned the signal. They also found that **10× more training data** still brought significant gains, and were testing 100×.
3. **Explanation matters as much as detection.** "Risk insights" shows businesses which features led to a decline, with maps of purchase and shipping addresses and related transactions, so they can trust and act on the decision.

**What to copy**: for high-volume, low-latency, structured-data decisions, a well-engineered classic or deep model beats an LLM on cost and speed; track **recall** and false positives, not accuracy; invest in explanations; make training fast so you can iterate.

**Be careful**: fraud is adversarial: fraudsters adapt, so models drift and must be retrained and monitored continuously. LLMs can still help around the model (summarising cases for reviewers, explaining decisions, generating feature ideas), not inside the 100 ms decision.

---

## Worked example: choosing a fraud threshold by cost

*In this section*: why the best threshold minimises total cost, not errors.

The model gives each payment a risk score. Blocking above a threshold catches fraud but also blocks good customers, which costs money too.

```python
"""Choosing a fraud-block threshold by cost, not accuracy.
Synthetic model scores for 100,000 payments, 0.5% of them fraud.
Run: python fraud_threshold.py"""
import random

rng = random.Random(42)
payments = []
for _ in range(100_000):
    fraud = rng.random() < 0.005
    score = min(1.0, max(0.0, rng.gauss(0.75 if fraud else 0.15, 0.15)))   # model's risk score
    payments.append((score, fraud, rng.choice([20, 50, 120, 400])))      # amount in $

FP_COST = 8.0     # a good customer blocked: lost margin + support + churn risk, per payment
for threshold in (0.3, 0.4, 0.5, 0.6, 0.7):
    blocked = [(f, amt) for s, f, amt in payments if s >= threshold]
    caught = sum(amt for f, amt in blocked if f)
    missed = sum(amt for s, f, amt in payments if f and s < threshold)
    false_pos = sum(1 for f, _ in blocked if not f)
    recall = sum(1 for f, _ in blocked if f) / sum(1 for _, f, _ in payments if f)
    precision = sum(1 for f, _ in blocked if f) / max(1, len(blocked))
    total_cost = missed + false_pos * FP_COST
    print(f"threshold {threshold:.1f}: recall {recall:.0%}  precision {precision:.0%}  "
          f"good customers blocked {false_pos:>5,}  fraud missed ${missed:>6,}  "
          f"total cost ${total_cost:>8,.0f}")
```

Output:

```text
threshold 0.3: recall 100%  precision 3%  good customers blocked 15,755  fraud missed $     0  total cost $ 126,040
threshold 0.4: recall 99%  precision 10%  good customers blocked 4,683  fraud missed $   940  total cost $  38,404
threshold 0.5: recall 96%  precision 34%  good customers blocked   980  fraud missed $ 4,870  total cost $  12,710
threshold 0.6: recall 81%  precision 76%  good customers blocked   135  fraud missed $17,030  total cost $  18,110
threshold 0.7: recall 61%  precision 96%  good customers blocked    13  fraud missed $33,820  total cost $  33,924
```

**How to read it**:

- At **0.3**, recall is 100% but almost 16,000 good customers are blocked: the most expensive option.
- At **0.7**, precision is 96% but $33,820 of fraud gets through.
- The cheapest is **0.5**: 96% recall, 980 good customers blocked, total cost $12,710. Neither "catch everything" nor "never annoy anyone" is optimal; the right threshold depends on what each mistake **costs**. Change `FP_COST` and the best threshold moves. The same reasoning applies whenever a business tunes its own risk rules, and it is the [precision and recall trade-off](../ai-engineering-architecture/18-classic-ml-basics-for-ai-engineers.md).

---

## NVIDIA: inference optimisation

*In this section*: the main techniques from NVIDIA's *Mastering LLM techniques: inference optimization* and its serving software.

**The core fact**: LLM inference has two phases. **Prefill** processes the input tokens in parallel (compute-heavy). **Decode** generates output tokens one at a time ([autoregressively](../cca-f-master-guide/01-llm-and-claude-foundations.md#118-how-text-is-generated-autoregressive-models-and-the-alternatives)) and is **memory-bandwidth-bound**: each step reads the whole model and the cached keys and values. Most optimisations target decode.

| Technique | What it does | Trade-off |
|---|---|---|
| **In-flight (continuous) batching** | Requests join and leave a running batch at every step instead of waiting for the whole batch to finish | Needs a serving engine that supports it; large gains, see below |
| **KV cache management** (e.g. paged attention) | Stores each request's attention keys and values in fixed-size blocks, like virtual memory, so less GPU memory is wasted and more requests fit | Engine complexity |
| **Efficient attention** (e.g. FlashAttention) | Computes attention with far fewer memory reads and writes | Kernel-level; comes with the engine |
| **Model parallelism** (tensor, pipeline) | Splits a model too big for one GPU across several: tensor parallelism splits each layer, pipeline parallelism splits groups of layers | Communication between GPUs; idle time in pipelines |
| **Quantisation, sparsity, distillation** | Smaller numbers (e.g. FP8, INT4), pruned weights, or a smaller student model | Some quality loss; must be evaluated |
| **Speculative decoding** | A small draft model proposes tokens; the large model verifies several at once | Same output distribution; gains depend on how often drafts are accepted |
| **Disaggregated serving** (NVIDIA Dynamo) | Runs prefill and decode on **separate** GPU pools, routes requests to GPUs that already hold their KV cache, and moves KV cache between GPUs quickly | Worth it at large, multi-node scale |

**NVIDIA's software**: **TensorRT-LLM** (an optimised inference library for NVIDIA GPUs) and **Dynamo** (an open-source framework for distributed serving: a planner that adjusts GPU resources to meet SLOs (service level objectives), a KV-cache-aware router, and fast KV-cache transfer).

**What to copy**: know whether your workload is prefill-heavy (long prompts, RAG) or decode-heavy (long answers, agents), because they need different fixes; use a serving engine with continuous batching and paged KV cache; quantise only after measuring quality on your eval set.

**Be careful**: if you use a hosted API, the provider does all this for you; your levers are prompt length, caching, output length, model choice and batch APIs ([CCA-F ch. 14](../cca-f-master-guide/14-performance-and-cost.md)).

---

## Worked example: static vs in-flight batching

*In this section*: a simulation of why GPUs sit idle with static batches.

```python
"""Static vs in-flight (continuous) batching: why GPUs sit idle with static batches.
Each request needs a different number of output tokens; one decode step serves
every request in the batch. Run: python batching.py"""
import random

rng = random.Random(1)
requests = [rng.choice([20, 40, 60, 300]) for _ in range(64)]   # output tokens needed
BATCH = 8

# Static batching: a batch runs until its LONGEST request finishes.
static_steps = sum(max(requests[i:i + BATCH]) for i in range(0, len(requests), BATCH))

# In-flight batching: when a request finishes, the next one takes its slot.
slots, queue, steps = [], list(requests), 0
while queue or slots:
    while queue and len(slots) < BATCH:
        slots.append(queue.pop(0))
    slots = [r - 1 for r in slots if r > 1]                    # one decode step
    steps += 1

useful = sum(requests)
for name, s in [("static", static_steps), ("in-flight", steps)]:
    print(f"{name:<10} decode steps {s:>5}   slot utilisation {useful / (s * BATCH):.0%}")
print(f"speed-up: {static_steps / steps:.2f}x for the same requests")
```

Output:

```text
static     decode steps  2160   slot utilisation 47%
in-flight  decode steps  1160   slot utilisation 88%
speed-up: 1.86x for the same requests
```

**How to read it**: with **static** batching, a batch of 8 runs until its **longest** request (300 tokens) finishes, so slots holding short requests sit empty: only 47% of slot-steps do useful work. With **in-flight** batching, a finished request's slot is refilled at the next step, utilisation rises to 88%, and the same 64 requests finish in 1,160 steps instead of 2,160, a **1.86× speed-up** on the same GPU. This is why every modern serving engine (vLLM, SGLang, TensorRT-LLM) does it.

---

## Build exercise

*In this section*: two small experiments.

1. **Fraud-style threshold**: take any classifier you have (or the toy above), assign a real cost to each kind of mistake, and pick the threshold that minimises total cost. Report precision and recall at that point.
2. **Inference**: serve a small open model with an engine that supports continuous batching (for example vLLM). Send 1, 8 and 32 concurrent requests with mixed output lengths, and record tokens per second and p95 latency. Find the concurrency where p95 latency becomes unacceptable.

---

## Further reading

*In this section*: the primary sources for this page.

- [Stripe — How we built it: Stripe Radar](https://stripe.com/blog/how-we-built-it-stripe-radar)
- [NVIDIA — Mastering LLM techniques: inference optimization](https://developer.nvidia.com/blog/mastering-llm-techniques-inference-optimization/), [TensorRT-LLM documentation](https://nvidia.github.io/TensorRT-LLM/) and [NVIDIA Dynamo](https://developer.nvidia.com/dynamo)
- On this site: [inference capacity planning](../ai-engineering-architecture/15-inference-capacity-planning.md), [classic ML basics](../ai-engineering-architecture/18-classic-ml-basics-for-ai-engineers.md), [fine-tuning and distillation](../ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md)
