# Inference Capacity Planning — Self-Hosted Models and Hosted APIs

> **Before You Start**: [Self-hosting: how it works](./01-model-topology-and-inference-economics.md#self-hosting--how-it-works) covers GPU memory sizing, the [KV cache](../ai-glossary.md#kv-cache-keyvalue-cache), quantization, continuous batching and the serving stack. Read it first. This page answers the next questions:
> - how **throughput, latency and batch size** trade off against each other
> - how many **users one GPU server can handle** under a latency target, and why the answer is lower than "GPU utilization" suggests
> - how to **run a load test** that predicts production
> - how to **autoscale**, fail over and pick an open-weight model
> - when self-hosting is cheaper **per million tokens** than an API, with the maths
> - how **GPU memory** caps the number of requests in flight, and how context length changes it
> - how capacity works on a **hosted API**: rate limits, usage tiers, 429 errors and reserved throughput, with Claude and OpenAI compared

**What you will be able to do after this page**

- Explain prefill and decode, and which one a long prompt or a long answer hurts.
- Reason about the trade-off between throughput, latency and batch size, and set latency targets users will accept.
- Estimate how many users one GPU server can serve, and why GPU utilization is a misleading signal.
- Load-test an inference server, and choose what to autoscale on.
- Compare the cost per million tokens of self-hosting with a hosted API.
- Translate ordinary server limits (CPU, RAM, requests per second) into AI backend limits, and size GPU memory for a target concurrency.
- Check whether peak traffic fits a hosted API's rate-limit tier, handle 429 errors correctly, and compare Claude's and OpenAI's limits.

**How to read this page**: start with *Server limits vs AI backend limits*, which maps the whole page onto limits you already know. The self-hosted sections come next (how inference behaves, GPU memory, the worked examples). If you only use hosted APIs, jump from there to *Hosted API capacity*, the Claude vs OpenAI comparison and the decision diagram. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [Server limits vs AI backend limits](#server-limits-vs-ai-backend-limits)
2. [The two phases of inference: prefill and decode](#the-two-phases-of-inference-prefill-and-decode)
3. [Throughput vs latency vs batch size](#throughput-vs-latency-vs-batch-size)
4. [GPU memory sizing: the ceiling on concurrency](#gpu-memory-sizing-the-ceiling-on-concurrency)
5. [Latency targets that match user experience](#latency-targets-that-match-user-experience)
6. [Worked example: users per GPU server](#worked-example-users-per-gpu-server)
7. [Why GPU utilization misleads](#why-gpu-utilization-misleads)
8. [Load testing: offline vs online benchmarks](#load-testing-offline-vs-online-benchmarks)
9. [Autoscaling and failover](#autoscaling-and-failover)
10. [Choosing an open-weight model](#choosing-an-open-weight-model)
11. [Worked example: self-hosted cost per million tokens vs an API](#worked-example-self-hosted-cost-per-million-tokens-vs-an-api)
12. [Hosted API capacity: rate limits and reserved throughput](#hosted-api-capacity-rate-limits-and-reserved-throughput)
13. [Claude vs OpenAI rate limits compared](#claude-vs-openai-rate-limits-compared)
14. [Choosing how to buy capacity](#choosing-how-to-buy-capacity)
15. [Anti-patterns](#anti-patterns)
16. [Interview questions](#interview-questions)

---

## Server limits vs AI backend limits

*In this section*: how the limits you know from ordinary servers (CPU, RAM, requests per second, database size) translate to an AI backend, for both ways of running one. Read it first if you come from backend engineering; the rest of the page goes deeper into each row.

**What changes.** An ordinary web server is limited by CPU, memory and how many requests per second it can handle. An AI backend has the same kind of limits, with one big difference: **the unit of work is the token, not the request.** One request can be 50 tokens and the next 50,000, so "requests per second" alone tells you almost nothing about load.

**Two ways to run an AI backend**, with different limits:

- **Self-hosted**: you run an open-weight model on your own GPUs (Graphics Processing Units). You own the hardware, so the limits are physical: GPU memory, GPU compute and memory bandwidth.
- **Hosted API**: you call a provider such as Anthropic or OpenAI. The provider owns the hardware and gives you **[rate limits](../ai-glossary.md#rate-limits-rpm-itpm-otpm-tpm)**: quotas on requests and tokens per minute, plus a monthly spend cap.

```mermaid
flowchart LR
    APP["Your application"] --> GW["AI gateway<br/>quotas · routing · retries"]
    GW --> SH["Self-hosted model<br/>limits: GPU memory,<br/>compute, bandwidth"]
    GW --> API["Hosted API<br/>limits: RPM, input and output<br/>tokens per minute, spend cap"]
    SH --> SLO{"Latency target met?<br/>TTFT · ITL"}
    API --> SLO
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| AI gateway | The shared layer that applies your own quotas, picks a backend and retries failed calls ([AI gateway](../ai-glossary.md#ai-gateway-llm-gateway)) |
| Self-hosted model | An open-weight model on your GPUs; its capacity is set by hardware (see [GPU memory sizing](#gpu-memory-sizing-the-ceiling-on-concurrency)) |
| Hosted API | A provider's model behind an API; its capacity is set by your rate-limit tier (see [Hosted API capacity](#hosted-api-capacity-rate-limits-and-reserved-throughput)) |
| RPM, input and output tokens per minute | Requests per minute, ITPM and OTPM: the provider's quotas |
| Latency target met? | Either way, capacity only counts while time to first token ([TTFT](../ai-glossary.md#ttft-time-to-first-token)) and inter-token latency ([ITL](../ai-glossary.md#itl-inter-token-latency)) stay inside the target |

**The translation table**

| Ordinary server | Self-hosted AI backend | Hosted API |
|---|---|---|
| **CPU** | GPU **compute** (reading the prompt, the *prefill*) and GPU **memory bandwidth** (writing the answer, the *decode*) | Hidden from you; shows up as the provider's latency and as **529 / 503 overloaded** errors at busy times |
| **RAM** | **GPU memory (VRAM, video RAM)**: model weights plus the [KV cache](../ai-glossary.md#kv-cache-keyvalue-cache) for every request in flight. Usually **the** limit on concurrency | Hidden; you see it only as the model's **context window** |
| **Requests per second** | **Tokens per second** at the latency target, and **concurrent requests** (the batch size) | **RPM** plus **input and output tokens per minute** (ITPM and OTPM on Claude, one TPM number on OpenAI) |
| **Max request or payload size** | `max_model_len`: the longest context the server accepts | The model's **context window** and maximum output tokens |
| **Database size, connection pool** | Number of KV-cache blocks; `max_num_seqs` (most requests in one batch) | **Batch queue limit**: requests or tokens waiting in the Batch API |
| **Monthly budget** | GPU hours, whether used or not | **Spend cap** for your usage tier |
| **What happens when full** | Requests queue; TTFT jumps; long requests may be paused and restarted (pre-empted) | **HTTP 429** (rate limited) with a `retry-after` header, or 529 / 503 when the provider is overloaded |
| **How you add capacity** | More or bigger GPUs, quantization, shorter contexts | Move up a tier, cache prompts, use the Batch API, or buy **reserved throughput** |
| **Disk, network, start-up** | Loading tens of gigabytes of weights: a cold start takes minutes | Not your problem |

The two **most common surprises** for backend engineers:

1. **Output tokens are the scarce resource.** Generating a token costs far more than reading one, so providers set output limits several times lower than input limits, and self-hosted servers spend most of their time in decode.
2. **Context length eats capacity.** One 32,000-token request can use as much GPU memory as fourteen 2,300-token requests (worked out [below](#gpu-memory-sizing-the-ceiling-on-concurrency)). On a hosted API, it uses as much of your input-token quota as sixteen 2,000-token requests.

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

## GPU memory sizing: the ceiling on concurrency

*In this section*: how to work out, before any load test, how many requests can run at once on a GPU server, and which settings change the answer. Read it when you choose GPUs for a model, or when a load test hits a ceiling that latency does not explain. The basics (what weights and the KV cache are) are on the [self-hosting page](./01-model-topology-and-inference-economics.md#self-hosting--how-it-works).

**What.** GPU memory has to hold three things:

1. **The weights**: parameters × bytes per parameter. A 70-billion-parameter model at FP8 (8-bit floating point, 1 byte) needs about 70 GB.
2. **Runtime overhead**: activations, temporary buffers and compiled kernels. Typically a few gigabytes.
3. **The [KV cache](../ai-glossary.md#kv-cache-keyvalue-cache)**: the attention keys and values for every token of every request in flight. Whatever is left after 1 and 2.

**Why it matters.** The KV cache is the AI equivalent of the RAM each connection uses. When it is full, the inference server cannot admit another request, however idle the GPU's compute is. So memory sets a **second ceiling on concurrency**, next to the latency ceiling you find with a load test. **The lower of the two is your capacity.**

**How: the KV-cache formula.** For each token, the model stores one key and one value vector per layer, per KV head:

```text
KV bytes per token = 2 (key and value) × layers × KV heads × head dimension × bytes per value
```

Read layers, KV heads and head dimension from the model's `config.json` (`num_hidden_layers`, `num_key_value_heads`, `head_dim` or `hidden_size ÷ num_attention_heads`). Models with **grouped-query attention** share each KV head across several query heads, which is why `num_key_value_heads` (often 8) is much smaller than the number of attention heads.

**Worked example.** Two common model shapes on 80 GB GPUs. The 8B shape has 32 layers, 8 KV heads and a head dimension of 128; the 70B shape has 80 layers, 8 KV heads and 128. The server may use 90% of GPU memory (vLLM's default `gpu_memory_utilization`).

```python
# gpu_memory.py: how many concurrent requests fit in GPU memory?
GB = 1e9

def kv_bytes_per_token(layers, kv_heads, head_dim, bytes_per_value=2):
    # keys AND values (x2), for every layer, every KV head, every dimension
    return 2 * layers * kv_heads * head_dim * bytes_per_value

def max_concurrency(name, params_b, weight_bytes, gpus, gpu_gb, layers, kv_heads, head_dim,
                    kv_bytes=2, gpu_mem_util=0.90, overhead_gb=4, tokens_per_request=(2_300, 8_000, 32_000)):
    usable = gpus * gpu_gb * gpu_mem_util                 # what the server is allowed to use
    weights = params_b * weight_bytes                     # GB
    kv_budget = usable - weights - overhead_gb            # left for the KV cache
    per_tok = kv_bytes_per_token(layers, kv_heads, head_dim, kv_bytes)
    cache_tokens = kv_budget * GB / per_tok
    print(f"{name}")
    print(f"  usable {usable:.0f} GB - weights {weights:.0f} GB - overhead {overhead_gb} GB = KV budget {kv_budget:.0f} GB")
    print(f"  KV cache per token {per_tok/1024:.0f} KiB -> {cache_tokens:,.0f} tokens fit")
    for t in tokens_per_request:
        print(f"  requests of {t:>6,} tokens -> max {int(cache_tokens // t):>4} at once")

max_concurrency("8B-class model, FP16 weights, 1 x 80 GB GPU", 8, 2, 1, 80, layers=32, kv_heads=8, head_dim=128)
max_concurrency("70B-class model, FP8 weights, 2 x 80 GB GPUs", 70, 1, 2, 80, layers=80, kv_heads=8, head_dim=128, overhead_gb=6)
max_concurrency("70B-class model, FP8 weights, FP8 KV cache, 2 x 80 GB GPUs", 70, 1, 2, 80, layers=80, kv_heads=8, head_dim=128, kv_bytes=1, overhead_gb=6)

# Loading the weights at start-up: why cold starts take minutes
for src, gbps in [("local NVMe disk", 2.0), ("network storage", 0.5)]:
    print(f"load 70 GB of weights from {src} at {gbps} GB/s: {70/gbps:.0f} s")
```

Output:

```text
8B-class model, FP16 weights, 1 x 80 GB GPU
  usable 72 GB - weights 16 GB - overhead 4 GB = KV budget 52 GB
  KV cache per token 128 KiB -> 396,729 tokens fit
  requests of  2,300 tokens -> max  172 at once
  requests of  8,000 tokens -> max   49 at once
  requests of 32,000 tokens -> max   12 at once
70B-class model, FP8 weights, 2 x 80 GB GPUs
  usable 144 GB - weights 70 GB - overhead 6 GB = KV budget 68 GB
  KV cache per token 320 KiB -> 207,520 tokens fit
  requests of  2,300 tokens -> max   90 at once
  requests of  8,000 tokens -> max   25 at once
  requests of 32,000 tokens -> max    6 at once
70B-class model, FP8 weights, FP8 KV cache, 2 x 80 GB GPUs
  usable 144 GB - weights 70 GB - overhead 6 GB = KV budget 68 GB
  KV cache per token 160 KiB -> 415,039 tokens fit
  requests of  2,300 tokens -> max  180 at once
  requests of  8,000 tokens -> max   51 at once
  requests of 32,000 tokens -> max   12 at once
load 70 GB of weights from local NVMe disk at 2.0 GB/s: 35 s
load 70 GB of weights from network storage at 0.5 GB/s: 140 s
```

**Reading it:**

- **Context length is the big lever.** The same 70B server holds 90 chat-sized requests (2,300 tokens) but only 6 requests of 32,000 tokens. A product that adds "paste a whole document" can cut capacity by 15× without any change in request rate.
- **The 70B model on two GPUs fits fewer requests than the 8B model on one** (90 vs 172), because each token's KV cache is 2.5× bigger and the weights take half the memory.
- **An FP8 KV cache doubles concurrency** (90 → 180) at a small quality cost. Re-run your eval before you turn it on.
- **Compare with the load test.** In the [worked example below](#worked-example-users-per-gpu-server), latency capped the server at 96 concurrent requests. If memory allows 90, memory is the real limit: requests start to queue or get pre-empted before latency breaches the target.
- These are **upper bounds**. vLLM allocates KV cache in small blocks ([PagedAttention](https://arxiv.org/abs/2309.06180)) as tokens are generated, so requests that finish early free memory. At start-up the server logs how many KV-cache blocks it has; use that number, not the estimate, once you have the hardware.
- **Cold starts are slow.** Loading 70 GB takes about 35 s from local NVMe disk and over 2 minutes from network storage, before the model serves anything. The host's disk, network and CPU RAM decide how fast you can scale up.

**The settings that change capacity** (vLLM names; other servers have equivalents):

| Setting | What it does | Turn it up when | Risk |
|---|---|---|---|
| `--gpu-memory-utilization` | Share of GPU memory the server may use (default 0.9) | You have one model per GPU and nothing else on it | Out-of-memory errors if anything else uses the GPU |
| `--max-model-len` | Longest context accepted | Users need long documents | Fewer concurrent requests; one long request can block many short ones |
| `--max-num-seqs` | Most requests in one batch | The KV cache has room and latency is fine | Higher ITL for everyone |
| `--max-num-batched-tokens` | Token budget per step (also the chunked-prefill size) | Prompts are long and TTFT matters | Slower streaming for others during big prefills |
| `--tensor-parallel-size` | Number of GPUs one model is split across ([tensor parallelism](../ai-glossary.md#tensor-parallelism)) | The weights do not fit on one GPU, or you need lower latency | Every step waits for the slowest GPU; more GPUs per replica |
| `--kv-cache-dtype fp8` | Stores the KV cache in 8 bits | Memory, not compute, is the limit | Small quality loss; check with your eval |
| [Quantization](../ai-glossary.md#quantisation) of weights (FP8, INT4) | Smaller weights, more room for KV cache | The model is large relative to the GPU | Quality loss; check with your eval |

**When not to bother.** If you only call hosted APIs, the provider does this sizing for you; skip to [Hosted API capacity](#hosted-api-capacity-rate-limits-and-reserved-throughput).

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

**Cross-check against GPU memory.** Before trusting the load test, compute the memory ceiling with the
[KV-cache formula](#gpu-memory-sizing-the-ceiling-on-concurrency). For a 70B-class model on two 80 GB GPUs it
is about 90 requests of 2,300 tokens. If the memory ceiling is below the latency ceiling, memory is the real
limit, and requests will queue before latency breaches the target. Use the **lower** number, and re-check both
whenever the prompt length changes.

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
4 × [H100](../ai-glossary.md#h100--h200-nvidia-data-centre-gpus) GPUs and ~85 on 2 × H200 (two NVIDIA GPU models; the H200 has more, faster memory) under their latency targets. Doubling the hardware gave ~3.5× the users, not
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

## Hosted API capacity: rate limits and reserved throughput

*In this section*: how capacity works when a provider runs the model: the kinds of limit, how they are enforced, how to check that peak traffic fits, how to handle 429 errors, and the ways to buy more. Read it before launching anything on a hosted API that will see real traffic. Numbers here are from the Claude and OpenAI documentation in December 2026; check the current pages before relying on them.

**What.** A provider shares its GPUs across all customers, so it gives each organization **[rate limits](../ai-glossary.md#rate-limits-rpm-itpm-otpm-tpm)**: how much you may send per minute, per model. Your limits grow with your **usage tier**, which grows with how much you have paid. There is also a **monthly spend cap** per tier.

**The limit types**

| Limit | What it counts | Claude | OpenAI |
|---|---|---|---|
| **RPM** (requests per minute) | Calls, whatever their size | Yes | Yes (also RPD, requests per day, on some models) |
| **ITPM** (input tokens per minute) | Prompt tokens | Yes, **cache reads excluded** | Part of TPM |
| **OTPM** (output tokens per minute) | Generated tokens, counted as they are produced | Yes | Part of TPM |
| **TPM** (tokens per minute) | Input and output together | — | Yes (also TPD, tokens per day, on some models) |
| **Ramp limit** | How fast your usage may grow | `ramp_limit_exceeded` | `slow_down` |
| **Batch queue** | Work waiting in the Batch API | Requests in the processing queue | Input tokens queued per model |
| **Spend cap** | Money per month for your tier | Yes | Yes ("monthly usage limit") |

**How the limits are enforced: a token bucket.** Both providers describe limits per minute, but they are not reset once a minute. Claude's documentation says it uses the **[token bucket](../ai-glossary.md#token-bucket) algorithm**: your allowance refills continuously, up to the limit. So 60 RPM may be enforced as about 1 request per second, and **a burst of 30 requests in one second can be rejected even though you sent only 30 that minute.** Spread requests evenly.

**Ramp limits.** A sudden jump in traffic can be rejected even below your limits:

- Claude returns 429 with `ramp_limit_exceeded`, and advises holding traffic where requests succeed and then increasing it by at most one step per minute. Cache reads do not count toward the ramp limit; cache writes do.
- OpenAI returns 429 with `slow_down`, with a guideline of no more than 50% growth every 15 minutes once above 1 million input tokens per minute.

Plan launches, migrations and backfills as a **gradual ramp**, not a switch flip.

**How tokens are counted (the details that change the answer)**

- **Claude, cached prompts are free for ITPM.** Only `input_tokens` and `cache_creation_input_tokens` count; `cache_read_input_tokens` do not. A long system prompt that is [cached](./10-caching-for-llm-systems.md#level-1--provider-prompt-prefix-caching) therefore costs less **and** uses almost none of your input quota.
- **Claude, `max_tokens` is free for OTPM.** Output limits count the tokens actually generated, in real time; a high `max_tokens` has no rate-limit downside. Input is estimated at the start of each request and corrected as it runs.
- **OpenAI, set the output limit to what you expect.** The documentation warns that an output limit set much higher than needed can cause rate-limit errors; for reasoning models the limit must cover the reasoning tokens too. It does not state how cached input counts toward TPM, so measure it with the response headers.

**Worked example: does peak traffic fit a tier?** The same assistant as in the [self-hosted example](#worked-example-users-per-gpu-server): 6,000 active users at the busiest hour, each sending a request every 120 seconds, with 2,000 input tokens (1,500 of them a cached system prompt and tool definitions) and 300 output tokens. Limits are the December 2026 published tiers for Claude Sonnet 5.5 and OpenAI's Astra, Sol and Terra models.

```python
# hosted_quota.py: does peak traffic fit inside an API rate-limit tier?
peak_users, seconds_between_requests = 6_000, 120
input_tokens, cached_prefix, output_tokens = 2_000, 1_500, 300   # system prompt + tools are cached

rpm = peak_users * 60 / seconds_between_requests
itpm_no_cache = rpm * input_tokens
itpm_cached = rpm * (input_tokens - cached_prefix)   # Claude: cache reads do not count toward ITPM
otpm = rpm * output_tokens
headroom = 1.3                                        # 30% for bursts and retries

print(f"peak: {rpm:,.0f} RPM ({rpm/60:.0f} requests per second)")
print(f"input tokens/min: {itpm_no_cache:,.0f} without caching, {itpm_cached:,.0f} with caching")
print(f"output tokens/min: {otpm:,.0f}")
print(f"needed with 30% headroom: {rpm*headroom:,.0f} RPM, {itpm_cached*headroom:,.0f} ITPM (cached), {otpm*headroom:,.0f} OTPM\n")

# Claude Sonnet 5.5 limits per tier (platform.claude.com rate-limits page, Dec 2026)
claude = {"Start": (4_000, 2_000_000, 400_000),
          "Build": (10_000, 5_000_000, 1_000_000),
          "Scale": (13_000, 10_000_000, 2_000_000)}
for tier, (r, i, o) in claude.items():
    checks = {"RPM": rpm * headroom <= r,
              "ITPM no cache": itpm_no_cache * headroom <= i,
              "ITPM cached": itpm_cached * headroom <= i,
              "OTPM": otpm * headroom <= o}
    bad = [k for k, ok in checks.items() if not ok]
    print(f"Claude {tier:<6} fails: {', '.join(bad) or 'nothing (fits)'}")

# OpenAI: one TPM limit per model family (Astra/Sol/Terra row, developers.openai.com rate-limits page, Dec 2026)
tpm_needed = rpm * (input_tokens + output_tokens) * headroom
openai = {"Build": (5_000, 1_000_000), "Launch": (10_000, 4_000_000), "Grow": (15_000, 40_000_000)}
print(f"\nOpenAI TPM needed (input + output, 30% headroom): {tpm_needed:,.0f}")
for tier, (r, t) in openai.items():
    bad = [k for k, ok in {"RPM": rpm * headroom <= r, "TPM": tpm_needed <= t}.items() if not ok]
    print(f"OpenAI {tier:<6} fails: {', '.join(bad) or 'nothing (fits)'}")
```

Output:

```text
peak: 3,000 RPM (50 requests per second)
input tokens/min: 6,000,000 without caching, 1,500,000 with caching
output tokens/min: 900,000
needed with 30% headroom: 3,900 RPM, 1,950,000 ITPM (cached), 1,170,000 OTPM

Claude Start  fails: ITPM no cache, OTPM
Claude Build  fails: ITPM no cache, OTPM
Claude Scale  fails: nothing (fits)

OpenAI TPM needed (input + output, 30% headroom): 8,970,000
OpenAI Build  fails: TPM
OpenAI Launch fails: TPM
OpenAI Grow   fails: nothing (fits)
```

**Reading it:**

- **Output tokens bind first on Claude.** 900,000 output tokens per minute plus 30% headroom needs 1.17 million OTPM, more than the Build tier's 1 million. This is the usual pattern: output limits are a fifth of input limits.
- **Prompt caching moves you down a tier.** Without caching, input needs 7.8 million ITPM with headroom, more than Build allows; with caching it needs under 2 million, which even the Start tier allows.
- **On OpenAI, one TPM number covers everything**, so a long prompt and a long answer compete for the same quota; here 9 million TPM needs the Grow tier.
- **Check the spend cap too.** This workload costs well over $1,000 a month, so even a tier whose rate limits fit can stop you with a spend-cap 429. Claude's caps are $500 (Start), $1,000 (Build) and $200,000 (Scale) a month; OpenAI's are $500 (Build), $5,000 (Launch) and $200,000 (Grow).
- **Peak, not average.** Size for the busiest minute and keep headroom for retries, which add load exactly when you are already limited.

**Handling 429 and overload errors.** When a limit is hit the API returns **HTTP 429**, usually with a `retry-after` header that says how many seconds to wait. Overload on the provider's side is **529** (`overloaded_error`) on Claude and **503** (`server_is_overloaded`) on OpenAI. The rules:

1. **Respect `retry-after`** when it is present; otherwise back off exponentially (1 s, 2 s, 4 s…) with random **jitter** so thousands of clients don't retry at the same instant.
2. **Don't retry what retrying cannot fix.** A spend-cap 429 has no `retry-after` on Claude, and OpenAI uses separate codes (`credit_balance_exhausted`, `organization_spend_limit_exceeded`). Alert a person instead.
3. **Throttle on your side first.** A client-side token bucket in the [AI gateway](../ai-glossary.md#ai-gateway-llm-gateway) keeps you under the limit, so 429s become rare instead of routine. Give each team or tenant its own budget inside the organization's limit.
4. **Watch the headers.** Claude returns `anthropic-ratelimit-requests-remaining`, `anthropic-ratelimit-input-tokens-remaining`, `anthropic-ratelimit-output-tokens-remaining` and their `-reset` times; OpenAI returns `x-ratelimit-remaining-requests`, `x-ratelimit-remaining-tokens` and `x-ratelimit-reset-*`. Graph them; alert at 80%.

The official SDKs already retry 429 and 5xx errors a couple of times with backoff. The sketch below shows the logic so you can reason about it and add your own budget, tested against a fake API so it runs without a key:

```python
# retry_429.py: client-side rate limiting and retries, tested against a fake API
import random

class RateLimited(Exception):
    def __init__(self, status, retry_after=None, retryable=True):
        self.status, self.retry_after, self.retryable = status, retry_after, retryable

class TokenBucket:
    """Spend tokens from a bucket that refills continuously, like the provider's own limiter."""
    def __init__(self, per_minute, now=0.0):
        self.capacity, self.rate = per_minute, per_minute / 60.0   # refill per second
        self.level, self.t = per_minute, now
    def wait_needed(self, cost, now):
        self.level = min(self.capacity, self.level + (now - self.t) * self.rate); self.t = now
        if self.level >= cost:
            self.level -= cost; return 0.0
        return (cost - self.level) / self.rate                     # seconds until enough refills

def call_with_retries(send, clock, sleep, max_attempts=5, base=1.0, cap=30.0):
    for attempt in range(1, max_attempts + 1):
        try:
            return send()
        except RateLimited as e:
            if not e.retryable or attempt == max_attempts:
                raise                                              # spend cap: retrying cannot help
            wait = e.retry_after if e.retry_after is not None else min(cap, base * 2 ** (attempt - 1))
            wait += random.uniform(0, 0.25 * wait)                 # jitter: clients don't retry in lockstep
            print(f"  attempt {attempt}: HTTP {e.status}, waiting {wait:.1f}s")
            sleep(wait)

# --- fake API and fake clock so the example runs instantly ---
random.seed(7)
now = [0.0]
clock, sleep = (lambda: now[0]), (lambda s: now.__setitem__(0, now[0] + s))
script = iter([RateLimited(429, retry_after=4), RateLimited(529), "ok"])
def send():
    r = next(script)
    if isinstance(r, Exception): raise r
    return r

print("retry on 429 then 529:")
print("  result:", call_with_retries(send, clock, sleep), f"after {clock():.1f}s")

print("spend cap reached (no retry-after, not retryable):")
try:
    call_with_retries(lambda: (_ for _ in ()).throw(RateLimited(429, retryable=False)), clock, sleep)
except RateLimited as e:
    print(f"  gave up immediately: HTTP {e.status}; alert a human")

print("client-side bucket: 3 requests of 1,000 input tokens against a 120,000 ITPM budget")
b = TokenBucket(120_000)
b.level = 1_500                                                    # bucket nearly empty after a burst
t = 0.0
for i in range(3):
    w = b.wait_needed(1_000, now=t)
    if w:                                                          # sleep, then take the tokens
        t += w; b.wait_needed(1_000, now=t)
    print(f"  request {i+1}: sent at t={t:.2f}s")
```

Output:

```text
retry on 429 then 529:
  attempt 1: HTTP 429, waiting 4.3s
  attempt 2: HTTP 529, waiting 2.1s
  result: ok after 6.4s
spend cap reached (no retry-after, not retryable):
  gave up immediately: HTTP 429; alert a human
client-side bucket: 3 requests of 1,000 input tokens against a 120,000 ITPM budget
  request 1: sent at t=0.00s
  request 2: sent at t=0.25s
  request 3: sent at t=0.75s
```

**Ways to get more hosted capacity**, cheapest first:

| Option | What you get | Commitment | Use when |
|---|---|---|---|
| **Prompt caching** | On Claude, cached input stops counting toward ITPM; cheaper input everywhere | None | Long, repeated system prompts, tools or documents |
| **Shorter prompts and outputs** | Fewer tokens per request | None | Always; it is the cheapest capacity there is |
| **Higher usage tier** | Higher RPM and token limits, higher spend cap | Pay more over time (OpenAI: credit purchases of $5, $100, $500) | Steady growth |
| **Batch API** | Separate queue limits and about **50% off**; results within 24 hours | None | Work nobody is waiting for: nightly jobs, evals, backfills |
| **Spread across models or regions** | Each model class has its own limits | None | A smaller model can take the simple share of traffic ([routing](./01-model-topology-and-inference-economics.md#topology-patterns--routing-cascades-fallback)) |
| **Custom or enterprise limits** | Limits set with the provider's sales team | Contract | Above the top self-serve tier |
| **Reserved throughput** | Guaranteed capacity for one model | Paid whether used or not | Predictable, latency-critical load |
| **Self-hosting** | All the capacity your GPUs give | GPUs and people | See [the cost comparison](#worked-example-self-hosted-cost-per-million-tokens-vs-an-api) |

**Reserved throughput by provider** (December 2026):

- **Anthropic**: Priority Tier commitments (input and output tokens per minute for 1 to 12 months) are **no longer sold**; the documentation marks service tiers as legacy. Large customers get custom limits instead.
- **OpenAI**: **Reserved Tier** for Enterprise customers reserves capacity per model, measured in dollars per minute; you pay for it whether you use it or not, and usage above it falls back to normal limits. **Fast mode** (formerly priority processing) is a per-request premium for faster responses that shares the normal rate limits; it is not reserved capacity.
- **Amazon Bedrock**: **Provisioned Throughput** buys model units for a model, billed per hour, with or without a term commitment.
- **Azure OpenAI in Microsoft Foundry**: **Provisioned throughput units (PTUs)**, billed hourly or reserved monthly or yearly.

**When not to reserve.** Reserved capacity costs the same at 3 a.m. as at peak. If your traffic is spiky or still growing fast, pay-as-you-go at a higher tier plus caching and batching is usually cheaper.

---

## Claude vs OpenAI rate limits compared

*In this section*: the two providers' rate-limit systems side by side, so you can plan for either and explain the differences in an interview. Numbers are the published December 2026 values and change often.

| Aspect | Claude API | OpenAI API |
|---|---|---|
| **Token limits** | Separate **ITPM** and **OTPM** per model class | One **TPM** per model (or shared across a model family); some models add RPD and TPD |
| **Cached input** | **Not counted** toward ITPM (only uncached and cache-write tokens count) | Not stated in the rate-limit documentation |
| **Output-limit setting** | `max_tokens` does not affect rate limits | Set the output limit close to the expected size; a very high one can cause rate-limit errors |
| **Scope** | Organization, per model class; workspaces can have lower limits | Organization and project, per model |
| **Tiers** | Start, Build, Scale, then Custom (an Evaluation tier with lower limits for new organizations) | Free, Build, Launch, Grow; upgrades automatically at $5, $100 and $500 of credit purchases |
| **Monthly spend cap** | $500 / $1,000 / $200,000 (Start / Build / Scale) | $100 / $500 / $5,000 / $200,000 (Free / Build / Launch / Grow) |
| **Example limits, entry paid tier** | Sonnet 5.5, Start: 4,000 RPM, 2M ITPM, 400k OTPM | Astra, Sol and Terra, Build: 5,000 RPM, 1M TPM |
| **Example limits, top self-serve tier** | Sonnet 5.5, Scale: 13,000 RPM, 10M ITPM, 2M OTPM | Astra, Sol and Terra, Grow: 15,000 RPM, 40M TPM |
| **Algorithm** | Token bucket, refilled continuously | Per-minute and per-day windows; no algorithm stated |
| **Sudden growth** | 429 `ramp_limit_exceeded`: raise traffic one step per minute | 429 `slow_down`: under 50% growth per 15 minutes above 1M input TPM |
| **Rate limited** | 429 `rate_limit_error`, usually with `retry-after` | 429 `rate_limit_exceeded`, with `Retry-After` |
| **Provider overloaded** | 529 `overloaded_error` | 503 `server_is_overloaded` |
| **Spend exhausted** | 429 without `retry-after` | 429 with `credit_balance_exhausted` or a `*_spend_limit_exceeded` code |
| **Headers** | `anthropic-ratelimit-{requests,input-tokens,output-tokens,tokens}-{limit,remaining,reset}` | `x-ratelimit-{limit,remaining,reset}-{requests,tokens}`, plus project-level token headers |
| **Batch API** | ~50% off; up to 100,000 requests per batch; 200,000–500,000 requests in the queue by tier | 50% off; 24-hour window; up to 50,000 requests per batch; separate queued-input-token limit |
| **Paying for speed** | — | Fast mode: a per-token premium, same rate limits |
| **Reserved capacity** | Priority Tier commitments no longer sold; custom limits via sales | Reserved Tier (Enterprise), paid whether used or not |

**What this means for design:**

- **On Claude, plan input and output separately**, and cache every stable prompt prefix: it is the cheapest way to raise effective input capacity.
- **On OpenAI, plan total tokens**, and keep output limits tight.
- **On both, build the same client**: a gateway that throttles with a token bucket, reads the rate-limit headers, retries 429 and overload errors with backoff and jitter, and never retries a spend-cap error.
- **For failover across providers**, remember that limits are per provider and per model: a fallback model needs its own quota sized for the traffic it may receive.

---

## Choosing how to buy capacity

*In this section*: one decision diagram that ties the page together: given your traffic and constraints, which capacity model to use. Use it when someone asks "should we self-host, reserve, or just pay per token?"

```mermaid
flowchart TD
    Q1{"Must data or the model<br/>stay on your hardware?"} -- yes --> SELF["Self-host<br/>size GPU memory and latency"]
    Q1 -- no --> Q2{"Is someone waiting<br/>for the answer?"}
    Q2 -- no --> BATCH["Batch API<br/>about half price, separate limits"]
    Q2 -- yes --> Q3{"Does peak fit a<br/>self-serve tier with caching?"}
    Q3 -- yes --> PAYG["Pay as you go<br/>at that tier"]
    Q3 -- no --> Q4{"Steady, predictable<br/>high volume?"}
    Q4 -- yes --> RES["Reserved throughput,<br/>or self-host if utilization is high"]
    Q4 -- no --> CUSTOM["Custom limits from the provider,<br/>plus routing across models"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Must data or the model stay on your hardware? | Data-residency, privacy or customization rules that rule out a hosted API ([data rights](./07-data-rights-residency-and-agent-autonomy.md)) |
| Self-host | Run an open-weight model; size it with [GPU memory sizing](#gpu-memory-sizing-the-ceiling-on-concurrency) and the [users-per-server example](#worked-example-users-per-gpu-server) |
| Batch API | Asynchronous jobs with their own queue limits and a discount |
| Does peak fit a self-serve tier with caching? | The [quota check](#hosted-api-capacity-rate-limits-and-reserved-throughput) with headroom, after prompt caching |
| Pay as you go | Standard per-token pricing at your usage tier |
| Reserved throughput | Bedrock Provisioned Throughput, Azure PTUs or OpenAI Reserved Tier: paid whether used or not |
| Custom limits | Limits negotiated with the provider above the top self-serve tier |

**Alternatives and mixes.** Most production systems mix these: pay-as-you-go for interactive traffic, the Batch API for overnight work, a small self-hosted model for a high-volume narrow task, and a second provider as a fallback through the gateway.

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
- **Sizing GPUs from the weights alone**, forgetting the KV cache for every request in flight.
- **Raising the maximum context length** without recomputing how many requests still fit.
- **Planning a hosted API from requests per second**, without checking input and output tokens per minute.
- **Sizing quota for the average minute** instead of the peak, with no headroom for retries.
- **Retrying 429s immediately and in lockstep**, which turns a short limit into an outage; or retrying a spend-cap error that will never succeed.
- **Switching all traffic to a new model at once** and hitting ramp limits.
- **Leaving the system prompt uncached on Claude**, paying for it in both money and input quota.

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
9. Map CPU, RAM and requests per second from an ordinary server to a self-hosted LLM and to a hosted API.
10. Your 70B model serves 90 chat requests at once. Product wants 32,000-token document uploads. What happens to capacity, and what can you do?
11. Your app gets 429 errors from the Claude API at 3,000 RPM, well under the tier's RPM limit. Name three possible causes.
12. How do Claude's and OpenAI's token limits differ, and how does that change your design?
13. When would you buy reserved throughput instead of moving to a higher pay-as-you-go tier?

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
9. CPU becomes GPU compute and bandwidth (prefill and decode) or, on an API, the provider's latency and overload
   errors. RAM becomes GPU memory for weights and KV cache, or the context window on an API. Requests per second
   becomes tokens per second and concurrency, or RPM plus input and output tokens per minute.
10. KV cache per request grows ~14×, so concurrency falls from ~90 to ~6. Options: cap context length per tier,
    route long documents to a separate pool or a hosted model, an FP8 KV cache, retrieval instead of whole
    documents, or more GPUs.
11. Output tokens per minute (usually the first limit hit), a burst within a second (token bucket), a ramp limit
    after a sudden traffic jump, the monthly spend cap, or uncached input exceeding ITPM.
12. Claude has separate input and output limits and does not count cache reads toward input; OpenAI has one TPM
    for both. On Claude, cache prompts and plan output separately; on OpenAI, plan total tokens and keep output
    limits tight.
13. When load is steady, predictable and latency-critical, and high enough that the reservation is used most
    of the day. For spiky or fast-growing traffic, pay-as-you-go with caching and the Batch API is cheaper.
</details>

---

## Navigation

**Previous:** [Voice and multimodal systems](./14-voice-and-multimodal-systems.md)

**Related:** [Self-hosting: how it works](./01-model-topology-and-inference-economics.md#self-hosting--how-it-works) · [Hosted API vs self-hosted](./01-model-topology-and-inference-economics.md#hosted-api-vs-self-hosted-open-weight-models) · [Caching: self-hosted KV and prefix caching](./10-caching-for-llm-systems.md#level-2--self-hosted-kv-and-prefix-caching) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: benchmarks, papers and documentation on inference performance, then the provider documentation for hosted rate limits and reserved capacity.

**Real-world write-ups and benchmarks**

- [VMware: How many users can your LLM server really handle?](https://blogs.vmware.com/cloud-foundation/2026/04/30/how-many-users-can-your-llm-server-really-handle/): workload modelling, parameter search, profiling, non-linear scaling
- [Impact of hyperparameters on LLM inference performance (vLLM vs Hugging Face, arXiv 2408.01050)](https://arxiv.org/abs/2408.01050)
- [Kwon et al.: PagedAttention / vLLM (paper)](https://arxiv.org/abs/2309.06180)
- [Hugging Face Open LLM Leaderboard](https://huggingface.co/spaces/open-llm-leaderboard/open_llm_leaderboard): a starting point for shortlisting, not a substitute for your eval

**Self-hosted serving: how-to guides**

- [vLLM documentation](https://docs.vllm.ai/en/latest/)
- [vLLM: `bench serve` benchmark CLI](https://docs.vllm.ai/en/latest/cli/bench/serve/)
- [KEDA: event-driven autoscaling for Kubernetes](https://keda.sh/)
- [KServe: model serving on Kubernetes](https://kserve.github.io/website/)
- [vLLM: engine arguments](https://docs.vllm.ai/en/latest/configuration/engine_args.html): `gpu-memory-utilization`, `max-model-len`, `max-num-seqs`, `kv-cache-dtype`
- [vLLM: optimization and tuning](https://docs.vllm.ai/en/latest/configuration/optimization.html): pre-emption, chunked prefill and parallelism

**Hosted API limits and reserved capacity: official docs**

- [Claude docs: rate limits](https://platform.claude.com/docs/en/api/rate-limits): tiers, ITPM and OTPM, cache-aware limits, ramp limits, headers
- [Claude docs: errors](https://platform.claude.com/docs/en/api/errors): 429, 529 and retry behaviour
- [Claude docs: batch processing](https://platform.claude.com/docs/en/build-with-claude/batch-processing)
- [Claude docs: service tiers](https://platform.claude.com/docs/en/api/service-tiers): Priority Tier (legacy)
- [OpenAI docs: rate limits](https://developers.openai.com/api/docs/guides/rate-limits): tiers, TPM, headers, `slow_down`
- [OpenAI docs: Batch API](https://developers.openai.com/api/docs/guides/batch)
- [OpenAI docs: Fast mode (priority processing)](https://developers.openai.com/api/docs/guides/priority-processing)
- [OpenAI docs: Reserved Tier](https://developers.openai.com/api/docs/guides/reserved-tier)
- [Amazon Bedrock: Provisioned Throughput](https://docs.aws.amazon.com/bedrock/latest/userguide/prov-throughput.html)
- [Azure OpenAI: provisioned throughput units](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/concepts/provisioned-throughput)

**Practice**

- Re-run `gpu_memory.py` with the model, GPU and context length you plan to use, and find the concurrency limit.
- Put your expected peak traffic into `hosted_quota.py` and see which tier and which limit (RPM, input or output tokens per minute) you hit first.
- Run `vllm bench serve` against a small open model on one GPU, sweep the request rate, and find where p95 TTFT (time to first token) breaks your target.
