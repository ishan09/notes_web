# Caching for LLM Systems — Levels, Limits and Control

> **Before You Start**: [CCA-F context engineering](../cca-f-master-guide/08-context-engineering.md) covers the mechanics of Claude's prompt caching: breakpoints, [TTL](../ai-glossary.md#ttl-time-to-live) (Time To Live), the minimum prefix size, and what silently invalidates the cache. [CCA-F performance and cost](../cca-f-master-guide/14-performance-and-cost.md) covers the cost maths. This page is the **architect's map** of caching:
> - every **level** caching can happen at
> - **what** can and can't be cached at each level
> - **how much control** you have at each level
> - **when** caching pays off and **when** it hurts

**What you will be able to do after this page**

- Name the five caching levels in an LLM system and what each one reuses.
- Make provider prompt caching hit, and compare how much control each provider gives you.
- Explain self-hosted KV (key-value) and prefix caching, and why request routing decides its hit rate.
- Choose between exact and semantic response caches, and list what must never be cached.
- Work out when caching pays, version cache keys correctly and prove the cache works with metrics.

**How to read this page**: start with the diagram of the five levels; the level sections follow it in order. The sections after the levels (never cache, control matrix, break-even, invalidation, observability) apply to every level. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [The Caching Levels at a Glance](#the-caching-levels-at-a-glance)
2. [Level 1 — Provider Prompt (Prefix) Caching](#level-1--provider-prompt-prefix-caching)
3. [Provider Comparison — How Much Control You Get](#provider-comparison--how-much-control-you-get)
4. [Level 2 — Self-Hosted KV and Prefix Caching](#level-2--self-hosted-kv-and-prefix-caching)
5. [Level 3 — Response Caches (Exact and Semantic)](#level-3--response-caches-exact-and-semantic)
6. [Level 4 — Retrieval, Embedding and Tool Caches](#level-4--retrieval-embedding-and-tool-caches)
7. [Level 5 — Precompute and Batch](#level-5--precompute-and-batch)
8. [What You Must Never Cache](#what-you-must-never-cache)
9. [Control Matrix](#control-matrix)
10. [When Caching Pays — Break-Even Maths](#when-caching-pays--break-even-maths)
11. [Invalidation and Versioning](#invalidation-and-versioning)
12. [Observability — Proving the Cache Works](#observability--proving-the-cache-works)
13. [Anti-Patterns](#anti-patterns)
14. [Interview Questions](#interview-questions)

---

## The Caching Levels at a Glance

*In this section*: all five caching levels on one diagram, in the order a request meets them. Read it first; each later section is one level.

```mermaid
flowchart TB
    U["User request"] --> PC["Level 5 · Precomputed answer?<br/>FAQ, nightly batch output"]
    PC -->|miss| RC["Level 3 · Response cache<br/>exact or semantic, at app / gateway"]
    RC -->|miss| RET["Level 4 · Retrieval + embedding cache<br/>query → chunk IDs, text → vector"]
    RET --> TOOL["Level 4 · Tool-result cache<br/>deterministic read-only tools"]
    TOOL --> LLM{"Model call"}
    LLM -->|hosted API| PPC["Level 1 · Provider prompt cache<br/>reuses processed prefix"]
    LLM -->|self-hosted| KV["Level 2 · Serving-engine prefix / KV cache<br/>vLLM, SGLang"]
    PPC --> OUT["Response"]
    KV --> OUT
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Level 5 · Precomputed answer | Answers made in advance, e.g. a nightly batch |
| Level 3 · Response cache | Stored answers for exact or similar questions |
| Level 4 · Retrieval + embedding cache | Stored search results and vectors |
| Level 4 · Tool-result cache | Stored results of read-only tools that always return the same |
| Level 1 · Provider prompt cache | The API reuses the processed prompt prefix |
| Level 2 · Serving-engine prefix / KV cache | The same idea on your own servers (KV = key-value attention cache) |
| miss | Not found at this level, so go to the next |

| Level | What is cached | Where it lives | Saves | Main risk |
|---|---|---|---|---|
| **1. Provider prompt cache** | The model's processed state for a **prompt prefix** (not the answer) | Provider infrastructure | Input cost and time-to-first-token | Almost none to correctness; wasted write cost if not reused |
| **2. Self-hosted KV / prefix cache** | Attention key/value blocks for shared prefixes | [GPU](../ai-glossary.md#gpu-graphics-processing-unit) (Graphics Processing Unit) memory (and optionally CPU or disk) of your serving engine | GPU compute, [TTFT](../ai-glossary.md#ttft-time-to-first-token) (Time To First Token), throughput | Memory pressure; routing complexity |
| **3. Response cache** | The **final answer** for a request | Your app or AI gateway (Redis, etc.) | The whole model call | **Wrong, stale or leaked answers** |
| **4. Retrieval / embedding / tool caches** | Query embeddings, document embeddings, search results, tool outputs | Your app, vector DB, Redis | Embedding cost, search latency, [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) calls | Staleness after re-index or data change |
| **5. Precompute / batch** | Answers generated ahead of time | Database or CDN (Content Delivery Network) | Everything at request time | Staleness; only works for predictable questions |

**Key distinction**: Levels 1 and 2 cache **computation**, not the answer. The model still generates a fresh response, so correctness is unchanged. Level 3 caches **the answer itself**, so correctness, freshness and permissions become your responsibility.

---

## Level 1 — Provider Prompt (Prefix) Caching

*In this section*: how the model provider reuses the work for a repeated prompt prefix, what can be cached, and how to lay out a prompt so it hits.

> **Basics**: Claude's caching mechanics (breakpoints, TTL, minimum prefix, what invalidates the cache) are explained once in [CCA-F §8.3.1](../cca-f-master-guide/08-context-engineering.md#831-prompt-caching--the-highest-leverage-optimisation); this section compares providers and design choices.

**What**: when many requests start with the same tokens, the provider keeps the processed state of that **prefix** and reuses it. Examples of a shared prefix: the system prompt, tool definitions, few-shot examples, or a long document. You pay a reduced rate for cached input tokens, and time-to-first-token drops because the prefix isn't recomputed.

**Why it works**: a model processes input left to right. If the first 12,000 tokens are byte-identical to an earlier request, the work for those tokens is identical too.

**What can be cached** (the prefix, wherever it is byte-stable):
- Tool and function definitions
- System prompt, policies, output contract, few-shot examples
- Long documents, images or files that many questions refer to (document Q&A)
- Earlier conversation turns in chat and agent loops. History is stable once written, so each turn can reuse the previous turns.

**What can't be cached**:
- Anything **after the first changed byte**. A timestamp, request ID or user name early in the prompt breaks caching for everything after it.
- Prefixes **below the provider's minimum size**. The minimum varies by provider and even by model: OpenAI's automatic caching starts at 1,024 tokens, while on the Claude API it ranges from 512 to 4,096 tokens depending on the model at the time of writing. A prefix below the minimum silently doesn't cache: no error, just zero cached tokens in the usage report.
- The **output**. Prompt caching never returns a stored answer.
- Requests sent to a **different model**, or with settings that the provider includes in the cache key.

**How to design for it**:

```text
┌─ stable for everyone ───────────────┐  ← cache this (tools, system, policies, examples)
├─ stable per tenant / document ──────┤  ← cache this too (tenant config, the long doc)
├─ stable per conversation ───────────┤  ← earlier turns (cache incrementally)
└─ changes every request ─────────────┘  ← the question, timestamp, retrieved chunks
```

Order content from **most stable to least stable**. Put volatile values (time, user ID, trace ID) **at the end**, or in metadata instead of the prompt.

#### Worked example: explicit caching on the Claude API

A support bot sends the same 20,000-token policy manual with every question. Put a `cache_control` breakpoint on the **last stable block**; everything up to and including it (tools, then system) becomes the cached prefix, and the user's question comes after it.

```python
import anthropic

client = anthropic.Anthropic()
POLICY_MANUAL = open("policy_manual.md").read()   # ~20k tokens, identical on every request

def ask(question: str):
    response = client.messages.create(
        model="claude-opus-5-5",
        max_tokens=2000,
        system=[
            {"type": "text", "text": "You answer questions using only the policy manual."},
            {"type": "text", "text": POLICY_MANUAL,
             "cache_control": {"type": "ephemeral"}},          # breakpoint: 5-minute TTL
        ],
        messages=[{"role": "user", "content": question}],      # varies: after the breakpoint
    )
    u = response.usage
    print(u.cache_creation_input_tokens, u.cache_read_input_tokens, u.input_tokens)
    return response

ask("What is the refund window?")     # prints roughly: 20012  0      9   (cache write)
ask("Can I return opened items?")     # prints roughly: 0      20012  10  (cache read)
```

If the second call still shows `cache_read_input_tokens == 0`, something in the prefix changed between calls: a timestamp in the system text, a tool list in a different order, or a different model. Adding `ttl: "1h"` to `cache_control` gives the 1-hour lifetime at a higher write price.

**The same workload in money** (illustrative: $3 per million input tokens, write 1.25×, read 0.1×; check current pricing, and note that some newer models charge even less for reads):

```text
10,000 questions/day × 20,000-token prefix = 200M prefix tokens/day

No caching:          200M × $3/M                          = $600/day
With caching:        ~200M read × $3/M × 0.1              ≈ $60/day
                     + a few dozen writes per day (traffic gaps > 5 min) ≈ $4/day
                                                          ≈ $64/day  (~89% saving)
```

Steady traffic keeps the 5-minute entry warm, because every read resets its timer. Writes happen only after quiet gaps longer than the TTL.

**When to use**:
- A large stable prefix (thousands of tokens) reused **within the cache lifetime** (minutes).
- Multi-turn chat and agent loops, where the history grows every turn.
- Many questions over the same long document or codebase.

**When not to use, or when it won't help**:
- One-off requests or very low traffic: the cache expires before reuse and you only pay the write premium (where there is one).
- Short prompts below the minimum.
- Prompts where the large part changes on every request, such as each request retrieving different chunks into the middle of the prompt.

---

## Provider Comparison — How Much Control You Get

*In this section*: how Anthropic, OpenAI, Google, Amazon Bedrock and self-hosted engines expose prompt caching, and what you can and cannot control with each.

> Details change often. Check the provider's current docs before relying on numbers; the **shape** of the control is what matters for design questions.

| Provider (typical behaviour) | Activation | What you control | What you don't control |
|---|---|---|---|
| **Anthropic Claude API** | **Explicit**: mark cache breakpoints with `cache_control` (up to 4), or use automatic top-level caching | Where the breakpoints go; TTL choice (5-minute default, 1-hour option at a higher write cost); verify with `cache_creation_input_tokens` / `cache_read_input_tokens` | Eviction, physical placement |
| **OpenAI / Azure OpenAI** | **Automatic** for prompts above the minimum length; no code change | Prompt ordering; an optional cache-routing key hint on OpenAI; extended retention options on some models; verify with cached-token counts in usage | Whether a given request hits, exact retention, eviction |
| **Google Gemini** | **Implicit** (automatic on supported models) **and explicit** context caching | Explicit caches: you create the cached content, **set its TTL** and pay **storage per token per hour**, then reference it by name | Implicit cache hits |
| **Amazon Bedrock** | **Explicit** cache checkpoints on supported models (e.g., Claude, Nova) | Checkpoint placement; verify via usage metrics | Eviction; TTL beyond what the model supports |
| **Self-hosted ([vLLM](../ai-glossary.md#vllm), SGLang)** | Engine setting (e.g., vLLM automatic prefix caching, SGLang RadixAttention) | **Everything**: memory budget, eviction policy, CPU or disk offload, which replica gets which prefix | Nothing, beyond your hardware limits |

**What this means for design**:
- With **explicit** caching (Anthropic, Bedrock, Gemini explicit) you **decide** what is cached and can measure it precisely. Mistakes in placement silently cost money.
- With **automatic** caching (OpenAI, Gemini implicit) you only control **prompt ordering**, so stable-first ordering is the whole game.
- Provider caches are **scoped to your account, organisation or workspace**; other customers can't read them. The scope can be narrower than you expect: on the Claude API, caches are isolated per **workspace**, so the same prompt sent from two workspaces writes two separate entries. Check this before blaming the prompt for a low hit rate. You still shouldn't rely on the cache as a security boundary, and cached prefixes are processed data, so residency rules still apply to where the provider runs them.
- **Fallback across providers loses the cache.** If you fail over to a second provider, expect a cold cache and higher TTFT and cost during the incident.

---

## Level 2 — Self-Hosted KV and Prefix Caching

*In this section*: how an inference engine reuses attention state across requests on your own GPUs, and why the load balancer decides whether it hits. You only need this if you self-host.

**What**: while generating, every model keeps a **[KV cache](../ai-glossary.md#kv-cache-keyvalue-cache)**, the attention keys and values for tokens processed so far. Serving engines can **keep these blocks after a request ends** and reuse them for the next request with the same prefix. vLLM calls this automatic prefix caching; SGLang uses RadixAttention.

**Why it matters**: on self-hosted GPUs, prefix reuse raises throughput and cuts TTFT, often dramatically for chat, agents and shared system prompts.

**How it works, step by step**: the engine splits each prompt into fixed-size blocks of tokens (for example, 16 tokens) and hashes each block together with everything before it. When a new request arrives, it looks up those hashes. Every block that is already in GPU memory is reused, and prefill (the expensive pass over the input) runs only for the blocks after the first miss. A 4,000-token shared system prompt followed by a 50-token question means prefill for ~50 tokens instead of ~4,050. In vLLM this is the automatic prefix caching option (`--enable-prefix-caching`); recent versions turn it on by default, so check your version's docs.

**Why routing matters**: the cache lives in **one replica's** GPU memory. If a load balancer sprays requests round-robin across 8 replicas, each replica sees the prefix only 1 time in 8 and hit rates collapse. Prefix-aware routing (hash the prefix, send it to the same replica) restores them.

**Levers you control**:

| Lever | What it does | Trade-off |
|---|---|---|
| GPU memory fraction for KV | More room for cached prefixes | Less room for concurrent requests |
| Eviction policy (LRU-style: least recently used is evicted first) | Which prefixes survive | Popular prefixes should stay warm |
| **Prefix-aware routing** | Send requests with the same prefix to the same replica | Load imbalance if one prefix is very hot |
| KV offload to CPU or disk (e.g., LMCache) | Larger effective cache | Slower than GPU hits |
| Session stickiness | Keep a conversation on one replica | Harder autoscaling and failover |

**When not to bother**: very diverse prompts with no shared prefix, or memory-bound deployments where every gigabyte is needed for batch size.

---

## Level 3 — Response Caches (Exact and Semantic)

*In this section*: caching the final answer, by exact match or by similar meaning, and the correctness risk of each.

**What**: store the **final answer** and return it for a matching later request, skipping the model call entirely.

| Type | Match rule | Hit rate | Correctness risk |
|---|---|---|---|
| **Exact** | Hash of the normalised request (model, prompt version, parameters, input) | Low for free text; high for repeated system calls | Low, if the key includes every input that affects the answer |
| **Semantic** | Embedding similarity above a threshold | Medium | **High**: "refund policy for EU customers" ≈ "…for US customers" but the answers differ |

**How a semantic cache decides, and how it goes wrong**:

```text
Stored:   "What is the refund window for EU customers?"  -> "14 days ..."
Incoming: "What's the EU refund window?"                 similarity 0.96  -> HIT  (correct)
Incoming: "What is the refund window for US customers?"  similarity 0.95  -> HIT  (WRONG: US is 30 days)
Incoming: "How do I cancel my subscription?"             similarity 0.62  -> MISS (correct)
```

No threshold separates the first two incoming questions, because they differ by one word that changes the answer. That is why the fix is **scoping** (put `region=EU` in the key, so the US question can't match the EU entry), not a cleverer threshold.

**What can be cached**:
- Non-personalised, slowly changing answers: product FAQs, public policy text, documentation Q&A.
- Deterministic pipeline steps: classification of the same text, extraction from the same document.
- Expensive summaries of documents that don't change.

**What should not be cached**: see [What You Must Never Cache](#what-you-must-never-cache).

**How to make it safe**:
1. **The key must include everything that changes the answer**: tenant, user's permission scope, locale, model version, prompt version, index version, and normalised input.
2. **Normalise before hashing**: strip whitespace, timestamps and request IDs. This is the classic low-hit-rate bug.
3. **Semantic caches**: use a high similarity threshold and scope by tenant and locale. Exclude personalised, numeric or time-sensitive questions, and evaluate false-hit rate on real traffic before enabling it.
4. **TTL that matches data freshness**, plus explicit invalidation when sources, prompts or models change.
5. **Respect deletion and retention**: a cached answer is a copy of data, so erasure requests and retention limits apply.

**Where to put it**: at the **AI gateway**, so every app gets consistent keys, scoping and invalidation. Gateway products and libraries (e.g., LiteLLM proxy caching, Cloudflare AI Gateway caching, Redis-based semantic caches) provide this, but the key design is still yours.

---

## Level 4 — Retrieval, Embedding and Tool Caches

*In this section*: caching embeddings, search results and tool calls, with the key and the invalidation rule for each.

| Cache | Key | Value | Invalidate when |
|---|---|---|---|
| **Document embedding cache** | Content hash + embedding model version | Vector | Embedding model changes; content changes (new hash) |
| **Query embedding cache** | Normalised query + embedding model version | Vector | Embedding model changes |
| **Retrieval result cache** | Query + filters (**including the user's [ACL](../ai-glossary.md#acl-access-control-list) (Access Control List) scope**) + index version | Chunk IDs and scores | Index version changes; documents updated or deleted |
| **Reranker score cache** | Query + chunk ID + reranker version | Score | Reranker or chunk changes |
| **Tool-result cache** | Tool name + normalised arguments + caller scope | Result | TTL matching the source's freshness |

**Why the content hash matters**: re-ingestion often re-processes unchanged documents. Keying embeddings on the content hash means only **changed** chunks are re-embedded. This is one of the biggest cost savers in ingestion pipelines.

**Never cache write tools**: only **read-only, deterministic** tools are candidates. Caching `create_refund` would silently skip real actions or replay old results.

---

## Level 5 — Precompute and Batch

*In this section*: generating answers before anyone asks, and when that is better than any cache.

**What**: generate answers **before** anyone asks, for example a nightly summary of every account or answers to the top 500 FAQs. Store them and serve them from the database or CDN.

**When**: predictable questions, results that are acceptable if they are hours old, and non-interactive workloads. Batch APIs typically cost much less than real-time calls, often around half.

**When not**: long-tail questions, real-time data, personalised answers that change with each interaction.

---

## What You Must Never Cache

*In this section*: the cases where a cache leaks data or serves wrong answers, and what to do instead. Read it before you turn any response cache on.

| Never cache… | Why | Instead |
|---|---|---|
| Answers **across permission boundaries** (key without tenant or ACL scope) | Leaks one user's data to another | Include tenant and entitlements in the key, or don't cache |
| **Personalised** answers in a shared cache | Wrong user gets them | Per-user cache only, or none |
| **Time-sensitive values**: balances, prices, stock, status | Stale answers are wrong answers | Live tool calls; short TTL only if the business accepts it |
| **Side-effecting tool calls** (writes, payments, emails) | Skips or replays real actions | Idempotency keys, not caching |
| **Safety-critical or regulated decisions** without full re-evaluation | Audit trail must reflect *this* decision's inputs | Recompute and log; cache only intermediate read-only steps |
| Outputs where **variety** is the point (creative generation) | Users get the same answer repeatedly | No response cache |
| Responses generated **before** a model, prompt or index change | Old behaviour leaks into the new release | Version everything in the key |
| Data under **erasure or short retention** obligations, without a purge path | Compliance breach | Retention-aware cache with delete propagation |

Provider prompt caching (Level 1) is generally **safe** for all of these, because it caches computation and not answers. The caveats are residency and the reminder not to put secrets in prompts.

---

## Control Matrix

*In this section*: every level side by side: who decides, the key, expiry, eviction, invalidation and visibility. Use it as a one-page summary.

| Level | Who decides what's cached | Key | TTL | Eviction | Invalidation | Visibility |
|---|---|---|---|---|---|---|
| Provider prompt cache | You (explicit) or provider (automatic) | Exact byte prefix (+ model) | Provider-defined; some options | Provider | Change the prefix | Cached-token counts in usage |
| Self-hosted KV / prefix | Engine, tuned by you | Token-block hashes | Memory-bound | **You configure** | Restart or evict; automatic on prefix change | Engine metrics (hit rate) |
| Response cache | **You** | **You design it** | **You** | **You** | **You** (version bumps, events) | **You** instrument it |
| Retrieval / embedding / tool | **You** | **You** (include versions and scope) | **You** | **You** | Re-index, data events | **You** |
| Precompute | **You** | Question ID | Refresh schedule | — | Regenerate | **You** |

**Summary**: going **down the stack** toward the provider, you get **less control but less correctness risk**. Going **up the stack** toward the app, you get **more control and more correctness risk**.

---

## When Caching Pays — Break-Even Maths

*In this section*: the arithmetic that says whether a cache saves money, with worked numbers. Use it before you argue for or against caching.

**Provider prompt cache** with illustrative multipliers: a cache write costs 1.25× normal input and a cache read costs 0.1×. These are the Claude API's usual multipliers for the 5-minute TTL at the time of writing; the 1-hour TTL write is 2×, and some newer models charge even less for reads, which only makes caching pay off sooner.

```text
N uses of the same prefix (P tokens):

  without cache:  N × P × 1.0
  with cache:     P × 1.25 + (N − 1) × P × 0.1

  N = 1  → 1.00 vs 1.25   (caching loses)
  N = 2  → 2.00 vs 1.35   (caching wins)
  N = 10 → 10.0 vs 2.15   (~78% saving)
```

With a longer-TTL option that has a higher write premium (e.g., 2×), break-even moves to about the **third** use. Choose a longer TTL only when reuse gaps are longer than the default lifetime.

**Response cache**: worth it when `hit rate × cost per call` exceeds the cost of running the cache plus the **expected cost of wrong hits**. For semantic caches the second term often dominates.

**Quick decision**:

```mermaid
flowchart TD
    Q["Same large prefix reused<br/>within minutes?"] -->|yes| PCY["Use provider prompt cache<br/>stable-first ordering"]
    Q -->|no| N1["Prompt cache won't pay"]
    PCY --> R{"Same question, same answer<br/>for everyone, slow-changing?"}
    N1 --> R
    R -->|yes| RCY["Add exact response cache<br/>versioned + scoped key"]
    R -->|"similar, not identical"| SEM{"False-hit cost low<br/>and measured?"}
    SEM -->|yes| SC["Semantic cache, high threshold,<br/>tenant + locale scoped"]
    SEM -->|no| NO["No response cache"]
    R -->|no| NO
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Same large prefix reused within minutes? | Will the provider's prompt cache get hits? |
| Use provider prompt cache | Put stable content first so the prefix is identical |
| Exact response cache | Store whole answers keyed by the exact question, with version and scope in the key |
| False-hit cost low and measured? | Can you afford a wrong cached answer, and have you measured how often it happens? |
| Semantic cache | Reuse answers for similar questions, with a strict similarity threshold |
| No response cache | Call the model every time |

### Worked example: break-even table and a semantic-cache false hit

*In this section*: a script that prints the prompt-cache saving for 1 to 100 uses of the same prefix, then shows a semantic cache returning the wrong answer to questions that look similar.

```python
# cache_maths.py: (1) prompt-cache break-even, (2) why a semantic cache can return the wrong answer
import math, re
from collections import Counter

# 1. Cost of sending the same P-token prefix N times within the cache lifetime, in units of P input tokens
WRITE, READ = 1.25, 0.10          # illustrative multipliers for the 5-minute cache (check current pricing)
print("uses  no cache  with cache  saving")
for n in [1, 2, 3, 10, 100]:
    plain, cached = n * 1.0, WRITE + (n - 1) * READ
    print(f"{n:>4}  {plain:>8.2f}  {cached:>10.2f}  {1 - cached / plain:>6.0%}")

# 2. Semantic cache: reuse an answer when a new question is "similar enough" to a cached one
def vec(t): return Counter(re.findall(r"[a-z']+", t.lower()))
def cosine(a, b):
    a, b = vec(a), vec(b); dot = sum(a[w] * b[w] for w in a)
    return dot / (math.sqrt(sum(v * v for v in a.values())) * math.sqrt(sum(v * v for v in b.values())))

cached_q, cached_a = "How do I cancel my order?", "Go to Orders > Cancel."
THRESHOLD = 0.80
print()
for q in ["How can I cancel my order?", "How do I not cancel my order?", "How do I cancel my subscription?"]:
    s = cosine(cached_q, q)
    print(f"{s:.2f}  {'HIT -> ' + cached_a if s >= THRESHOLD else 'miss -> call the model':<32} | {q}")
```

Output:

```text
uses  no cache  with cache  saving
   1      1.00        1.25    -25%
   2      2.00        1.35     32%
   3      3.00        1.45     52%
  10     10.00        2.15     78%
 100    100.00       11.15     89%

0.83  HIT -> Go to Orders > Cancel.    | How can I cancel my order?
0.93  HIT -> Go to Orders > Cancel.    | How do I not cancel my order?
0.83  HIT -> Go to Orders > Cancel.    | How do I cancel my subscription?
```

**What it shows**:
- One use loses 25% (you pay the write premium for nothing); from the second use caching wins, and at 100 uses it saves 89%.
- The semantic cache matched all three questions above the 0.80 threshold, but only the first should reuse the answer: "not cancel" means the opposite, and a subscription is a different flow. A word-count similarity stands in for an embedding model here; real embeddings also give high scores to negations and near-topics. That is why semantic caches need a high threshold, a measured false-hit rate and scoping, and should be off for account and money questions.

---

## Invalidation and Versioning

*In this section*: the rule that every cache key includes the version of everything that produced the value, with an example key.

**The rule**: every cache key includes the **version of everything that produced the value**.

```text
response_key = hash(
    tenant, permission_scope, locale,
    model_id, prompt_version, index_version, tool_schema_version,
    normalised_input
)
```

- **Release = new key space.** Bumping any version naturally misses the old entries. Nothing stale leaks into the new release, and rollback finds the old entries still warm.
- **Event-driven invalidation** for data changes, such as a document update or deletion: purge the affected retrieval and response entries.
- **Cache poisoning**: a bad answer in a shared cache is served to everyone. Gate writes to the response cache behind validation and evaluation checks, and make it easy to purge by key prefix.

---

## Observability — Proving the Cache Works

*In this section*: the metrics that show a cache is healthy, and what each one means when it is wrong.

| Metric | Healthy signal | If it's wrong |
|---|---|---|
| Provider cached-token ratio (`cache_read` / total input) | High and stable for repeated prefixes | Something volatile in the prefix: diff two rendered prompts |
| Cache write vs read counts | Reads ≫ writes | Low traffic or the TTL is too short; you're paying write premiums for nothing |
| Response-cache hit rate | Matches the repetition seen in logs | Key includes volatile tokens |
| **False-hit rate** (semantic) | Near zero on a sampled eval | Raise the threshold, narrow the scope, or disable |
| Stale-hit rate | Within the business tolerance | TTL too long; missing invalidation events |
| TTFT p50/p95 with vs without hit | Clear gap | The cache isn't on the hot path |

---

## Anti-Patterns

*In this section*: the mistakes that make caches miss or leak. Use it to review a design.

- A timestamp or user ID at the top of the system prompt.
- Tool definitions rebuilt in a different order on every request.
- A semantic cache without a tenant or permission scope.
- Caching answers that contain balances, prices or statuses.
- No model, prompt or index version in the response-cache key.
- Caching side-effecting tool calls.
- Long-TTL prompt caching for traffic that never repeats.
- Assuming the cache survives a provider failover.
- Never checking cached-token usage fields: "we enabled caching" without proof.

---

## Interview Questions

*In this section*: questions interviewers ask about caching. Try to answer each using the sections above.

<details><summary>1. Prompt caching vs response caching: what does each store, and which one can make answers wrong?</summary>

A prompt cache stores the model's processed state for a repeated prompt prefix; the model still generates a fresh answer, so correctness does not change. A response cache stores whole answers and returns them without calling the model, so it can serve a stale or wrong answer (a false hit). See [Level 1](#level-1--provider-prompt-prefix-caching) and [Level 3](#level-3--response-caches-exact-and-semantic).
</details>

<details><summary>2. Your prompt cache hit rate is zero. What are the first three things you check?</summary>

1) Something volatile (timestamp, request ID, user name) sits before the cache breakpoint, so the prefix is never identical. 2) The prefix is below the provider's minimum cacheable length, or the breakpoint is missing. 3) Requests arrive further apart than the cache lifetime, or come from different workspaces. Check `cache_read_input_tokens` in usage. See [Observability](#observability--proving-the-cache-works).
</details>

<details><summary>3. When does prompt caching cost more than it saves?</summary>

When a prefix is used only once before it expires: you pay the write premium (about 1.25× input) with no reads. With the default lifetime it pays off from the second use; with a longer lifetime and a 2× write it needs about three uses. Low traffic and one-off prompts lose. See [When caching pays](#when-caching-pays--break-even-maths).
</details>

<details><summary>4. Compare the control you have over caching with Anthropic, OpenAI, Gemini and self-hosted vLLM.</summary>

Anthropic: explicit breakpoints you place, with a choice of lifetime. OpenAI: automatic, you control only prompt ordering. Gemini: implicit caching plus explicit caches with a TTL (time to live) and storage fee. Self-hosted vLLM: full control of memory, eviction and routing. See [Provider comparison](#provider-comparison--how-much-control-you-get).
</details>

<details><summary>5. Design a response-cache key for a multi-tenant RAG assistant.</summary>

Hash the normalised question together with tenant, permission scope, locale, prompt version, model ID and index version. Tenant and scope stop answers leaking across permission boundaries; versions stop old answers surviving a release. See [Invalidation and versioning](#invalidation-and-versioning).
</details>

<details><summary>6. Why should a semantic cache be off by default for financial or account questions?</summary>

Two questions can be very similar in wording but need different answers ("my balance" for two different users, or two account types), and a false hit there is costly and may leak personal data. Answers also change quickly. Use exact caching of public facts only, or no response cache. See [What you must never cache](#what-you-must-never-cache).
</details>

<details><summary>7. How do you make sure a new prompt release never serves answers cached from the old one?</summary>

Put the prompt version (and model and index versions) in the cache key, so a new release starts with fresh keys; old entries simply expire. See [Invalidation and versioning](#invalidation-and-versioning).
</details>

<details><summary>8. Which tool calls can be cached, and which never?</summary>

Cache deterministic, read-only tools whose data changes slowly (a product catalogue, exchange rates for a few minutes), with a TTL that matches freshness. Never cache tools with side effects (payments, sending email) or per-user live data without user scope. See [Level 4](#level-4--retrieval-embedding-and-tool-caches).
</details>

---

## Navigation

**Previous:** [Eval tools landscape](./09-evals-tools-landscape.md)

**Related:** [CCA-F context engineering (prompt caching mechanics)](../cca-f-master-guide/08-context-engineering.md) · [CCA-F performance and cost](../cca-f-master-guide/14-performance-and-cost.md) · [LLMOps — caching that actually hits](./06-llmops-release-evaluation-and-observability.md#caching-that-actually-hits) · [Model topology and inference economics](./01-model-topology-and-inference-economics.md)

---

## Further reading

*In this section*: provider and inference-engine documentation on caching.

- [Claude docs — Prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)
- [OpenAI — Prompt caching](https://platform.openai.com/docs/guides/prompt-caching)
- [Azure OpenAI — Prompt caching](https://learn.microsoft.com/en-us/azure/ai-foundry/openai/how-to/prompt-caching)
- [Google Gemini — Context caching](https://ai.google.dev/gemini-api/docs/caching)
- [Amazon Bedrock — Prompt caching](https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-caching.html)
- [vLLM — Automatic prefix caching](https://docs.vllm.ai/en/latest/features/automatic_prefix_caching.html)
- [SGLang: Efficient Execution of Structured Language Model Programs (RadixAttention)](https://arxiv.org/abs/2312.07104)
- [LMCache (GitHub)](https://github.com/LMCache/LMCache)
- [Redis — LLM semantic caching with RedisVL](https://redis.io/docs/latest/develop/ai/redisvl/user_guide/llmcache/)
- [Cloudflare AI Gateway — Caching](https://developers.cloudflare.com/ai-gateway/features/caching/)
- [GPTCache (GitHub)](https://github.com/zilliztech/GPTCache)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Prompt caching with Claude (announcement)](https://claude.com/resources/articles/prompt-caching) — use cases and the cost / latency numbers behind caching
- [Token counting (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/token-counting) — measuring a prompt before you send it, for budgets and routing

**OpenAI — useful to compare approaches**

- [Prompt Caching 101 (OpenAI Cookbook)](https://developers.openai.com/cookbook/examples/prompt_caching101) — worked examples of structuring prompts for cache hits
- [Prompt Caching 201 (OpenAI Cookbook)](https://developers.openai.com/cookbook/examples/prompt_caching_201) — routing, cache keys and measured TTFT (time to first token) gains
- [Latency optimization (OpenAI docs)](https://developers.openai.com/api/docs/guides/latency-optimization) — seven principles: fewer tokens in and out, fewer requests, parallelise, stream

**Independent practitioners, papers and standards**

- [Google Cloud — Context caching overview](https://cloud.google.com/vertex-ai/generative-ai/docs/context-cache/context-cache-overview) — explicit, TTL-based caching — a different control model to compare
- [Kwon et al. — PagedAttention / vLLM (paper)](https://arxiv.org/abs/2309.06180) — how KV-cache (key-value cache) memory management raises serving throughput
- [Eugene Yan — Patterns for building LLM-based systems & products](https://eugeneyan.com/writing/llm-patterns/) — evals, RAG (retrieval-augmented generation), fine-tuning, caching, guardrails, defensive UX and feedback in one catalogue
