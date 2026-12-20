# Model Topology and Inference Economics

> **Before You Start**: Read [LLM foundations](../cca-f-master-guide/01-llm-and-claude-foundations.md) (tokens, context windows, sampling) and [performance and cost](../cca-f-master-guide/14-performance-and-cost.md). This page is the vendor-neutral, architect-level view: which models, hosted where, wired together how, and what it costs.

**In 3 sentences**:
- **Model topology** is the arrangement of models in a system: which tasks go to which model, whether models are hosted APIs or self-hosted open-weight models, and how requests are routed, cascaded and failed over between them.
- **Inference economics** is the cost and latency math: tokens in × input price + tokens out × output price, multiplied by volume, then reduced with caching, batching, smaller models and shorter prompts.
- The architect's default is **the smallest, cheapest model that passes your evaluation**, behind a gateway that lets you swap models without changing application code.

**What you will be able to do after this page**

- Estimate tokens, context use and the monthly cost of a workload from first principles.
- Explain what drives latency (time to first token and output speed) and how to reduce each.
- Choose between a hosted API and a self-hosted open-weight model, and size the GPU memory for the second.
- Design routing, cascade and fallback topologies, including when a small classifier should do the routing.
- Pick prompt, RAG or fine-tuning for a problem, and apply a cost optimization playbook in the right order.

**How to read this page**: the first three sections (sizing, cost, latency) are the arithmetic everything else depends on, so read them in order. The later sections are decisions; jump to the one that matches your problem. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [Sizing Basics — Tokens and Context](#sizing-basics--tokens-and-context)
2. [Cost Math — Worked Example](#cost-math--worked-example)
3. [Latency — What Drives It](#latency--what-drives-it)
4. [Hosted API vs Self-Hosted Open-Weight Models](#hosted-api-vs-self-hosted-open-weight-models)
5. [Self-Hosting — How It Works](#self-hosting--how-it-works)
6. [Topology Patterns — Routing, Cascades, Fallback](#topology-patterns--routing-cascades-fallback)
7. [Small Classifiers — What, Why, When](#small-classifiers--what-why-when)
8. [Prompt vs RAG vs Fine-Tuning](#prompt-vs-rag-vs-fine-tuning)
9. [Cost Optimization Playbook](#cost-optimization-playbook)
10. [Anti-Patterns](#anti-patterns)
11. [Interview Questions](#interview-questions)

---

## Sizing Basics — Tokens and Context

*In this section*: what a token is, how a context window and output limit constrain a request, and rough rules for counting tokens. Everything on this page is measured in tokens, so start here.

**What**: LLMs read and write **tokens** (word pieces). A rough rule for English is about 4 characters or 0.75 words per token; code, non-English text and [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) usually use more tokens per character. Each model has a **context window** (max tokens of input + output per request) and a **max output** limit.

**Why it matters**: tokens drive cost, latency and whether the request fits at all. Under-sizing causes truncated answers; over-sizing (stuffing everything into context) costs money and can reduce quality because relevant facts get buried.

**How to size a request**:

```
request tokens = system prompt
               + tool definitions / schemas
               + conversation history
               + retrieved context (RAG chunks)
               + user input
               + reserved output tokens
```

| Component | Typical size | How to control it |
|---|---|---|
| System prompt + instructions | 500–3,000 | Keep stable so it can be cached |
| Tool / JSON schemas | 200–2,000 | Expose only tools needed for the task |
| History | grows every turn | Summarize or window old turns |
| Retrieved chunks | k × chunk size (e.g. 5 × 500) | Tune k, rerank, drop low scores |
| Output | 100–2,000 | Set `max_tokens`, ask for concise formats |

Always measure with the provider's tokenizer or token-counting [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) instead of guessing; estimates can be off by 30% or more on code and JSON. Tokenizers also differ between providers and even between model generations of the same provider, so re-measure when you switch models.

**Example — counting tokens before you send** (Anthropic Python SDK; the token-counting endpoint is free and does not run the model):

```python
import anthropic

client = anthropic.Anthropic()  # reads ANTHROPIC_API_KEY (or an `ant auth login` profile)

count = client.messages.count_tokens(
    model="claude-opus-5-5",
    system="You are a support assistant for Acme. Answer from the provided context only.",
    messages=[{"role": "user", "content": "How do I reset my password?"}],
)
print(count.input_tokens)  # e.g. 35 — use this for budgets and routing decisions
```

A common use: if `input_tokens` is above a threshold, trim history or retrieve fewer chunks *before* the request, instead of finding out from the bill.

---

## Cost Math — Worked Example

*In this section*: the cost formula and a worked monthly bill, then how caching, batching and smaller models change it. Use it whenever someone asks "what will this cost?"

**What**: providers bill per million tokens, with **output tokens priced several times higher than input tokens**.

**How** (illustrative prices, not current list prices):

```
Workload: support assistant
  1,000,000 requests / month
  2,000 input tokens + 300 output tokens per request

Large model:  $3 per 1M input,  $15 per 1M output
  input  = 1M × 2,000 / 1M × $3   = $6,000
  output = 1M × 300   / 1M × $15  = $4,500
  total  ≈ $10,500 / month

Small model:  $0.25 per 1M input, $1.25 per 1M output
  input  = 2,000M tokens × $0.25 / 1M = $500
  output =   300M tokens × $1.25 / 1M = $375
  total  ≈ $875 / month
```

**Why it matters**: a 10–20× price difference between tiers is common. If the small model passes your eval for 80% of traffic, routing saves most of the bill.

Levers and their typical effect:

| Lever | Effect | Notes |
|---|---|---|
| Smaller model for easy traffic | Large (often 5–20×) | Needs an eval proving quality holds |
| Prompt caching of stable prefix | Large on input cost and latency | Keep system prompt and tools identical and first |
| Batch API for offline jobs | Often about half price | Results arrive later (minutes to hours) |
| Shorter outputs | Direct cut of the expensive side | Ask for structured, concise answers |
| Fewer retrieved chunks | Cuts input tokens | Rerank, then keep top few |
| Fewer agent steps | Cuts repeated context | Each tool loop re-sends context |

#### Worked example — the same workload with caching and batching

**What prompt caching does**: the provider stores the processed form of a stable prompt prefix (system prompt, tool definitions, a long document). Later requests that start with exactly the same bytes reuse it. On the Claude API, at the time of writing, a cache *read* is billed at about 10% of the normal input price and a cache *write* at about 125% (5-minute cache); other providers use similar discounts. Check the current pricing page.

Assume 1,500 of the 2,000 input tokens are a stable prefix, and the cache hit rate is high enough that writes are negligible:

```
Large model, no caching (from above):       input $6,000 + output $4,500 = $10,500

With prompt caching of the 1,500-token prefix:
  cached input   = 1,500M tokens × $3 × 0.1 / 1M = $  450
  uncached input =   500M tokens × $3       / 1M = $1,500
  output         (unchanged)                     = $4,500
  total ≈ $6,450 / month   (about 39% lower)

If the same work were an overnight job on a batch API (~50% off):
  total ≈ $3,225 / month   (if the provider lets batch and caching discounts stack — check)
```

Notice what is left: **output tokens are now the biggest cost**, so the next lever is shorter, structured outputs.

**Example — a small cost estimator** you can reuse in interviews and design docs:

```python
def monthly_cost(requests, in_tok, out_tok, in_price, out_price,
                 cached_share=0.0, cache_read_factor=0.1, batch_discount=0.0):
    """Prices are per 1M tokens. cached_share = fraction of input served from cache."""
    input_m = requests * in_tok / 1e6
    output_m = requests * out_tok / 1e6
    input_cost = input_m * in_price * ((1 - cached_share) + cached_share * cache_read_factor)
    output_cost = output_m * out_price
    return (input_cost + output_cost) * (1 - batch_discount)

print(monthly_cost(1_000_000, 2000, 300, 3, 15))                     # 10500.0
print(monthly_cost(1_000_000, 2000, 300, 3, 15, cached_share=0.75))  # 6450.0
```

---

## Latency — What Drives It

*In this section*: the two latency numbers that matter (time to first token and output speed), what makes each one slow, and the fixes. Read it before you promise a response-time target.

**What**: two numbers matter.
- **Time to first token ([TTFT](../ai-glossary.md#ttft-time-to-first-token))**: queueing + processing the input (prefill). Grows with input length.
- **Output speed (tokens per second)**: generation (decode). Total time ≈ TTFT + output tokens ÷ speed.

**Why**: users perceive TTFT as responsiveness; total time matters for pipelines and agents (which chain many calls).

**Worked example** (illustrative numbers): a request with 8,000 input tokens has a TTFT of 0.9 s, and the model generates at 60 tokens/s.
- A 120-token answer: 0.9 + 120 ÷ 60 = **2.9 s**.
- A 900-token answer: 0.9 + 900 ÷ 60 = **15.9 s**.

Same model, same prompt: the long answer is over 5× slower because **decode time scales with output length**. That is why "ask for a shorter, structured answer" is often the cheapest latency fix. Caching the 8,000-token prefix shortens the 0.9 s; it does not touch the 15 s.

Reasoning ("thinking") models add a third component: tokens spent thinking before the visible answer. They are billed as output and add to total time, so measure TTFT and total time with thinking on.

**How to reduce it**:
- **Stream** responses so users see text immediately.
- **Cache** the stable prompt prefix to cut prefill time.
- **Shorter outputs** — output length dominates total time.
- **Smaller/faster models** for latency-critical paths.
- **Parallelize** independent calls (e.g., classify and retrieve at the same time).
- **Avoid unnecessary agent loops**: a 6-step agent is ~6× the latency of one call.

---

## Hosted API vs Self-Hosted Open-Weight Models

*In this section*: the trade-off between calling a provider's API and running an open-weight model yourself, across cost, control, privacy and effort. Read it before anyone proposes buying GPUs.

**What**:
- **Hosted (proprietary) API**: you call a provider's endpoint (directly or via a cloud platform such as Bedrock, Azure, Vertex). They run the GPUs.
- **Open-weight self-hosted**: you download model weights (e.g., Llama, Mistral, Qwen, Gemma families) and run them on your own GPUs or a managed endpoint.

| Factor | Hosted API | Self-hosted open-weight |
|---|---|---|
| Quality ceiling | Usually highest for hard reasoning | Good and improving; best for narrower tasks |
| Time to production | Hours | Weeks (infra, serving, scaling, monitoring) |
| Cost shape | Pay per token; scales to zero | Pay for GPUs whether busy or not; cheap per token only at high, steady utilization |
| Data control | Provider terms, region, no-training commitments | Data never leaves your environment |
| Customization | Prompting, some fine-tuning | Full fine-tuning, quantization, any serving tweak |
| Ops burden | Low | High: [GPU](../ai-glossary.md#gpu-graphics-processing-unit) (Graphics Processing Unit) capacity, upgrades, security patches, on-call |
| Lock-in | Provider API (reduce with a gateway) | Hardware and serving stack |

**Why choose self-hosting**: strict data residency or air-gapped environments, very high steady volume where GPU cost per token beats API pricing, latency needs on the edge or on-prem, or deep customization. **Why not**: low or spiky volume, small team, need for the best reasoning quality.

**Architect's default**: start with hosted APIs behind a gateway; move specific high-volume, narrow tasks to self-hosted models once evals and volume justify it.

---

## Self-Hosting — How It Works

*In this section*: what you must fit in [GPU](../ai-glossary.md#gpu-graphics-processing-unit) (Graphics Processing Unit) memory (the model weights and the [KV cache](../ai-glossary.md#kv-cache-keyvalue-cache), the Key–Value cache), how an inference server works, and what running it costs you operationally. You only need this if self-hosting is on the table.

**GPU memory sizing (what you must fit)**:

```
weights memory ≈ parameters × bytes per parameter
  7B  model at FP16 (2 bytes)  ≈ 14 GB
  70B model at FP16            ≈ 140 GB  (needs multiple GPUs)
  70B model at 4-bit (~0.5 B)  ≈ 35–40 GB

+ KV cache (grows with context length × concurrent requests)
+ runtime overhead
```

**What the terms mean**:
- **[FP16 / BF16](../ai-glossary.md#fp16--bf16--fp8--int4-number-precision)** (16-bit floating point): each parameter stored in 2 bytes — the usual "full quality" serving precision.
- **[KV cache](../ai-glossary.md#kv-cache-keyvalue-cache) (key-value cache)**: while generating, the model keeps the attention keys and values of every token so far, so it does not recompute them for each new token. It grows with *context length × number of concurrent requests*, and at high concurrency it can need as much GPU memory as the weights.

**Worked example — does a 70B model fit on one 80 GB GPU?**

```
Weights at FP16:  70B × 2 bytes   ≈ 140 GB  → no; needs 2+ GPUs (tensor parallelism)
Weights at 4-bit: 70B × ~0.5 byte ≈ 35–40 GB → fits, leaving ~35 GB for KV cache + runtime
Rough KV cache for a 70B-class model with grouped-query attention:
  ~0.3 MB per token  →  8k-token context ≈ 2.6 GB per concurrent request
  ~35 GB free        →  roughly 12 concurrent 8k-token requests
```

The exact per-token KV size depends on the model's layers, heads and precision — read it from the model card or let the inference server report it. The lesson: **concurrency and context length, not just weights, decide how many GPUs you need.**

**Quantization** (int8, 4-bit formats such as GPTQ, AWQ, [GGUF](../ai-glossary.md#gguf-gpt-generated-unified-format) (GPT-Generated Unified Format)) stores weights with fewer bits. It shrinks memory and raises throughput at some quality cost — always re-run your eval after quantizing.

**Serving stack**:

```mermaid
flowchart LR
    C["Clients"] --> GW["AI gateway<br/>(auth, quotas, routing)"]
    GW --> LB["Load balancer"]
    LB --> S1["Inference server<br/>(e.g. vLLM, TGI, SGLang,<br/>TensorRT-LLM)"]
    LB --> S2["Inference server replica"]
    S1 --> GPU1[("GPU node")]
    S2 --> GPU2[("GPU node")]
    AS["Autoscaler on queue depth /<br/>GPU utilization"] -.-> LB
    MON["Metrics: tokens/s, TTFT,<br/>queue time, GPU memory"] -.-> S1
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Clients | Apps and services that send requests |
| AI gateway | One entry point that checks who is calling, enforces quotas and picks the model |
| Load balancer | Spreads requests across inference servers |
| Inference server | Software that runs the model on GPUs (graphics processing units) and batches requests, e.g. vLLM |
| Inference server replica | A second copy for more capacity and failover |
| GPU node | The machine with the GPUs that hold the model weights |
| Autoscaler | Adds or removes replicas based on queue length or GPU use |
| Metrics | What to watch: tokens per second, TTFT (time to first token), queue time, GPU memory |
| Dotted arrows | Control and monitoring, not request flow |

Inference servers matter because they implement **continuous batching** (many requests share each GPU step) and efficient **KV-cache management** (e.g., vLLM's PagedAttention), which can multiply throughput compared with naive serving. Most expose an OpenAI-compatible API, so the gateway can route to them like any provider.

- **Continuous batching — how it works**: a naive server waits until a whole batch finishes before starting the next, so short requests wait for long ones and the GPU idles. Continuous batching adds and removes requests from the running batch at every generation step, so the GPU stays busy.
- **PagedAttention — how it works**: instead of reserving one large contiguous block of memory per request for its maximum length, the KV cache is stored in small fixed-size "pages" allocated on demand (like virtual memory in an operating system). Less memory is wasted, so more requests fit at once.

**Hidden costs**: idle GPUs at night, capacity reservations, model upgrade testing, safety filtering you now own, and on-call.

**Going deeper**: throughput vs latency, users per GPU under a latency target, load testing, autoscaling and self-hosted cost per million tokens are on [Inference capacity planning](./15-inference-capacity-planning.md).

---

## Topology Patterns — Routing, Cascades, Fallback

*In this section*: the three ways to wire several models together, each with a diagram and when to use it. This is the core of "model topology".

```mermaid
flowchart TD
    R["Request"] --> CL{"Router<br/>(rules or small classifier)"}
    CL -->|"simple: FAQ, extraction,<br/>classification"| SM["Small / fast model"]
    CL -->|"complex: multi-step reasoning,<br/>code, long docs"| LG["Large model"]
    CL -->|"sensitive data,<br/>must stay on-prem"| OW["Self-hosted open-weight model"]
    SM --> V{"Validator: schema OK,<br/>confidence high?"}
    V -- yes --> OUT["Response"]
    V -- "no (cascade up)" --> LG
    LG --> OUT
    LG -. "provider outage / 429" .-> FB["Fallback model<br/>(other provider or region)"]
    FB --> OUT
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Router | Decides which model handles a request, using rules or a small classifier |
| Small / fast model | Cheap model for easy requests |
| Large model | Expensive, capable model for hard requests |
| Self-hosted open-weight model | A model you run yourself, for data that must not leave your network |
| Validator | Code that checks the small model's answer (valid schema, high confidence) |
| Cascade up | If the check fails, retry the request on the large model |
| Fallback model | Another provider or region used when the main model is down or rate-limited (HTTP 429) |
| Response | The answer returned to the caller |

| Pattern | What | Why | Watch out for |
|---|---|---|---|
| **Routing** | Pick a model per request by task type, user tier, data sensitivity | Cost and latency; data residency | Router mistakes; keep rules simple and measured |
| **Cascade** | Try small model first; escalate when validation fails | Most traffic is easy | Added latency on escalated requests; need a reliable "is this good enough?" check |
| **Fallback** | Switch to another model/provider on errors or rate limits | Availability | Fallback model must also pass evals; prompts may need variants |
| **Specialist models** | Embedding, reranking, moderation, [OCR](../ai-glossary.md#ocr-optical-character-recognition) (Optical Character Recognition) models alongside the [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) | Cheaper and better at narrow jobs | More components to version |
| **Ensemble / judge** | Second model checks or scores the first | Quality on high-stakes outputs | Doubles cost; use selectively |

**How to implement**: put routing in an **AI gateway** (see [governance and control plane](./04-ai-governance-and-control-plane.md)) so applications call one endpoint and model choices are configuration, versioned and evaluated.

**Example — a two-step cascade with a validator** (Anthropic Python SDK; the model ids are current at the time of writing, and in production they would live in gateway config, not code):

```python
import json
import anthropic

client = anthropic.Anthropic()
SMALL, LARGE = "claude-haiku-5-5", "claude-opus-5-5"
ALLOWED = {"billing", "technical", "refund", "other"}

PROMPT = (
    "Classify the ticket into exactly one of: billing, technical, refund, other. "
    'Reply with JSON only: {"label": "...", "confident": true|false}\n\nTicket: '
)

def ask(model: str, ticket: str) -> dict | None:
    resp = client.messages.create(
        model=model,
        max_tokens=256,
        messages=[{"role": "user", "content": PROMPT + ticket}],
    )
    text = next((b.text for b in resp.content if b.type == "text"), "")
    try:
        out = json.loads(text)
    except json.JSONDecodeError:
        return None
    return out if out.get("label") in ALLOWED else None

def classify(ticket: str) -> str:
    out = ask(SMALL, ticket)                  # cheap first attempt
    if out and out.get("confident"):          # validator: schema OK + model says confident
        return out["label"]
    out = ask(LARGE, ticket)                  # cascade up only when needed
    return out["label"] if out else "other"   # safe default; log it for review
```

In production you would use the provider's structured-output mode to guarantee the JSON shape, and calibrate "confident" against an eval set rather than trusting the model's self-report alone.

### Worked example: cost and p95 latency of four topologies

*In this section*: a script that compares sending everything to a large model, everything to a small one, a router and a cascade, on 1,000 requests with real-looking prices. Change the numbers at the top to match your traffic.

```python
# routing_cost.py: cost and p95 latency per 1,000 requests for four topologies
import random
random.seed(7)
PRICE = {"small": (0.10, 0.50), "large": (2.00, 10.00)}   # $ per million input / output tokens (illustrative)
LAT   = {"small": 0.6, "large": 2.4}                       # median seconds per call (illustrative)
IN_TOK, OUT_TOK, N = 1_500, 300, 1_000
EASY_SHARE = 0.70          # share of traffic a small model handles well
ROUTER_ACC = 0.95          # router sends a request to the right model 95% of the time
CASCADE_ESCALATE = 0.20    # share of small-model answers that fail the validator and retry on large

def call_cost(m): i, o = PRICE[m]; return (IN_TOK * i + OUT_TOK * o) / 1e6
def latency(m): return LAT[m] * random.lognormvariate(0, 0.35)

def run(strategy):
    cost, lats = 0.0, []
    for _ in range(N):
        easy = random.random() < EASY_SHARE
        if strategy == "all large":
            path = ["large"]
        elif strategy == "all small":
            path = ["small"]
        elif strategy == "router":
            right = random.random() < ROUTER_ACC
            path = ["small"] if easy == right else ["large"]
        else:  # cascade: small first, escalate when the validator rejects it
            path = ["small", "large"] if (not easy or random.random() < CASCADE_ESCALATE) else ["small"]
        cost += sum(call_cost(m) for m in path)
        lats.append(sum(latency(m) for m in path))
    lats.sort()
    return cost, lats[int(0.95 * N)]

print(f"{'strategy':<10} {'$ per 1k req':>12} {'p95 s':>6}")
for s in ["all large", "all small", "router", "cascade"]:
    c, p = run(s)
    print(f"{s:<10} {c:>12.2f} {p:>6.1f}")
```

Output:

```text
strategy   $ per 1k req  p95 s
all large          6.00    4.2
all small          0.30    1.0
router             2.16    3.4
cascade            2.99    4.4
```

**What it shows**:
- **All small** is 20× cheaper than all large but gets the 30% hard requests wrong, so it is only an option if your evals say the small model is good enough for everything.
- **The router** cuts cost by about two-thirds and lowers p95 latency, because easy requests never touch the large model.
- **The cascade** costs more than the router and has the worst p95: escalated requests pay for **both** calls, one after the other. A cascade wins when you cannot predict difficulty up front but can check the answer cheaply.
- Prices are illustrative (they match Claude Haiku 5.5 and Sonnet 5.5 at the time of writing); check the provider's pricing page.

---

## Small Classifiers — What, Why, When

*In this section*: what a small classifier is, why it is often the best router, how to build one, and when not to. Read it if a large model is spending tokens on a simple labelling decision.

**What**: a small classifier is a model that picks **one label from a fixed list** — e.g., `billing / technical / refund / other`, or `invoice / contract / ID`. It never writes free text. Three common forms:

| Form | Example | Typical latency | Runs on |
|---|---|---|---|
| Classic [ML](../ai-glossary.md#ml-machine-learning) (Machine Learning) | Logistic regression or gradient boosting on TF-IDF (term frequency–inverse document frequency: word counts weighted by how rare each word is) features or embeddings | Microseconds | CPU |
| Small fine-tuned transformer | BERT (Bidirectional Encoder Representations from Transformers) / DeBERTa-sized model (~100M–400M parameters) trained on a few thousand labelled examples | ~5–20 ms | Modest GPU or CPU |
| Small LLM with constrained output | 1B–8B model forced to output exactly one label | Tens of ms | Single GPU |

**Why use one instead of a frontier LLM**:

| | Frontier LLM | Small classifier |
|---|---|---|
| Latency | 500 ms – several seconds | 1–20 ms |
| Cost per call | High (you pay per token) | Close to zero once it's running |
| Output | Free text you have to validate | Always one valid label plus a confidence score |
| Consistency | Can drift when the provider updates the model | Fixed weights that you version yourself |
| Where it runs | Usually the vendor's cloud | Anywhere, including on-prem or in-region |

On a **narrow task with labelled data**, a fine-tuned small model often matches or beats a big general model. Classification needs little reasoning; it needs *your* label definitions.

**When to use one**:
- The task is **high-volume, repetitive, with a fixed set of labels**: ticket routing, intent detection, document type, [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information) or toxicity flags, and the router itself in a model cascade.
- You have strict **latency** (e.g., sub-200 ms [p95](../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile)) or **cost** targets.
- You have labelled examples, or can create them by having a large LLM label a sample that humans then check (**distillation**).
- Data must stay **on-prem or in-region**.

**When not to use one**:
- Labels change often or new categories keep appearing. Prompting an LLM adapts faster than retraining.
- The decision needs real reasoning or long context, e.g., "does this contract clause breach our policy?"
- Volume is low, so paying per call is cheaper than training and running your own model.

**How — the confidence-triggered fallback pattern**:

```mermaid
flowchart LR
    REQ["Request"] --> SC["Small classifier<br/>label + confidence"]
    SC --> T{"Confidence ≥<br/>threshold?"}
    T -->|"yes (~90% of traffic)"| USE["Use label"]
    T -->|"no (~10%)"| LLM["Frontier LLM decides"]
    LLM --> USE
    LLM -.->|"human-checked labels"| DS[("Training data")]
    DS -.->|"periodic retrain"| SC
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Small classifier | A cheap model that returns a label and how confident it is |
| Confidence ≥ threshold? | Is the classifier sure enough to trust? |
| Use label | Accept the classifier's answer (most traffic) |
| Frontier LLM decides | Send unsure cases to a large language model |
| Training data | LLM answers, checked by people, become new training examples |
| Periodic retrain | The classifier is retrained on that data so it handles more cases itself |

1. **Set the threshold from eval data**, not by guessing: pick the confidence level at which the classifier's accuracy meets the task's bar, and check overall accuracy (classifier + escalations) still passes.
2. **Log every escalation.** Have humans check a sample of the LLM's labels and feed them back as training data, so over time the classifier handles more traffic.
3. **Watch the escalation rate.** A rising rate means traffic has drifted (new intents, new products) — retrain or add labels.
4. **Version it like any model**: register it, evaluate per segment, and roll it out through shadow and canary (see [LLMOps release pipeline](./06-llmops-release-evaluation-and-observability.md#the-release-pipeline--ci-gate-shadow-canary-promote)).

**Example — the classic-ML form with a confidence threshold** (scikit-learn; the training data would come from labelled tickets):

```python
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

texts  = ["I was charged twice", "App crashes on login", "Please refund my order", "..."]
labels = ["billing", "technical", "refund", "other"]

clf = make_pipeline(TfidfVectorizer(ngram_range=(1, 2)), LogisticRegression(max_iter=1000))
clf.fit(texts, labels)

THRESHOLD = 0.80  # chosen from a held-out eval set, not guessed

def route(ticket: str) -> tuple[str, str]:
    probs = clf.predict_proba([ticket])[0]
    best = probs.argmax()
    if probs[best] >= THRESHOLD:
        return clf.classes_[best], "classifier"
    return llm_classify(ticket), "llm-escalation"   # your frontier-LLM fallback; log these
```

Picking the threshold: on the eval set, compute accuracy for predictions above each candidate threshold (0.6, 0.7, 0.8, 0.9) and the share of traffic that would escalate. Choose the lowest threshold whose accuracy meets the bar; that gives the most traffic to the cheap path.

**Worked example**: 2M support tickets a month need routing into 12 queues with p95 under 200 ms. A frontier LLM meets the accuracy bar but costs ~25× more and misses the latency target. A fine-tuned DeBERTa classifier handles 90% of tickets above the confidence threshold in ~10 ms. The remaining 10% go to the LLM. Overall accuracy matches the LLM-only design at a fraction of the cost.

**Interview line**: "Use the cheapest model that passes this task's eval, and escalate only the uncertain cases" — not "always small" or "always frontier".

**Going deeper**: precision, recall, ROC and PR curves, choosing thresholds, calibration, training–serving skew and when gradient-boosted trees beat an LLM are on [Classic ML basics for AI engineers](./18-classic-ml-basics-for-ai-engineers.md).

---

## Prompt vs RAG vs Fine-Tuning

*In this section*: a decision diagram for choosing between better prompts, retrieval and fine-tuning, cheapest first. Use it when a model gets something wrong and you must pick the fix.

```mermaid
flowchart TD
    P{"What is wrong with<br/>the current output?"} -->|"Missing or outdated<br/>knowledge / private data"| RAG["RAG<br/>(retrieve at query time)"]
    P -->|"Wrong format, tone,<br/>or instructions ignored"| PR["Better prompt:<br/>instructions, examples,<br/>structured output"]
    PR --> E{"Still failing after<br/>good prompts + evals?"}
    E -- yes --> FT["Fine-tune<br/>(behaviour, style, narrow task,<br/>or distil to a smaller model)"]
    E -- no --> DONE["Ship"]
    P -->|"Needs actions or<br/>live data"| TOOLS["Tool calling / agent"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| What is wrong with the current output? | Start from the failure you see, not from a favourite technique |
| RAG | Retrieval-augmented generation: fetch the right documents at question time |
| Better prompt | Clearer instructions, examples and structured output |
| Still failing after good prompts + evals? | Only consider fine-tuning once prompts are measured and still fall short |
| Fine-tune | Train the model further on your examples to change behaviour or style |
| Tool calling / agent | Let the model call APIs for actions or live data |
| Ship | The prompt is good enough; release it |

| | Prompting | [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) | Fine-tuning |
|---|---|---|---|
| Fixes | Instructions, format, tone | Knowledge gaps, freshness, citations | Consistent behaviour, style, narrow skills, smaller-model distillation |
| Data needed | A few examples | Your documents | Hundreds to thousands of quality examples |
| Update speed | Instant | Re-index documents | Retrain |
| Cost | Lowest | Moderate (index + retrieval) | Training + hosting + re-evaluation |
| Explainability | High | High (citations) | Low |

**Why the order matters in exams**: fine-tuning to add facts is the classic wrong answer — facts change, fine-tuned knowledge is hard to update and cannot cite sources. Parameter-efficient methods ([LoRA](../ai-glossary.md#lora-low-rank-adaptation) (Low-Rank Adaptation), [QLoRA](../ai-glossary.md#lora-low-rank-adaptation) (quantised LoRA)) make fine-tuning cheaper but don't change this logic. (How LoRA works: instead of updating all of the model's weights, it freezes them and trains small "adapter" matrices added to some layers — often well under 1% of the parameter count — so training needs far less GPU memory and one base model can serve many adapters. QLoRA does the same on a 4-bit quantized base model.)

**Mini scenario**: "Our assistant gives outdated return-policy answers *and* its tone is too casual."
- Outdated policy → **knowledge** problem → RAG over the current policy documents (update by re-indexing, answers can cite the source).
- Casual tone → **behaviour** problem → system prompt with tone rules and two or three example replies; fine-tune only if that still fails on the eval.
- Fine-tuning the policy text in would be wrong: the next policy change means retraining, and the model cannot show where an answer came from.

**Going deeper**: methods, distillation maths, synthetic data and current provider options are on [Fine-tuning, distillation and synthetic data](./13-fine-tuning-distillation-and-synthetic-data.md).

---

## Cost Optimization Playbook

*In this section*: the order in which to cut an LLM bill, measured first and validated by evals. Use it as a checklist when cost is the problem.

1. **Measure first**: log tokens in/out, model, latency, cache hits and cost per request, per feature and per tenant.
2. **Set a budget per feature** and alert on cost per successful outcome (not just per call).
3. **Right-size the model** with an eval-backed bake-off; route easy traffic down.
4. **Cache**: provider prompt caching for stable prefixes; response caching (exact or semantic) for repeated questions where answers don't depend on the user.
5. **Trim context**: fewer, better chunks; summarize history; only the tools needed.
6. **Batch** offline work.
7. **Cap agents**: max steps, max tokens, and per-task spend limits enforced in the gateway.

---

## Anti-Patterns

*In this section*: common mistakes in model choice and cost control. Use it as a review checklist for a design.

- Using the largest model everywhere "to be safe."
- Choosing a model without an evaluation set.
- Self-hosting for low or spiky volume, paying for idle GPUs.
- Fine-tuning to inject facts that change.
- Hard-coding one provider's [SDK](../ai-glossary.md#sdk-software-development-kit) (Software Development Kit) across all services (no gateway, no fallback).
- Ignoring output tokens, which are the expensive side.
- Stuffing whole documents into context instead of retrieving.
- No per-tenant metering, so one customer's usage is invisible until the bill arrives.

---

## Interview Questions

*In this section*: questions interviewers ask about model choice and cost, with the key points of a good answer.

<details><summary>1. Your LLM bill tripled after launch. What do you do?</summary>

Break the cost down by feature, model and tenant before changing anything. The usual drivers are longer contexts (chat history, retrieved chunks), agent loops that make many calls, or one heavy tenant. Then fix the driver: route easy requests to a smaller model, cache stable prompt prefixes, trim context, cap agent steps, and check each change with evals so quality does not drop. See [Cost optimization playbook](#cost-optimization-playbook).
</details>

<details><summary>2. When would you self-host an open-weight model?</summary>

When data must not leave your environment, when steady high volume makes rented GPUs cheaper than per-token API prices, or when you need deep customisation (fine-tuned weights, custom serving). You also need a team that can run GPU (graphics processing unit) servers 24/7. Otherwise a hosted API is cheaper and faster to ship. See [Hosted API vs self-hosted](#hosted-api-vs-self-hosted-open-weight-models).
</details>

<details><summary>3. How do you estimate monthly cost?</summary>

Requests per month × (input tokens × input price + output tokens × output price), then adjust for the share of input served from the prompt cache and for work moved to the cheaper batch API. Use real token distributions from logs, not averages from a demo. See [Cost math — worked example](#cost-math--worked-example).
</details>

<details><summary>4. Prompt, RAG or fine-tune for "the bot doesn't know our latest policies"?</summary>

RAG (retrieval-augmented generation). This is a missing-knowledge problem: retrieve the current policy at question time so updates show up immediately. Fine-tuning changes behaviour and style, is slow to update, and can still produce outdated facts. See [Prompt vs RAG vs fine-tuning](#prompt-vs-rag-vs-fine-tuning).
</details>

<details><summary>5. Design for 99.9% availability across LLM providers.</summary>

Put a gateway in front of all model calls with health checks, timeouts and circuit breakers. Fail over to a second provider or region, with prompt variants for the fallback model that have passed your evals. Expect a cold prompt cache and different latency during failover, and test the fallback path regularly. See [Topology patterns](#topology-patterns--routing-cascades-fallback).
</details>

<details><summary>6. How do you cut latency for a chat assistant?</summary>

Stream tokens so the user sees output at once; use prompt caching to cut TTFT (time to first token); send simple turns to a smaller model; ask for shorter outputs; run retrieval and tool calls in parallel. Measure p95 latency per stage to find the real bottleneck first. See [Latency — what drives it](#latency--what-drives-it).
</details>

---

## Navigation

**Previous:** [Assessment playbook](./00-assessment-playbook.md) · **Next:** [Document parsing and ingestion architecture](./02-document-parsing-and-ingestion-architecture.md)

**Related:** [Performance and cost (CCA-F)](../cca-f-master-guide/14-performance-and-cost.md) · [Amazon Bedrock](../../05-aws/ai/01-amazon-bedrock.md)

## Further reading

*In this section*: outside documentation and write-ups for going deeper on inference servers, pricing and routing.

- [vLLM documentation](https://docs.vllm.ai/) (inference server)
- [Efficient Memory Management for LLM Serving with PagedAttention](https://arxiv.org/abs/2309.06180) (vLLM paper)
- [LoRA: Low-Rank Adaptation of Large Language Models](https://arxiv.org/abs/2106.09685) (paper)
- [QLoRA: Efficient Finetuning of Quantized LLMs](https://arxiv.org/abs/2305.14314) (paper)
- [FrugalGPT: How to Use LLMs While Reducing Cost](https://arxiv.org/abs/2305.05176) (paper on cascades)
- [RouteLLM: Learning to Route LLMs with Preference Data](https://arxiv.org/abs/2406.18665) (paper)
- [Claude docs: prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) (official docs)
- [Hugging Face Text Generation Inference](https://huggingface.co/docs/text-generation-inference/index) (inference server)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Models overview (Claude docs)](https://platform.claude.com/docs/en/models/overview) — current model families, context windows and pricing to compare tiers
- [Extended thinking (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/extended-thinking) — when to give the model a thinking budget, and how it interacts with tools and caching
- [Introducing the Message Batches API](https://claude.com/resources/articles/message-batches-api) — asynchronous bulk processing at a discount, and when it fits
- [Token counting (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/token-counting) — measuring a prompt before you send it, for budgets and routing

**OpenAI — useful to compare approaches**

- [Reasoning models (OpenAI docs)](https://developers.openai.com/api/docs/guides/reasoning) — reasoning effort, token costs and when a reasoning model is worth it
- [Latency optimization (OpenAI docs)](https://developers.openai.com/api/docs/guides/latency-optimization) — seven principles: fewer tokens in and out, fewer requests, parallelise, stream
- [Supervised fine-tuning and distillation (OpenAI docs)](https://developers.openai.com/api/docs/guides/distillation) — teaching a small model from a large one — how small classifiers are often built (note: OpenAI's self-serve fine-tuning API shut down on 15 December 2026; see [fine-tuning options](./13-fine-tuning-distillation-and-synthetic-data.md#provider-options-at-the-time-of-writing))
- [Moderation (OpenAI docs)](https://developers.openai.com/api/docs/guides/moderation) — a classifier endpoint for harmful content — an example of a small guard model

**Independent practitioners, papers and standards**

- [Hugging Face — Optimizing your LLM in production](https://huggingface.co/blog/optimize-llm) — quantisation, Flash Attention and KV-cache (key-value cache) tricks explained
- [vLLM documentation](https://docs.vllm.ai/en/latest/) — the popular open-source inference server (PagedAttention, prefix caching)
- [Leviathan et al. — Speculative decoding (paper)](https://arxiv.org/abs/2211.17192) — a small draft model speeds up a large one without changing outputs
