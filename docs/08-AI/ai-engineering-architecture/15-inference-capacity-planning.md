# Inference Capacity Planning for Self-Hosted Models

> **Before You Start**: [Self-hosting: how it works](./01-model-topology-and-inference-economics.md#self-hosting--how-it-works) covers GPU memory sizing, the [KV cache](../ai-glossary.md#kv-cache-keyvalue-cache), quantization, continuous batching and the serving stack. Read it first. This page answers the next questions:
> - how **throughput, latency and batch size** trade off against each other
> - how many **users one GPU server can handle** under a latency target, and why the answer is lower than "GPU utilization" suggests
> - how to **run a load test** that predicts production
> - how to **autoscale**, fail over and pick an open-weight model
> - when self-hosting is cheaper **per million tokens** than an API, with the maths

**What you will be able to do after this page**

- Explain prefill and decode, and which one a long prompt or a long answer hurts.
- Reason about the trade-off between throughput, latency and batch size, and set latency targets users will accept.
- Estimate how many users one GPU server can serve, and why GPU utilization is a misleading signal.
- Load-test an inference server, and choose what to autoscale on.
- Compare the cost per million tokens of self-hosting with a hosted API.

**How to read this page**: the first three sections explain how inference performance behaves; the worked examples apply them to a real sizing question. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [The two phases of inference: prefill and decode](#the-two-phases-of-inference-prefill-and-decode)
2. [Throughput vs latency vs batch size](#throughput-vs-latency-vs-batch-size)
3. [Latency targets that match user experience](#latency-targets-that-match-user-experience)
4. [Worked example: users per GPU server](#worked-example-users-per-gpu-server)
5. [Why GPU utilization misleads](#why-gpu-utilization-misleads)
6. [Load testing: offline vs online benchmarks](#load-testing-offline-vs-online-benchmarks)
7. [Autoscaling and failover](#autoscaling-and-failover)
8. [Choosing an open-weight model](#choosing-an-open-weight-model)
9. [Worked example: self-hosted cost per million tokens vs an API](#worked-example-self-hosted-cost-per-million-tokens-vs-an-api)
10. [Anti-patterns](#anti-patterns)
11. [Interview questions](#interview-questions)

---

## The two phases of inference: prefill and decode

*In this section*: the two phases every request goes through, what limits each, and how each shows up in latency. Read it first; the rest of the page builds on it.

Every request goes through two phases with very different costs:

| Phase | What happens | Bound by | Shows up as |
|---|---|---|---|
| **[Prefill](../ai-glossary.md#prefill--decode)** | The model reads the whole prompt at once and fills the KV cache | GPU **compute**: many tokens processed in parallel | Time to first token ([TTFT](../ai-glossary.md#ttft-time-to-first-token)) |
| **Decode** | The model generates one token at a time, reading the weights and the KV cache for every token | GPU **memory bandwidth** | Inter-token latency ([ITL](../ai-glossary.md#itl-inter-token-latency)): the gap between streamed tokens |

**Why it matters for planning:**
- **Long prompts** make prefill expensive. They hurt TTFT for that request, and they can stall the decode
  steps of everyone else sharing the GPU.
- **Long outputs** occupy a slot for a long time and grow the KV cache.
- A workload of "short prompt, long answer" (chat) and one of "long prompt, short answer" (classification over
  documents) stress the same server in completely different ways. **Plan from your real length distributions,
  not averages.**

**Chunked prefill** splits a long prompt's prefill into pieces that are mixed in with other requests' decode
steps. It protects everyone's streaming smoothness at some cost to the long request's TTFT. In vLLM the chunk
size is controlled by a token budget per step (`--max-num-batched-tokens`).

---

## Throughput vs latency vs batch size

*In this section*: why batching more requests raises total throughput but slows each request, and where the curve flattens.

**The basic trade-off.** Continuous batching lets many requests share each GPU step:
- **More requests in the batch → more total tokens per second** (throughput), because the cost of reading the
  weights is shared.
- **But each request gets slower**, because every step does more work.
- Past a point, throughput **flattens** while latency keeps rising. That is the region to stay out of.

```mermaid
flowchart LR
    LOW["Low concurrency: fast per user, GPU underused"] --> SWEET["Sweet spot: high throughput, latency still inside the target"]
    SWEET --> HIGH["Overloaded: throughput flat, latency and queueing explode"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Low concurrency | Few requests at once: each streams fast, but the GPU spends most of each step reading weights for very little work |
| Sweet spot | Enough concurrent requests to share the weight reads, while ITL and TTFT stay within the [SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement) (service level objective) |
| Overloaded | Adding requests no longer adds throughput; each step is slower, queues form, and TTFT jumps |

**The peak is not where you think.** A study of 20 open models on vLLM and Hugging Face pipelines found
throughput "landscapes are irregular, with distinct peaks", and that tuning serving parameters per GPU type
matters ([arXiv 2408.01050](https://arxiv.org/abs/2408.01050)). **Measure; do not extrapolate from a spec
sheet.**

---

## Latency targets that match user experience

*In this section*: example latency targets for chat, voice, agents and batch work. Use it to set a service-level objective.

| Product | What users feel | Sensible SLO (example) |
|---|---|---|
| Chat assistant (streaming) | Time until text starts; smooth reading speed | TTFT p95 < 1 s; ITL p95 < 50 ms (≥ 20 tokens/s, faster than people read) |
| Voice agent | Silence after they stop talking | TTFT p95 < 400 ms ([voice budget](./14-voice-and-multimodal-systems.md#the-latency-budget)) |
| Code completion | Suggestion appears while typing | Full response p95 < 300–500 ms for short outputs |
| Batch extraction | Nobody waits | Throughput and cost per document; latency in hours is fine |

Write the SLO **before** load testing. Capacity is only meaningful relative to a latency target: "this server
handles 100 users" means nothing without "at TTFT p95 under 1 s".

---

## Worked example: users per GPU server

*In this section*: a step-by-step estimate of how many concurrent users one server can serve within the latency target.

**Setup (illustrative).** A mid-sized open model serves an internal chat assistant on one GPU server.
- Typical request: 2,000 prompt tokens, 300 output tokens.
- SLO: TTFT p95 < 1 s and ITL p95 < 50 ms.

**Step 1: a load test at increasing concurrency.** These numbers are illustrative; yours will differ.

| Concurrent requests | Total output tokens/s | ITL p95 | TTFT p95 | Meets SLO? |
|---|---|---|---|---|
| 1 | 60 | 17 ms | 0.08 s | yes |
| 8 | 420 | 19 ms | 0.15 s | yes |
| 32 | 1,300 | 25 ms | 0.35 s | yes |
| 64 | 2,000 | 32 ms | 0.60 s | yes |
| 96 | 2,300 | 42 ms | 0.90 s | yes, just |
| 128 | 2,600 | 49 ms | 1.10 s | **no** (TTFT) |
| 256 | 2,800 | 91 ms | 2.90 s | **no** |

Going from 128 to 256 concurrent requests adds only ~8% throughput but nearly triples TTFT: the server is past
its sweet spot. **Capacity under the SLO ≈ 96 concurrent requests.**

**Step 2: convert concurrent requests into users with [Little's law](../ai-glossary.md#littles-law).**
On average, requests in the system = arrival rate × time each request spends in the system:

```text
Time per request ≈ TTFT + output tokens ÷ per-user speed ≈ 0.5 s + 300 ÷ 25 tokens/s ≈ 12.5 s
An active user sends a request about every 120 s (they read and think in between)
Each active user therefore keeps 12.5 ÷ 120 ≈ 0.10 requests in flight on average
Active users per server ≈ 96 ÷ 0.104 ≈ 920
With ~30% headroom for bursts           ≈ 650 active users per server
```

**Step 3: size the fleet.** If 6,000 people are active at the busiest hour, you need 6,000 ÷ 650 ≈ 10 servers,
plus at least one spare for failure and one for deployments. That is 12 servers at peak, fewer at night if you
autoscale.

```python
def users_per_server(max_concurrency_under_slo: int, ttft_s: float, output_tokens: int,
                     tokens_per_s_per_user: float, think_time_s: float, headroom: float = 0.3) -> int:
    time_in_system = ttft_s + output_tokens / tokens_per_s_per_user      # seconds per request
    in_flight_per_user = time_in_system / think_time_s                   # Little's law, per user
    return int(max_concurrency_under_slo / in_flight_per_user * (1 - headroom))

print(users_per_server(96, 0.5, 300, 25, 120))   # 645
```

**Real-world check.** VMware's capacity study of a coding-assistant workload found ~300 concurrent users on
4 × H100 GPUs and ~85 on 2 × H200 under their latency targets. Doubling the hardware gave ~3.5× the users, not
2×: scaling is **non-linear** under tail-latency limits. [Read the write-up](https://blogs.vmware.com/cloud-foundation/2026/04/30/how-many-users-can-your-llm-server-really-handle/).

---

## Why GPU utilization misleads

*In this section*: why a busy-looking GPU does not mean spare capacity, or the reverse.

- **High utilization is not the goal; meeting the SLO is.** The VMware study measured only ~37% of the GPU's
  streaming multiprocessors active at the capacity ceiling. Filling the "idle" gaps made per-token latency worse
  and broke the SLO.
- **Memory may not be the limit.** In the same study, KV-cache usage stayed around 10% even with very long
  prompts, because prefix caching deduplicated shared context. The limits were attention compute and memory
  bandwidth.
- **Tail latency compounds across GPUs.** With [tensor parallelism](../ai-glossary.md#tensor-parallelism) (one
  model split across several GPUs), every step waits for the slowest GPU. One thermally throttled GPU slows the
  whole server.
- **Quantization does not always mean faster maths.** Weights stored in 4-bit may be unpacked to 16-bit before
  multiplication on some hardware. Memory shrinks, but compute behaves like 16-bit.

**What to track instead:** TTFT and ITL percentiles, queue time, requests waiting, KV-cache usage, and tokens per
second, all per server.

---

## Load testing: offline vs online benchmarks

*In this section*: the two kinds of benchmark, what each answers, and how to run them with realistic request lengths.

| Benchmark | How | Answers | Use for |
|---|---|---|---|
| **Offline (throughput)** | Send all prompts at once, or at maximum concurrency; measure total tokens per second | "How fast can this server chew through a backlog?" | Batch jobs, cost per token at full load |
| **Online (serving)** | Send requests at a controlled **arrival rate** or concurrency, with realistic lengths and think time; measure TTFT, ITL and their percentiles | "How many users can it serve within the SLO?" | Interactive products, capacity planning |

**How to run an online load test:**
1. **Model the workload from production logs**: distributions of prompt and output length, the share of very long
   prompts, multi-turn conversations (which grow prompts and benefit from prefix caching), and think time.
   Averages hide the requests that break the server.
2. **Fix the server configuration** (model, precision, GPU count, batching and cache settings) and record it.
3. **Sweep concurrency or arrival rate** upwards until the SLO breaks, holding each level long enough to reach
   steady state.
4. **Record percentiles**, not averages, plus server metrics (requests waiting, KV-cache usage).
5. **Tune and repeat.** Batch-token budgets, maximum concurrent sequences, chunked prefill and parallelism
   settings often change capacity by large factors.

vLLM ships a serving benchmark ([`vllm bench serve`](https://docs.vllm.ai/en/latest/cli/bench/serve/)):

```bash
# Online-style test at fixed concurrency with synthetic lengths matching the workload
vllm bench serve \
  --model your-org/your-model \
  --dataset-name random --random-input-len 2000 --random-output-len 300 \
  --max-concurrency 96 --num-prompts 2000
```

Better still, replay **real traffic shapes** with a load tool such as Locust, as the VMware study did.

---

## Autoscaling and failover

*In this section*: which signals to scale on, and how to fail over when a server or region is lost.

**What to scale on.** GPU utilization is a poor signal (see above). Scale on:
- **requests waiting** in the server's queue;
- **KV-cache usage**;
- or **TTFT p95** itself.

Inference servers expose these as metrics; vLLM publishes Prometheus metrics, though names vary by version.
Event-driven autoscalers such as [KEDA](https://keda.sh/), or model-serving platforms such as
[KServe](https://kserve.github.io/website/), can scale on them.

**Scale-up is slow.** A new GPU node can take minutes to start, then minutes more to load tens of gigabytes of
weights. So:
- keep a **warm buffer** of spare capacity sized for the fastest expected ramp;
- **pre-pull images and cache weights** on local disk, or use fast shared storage;
- **scale down slowly** to avoid flapping;
- consider **scheduled scaling** for predictable daily peaks.

**Scale to zero** saves money for rarely used models, but the first user waits for a cold start. Use it only for
internal or batch use.

**Failover:**
- Run at least **N+1** servers per region.
- Health-check on **latency**, not just "process is up".
- Keep a **hosted API fallback** through the [AI gateway](../ai-glossary.md#ai-gateway-llm-gateway) for overload or
  regional failure, if data rules allow it.
- Multi-region serving needs the same model version everywhere, and the cache warmed in each region.

---

## Choosing an open-weight model

*In this section*: the criteria for picking an open model to self-host, beyond the leaderboard score.

| Criterion | Question | Why it matters |
|---|---|---|
| **Quality on your eval** | Does it pass your golden set, at the precision you will serve? | Public leaderboards are a starting point only; quantization changes quality |
| **Licence** | Commercial use allowed? User or revenue limits? Restrictions on use? | Some licences restrict use cases or large deployments |
| **Size and architecture** | Parameter count; dense or **[MoE](../ai-glossary.md#moe-mixture-of-experts)** (mixture of experts) | MoE models compute with only some parameters per token (cheaper compute) but still need memory for all of them |
| **Context length** | Supported and **tested** context lengths | Long context costs KV cache and prefill time |
| **Tool use and structured output** | Reliable function calling? JSON mode in your serving stack? | Agents need both |
| **Serving support** | Supported by your inference server, with the optimisations you need (quantized kernels, speculative decoding) | Unsupported models lose most of the efficiency gains |
| **Ecosystem and updates** | Is it maintained? Is a successor coming? | You will migrate; plan for it |

Shortlist 2–3 models, run your eval at the serving precision, then load-test only the finalists.

---

## Worked example: self-hosted cost per million tokens vs an API

*In this section*: the cost per million tokens of the server above, compared with an API price. Use it before you argue for self-hosting.

**Continuing the example above:** one GPU server at an illustrative **$2.50 per hour**. GPU prices vary widely
by type, provider and commitment.

```text
Output throughput at the SLO ceiling: 96 concurrent × ~24 tokens/s ≈ 2,300 tokens/s
At full SLO-limited load for an hour:  2,300 × 3,600       ≈ 8.3M output tokens / hour
Real traffic averages ~35% of peak over the day             ≈ 2.9M output tokens / hour
Cost per million output tokens:         $2.50 ÷ 2.9        ≈ $0.86
(The 2,000 prompt tokens per request are processed in the same GPU time, so they are "included".)
```

**Compare** with a small hosted model at illustrative prices of **$0.10 per million input** and **$0.50 per
million output** tokens. For this request shape (2,000 in, 300 out), the hosted cost per request is
2,000 × $0.10 / 1M + 300 × $0.50 / 1M ≈ **$0.00035**.

The self-hosted cost per request is $2.50 per hour ÷ (2.9M ÷ 300 ≈ 9,700 requests per hour) ≈ **$0.00026**.
That is before engineers, on-call, spare servers, idle nights, upgrades and evaluation.

**Reading it:**
- At ~35% average utilization the self-hosted server is only slightly cheaper per request, and once spare
  capacity and people are counted it is **more expensive** than the hosted small model.
- Self-hosting wins clearly when:
  - utilization is **high and steady** (batch work at night, global traffic);
  - the model is **much smaller** than the hosted alternatives you would otherwise use;
  - **data or latency rules** require it;
  - you need **customization** that hosted models do not offer
    ([fine-tuning page](./13-fine-tuning-distillation-and-synthetic-data.md#provider-options-at-the-time-of-writing)).
- **The utilization number decides the result.** Show the comparison at 20%, 35% and 70% average utilization in
  any proposal.

---

## Anti-patterns

*In this section*: common capacity-planning mistakes. Use it to review a sizing plan.

- **Capacity numbers without a latency target.**
- **Benchmarking with average lengths** when the long tail breaks the server.
- **Offline throughput benchmarks used to plan interactive capacity.**
- **Scaling on GPU utilization.**
- **Linear extrapolation** from one GPU type or count to another.
- **Forgetting cold starts**: minutes to load weights while users wait.
- **Self-hosting to "save money"** without counting utilization, spares and people.
- **Picking a model from a leaderboard** without running your own eval at serving precision.

---

## Interview questions

*In this section*: questions interviewers ask on this topic. Try to answer each using the sections above before you look anything up.

1. Explain prefill and decode. Which one does a long prompt hurt, and which one does a long answer hurt?
2. Why does throughput flatten as batch size grows while latency keeps rising?
3. A load test shows the server meets the SLO up to 96 concurrent requests. How many users is that?
4. Why is GPU utilization a poor autoscaling signal? What would you use instead?
5. Doubling the GPUs gave 3.5× the users in one study. How can scaling be non-linear?
6. How do you design a load test that predicts production behaviour?
7. When is self-hosting cheaper than a hosted API? Show the calculation.
8. What do you check before choosing an open-weight model for production?

<details><summary>Short answers</summary>

1. Prefill reads the prompt in parallel and is compute-bound, so a long prompt hurts TTFT and can stall others'
   decoding. Decode generates token by token and is bandwidth-bound, so a long answer holds a slot and KV cache
   for longer.
2. Batching shares the cost of reading weights, so throughput rises until compute or bandwidth saturates; after
   that each step just takes longer for everyone, and queues form.
3. Use Little's law. With ~12.5 s per request and one request every ~120 s per user, each user keeps ~0.1
   requests in flight, so ~920 active users, ~650 with headroom.
4. Utilization can be low while the SLO is already breached, or high while latency is fine. Scale on requests
   waiting, KV-cache usage or TTFT percentiles.
5. Memory bandwidth, how tensor parallelism splits the work, chunked-prefill limits on smaller clusters, and tail
   latency all compound; the slowest component sets the pace.
6. Model real length distributions, multi-turn growth and think time from logs; sweep concurrency to the SLO
   breaking point; record percentiles and server metrics; tune and repeat.
7. When average utilization is high and steady, the model is small, or data and latency rules require it. Cost
   per request = GPU cost per hour ÷ requests per hour at the real utilization, compared with token prices,
   plus people and spares.
8. Your eval at serving precision, licence, size and architecture, context length, tool use, serving-stack
   support and the model's maintenance outlook.
</details>

---

## Navigation

**Previous:** [Voice and multimodal systems](./14-voice-and-multimodal-systems.md)

**Related:** [Self-hosting: how it works](./01-model-topology-and-inference-economics.md#self-hosting--how-it-works) · [Hosted API vs self-hosted](./01-model-topology-and-inference-economics.md#hosted-api-vs-self-hosted-open-weight-models) · [Caching: self-hosted KV and prefix caching](./10-caching-for-llm-systems.md#level-2--self-hosted-kv-and-prefix-caching) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: benchmarks, papers and documentation on inference performance.

- [VMware: How many users can your LLM server really handle?](https://blogs.vmware.com/cloud-foundation/2026/04/30/how-many-users-can-your-llm-server-really-handle/): workload modelling, parameter search, profiling, non-linear scaling
- [Impact of hyperparameters on LLM inference performance (vLLM vs Hugging Face, arXiv 2408.01050)](https://arxiv.org/abs/2408.01050)
- [vLLM documentation](https://docs.vllm.ai/en/latest/)
- [vLLM: `bench serve` benchmark CLI](https://docs.vllm.ai/en/latest/cli/bench/serve/)
- [Kwon et al.: PagedAttention / vLLM (paper)](https://arxiv.org/abs/2309.06180)
- [KEDA: event-driven autoscaling for Kubernetes](https://keda.sh/)
- [KServe: model serving on Kubernetes](https://kserve.github.io/website/)
- [Hugging Face Open LLM Leaderboard](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard): a starting point for shortlisting, not a substitute for your eval
