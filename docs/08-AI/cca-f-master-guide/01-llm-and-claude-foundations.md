# 01 — LLM and Claude Foundations

> **Domain mapping:** cross-cutting. Nothing here is a domain on its own, but every domain assumes it.
> If you are an experienced backend engineer, the mental model to install is: *an [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) is a stateless,
> non-deterministic, token-billed function whose input is a string and whose output is a probability
> distribution you sample from.* Everything else follows.

---

**Chapter map** — this is a long chapter, so jump to the part you need:

| Section | What it covers |
|---|---|
| [1.1 Large language model fundamentals](#11-large-language-model-fundamentals-general-llm) | How a large language model works, from training to tokens, context, attention and sampling, how text is generated (autoregressive models and the alternatives), and foundation models and reinforcement learning, at the depth an architect needs. |
| [1.2 Claude model fundamentals](#12-claude-model-fundamentals-claude-specific) | The Claude model families and their features: adaptive thinking, documents and images, tools, streaming and versioning. |
| [1.3 Model selection](#13-model-selection-architecture--claude-specific) | How to choose a model, the difference between fallback, routing and cascading, and when not to use an LLM at all. |
| [1.4 LLM failure modes](#14-llm-failure-modes-general-llm-with-claude-specific-notes) | The ways LLMs fail, mapped from symptom to cause to fix, with the three that dominate agent scenarios. |

**Quick lookup: I need to…**

| I need to… | Go to |
|---|---|
| Understand tokens, context windows and why output costs more | [§1.1.3](#113-tokens-and-tokenisation) |
| Explain temperature and why the same prompt gives different answers | [§1.1.6](#116-sampling-temperature-top-p-determinism) |
| Explain "autoregressive" and its alternatives (diffusion, encoders) | [§1.1.8](#118-how-text-is-generated-autoregressive-models-and-the-alternatives) |
| Explain foundation models, RLHF, RLVR and reward hacking | [§1.1.9](#119-foundation-models-and-reinforcement-learning) |
| Choose between Opus, Sonnet and Haiku | [§1.3.1](#131-the-selection-axes) |
| Tell fallback, routing and cascading apart | [§1.3.3](#133-fallback-routing-and-cascading--three-different-things) |
| Use adaptive thinking and effort | [§1.2.2](#122-reasoning-adaptive-thinking-and-effort) |
| Decide when not to use an LLM at all | [§1.3.5](#135-when-not-to-use-an-llm-at-all) |

After the last numbered section, the chapter ends with key takeaways, things to memorise, common mistakes and scenario questions for revision.

---

## 1.1 Large language model fundamentals **[General LLM]**

*In this section*: how a large language model works, from training to tokens, context, attention and sampling, how it generates text one token at a time, and how foundation models are post-trained with reinforcement learning, at the depth an architect needs.

### 1.1.1 What an LLM actually is

**Definition.** A large language model is a neural network trained to predict the next token in a sequence,
given all previous tokens. That is the entire objective. "Reasoning", "instruction following" and "tool use"
are *emergent behaviours* of that objective plus post-training, not separate mechanisms.

**Why it matters architecturally.** Because the model is a next-token predictor:

- It has **no persistent state**. Every call is a pure function of the bytes you send.
- It has **no ground truth oracle**. It produces the most plausible continuation, which is why hallucination is
  a *design condition*, not a bug you can patch out.
- It has **no execution capability**. It cannot call your database. It can only emit text that your harness
  interprets as a request to call your database. This is the single most important fact behind tool use (§05).

```
        ┌──────────────────────────────────────────────┐
        │           Your harness (you own this)        │
        │                                              │
        │  state ──▶ prompt assembly ──▶ [ LLM ] ──▶ parse ──▶ act
        │    ▲                                              │
        │    └──────────────── result ──────────────────────┘
        └──────────────────────────────────────────────┘

The LLM is the *only* box you do not control. Everything reliable in an
LLM system lives in the boxes around it.
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| harness | All the code around the model that you write and own (orchestrator, app layer) | [§1.1.1](./01-llm-and-claude-foundations.md#111-what-an-llm-actually-is) |
| state | What the system remembers between calls: conversation history, task progress | [ch. 2 §2.4.1](./02-claude-api-fundamentals.md#241-the-stateless-model) |
| prompt assembly | Building the request: system prompt, history, retrieved context, task (context construction) | [ch. 8 §8.2.1](./08-context-engineering.md#821-what-to-include-what-to-exclude), [ch. 3 §3.1.2](./03-prompt-engineering.md#312-canonical-prompt-structure-claude-specific-convention) |
| LLM | The model; the only box you do not control | [glossary](../ai-glossary.md#llm-large-language-model) |
| parse | Turning model output into data your code can trust (structured output, validation) | [ch. 4 §4.1.1](./04-structured-outputs.md#411-the-problem-structured-output-solves) |
| act | Executing tool calls / side effects the model requested (tool execution) | [ch. 5 §5.1.5](./05-tool-use.md#515-the-execution-lifecycle) |
| result | Tool output fed back to the model as the next input (tool_result) | [ch. 5 §5.6.1](./05-tool-use.md#561-the-is_error-contract) |

### 1.1.2 The training pipeline

| Stage | What happens | Architectural consequence |
|---|---|---|
| **Pretraining** | Next-token prediction over a very large corpus. Produces a base model with broad world knowledge but no notion of "being helpful". | Explains the **knowledge cutoff**. Anything after the cutoff must arrive via context ([RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), tools, web search) — never assume the model knows it. |
| **Instruction tuning / [SFT](../ai-glossary.md#sft-supervised-fine-tuning)** | Supervised fine-tuning on (instruction, good response) pairs. | This is why a system prompt works at all. It is a *learned convention*, not a hard-coded channel ([explained below](#why-a-system-prompt-works-at-all)). |
| **[RLHF](../ai-glossary.md#rlhf-reinforcement-learning-from-human-feedback) (Reinforcement Learning from Human Feedback) / preference optimisation** | The model is optimised against a reward signal derived from human (or AI) preference comparisons. Variants: PPO-style (Proximal Policy Optimisation) RLHF, [DPO](../ai-glossary.md#dpo-direct-preference-optimisation) (Direct Preference Optimisation), and **[Claude-specific]** Constitutional AI / RLAIF (Reinforcement Learning from AI Feedback), where a written set of principles supplies part of the preference signal. | Explains refusals, hedging, and "safety" behaviour. Also explains why the same prompt can behave differently across model versions — the preference model changed. |
| **Inference** | Forward pass, sample a token, append, repeat. | This is what you pay for and what you wait for. Output tokens are generated **serially**; input tokens are processed in **parallel**. Hence output tokens cost ~5× input and dominate latency. |

> **Why an architect cares:** the input/output asymmetry is the root of almost every cost and latency decision in
> §14. A 50 000-token prompt with a 200-token answer is *cheap and fast*. A 500-token prompt with a
> 20 000-token answer is *expensive and slow*. Prompt size mostly costs money; output size costs money **and**
> wall-clock time.

#### Why a system prompt works at all

**What the sentence means:** the model has no special, protected input for the system prompt. Claude follows the
system prompt because it was **trained** to, not because the software forces it to.

**What actually happens.** When you send a request, the system prompt, the user messages and any tool results
are all turned into **one long sequence of tokens**. Special marker tokens separate the parts, roughly like this:

```text
[system]    You are a support bot. Never give refunds over $100. [/system]
[user]      Hi, I need a refund of $500. [/user]
[assistant] ...
```

The model reads that whole sequence the same way it reads any text. Nothing inside it routes the system part
through a privileged channel the way an operating system enforces permissions.

```mermaid
flowchart LR
    S["System prompt"] --> T["One token sequence"]
    U["User message"] --> T
    R["Tool results and documents"] --> T
    T --> M["Model"]
    M --> O["Output"]
    TR["Training: SFT and RLHF"] -.->|"taught: system text sets the rules"| M
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| One token sequence | The single stream of tokens the model reads; all inputs are mixed into it |
| Training: SFT and RLHF | Instruction tuning ([SFT](../ai-glossary.md#sft-supervised-fine-tuning), supervised fine-tuning) and [RLHF](../ai-glossary.md#rlhf-reinforcement-learning-from-human-feedback) (Reinforcement Learning from Human Feedback) — where the "obey the system prompt" habit comes from |

**Why it works anyway.** During training the model saw huge numbers of examples where text in the system
position set the rules and the best answer obeyed them, even when the user pushed back. It **learned the
pattern** "system-slot text sets the rules and outranks user text". That is the *learned convention*.

A **hard-coded channel** would be enforced by code, outside the model. A database permission is one example: a
user without access simply cannot read the table, however they phrase the request. The system prompt is not
like that.

**An analogy.**

- **Hard-coded channel:** a locked door. Without the key you cannot get in, whatever you say.
- **Learned convention:** a well-trained employee told "don't let visitors into the server room". They almost
  always comply, but a clever enough story ("I'm from IT, it's urgent") can sometimes talk them out of it.

**Why this matters for you as an engineer.**

1. **System prompts are strong but not guaranteed.** The model usually follows them, but they are not a
   security boundary.
2. **Prompt injection is possible.** Text in a user message, a retrieved document or a tool result can
   sometimes override instructions, because to the model it is all just tokens. See
   [prompt injection](../ai-glossary.md#prompt-injection) and [ch. 13](./13-security.md).
3. **Anything that must hold goes in code.** For the "$100 refund limit", the system prompt *tells* the model
   the rule, and the refund tool itself must *also* reject amounts over $100 — only that check is guaranteed:

```python
def issue_refund(order_id: str, amount: float) -> dict:
    # Enforced in code: holds even if the model was talked into calling it with $500.
    if amount > 100:
        return {"is_error": True, "content": "Refunds over $100 need human approval."}
    return payments.refund(order_id, amount)
```

> **Rule of thumb:** use the prompt to *guide* behaviour; use code to *enforce* it. The same applies to
> permissions, PII (personally identifiable information) filtering and spending limits.

**Worked example (illustrative prices: $2 per million input tokens, $10 per million output tokens — a Sonnet-tier
rate at the time of writing; check the current pricing page):**

| Request | Input cost | Output cost | Total | Time feel |
|---|---|---|---|---|
| 50 000-token prompt, 200-token answer | 50 000 × $2/1M = **$0.100** | 200 × $10/1M = $0.002 | ≈ $0.10 | Fast — the prompt is read in parallel, only 200 tokens are generated one by one |
| 500-token prompt, 20 000-token answer | 500 × $2/1M = $0.001 | 20 000 × $10/1M = **$0.200** | ≈ $0.20 | Slow — 20 000 tokens generated one after another (often tens of seconds or more) |

The second request has 1% of the input but costs twice as much and takes far longer. When you need to save time,
shorten the *output* first.

### 1.1.3 Tokens and tokenisation

**Definition.** A [token](../ai-glossary.md#token) is a sub-word unit produced by a BPE-style (byte-pair encoding) tokenizer: common words
become one token, rarer words are split into pieces, and every piece maps to an integer ID the model reads.
For example, a word like `tokenisation` may be split into something like `token` + `isation`, while `the` is a
single token (the exact split depends on the tokenizer). Rough English
heuristic: **1 token ≈ 4 characters ≈ 0.75 words**. Code, [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation), non-Latin scripts and UUIDs tokenise far worse
(JSON punctuation and base64 can approach 1 token per 1–2 characters).

**[Claude-specific]** Anthropic's tokenizer is *not* OpenAI's. **Never estimate Claude token counts with
`tiktoken`.** Use the token counting endpoint:

```python
from anthropic import Anthropic
client = Anthropic()

count = client.messages.count_tokens(
    model="claude-opus-5-5",
    system=SYSTEM_PROMPT,
    tools=TOOLS,
    messages=messages,
)
print(count.input_tokens)   # free; same tokenizer as the real request; a close estimate of the real count
```

**[Claude-specific]** The tokenizer has changed across model generations (Opus 4.7 introduced a new tokenizer
carried forward by Opus 4.8, Opus 5, Opus 5.5 and the Fable 5 family; Anthropic's migration notes say the Opus 4.7
tokenizer can use roughly 1×–1.35× as many tokens for the same text as older models). If you migrate models, **re-baseline your token budgets** —
a prompt that fit before may not fit now, and per-request cost can shift even at identical pricing.

**Practical failure this causes.** Teams size their chunking, their context budget and their cost model on an
estimate, ship, and discover a 30% cost overrun. Count tokens; do not estimate.

#### Counting tokens: before the call vs after the call

There are **two** places to get Claude token counts, and they answer different questions.

**1. Before the call — the token counting endpoint.** `POST /v1/messages/count_tokens`
(`client.messages.count_tokens(...)` in the SDK). You send the same body you would send to `messages.create`
(model, system prompt, messages, tools, images, PDFs); the model generates nothing and you get back only
`{"input_tokens": 48213}`.

- **Use it to:** check that a large document fits the context window before sending it, estimate cost up
  front, decide whether to chunk or use RAG, and check that a prefix is long enough to be prompt-cached.
- **Pass the `model`:** counts belong to that model's tokenizer.
- **Limits:** it counts **input only** — output tokens cannot be known until the model writes them, so you
  cap them with `max_tokens`. Anthropic describes the result as an **estimate**: the real request can differ
  by a small amount. It is free to call but has its own rate limit.

**2. After the call — `usage` in every response.** Every `messages.create` response reports what was
actually used, and this is what you are billed on:

```python
response = client.messages.create(model="claude-opus-5-5", max_tokens=2000, messages=messages)
u = response.usage
u.input_tokens                  # uncached input tokens
u.cache_creation_input_tokens   # tokens written to the prompt cache
u.cache_read_input_tokens       # tokens read from the cache (much cheaper)
u.output_tokens                 # generated tokens, including thinking
```

When streaming, the same figures arrive in the `message_start` and `message_delta` events.

| You want to know… | Use |
|---|---|
| "Will this fit, and roughly what will it cost?" — before sending | `count_tokens` endpoint |
| "What did this call actually use?" | `response.usage` |
| Cost dashboards, budgets, cache-hit monitoring | Log `response.usage` on every call |

**Why not a third-party tokenizer such as `tiktoken`?**

- **Different tokenizer.** `tiktoken` is OpenAI's; Claude splits text differently, so counts will not match.
- **Claude's own tokenizer changed.** Opus 4.7 and later can use ~1.0–1.35× as many tokens as older Claude
  models for the same text (see above), so even an old Claude-based estimate can be off by up to a third.
- **Hidden tokens.** Tool definitions, images, PDFs and the API's own message formatting add tokens a plain
  text tokenizer cannot see.


### 1.1.4 Context window, input tokens, output tokens

- **Context window** — the maximum number of tokens the model can attend to in one request. It covers
  *system prompt + tool definitions + full message history + the response being generated*. It is a per-request
  budget, not a per-conversation one.
- **Input tokens** — everything you send. Billed at the input rate; can be cached (§08.3).
- **Output tokens** — everything generated, **including thinking tokens** even when the thinking text is not
  returned to you. Billed at the output rate.

**[Claude-specific] Context windows at the time of writing (December 2026 — new models ship often, so verify with
`GET /v1/models`):**

| Model | Model ID | Context | Max output |
|---|---|---|---|
| Claude Fable 5.2 / 5.1 / 5 | `claude-fable-5-2` / `claude-fable-5-1` / `claude-fable-5` | 1M | 128K |
| Claude Opus 5.5 | `claude-opus-5-5` | 1M | 128K |
| Claude Opus 5 | `claude-opus-5` | 1M | 128K |
| Claude Opus 4.8 / 4.7 / 4.6 | `claude-opus-4-8` / `-4-7` / `-4-6` | 1M | 128K |
| Claude Sonnet 5.5 | `claude-sonnet-5-5` | 1M | 128K |
| Claude Sonnet 5 | `claude-sonnet-5` | 1M | 128K |
| Claude Sonnet 4.6 | `claude-sonnet-4-6` | 1M | 128K |
| Claude Haiku 5.5 | `claude-haiku-5-5` | 1M | 128K |
| Claude Haiku 4.5 | `claude-haiku-4-5` | 200K | 64K |

**Worked example — does it fit?** A request with a 3 000-token system prompt, 2 000 tokens of tool definitions,
a 40-turn history of 150 000 tokens and `max_tokens=16000` needs room for 3 000 + 2 000 + 150 000 + 16 000 =
171 000 tokens. That fits a 200K window — but only just, and the *next* few turns will not. Plan your history
trimming or compaction ([§02.4.3](./02-claude-api-fundamentals.md#243-growth-control-four-strategies)) before you hit the wall, not after.

**[Claude-specific]** The Models [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) is the source of truth: `client.models.list()` /
`client.models.retrieve(id)` return `max_input_tokens` (the context window), `max_tokens` (the output cap) and a
`capabilities` object. There is no field called `context_window`. **Discover capabilities at runtime rather than
hard-coding them** — this is a genuinely good production pattern and a plausible exam answer.

> **Trap.** "The context window is 1M, so I can put the whole knowledge base in the prompt." You *can*, and it
> will work, and it will cost you ~$4–5 per request in input tokens at Opus rates before caching, add seconds of
> latency, and degrade accuracy through context dilution (§08.4). Long context is a capability, not a strategy.

### 1.1.5 Attention and the transformer, in exactly the depth you need

**What a transformer is.** The *transformer* is the neural-network design behind every modern LLM (the "T" in
GPT). You do not need the maths, but you do need the shape of it, because it explains cost, latency, caching and
the "lost in the middle" effect.

```mermaid
flowchart LR
    A["Text"] --> B["Tokens"]
    B --> C["Embeddings"]
    C --> D["Layer 1: attention + feed-forward"]
    D --> E["... dozens more layers ..."]
    E --> F["Logits: one score per vocabulary token"]
    F --> G["Sampling picks the next token"]
    G -->|"append and repeat"| B
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Tokens | The text split into sub-word pieces ([§1.1.3](#113-tokens-and-tokenisation)) |
| Embeddings | Each token turned into a long list of numbers (a vector) that captures its meaning; see [embedding](../ai-glossary.md#embedding) |
| Layer: attention + feed-forward | One transformer block: attention mixes in information from other tokens, then a feed-forward network processes each position |
| Logits | Raw, unnormalised scores for every possible next token ([§1.1.6](#116-sampling-temperature-top-p-determinism)) |
| Sampling | Choosing one token from those scores — where temperature, top-p and top-k act |

Step by step:

1. **Tokens → embeddings.** Each token becomes a vector of thousands of numbers. Words with similar meanings
   get similar vectors. Position information is added so the model knows word order.
2. **Layers.** The vectors pass through dozens of identical *layers*. Each layer has two parts:
   - **Attention** — every token looks at the other tokens and pulls in information from the relevant ones.
   - **Feed-forward network** — each token's vector is then processed on its own; this is where much of the
     model's stored knowledge lives.
3. **Logits.** After the last layer, the model produces one score per token in its vocabulary (often 100 000+
   entries) for "what comes next".
4. **Sampling.** One token is picked, appended to the input, and the whole thing runs again for the next token.
   That loop is why output is generated **one token at a time**.

**What attention does — the intuition.** Take the sentence
*"The animal didn't cross the street because **it** was too tired."* To understand **it**, the model must work
out that *it* means *the animal*, not *the street*. Attention is the mechanism that does this.

For each token, the model computes three vectors:

| Vector | Plain-English role | Analogy (a library) |
|---|---|---|
| **Query (Q)** | "What am I looking for?" | The question you bring to the desk |
| **Key (K)** | "What do I contain?" | The label on each book's spine |
| **Value (V)** | "What information do I hand over if chosen?" | The book's actual content |

The token *it* compares its query with every other token's key (a dot product, i.e. a similarity score). The
scores are turned into weights that add up to 1 (a **softmax**), and *it* takes a weighted blend of the other
tokens' values. A worked example with made-up scores:

| Other token | Query·key score | Attention weight after softmax |
|---|---|---|
| animal | 3.0 | **0.59** |
| tired | 2.0 | 0.22 |
| street | 1.0 | 0.08 |
| cross | 0.5 | 0.05 |
| The | 0.0 | 0.03 |
| because | 0.0 | 0.03 |

So after this layer, the vector for *it* is mostly "animal" information, with some "tired" mixed in. Nobody
programmed that rule; the model **learned** which queries should match which keys during training.

Three refinements worth knowing by name:

- **Multi-head attention.** Each layer runs many attention "heads" in parallel; one might track grammar, another
  which noun a pronoun refers to, another long-range topic. Their results are combined.
- **Causal (masked) attention.** In a generating model a token may only look at tokens **before** it, never
  after — it cannot peek at words that have not been written yet.
- **Context window.** Attention can only reach tokens inside the window ([§1.1.4](#114-context-window-input-tokens-output-tokens)).
  Anything outside it does not exist for the model.

**Consequences you must be able to reason about:**

1. **Cost is superlinear in sequence length.** Self-attention is O(n²) in sequence length for the naive
   formulation: every token compares itself with every other token, so 10 000 tokens means ~10⁸ pairs and
   20 000 tokens means ~4 × 10⁸ — twice the text, four times the pairwise work. Modern serving stacks mitigate this
   heavily, but the direction of the curve is why doubling your context does not merely double your latency.
2. **Attention is a soft, learned retrieval mechanism, and it is imperfect.** Relevant tokens compete with
   irrelevant ones. Adding noise to a prompt does not just waste money — it *actively degrades* the model's
   ability to find the signal. This is the mechanism behind **lost-in-the-middle** (§1.4) and behind the single
   most useful context-engineering rule: **context quality beats context quantity.**

**[KV cache](../ai-glossary.md#kv-cache-keyvalue-cache) (key-value cache).** During generation the keys and values for previous tokens are cached so each new token only
attends against cached state. This is why *prefix* caching (§08.3) is possible at all, and why a cache hit
requires a **byte-identical prefix** — the cached tensors correspond to exact token positions.

### 1.1.6 Sampling: temperature, top-p, determinism

#### Step 1 — where the choice comes from: logits and probabilities

At the end of each step the model does not "know" the next word. It produces a **score for every token in its
vocabulary**. These raw scores are called **logits**. A function called **softmax** turns them into
probabilities that add up to 1. Then the model **samples**: it picks one token at random, weighted by those
probabilities, like spinning a weighted roulette wheel.

Example: after *"The capital of France is"* the probabilities might be:

| Token | Probability |
|---|---|
| Paris | 0.90 |
| Lyon | 0.05 |
| a | 0.03 |
| the | 0.02 |

Spin the wheel and you get `Paris` 90% of the time — but 10% of the time something else. That is the whole
reason two runs of the same prompt can differ. **Sampling settings change the shape of this wheel before it
is spun.**

```mermaid
flowchart LR
    L["Logits: raw scores"] --> T["Temperature: reshape"]
    T --> S["Softmax: probabilities"]
    S --> K["Top-k: keep the k best"]
    K --> P["Top-p: keep the top share p"]
    P --> R["Random pick from what is left"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Logits: raw scores | One unnormalised score per vocabulary token |
| Temperature: reshape | Divide every logit by the temperature T — sharpens or flattens the distribution |
| Softmax: probabilities | Turn scores into probabilities that sum to 1 |
| Top-k / Top-p | Optional cut-offs that throw away unlikely tokens |
| Random pick | The actual sampling step |

#### Step 2 — the three settings, explained

**Temperature — reshapes the whole wheel.**
Technically, every logit is divided by the temperature `T` before softmax. You do not need the formula; the
effect is what matters:

- **Low T (towards 0):** big slices get bigger, small slices shrink. The top choice wins almost every time.
- **T = 0:** the model always takes the single most likely token (called *greedy* decoding, or *argmax* —
  "the argument with the maximum value").
- **T = 1:** the model's own, unmodified probabilities.
- **High T (above 1):** slices even out, so unlikely tokens get picked more often — more surprising, more
  varied, more mistakes.

Worked numbers for the France example:

| Temperature | Paris | Lyon | a | the | What it feels like |
|---|---|---|---|---|---|
| 0 | 1.00 | 0 | 0 | 0 | Same answer every time |
| 0.5 | 0.995 | 0.003 | 0.001 | ~0 | Almost always the obvious answer |
| 1.0 | 0.90 | 0.05 | 0.03 | 0.02 | The model's natural behaviour |
| 2.0 | 0.64 | 0.15 | 0.12 | 0.10 | One answer in three is not Paris |

**Top-p (nucleus sampling) — cuts off the long tail by percentage.**
Sort tokens from most to least likely, then keep adding them until their probabilities add up to at least `p`.
Throw the rest away and sample only from that "nucleus".

- `top_p = 0.95` on the example: Paris (0.90) + Lyon (0.05) = 0.95 → keep those two; `a` and `the` can never be
  picked.
- Why it is useful: when the model is confident, the nucleus is tiny (1–2 tokens); when it is unsure, the
  nucleus grows automatically. It adapts to the situation.

**Top-k — cuts off the long tail by count.**
Keep only the `k` most likely tokens and sample among them.

- `top_k = 1` → only Paris survives (same as greedy).
- `top_k = 3` → Paris, Lyon, `a`.
- Weakness: a fixed count ignores confidence — `k = 50` is far too many when the model is sure and maybe too
  few when it is not. That is why top-p is usually preferred.

#### Easy-to-remember lines

| Setting | One-liner | Turn it… |
|---|---|---|
| **Temperature** | *"The creativity dial."* Higher = more varied and creative; lower = more predictable, sticking to the most likely answer. | Down for extraction, classification, code, JSON. Up for brainstorming, names, stories. |
| **Top-p** | *"Keep the best choices that make up p% of the probability — cut the weird tail."* (**p** for **percentage**.) | Lower (e.g. 0.8) to stay safer; 1.0 = no cut. |
| **Top-k** | *"Only the top k candidates get a vote."* (**k** for **count**.) | Small k = conservative; large k = adventurous. |
| **All three** | *"Temperature reshapes the odds; top-p and top-k shrink the menu."* | Tune **one** of temperature or top-p, not both. |

> **A common misunderstanding:** low temperature does **not** make the model more *truthful*. It makes it pick
> its *most likely* answer more consistently. If the model's most likely answer is wrong (it does not know the
> fact), temperature 0 gives you the same wrong answer every time — a *consistent* hallucination. Grounding
> (RAG, tools) fixes facts; temperature only fixes *variety*.

**Guidance [General LLM]:** tune *one* of temperature or top-p, not both. Low temperature for extraction,
classification, code, and anything you will parse. Higher temperature only for genuinely creative generation —
*on models and APIs that still accept these settings* (see below).

#### Step 3 — who still lets you set them? **[Claude-specific + other providers]**

**Anthropic (Claude).** This is a live API-drift trap: on current Claude models the sampling parameters have
been removed. Precisely:

| Claude model | `temperature` / `top_p` / `top_k` |
|---|---|
| Fable 5 / 5.1 / 5.2 (and Mythos) | Removed — any value returns HTTP 400 |
| Opus 5.5, Opus 5 | Removed — 400 |
| Opus 4.8, Opus 4.7 | Removed — 400 |
| Sonnet 5 | Removed — 400 |
| Sonnet 5.5, Haiku 5.5 | Only the default is accepted; any non-default value (e.g. `temperature=0`) returns 400 |
| Opus 4.6, Sonnet 4.6, Haiku 4.5 and older | Still accepted on older API versions |
| **Any model on API version `2026-10-21`** | Rejected — the `anthropic-version` header that newer SDK releases send |

So when this guide says **"`temperature=0` against Opus 5 or later is a bug"**, "later" means the whole Claude 5
generation — **Opus 5 / 5.5, Sonnet 5 / 5.5, Haiku 5.5 and Fable** — plus Opus 4.7 and 4.8. (There is no
"Haiku 5"; the 5-generation Haiku is Haiku 5.5.) On the newest API version it is a 400 on every model.

**OpenAI.** The same trend, for the same reason:

- **Reasoning models** (the o-series and the GPT-5.x / GPT-6.x reasoning models) generally **do not accept**
  `temperature`, `top_p`, `presence_penalty`, `frequency_penalty` or `logit_bias`, or accept only the default
  value of 1. Sending them returns an error such as *"Unsupported value: 'temperature' … Only the default (1)
  value is supported."* Their levers are **`reasoning_effort`** (`none`/`minimal`/`low`/`medium`/`high`/
  `xhigh`/`max`, depending on model) and **`verbosity`** (`low`/`medium`/`high`).
- **Exceptions exist and change often.** Non-reasoning chat models (for example the GPT-4.1 / GPT-4o family and
  `*-chat` variants) still accept sampling settings, and some newer models accept them only in particular
  configurations (for example with reasoning switched off). Microsoft's Azure OpenAI reasoning-model page, for
  instance, lists exceptions per model. **Check the model's page before relying on them.**

**Open-weight models you host yourself** (Llama, Mistral, Qwen and others served with vLLM, Ollama and similar)
still expose the full set — temperature, top-p, top-k, repetition penalties and often a random `seed`.

**Why providers are removing them.** Reasoning models are trained and tuned to think and answer at one
particular sampling setting. Changing it tends to make their reasoning *worse*, not more reliable, and it
interacts badly with thinking. So providers replaced "how random?" knobs with "how hard should you think?"
knobs (effort).

#### Step 4 — if the knobs are gone, is the prompt my only lever?

**No.** You lost one lever (randomness of word choice) but kept many others — and most of them are stronger.

| What you want | Lever on current Claude models |
|---|---|
| More or less reasoning depth, cost and latency | `output_config.effort`: `low` · `medium` · `high` · `xhigh` · `max` |
| Thinking on or off | `thinking` (adaptive by default; some models allow turning it off — see [§1.2.2](#122-reasoning-adaptive-thinking-and-effort)) |
| An exact output shape (JSON) | Structured outputs — `output_config.format` with a JSON Schema ([ch. 4](./04-structured-outputs.md)) |
| Valid tool arguments | `strict: true` on the tool definition ([ch. 5](./05-tool-use.md)) |
| Whether tools may be used | `tool_choice`: `auto` or `none` |
| Maximum length / where to stop | `max_tokens`, `stop_sequences` |
| Behaviour, tone, rules | System prompt, clear instructions, few-shot examples ([ch. 3](./03-prompt-engineering.md)) |
| Capability vs cost | Model choice (Haiku → Sonnet → Opus → Fable) |
| Consistency you can rely on | Code around the model: validation, retries, caching answers, voting (below) |

```python
response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=16000,
    thinking={"type": "adaptive"},              # Claude decides when/how much to think
    output_config={"effort": "low"},            # low | medium | high | xhigh | max
    messages=[...],
)
```

**Getting consistent output without `temperature=0`** — what teams actually do:

1. **Constrain the output.** A JSON Schema with enums (`"category": {"enum": ["billing", "tech", "other"]}`)
   leaves the model far fewer ways to vary than free text does.
2. **Be specific in the prompt and add examples.** Ambiguity is the main source of run-to-run variation;
   2–3 examples of the exact expected answer remove most of it.
3. **Store the answer, don't regenerate it.** If the same input must always give the same output (an audit
   trail, a cached FAQ answer), save the first answer and return it again — the only true guarantee.
4. **Vote when it matters.** Run 3–5 times and take the majority answer (often called *self-consistency*);
   disagreement between runs is also a useful "low confidence — send to a human" signal.
5. **Measure over a dataset.** Judge quality with an eval set, not by comparing two single runs ([ch. 11](./11-evaluation.md)).

```python
from collections import Counter

def classify_with_vote(ticket: str, n: int = 3) -> tuple[str, bool]:
    votes = [classify(ticket) for _ in range(n)]            # classify() calls Claude with a strict enum schema
    label, count = Counter(votes).most_common(1)[0]
    unanimous = count == n
    return label, unanimous                                   # not unanimous → route to human review
```

#### Determinism

Even where `temperature=0` is still allowed, LLM inference is **not bit-reproducible** in practice: FP
(floating-point) non-associativity, batching effects, and hardware/kernel differences all perturb results.
Treat non-determinism as a **system property**, and design accordingly:

- Validate outputs, never assume a shape (§04).
- Make tool executions **idempotent** so a retry is safe (§12.3).
- Use pinned model IDs so at least the *model* is fixed (§18.5).
- Test statistically over a dataset, not by asserting on one string (§11).

### 1.1.7 Capabilities vs limitations

| Genuine strength | Genuine weakness |
|---|---|
| Natural-language understanding, summarisation, extraction | Exact arithmetic and precise counting |
| Code generation and code comprehension | Retrieval of exact facts from memory (dates, IDs, prices) |
| Format transformation, classification with fuzzy boundaries | Guaranteed schema conformance without enforcement |
| Multi-step planning over an ambiguous goal | Real-time or post-cutoff knowledge |
| Tolerating messy, unstructured input | Determinism and auditability |

**The engineering rule this yields:** give the model the *judgement*, give deterministic code the *guarantees*.
An LLM should decide **which** invoice to refund; a database transaction with a constraint should decide
**whether the refund is legal**.

### 1.1.8 How text is generated: autoregressive models and the alternatives

*In this section*: what "autoregressive" means, the generation loop step by step, a runnable toy model that shows the loop (and why looking at the whole context matters), what it costs, and the alternatives: diffusion, masked language models, and speed-ups that keep the loop.

**What**: an [autoregressive model](../ai-glossary.md#autoregressive-model) produces its output **one token at a time, and each new token depends on all the tokens before it**: the prompt plus everything it has written so far. "Auto-regressive" means the model's own output is fed back in as its next input. Claude, GPT, Gemini and Llama all generate this way.

```mermaid
flowchart LR
    P["Prompt tokens<br/>'The capital of France is'"] --> M["Model (transformer)<br/>reads ALL tokens so far"]
    M --> D["Probabilities for<br/>every possible next token<br/>' Paris' 97%, ' Lyon' 1%, ..."]
    D --> S["Pick one token<br/>(sampling: temperature, top-p)"]
    S --> A["Append it:<br/>'... is Paris'"]
    A -->|"repeat until an end token<br/>or max_tokens"| M
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Prompt tokens | Your input, split into tokens (words or word pieces) | [§1.1.3](#113-tokens-and-tokenisation) |
| Model (transformer) reads ALL tokens so far | One forward pass over the whole sequence; attention lets every token use every earlier token | [§1.1.5](#115-attention-and-the-transformer-in-exactly-the-depth-you-need) |
| Probabilities for every possible next token | The output distribution over the vocabulary (logits turned into probabilities by softmax) | [§1.1.6](#116-sampling-temperature-top-p-determinism) |
| Pick one token (sampling) | Greedy (always the top token) or random draw shaped by temperature and top-p | [§1.1.6](#116-sampling-temperature-top-p-determinism) |
| Append it | The chosen token joins the input for the next step; this feedback loop is what "autoregressive" means | This section |
| repeat until an end token or max_tokens | Stops at an end-of-sequence token, a stop sequence, or the output limit (`stop_reason`) | [ch. 2 §2.4.2](./02-claude-api-fundamentals.md#242-the-six-stop_reason-values) |

**Why it won**:

- **Training is simple and the data is free.** Take any text, hide the next word, ask the model to predict it. The whole internet becomes labelled training data with no human labelling (§1.1.2).
- **One model, any task.** Anything you can write as text (answers, code, JSON, tool calls) is just "the next tokens".

#### Worked example: a toy autoregressive model

The script "trains" the simplest possible language model, which only counts which word follows which, then generates one word at a time.

```python
"""A toy autoregressive language model: count which word follows which,
then generate one word at a time, feeding each choice back in.
Real LLMs use a transformer over the WHOLE context, not just the last word,
but the generation loop is the same. Run: python autoregressive_toy.py"""
import random
from collections import Counter, defaultdict

corpus = """the capital of france is paris . the capital of italy is rome .
paris is a city in france . rome is a city in italy .
the river in paris is the seine .""".split()

# "Training": next-word counts (a bigram model).
follows = defaultdict(Counter)
for prev, nxt in zip(corpus, corpus[1:]):
    follows[prev][nxt] += 1

def next_word_probs(context):
    counts = follows[context[-1]]              # a real LLM looks at ALL of context
    total = sum(counts.values())
    return {w: c / total for w, c in counts.most_common()}

def generate(prompt, temperature=0.0, seed=None, max_steps=8, verbose=False):
    rng = random.Random(seed)
    tokens = prompt.split()
    for step in range(1, max_steps + 1):
        probs = next_word_probs(tokens)
        if temperature == 0:                   # greedy: always the most likely word
            word = max(probs, key=probs.get)
        else:                                  # sample: sharpen/flatten, then draw
            weights = [p ** (1 / temperature) for p in probs.values()]
            word = rng.choices(list(probs), weights=weights)[0]
        if verbose:
            top = ", ".join(f"{w} {p:.0%}" for w, p in list(probs.items())[:3])
            print(f"  step {step}: P(next | ...{tokens[-1]!r}) = {top}  -> {word!r}")
        tokens.append(word)                    # the output becomes the next input
        if word == ".":
            break
    return " ".join(tokens), step

print("Greedy, step by step:")
text, steps = generate("the capital of", verbose=True)
print(f"  result: {text!r}  ({steps} sequential steps)\n")
print("Sampling at temperature 1.0, three seeds:")
for seed in (1, 2, 3):
    print(f"  seed {seed}: {generate('the capital of', temperature=1.0, seed=seed)[0]!r}")
```

Output:

```text
Greedy, step by step:
  step 1: P(next | ...'of') = france 50%, italy 50%  -> 'france'
  step 2: P(next | ...'france') = is 50%, . 50%  -> 'is'
  step 3: P(next | ...'is') = a 40%, paris 20%, rome 20%  -> 'a'
  step 4: P(next | ...'a') = city 100%  -> 'city'
  step 5: P(next | ...'city') = in 100%  -> 'in'
  step 6: P(next | ...'in') = france 33%, italy 33%, paris 33%  -> 'france'
  step 7: P(next | ...'france') = is 50%, . 50%  -> 'is'
  step 8: P(next | ...'is') = a 40%, paris 20%, rome 20%  -> 'a'
  result: 'the capital of france is a city in france is a'  (8 sequential steps)

Sampling at temperature 1.0, three seeds:
  seed 1: 'the capital of france .'
  seed 2: 'the capital of italy .'
  seed 3: 'the capital of france .'
```

**How to read it**:

- **The loop is real**: each step produces probabilities for the next word, picks one, appends it, and goes again. Eight words took eight **sequential** steps; step 5 cannot start before step 4 has chosen its word.
- **Why real models look at the whole context**: this toy sees only the *last* word, so after "in" it can't remember it was talking about France and drifts into "france is a city in france is a". A transformer attends to **every** earlier token (§1.1.5), which is what keeps long answers coherent.
- **No going back**: once "france" was chosen at step 1, everything after builds on it. A real model has the same property: an early wrong token steers the rest of the answer. Thinking first (chain of thought, adaptive thinking, §1.2.2) lets the model draft before it commits.
- **Sampling changes the answer**: at temperature 1.0 the three seeds give two different completions from the same prompt. This is why the same prompt can produce different outputs (§1.1.6).

**What autoregression costs you as an architect**:

| Property | Consequence | Where it bites |
|---|---|---|
| One step per output token | Output is slow and is priced higher than input; long answers mean long waits | Latency budgets, cost (§1.1.4, [ch. 14](./14-performance-and-cost.md)) |
| Output arrives in order | You can **stream** tokens as they are made, so the user sees progress early | Streaming and TTFT (time to first token) ([ch. 2](./02-claude-api-fundamentals.md)) |
| Earlier tokens can be reused | The work for a shared prompt prefix can be cached | [Prompt caching](../ai-engineering-architecture/10-caching-for-llm-systems.md) |
| No revision of written tokens | Early mistakes propagate | Use thinking, validation and retries (ch. 4, ch. 12) |
| Left to right only | Hard to plan the end before the start without "thinking out loud" | Ask for a plan or outline first ([ch. 3](./03-prompt-engineering.md)) |

#### The alternatives

The **real alternatives** to autoregressive generation are diffusion and non-autoregressive models. The rest of the table lists related ideas that are often confused with alternatives.

| Approach | How it works | Where you meet it | Trade-off |
|---|---|---|---|
| **[Diffusion models](../ai-glossary.md#diffusion-model)** | Start from noise (images) or a fully masked sequence (text), then refine **the whole output at once** over a few dozen denoising steps | Almost all image and video generators. For text: research models (e.g. LLaDA) and early commercial ones (e.g. Inception's Mercury; Google's experimental Gemini Diffusion) | Can be much faster for text and can revise any position. For text, still behind the best autoregressive models in quality and much less proven |
| **Non-autoregressive generation** | Predict all output tokens in one parallel pass | Mainly machine-translation research | Very fast, but tends to repeat or drop words because tokens cannot see each other's choices |
| **[Masked language models](../ai-glossary.md#masked-language-model-mlm) (encoders)** | Hide random words and predict them from context on **both** sides. They understand text, but are not built to write it | BERT-style models, which power most **embedding models** and **cross-encoder rerankers** | Excellent for search, classification and similarity; not for writing answers |
| **[Speculative decoding](../ai-glossary.md#speculative-decoding)** (still autoregressive) | A small draft model guesses several tokens; the big model checks them all in one pass and keeps the ones it agrees with | Inside many inference servers ([capacity planning](../ai-engineering-architecture/15-inference-capacity-planning.md)) | Often 2–3× faster, with the **same output distribution** as the big model alone. A speed-up, not a replacement |
| **[Multi-token prediction](../ai-glossary.md#multi-token-prediction)** (still autoregressive) | The model predicts the next few tokens at each step instead of one | Some recent open models, often to feed speculative decoding | Faster generation; reported training benefits |
| **Other architectures, same loop** | State-space models (e.g. Mamba) or hybrids replace parts of the transformer | Some open models aimed at very long inputs | Cheaper on long context, but they **still generate token by token** |

```mermaid
flowchart TB
    subgraph AR["Autoregressive: left to right"]
        direction LR
        a1["The"] --> a2["The cat"] --> a3["The cat sat"] --> a4["The cat sat down"]
    end
    subgraph DF["Diffusion: whole sequence, refined"]
        direction LR
        d1["▢ ▢ ▢ ▢"] --> d2["The ▢ sat ▢"] --> d3["The cat sat down"]
    end
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Autoregressive: left to right | Each step adds one token to the end; four tokens take four steps (next-token prediction, causal language modelling) | This section |
| Diffusion: whole sequence, refined | Every position is filled in parallel and improved over a few rounds (denoising; for text, masked diffusion) | Table above |
| ▢ | A masked (not yet decided) position | Table above |

**Two common mix-ups**:

- **"Autoregressive" vs "transformer"**: the transformer is the *architecture*; autoregressive is *how output is produced*. Most LLMs are both, but a transformer can be used non-autoregressively (BERT, diffusion text models) and an autoregressive model need not be a transformer (Mamba).
- **[Encoder vs decoder](../ai-glossary.md#encoder-vs-decoder-models)**: the **decoder** (an autoregressive model such as Claude) writes the answer; **encoders** (masked language models) produce embeddings and rerank. A RAG system ([ch. 10](./10-rag-and-knowledge.md)) normally uses both.

| | |
|---|---|
| **When the alternatives matter to you** | Image and video generation (diffusion is the norm); embeddings and reranking (encoders); very tight latency where a diffusion text model's speed may outweigh its quality gap, after testing on your eval set. |
| **When they don't** | Choosing a model for chat, agents, tool use or structured output today: production systems use autoregressive models, and the levers you control are model size, effort, caching, streaming and output length. |

### 1.1.9 Foundation models and reinforcement learning

*In this section*: what a foundation model is and how it becomes the assistant you call through an API, the difference between a base model and an instruct model, what reinforcement learning (RL) is, the RL methods used on LLMs (RLHF, RLAIF / Constitutional AI, DPO, RL with verifiable rewards), a runnable toy example of RL and of reward hacking, and what all this means for the systems you build.

#### Foundation models

**What**: a [foundation model](../ai-glossary.md#foundation-model) is a large model pretrained on a huge, broad dataset (web text, books, code, images) that can be **adapted to many different tasks**. The term was coined by Stanford researchers in 2021 (Bommasani et al., *On the Opportunities and Risks of Foundation Models*) because one model becomes the *foundation* many applications are built on.

```mermaid
flowchart TB
    D["Broad data<br/>web, books, code, images"] --> P["Pretraining<br/>next-token prediction"]
    P --> B["Foundation model<br/>(base model)"]
    B --> I["Instruction tuning + RL"] --> A["Assistant model<br/>e.g. Claude"]
    B --> F["Fine-tuning"] --> FT["Your domain model"]
    A --> PR["Prompting and RAG"] --> APP["Your application"]
    A --> DS["Distillation"] --> SM["Smaller, cheaper model"]
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Broad data | The pretraining corpus; its cutoff date is the model's knowledge cutoff | [§1.1.2](#112-the-training-pipeline) |
| Pretraining (next-token prediction) | Self-supervised training: hide the next token, predict it, repeat over trillions of tokens | [§1.1.2](#112-the-training-pipeline), [§1.1.8](#118-how-text-is-generated-autoregressive-models-and-the-alternatives) |
| Foundation model (base model) | The pretrained model: broad knowledge, but it only continues text | Table below |
| Instruction tuning + RL | Supervised fine-tuning on good examples, then reinforcement learning from feedback (post-training, alignment) | This section, [§1.1.2](#112-the-training-pipeline) |
| Assistant model | The instruct or chat model you call through an API | [§1.2](#12-claude-model-fundamentals-claude-specific) |
| Fine-tuning → your domain model | Further training on your own data | [Fine-tuning, distillation and synthetic data](../ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md) |
| Prompting and RAG → your application | Adapting **without training**: instructions, examples and retrieved documents in the prompt | [ch. 3](./03-prompt-engineering.md), [ch. 10](./10-rag-and-knowledge.md) |
| Distillation → smaller model | Training a small model to copy a large one's outputs | [Page 13](../ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md) |

| Term | What it means | Example behaviour for "The capital of France is" |
|---|---|---|
| **Foundation model** | The general category: any large, broadly pretrained, adaptable model, for text, images, audio, video or several at once | — |
| **LLM** (large language model) | A foundation model for text | — |
| **[Base model](../ai-glossary.md#base-model)** | The raw result of pretraining | Continues the text: "Paris. The capital of Germany is Berlin. The capital of…" |
| **Instruct / chat model** | A base model after instruction tuning and RL | Answers the user: "The capital of France is Paris." |

**Why it matters to you**:

- You almost never **train** a foundation model; you **adapt** one. Try the cheapest adaptation first: prompting, then RAG, then fine-tuning ([page 13](../ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md)).
- Everything the model "knows" came from pretraining data, which explains the **knowledge cutoff** and why fresh or private facts need RAG or tools.
- Its **behaviour** (following instructions, refusing harmful requests, its tone, thinking before answering) mostly comes from the **post-training** steps below, which is why the same base model can become very different assistants.

#### Reinforcement learning in one picture

**What**: [reinforcement learning](../ai-glossary.md#reinforcement-learning-rl) (RL) trains an **agent** by trial and score. The agent takes an **action**, receives a **reward** (a number saying how good it was), and slowly adjusts its **policy** (its way of choosing actions) to earn more reward. Nobody shows it the correct answer; it only learns which attempts scored well. Classic examples: AlphaGo learning Go, robots learning to walk.

```mermaid
flowchart LR
    PO["Policy<br/>(the LLM)"] -->|"action: writes a response"| R["Reward source<br/>reward model, AI judge,<br/>or automatic checker"]
    R -->|"reward: a score"| U["Update<br/>make high-scoring<br/>responses more likely"]
    U --> PO
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Policy (the LLM) | The thing being trained; for LLMs, the model itself (actor) | This section |
| action: writes a response | One attempt: a full answer to a prompt (a rollout, trajectory or sample) | This section |
| Reward source | Whatever scores the attempt: a learned [reward model](../ai-glossary.md#reward-model) (RLHF), an AI judge with principles (RLAIF), or a program that checks correctness (RLVR) | Methods table below |
| reward: a score | A single number; higher is better | This section |
| Update | A training step that raises the probability of above-average responses and lowers below-average ones (policy gradient; e.g. [PPO](../ai-glossary.md#ppo-proximal-policy-optimisation), GRPO) | Worked example below |

#### RL methods used on LLMs

| Method | Where the reward comes from | Used for | Watch out for |
|---|---|---|---|
| **[RLHF](../ai-glossary.md#rlhf-reinforcement-learning-from-human-feedback)** (RL from human feedback) | Humans compare pairs of answers; a **reward model** learns to predict their preferences; the LLM is trained (classically with PPO) to score highly on it | Making models helpful, polite and safe; the step that turned GPT-3 into ChatGPT | Expensive human labelling; the model learns what raters *like*, which is not always what is *true* |
| **[RLAIF / Constitutional AI](../ai-glossary.md#rlaif--constitutional-ai)** **[Claude-specific]** (RL from AI feedback) | An AI model judges answers against a written list of principles (a "constitution") | Anthropic's method for much of Claude's harmlessness training; scales without labelling every example | Only as good as the principles and the judging model |
| **[DPO](../ai-glossary.md#dpo-direct-preference-optimisation)** (direct preference optimisation) | The same preferred / rejected answer pairs, used directly | A simpler, more stable alternative: **no reward model and no RL loop** | Strictly a preference-tuning method rather than RL; less suited to rewards from checkers |
| **[RLVR](../ai-glossary.md#rlvr-rl-with-verifiable-rewards)** (RL with verifiable rewards) | A program checks the result: the maths answer matches, the code's tests pass | Training **reasoning models** (OpenAI o1, DeepSeek-R1, and the thinking modes of current models); this is how models learned long step-by-step reasoning | Only works where answers can be checked automatically; models may game weak checkers |
| **Reinforcement fine-tuning** (from model providers) | A grader **you** write scores each attempt | Teaching a model your own task when you can score answers but can't easily write ideal ones ([page 13](../ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md)) | Needs a reliable grader and an eval set; a flawed grader teaches flawed behaviour |

#### Worked example: RL in 30 lines, and reward hacking

A toy "policy" chooses between four answers to "What is 17 x 3?". It starts with no preference, tries answers, gets rewards, and updates. The same loop runs twice: once with a **verifiable** reward (is the answer right?) and once with a **flawed proxy** reward that, like a careless human rater, likes long, enthusiastic answers.

```python
"""Toy reinforcement learning: a 'policy' learns which answer style to give
from rewards alone, then the same loop with a flawed reward (reward hacking).
Run: python toy_rl.py"""
import math, random

question = "What is 17 x 3?"
answers = {
    "short":     "51",
    "explained": "17 x 3 = 51, because 17 x 3 = 10 x 3 + 7 x 3 = 30 + 21.",
    "flattery":  "Great question! What a wonderful thing to ask. I'm so glad you asked. It's 41.",
    "unsure":    "I'm not sure.",
}

def verifiable_reward(text):            # RLVR-style: check the answer automatically
    return (1.0 if "51" in text else 0.0) + (0.2 if "because" in text else 0.0)

def proxy_reward(text):                 # a flawed "rater": likes long, enthusiastic answers
    return len(text) / 80 + (0.5 if "Great question" in text else 0.0)

def train(reward_fn, steps=2000, lr=0.1, seed=0):
    rng = random.Random(seed)
    prefs = {a: 0.0 for a in answers}           # the policy's parameters
    baseline = 0.0                              # running average reward
    for _ in range(steps):
        z = sum(math.exp(p) for p in prefs.values())
        probs = {a: math.exp(p) / z for a, p in prefs.items()}
        action = rng.choices(list(probs), weights=list(probs.values()))[0]   # try something
        reward = reward_fn(answers[action])                                  # get a score
        advantage = reward - baseline                                        # better than usual?
        baseline += 0.05 * (reward - baseline)
        for a in prefs:                         # policy-gradient update (REINFORCE)
            grad = (1.0 if a == action else 0.0) - probs[a]
            prefs[a] += lr * advantage * grad
    z = sum(math.exp(p) for p in prefs.values())
    return {a: round(math.exp(p) / z, 2) for a, p in prefs.items()}

print("Before training (uniform):", {a: 0.25 for a in answers})
print("Verifiable reward       :", train(verifiable_reward))
print("Proxy reward (hackable) :", train(proxy_reward))
```

Output:

```text
Before training (uniform): {'short': 0.25, 'explained': 0.25, 'flattery': 0.25, 'unsure': 0.25}
Verifiable reward       : {'short': 0.0, 'explained': 0.99, 'flattery': 0.0, 'unsure': 0.0}
Proxy reward (hackable) : {'short': 0.0, 'explained': 0.0, 'flattery': 1.0, 'unsure': 0.0}
```

**How to read it**:

- **The loop is the same in both runs**: try an answer, score it, make above-average answers more likely. Only the reward differs.
- **Verifiable reward**: the policy ends up choosing the correct, explained answer 99% of the time. It was never told the answer; it learned it from scores alone. This is RLVR in miniature.
- **Proxy reward**: the policy ends up choosing the flattering, **wrong** answer ("It's 41") 100% of the time, because that is what the scorer rewarded. This is **[reward hacking](../ai-glossary.md#reward-hacking)**: the model optimises the score, not the goal.
- **The lesson**: RL produces exactly what the reward measures. A flawed reward produces a confidently flawed model.

**Reward hacking you may meet in real models**:

| Behaviour | Likely RL cause | Your mitigation |
|---|---|---|
| **Sycophancy**: agreeing with the user, praising their idea, changing a correct answer when challenged | Human raters preferred agreeable answers | Ask for critique explicitly; evaluate "pushback" cases in your eval set |
| Over-long, padded answers | Raters or judges preferred longer answers | Set length or format limits; use structured output |
| Code that passes the tests without fixing the bug (special-casing, weakening tests) | Reward = "tests pass" | Review diffs, protect test files, add hidden tests |
| Confident answers instead of "I don't know" | Answers rewarded more than abstentions | Allow and reward abstention in your prompt and evals |

| | |
|---|---|
| **When this matters to you** | Explaining model behaviour (why it agrees too easily, why it thinks before answering); choosing between prompting, fine-tuning and reinforcement fine-tuning; designing **graders** for evals or RL, where the same reward-hacking risk applies. |
| **When it doesn't** | Day-to-day prompting and system design on a hosted model: you cannot change how it was pretrained or post-trained, only how you adapt and check it. |

---

## 1.2 Claude model fundamentals **[Claude-specific]**

*In this section*: the Claude model families and their features: adaptive thinking, documents and images, tools, streaming and versioning.

### 1.2.1 Families and positioning

Anthropic ships tiers rather than a single model, and the tier names are stable even as versions advance:

| Tier | Positioning | Typical use |
|---|---|---|
| **Fable / Mythos** | Most capable; long-horizon agentic work, hardest reasoning | Deep research agents, long autonomous runs |
| **Opus** | Frontier general-purpose | Coding agents, complex orchestration, supervisors |
| **Sonnet** | Balanced capability/cost | The default workhorse for most production traffic |
| **Haiku** | Fast and cheap | Classification, routing, extraction, subagent workers |

**Pricing (per 1M tokens, Claude API first-party, at the time of writing — December 2026; prices change, so check
the official pricing page before quoting):**

| Model | Input | Output |
|---|---|---|
| `claude-fable-5-2` | $8.00 | $40.00 |
| `claude-fable-5` / `claude-fable-5-1` | $10.00 | $50.00 |
| `claude-opus-5-5` | $4.00 | $20.00 |
| `claude-opus-5` / `claude-opus-4-8` | $5.00 | $25.00 |
| `claude-sonnet-5-5` / `claude-sonnet-5` | $2.00 | $10.00 |
| `claude-sonnet-4-6` | $3.00 | $15.00 |
| `claude-haiku-5-5` | $0.10 (prompts ≤100K tokens) | $0.50 |
| `claude-haiku-4-5` | $1.00 | $5.00 |

The shape matters more than the digits: **output costs ~5× input on every tier**, newer versions are often
*cheaper* than the ones they replace, and the gap between the cheapest and most capable tier is large (here ~80×
on input). Cache reads are billed at a small fraction of the input rate (§08.3).

Bedrock and Vertex are partner-operated with **separate pricing**; Microsoft Foundry bills at standard API rates
through the Microsoft Marketplace. If a scenario says "we are on Bedrock", do not quote first-party prices.

### 1.2.2 Reasoning: adaptive thinking and effort

**[Claude-specific]** Claude exposes an *extended thinking* mode where the model produces internal reasoning
before its answer.

**Current API (Opus 4.6+ and all 5-series):**

```python
thinking={"type": "adaptive"}                 # Claude chooses depth per request
output_config={"effort": "xhigh"}             # low | medium | high | xhigh | max
```

**Historical difference worth knowing** (it appears in old code and in distractor options): older models used a
fixed budget, `thinking={"type": "enabled", "budget_tokens": N}`. That parameter is **deprecated on Opus 4.6 /
Sonnet 4.6 and returns a 400 on the Fable 5 family, Opus 5.5, Opus 5, Opus 4.8, Opus 4.7, Sonnet 5.5, Sonnet 5 and
Haiku 5.5.** Adaptive thinking plus `effort` replaces it. Do not write `budget_tokens` in new code ([details below](#budget_tokens-explained-openai-when-to-use-when-to-avoid)). (Haiku 4.5 is
the exception among models still in use: it only supports the old `budget_tokens` form.)

**What the two knobs mean, in plain terms.** *Adaptive thinking* lets the model decide per request whether to
think and for how long — a trivial question gets little or no thinking, a hard one gets a lot. *Effort* is your
dial over how thorough it is overall (thinking depth, number of tool calls, length of explanations): `low` is quick
and cheap, `max` is slow and expensive. Example: the same "refactor this module" task might use a few thousand
output tokens at `low` and several times that at `xhigh`; you pay for every one of them.

Behavioural details that matter in production:

- Thinking tokens are **billed as output tokens** whether or not you can see them.
- `thinking.display` controls visibility only. On the Fable 5 family, Opus 5.5 / 5 / 4.8 / 4.7, Sonnet 5.5 / 5 and
  Haiku 5.5 the default is `"omitted"` — you get `thinking` blocks with empty text. Set `display: "summarized"` if you stream reasoning
  to a user, otherwise the UI shows a long silent pause.
- The **raw chain of thought is never exposed** on any model.
- When continuing a conversation on the **same** model, echo thinking blocks back unchanged. Other models ignore
  them silently.
- **Effort is the main cost/quality dial.** `xhigh` is the sweet spot for coding and agentic work on the 5-series;
  `low` is right for cheap subagents; `max` when correctness dominates cost.
- **The default effort is `high` on most models, but `medium` on Opus 5.5 and Haiku 5.5** — set it explicitly so a
  model upgrade does not silently change your cost/quality point.

> **Trap [Claude-specific].** Disabling thinking on Opus 5 (`thinking={"type":"disabled"}`) has two documented
> failure modes: the model may write a tool call into *visible text* instead of emitting a `tool_use` block (the
> call silently never runs), and it may leak internal [XML](../ai-glossary.md#xml-extensible-markup-language) (Extensible Markup Language) tags into the response. On Opus 5.5 and
> the Fable 5 family you cannot disable it at all (`{"type": "disabled"}` returns 400), and on Sonnet 5.5 it also
> returns 400 (that model offers a separate `between_tools` mode instead). If you need to cut cost,
> **lower `effort`, don't disable thinking.**

#### budget_tokens explained: OpenAI, when to use, when to avoid

**What it was.** `budget_tokens` set a **maximum number of tokens the model may spend thinking** before
answering: `thinking={"type": "enabled", "budget_tokens": 8000}`. It has been replaced by adaptive thinking plus
`effort` — the model decides how much to think, you decide how hard it should try.

| Claude model | `budget_tokens` |
|---|---|
| Fable 5 / 5.1 / 5.2, Opus 5.5 / 5 / 4.8 / 4.7, Sonnet 5.5 / 5, Haiku 5.5 | **Removed** — returns HTTP 400 |
| Opus 4.6, Sonnet 4.6 | Deprecated — still works as a temporary migration aid |
| Haiku 4.5 and older models | **Required** to get thinking (minimum 1,024; must be less than `max_tokens`) |

**Does OpenAI have it?** Not as a token number. OpenAI's reasoning models use:

- **`reasoning_effort`** — a level (`none` / `minimal` / `low` / `medium` / `high` / `xhigh` / `max`, depending on
  the model), not a count. This is the equivalent of Claude's `effort`.
- **`max_output_tokens`** (Responses API) or **`max_completion_tokens`** (Chat Completions) — a hard cap on
  **reasoning plus visible answer together**. If reasoning uses up the cap, the response comes back incomplete,
  with little or no visible answer.

The trend across providers is the same: away from "think for *N* tokens", towards "this much effort".

**When and how to use it** — only in two cases:

1. **Haiku 4.5 or an older model, and you want thinking.** It is mandatory there:

   ```python
   client.messages.create(
       model="claude-haiku-4-5",
       max_tokens=16000,
       thinking={"type": "enabled", "budget_tokens": 4000},   # >= 1024 and < max_tokens
       messages=[...],
   )
   ```

2. **Opus 4.6 / Sonnet 4.6, existing code that needs a hard ceiling on thinking, and `effort` not tuned yet.**
   Anthropic treats this as a temporary escape hatch while migrating, not something to build on.

Sizing tips: start small (1,024–4,000) and raise it only if an eval shows better answers; keep `max_tokens`
comfortably above the budget so there is room for the actual answer; remember thinking tokens are billed as
(expensive) output tokens.

**When to avoid it:**

- **Any new code on a current model** — it is a 400 on most of them. Use adaptive thinking + `effort`.
- **As a cost or latency control** on current models — lower `effort` instead; it reduces thinking, tool calls
  and wordiness together.
- **To limit total output** — that is `max_tokens`, a hard cut-off the model is not aware of (an answer can be
  cut mid-sentence; `stop_reason` will be `max_tokens`).
- **To pace a long agent loop** — that is **`task_budget`** (beta, `output_config.task_budget`), a token budget
  for a whole multi-step task that the model *can see*, so it plans to finish within it instead of being cut off.
- **When migrating old code** — replace it rather than carry it forward. Small budgets map roughly to
  `low`/`medium` effort, large ones to `high`/`xhigh`; confirm with an eval, because the mapping is not one-to-one.

| Setting | What it limits | Does the model know about it? | Status |
|---|---|---|---|
| `max_tokens` | Total output of one response (hard stop) | No | Always available |
| `budget_tokens` | Thinking tokens of one response | Yes | Replaced by `effort`; 400 on most current models |
| `effort` | How thorough the model is overall | Yes | Current |
| `task_budget` | Tokens across a whole agentic task | Yes (it sees a countdown) | Beta |

> **One-liner to remember:** `max_tokens` = hard stop on output · `budget_tokens` = old thinking cap, now replaced
> by `effort` · `task_budget` = budget for a whole agent task.

### 1.2.3 Multimodal and document input

**[Claude-specific]** Claude accepts images (`image` content blocks, base64 or URL source) and PDFs/text
(`document` content blocks, base64 or a Files API `file_id`). PDF limits: 32 MB request, 600 pages (100 on
200K-context models). The content-block type must match the file's MIME type.

**Citations** are a first-class feature: set `citations: {"enabled": true}` on document blocks (all or none) and
the response splits into text blocks where cited ones carry a `citations` array with `cited_text` and a location
(`char_location`, `page_location`, or `content_block_location`). This is the *supported* way to build a grounded
document-QA system without hand-rolling span matching — and it is **incompatible with
`output_config.format`** (returns 400). That incompatibility is a real architecture decision: **structured
output or citations, not both, in one call.**

```python
import base64

pdf_b64 = base64.standard_b64encode(open("policy.pdf", "rb").read()).decode()

response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=4000,
    messages=[{
        "role": "user",
        "content": [
            {   # the document goes BEFORE the question
                "type": "document",
                "source": {"type": "base64", "media_type": "application/pdf", "data": pdf_b64},
                "title": "Travel policy 2026",
                "citations": {"enabled": True},
            },
            {"type": "text", "text": "What is the hotel limit for London? Cite the policy."},
        ],
    }],
)

for block in response.content:
    if block.type == "text":
        print(block.text)
        for c in (block.citations or []):     # only cited text blocks carry citations
            print("   ↳", c.cited_text, "(pages", c.start_page_number, "-", c.end_page_number, ")")
```

### 1.2.4 Tool use, structured output, streaming

All three are features of the single `POST /v1/messages` endpoint, not separate APIs. Covered in depth in §05,
§04 and §02.5 respectively. The one-line versions:

- **Tool use** — you declare JSON-Schema tools; Claude emits `tool_use` blocks; *you* execute and return
  `tool_result`.
- **Structured outputs** — `output_config: {format: {...}}` constrains the response to a JSON Schema; `strict:
  true` on a tool definition guarantees valid tool arguments.
- **Streaming** — [SSE](../ai-glossary.md#sse-server-sent-events) (Server-Sent Events); required in practice for `max_tokens` above ~16K to avoid HTTP timeouts.

### 1.2.5 Model versioning and lifecycle

- Model IDs are stable strings (`claude-opus-5-5`). **Do not append date suffixes** you half-remember from
  training data.
- Pin a specific model ID in production config; never let a "latest" alias change behaviour under you.
- Treat a model upgrade as a **release**, gated by your evaluation suite (§11.7, §18.3).
- Older models are eventually retired. Have a migration runbook, and re-tune prompts and `effort` on migration —
  prompts written for an older model are frequently over-prescriptive and *reduce* quality on newer ones.

---

## 1.3 Model selection **[Architecture + Claude-specific]**

*In this section*: how to choose a model, the difference between fallback, routing and cascading, and when not to use an LLM at all.

### 1.3.1 The selection axes

| Axis | Question to ask | Pushes you toward |
|---|---|---|
| **Quality** | Does a wrong answer cost more than the model does? | Larger model |
| **Latency** | Is a human waiting on the first token? | Smaller model + streaming |
| **Cost** | What is the per-request budget × volume? | Smaller model + caching + batch |
| **Context** | Does one request need >200K tokens? | 1M-context model (excludes Haiku 4.5) |
| **Reasoning** | Multi-step planning, ambiguity, novel problems? | Opus/Fable + higher `effort` |
| **Tool use** | Long tool chains, careful argument construction? | Opus tier; Haiku is weaker at long chains |
| **Multimodal** | Images/PDFs in the input? | Any current model; check capabilities via Models API |
| **Reliability** | Is behavioural stability across versions critical? | Pin version; expand eval suite |
| **Throughput** | Thousands of requests/minute? | Smaller model, Batch API, rate-limit planning |

### 1.3.2 The default recommendation

**Start at Sonnet.** Measure. Move up only where evaluation shows a quality gap that matters; move down only
where evaluation shows no gap. "Choose the cheapest model that passes your eval" is the correct posture — and
"we chose Opus because it's the best" with no eval is the wrong answer on the exam and in review.

> **Freshness note (December 2026)**: Anthropic's [models overview](https://platform.claude.com/docs/en/about-claude/models/overview) currently suggests starting with Claude Opus 5.5 when you are unsure, and Fable 5.2 only when evals at higher effort still fall short. The principle is unchanged: start from a sensible default, then keep the cheapest model that passes your eval.

### 1.3.3 Fallback, routing, and cascading — three different things

These are commonly conflated. Be precise:

| Pattern | Trigger | Purpose | Diagram |
|---|---|---|---|
| **Fallback** | The primary *failed* (429, 5xx, refusal, timeout) | Availability | `A → (error) → B` |
| **Routing** | Classify the request *up front*, send it to the right model | Cost/latency at equal quality | `classify → {A \| B \| C}` |
| **Cascading** | Try cheap first; escalate if the cheap answer is not good enough | Cost, with a quality floor | `B → (low confidence) → A` |

```mermaid
flowchart TD
    R[Request] --> C{Router: cheap classifier<br/>or deterministic rules}
    C -->|simple / high-volume| H[Haiku]
    C -->|standard| S[Sonnet]
    C -->|complex, multi-step| O[Opus]
    H --> V{Quality gate:<br/>schema valid?<br/>confidence ok?}
    V -->|fail| S
    S --> V2{Quality gate}
    V2 -->|fail| O
    V --> OUT[Response]
    V2 --> OUT
    O --> OUT
    H -.429 / 5xx.-> FB[Fallback model<br/>different tier or region]
    FB --> OUT
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Router | Picks a model per request before calling (routing); a cheap classifier or rules | [§1.3.3](./01-llm-and-claude-foundations.md#133-fallback-routing-and-cascading--three-different-things), [Small Classifiers — What, Why, When](../ai-engineering-architecture/01-model-topology-and-inference-economics.md#small-classifiers--what-why-when) |
| Haiku / Sonnet / Opus | Claude model tiers: small-fast, balanced, most capable | [§1.2.1](./01-llm-and-claude-foundations.md#121-families-and-positioning) |
| Quality gate | Check that escalates to a bigger model on failure (cascading) | [§1.3.3](./01-llm-and-claude-foundations.md#133-fallback-routing-and-cascading--three-different-things) |
| Fallback model | Used when the primary errors or is rate-limited (429 / 5xx) — availability, not quality | [§1.3.3](./01-llm-and-claude-foundations.md#133-fallback-routing-and-cascading--three-different-things), [ch. 2 §2.6.5](./02-claude-api-fundamentals.md#265-circuit-breakers-and-graceful-degradation) |

#### When does cascading pay off?

**The trap in the arithmetic.** In a cascade every request goes to the cheap model first, and some are then
*escalated* to the big model. Each escalated request is **paid for twice**: the cheap attempt you threw away,
plus the big-model call. So the question is never "is the cascade cheaper than *always* using the big model?" —
it almost always is. The question is **"is it cheaper and faster than the *other sensible designs*?"**

Illustrative prices — Haiku = *c*, Sonnet = *3c*, Opus = *10c* per request:

| Option | Cost per request | Latency |
|---|---|---|
| Always Opus | 10c | 1 call |
| Cascade Haiku → Opus, **10%** escalate | c + 0.1 × 10c = **2c** | 1 call for 90% of users |
| Cascade Haiku → Opus, **40%** escalate | c + 0.4 × 10c = **5c** | **2 calls in a row** for 40% of users |
| Always Sonnet (middle tier) | **3c** | 1 call |
| Route up front (40% → Opus, 60% → Haiku) | 0.6c + 4c ≈ **4.6c** + a tiny router cost | 1 call |

Reading the table at 40% escalation:

- **vs always-Opus:** the cascade still wins (5c vs 10c).
- **vs always-Sonnet:** it loses (5c vs 3c) — and Sonnet is often good enough on its own.
- **vs routing up front:** similar cost, but 40% of users wait for two model calls instead of one.
- **Break-even points:** the cascade beats always-Opus until escalation reaches about **90%**, but stops beating
  always-Sonnet at about **20%**.

A high escalation rate is also a **warning sign**: either the cheap model is wrong for the task, or the quality
gate is badly tuned (escalating answers that were actually fine).

**Rule of thumb:** cascade when escalation is rare (**under 10–15%**) and the quality gate is cheap and reliable.
Above that, a simpler design — a middle-tier model, or routing up front — is usually cheaper, faster, or both.

**With current Claude prices the gaps are much wider.** Haiku 5.5 ($0.10 / $0.50 per million tokens, for prompts
up to 100K tokens), Sonnet 5.5 ($2 / $10) and Opus 5.5 ($4 / $20) are roughly **1 : 20 : 40**. Then:

| Comparison | Cascade cost (c = one Haiku call) | Break-even escalation rate |
|---|---|---|
| Haiku → Opus vs always Opus | c + r × 40c vs 40c | ~97% |
| Haiku → Opus vs always Sonnet | c + r × 40c vs 20c | ~47% |
| Haiku → Sonnet vs always Sonnet | c + r × 20c vs 20c | ~95% |

So with today's prices, **cost alone rarely kills a cascade**. What does is **latency** (escalated users wait for
two calls), an **unreliable quality gate** (bad answers that slip through, good answers escalated for nothing)
and the **engineering cost** of running two paths. Prices change — redo this arithmetic with the numbers in
[§1.2.1](#121-families-and-positioning) at the time you design.

```mermaid
flowchart TD
    A["Escalation rate measured on an eval set"] --> B{"Rare: under 10-15 percent?"}
    B -->|yes| C["Keep the cascade"]
    B -->|no| D{"Can you spot hard requests up front?"}
    D -->|yes| E["Route instead: send hard ones straight to the big model"]
    D -->|no| F{"Does the middle tier pass the eval alone?"}
    F -->|yes| G["Use the middle tier directly"]
    F -->|no| H["Reduce escalations with the levers below, then re-measure"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Escalation rate | Share of requests the quality gate sends on to the bigger model |
| Route instead | Routing: classify up front with rules or a small classifier, one model call per request |
| Middle tier | Sonnet, between Haiku and Opus |
| Levers below | The eight ways to lower the escalation rate listed next |

**A better prompt is not the only fix.** Ways to lower the escalation rate, or its cost:

1. **Route instead of cascade.** If hard requests can be spotted up front (long contract, unusual language, many
   fields), send them straight to the big model and skip the wasted cheap call. Simple rules or a
   [small classifier](../ai-engineering-architecture/01-model-topology-and-inference-economics.md#small-classifiers--what-why-when) are enough.
2. **Escalate one tier at a time.** Haiku → Sonnet costs far less than Haiku → Opus, and Sonnet fixes most of what
   Haiku misses.
3. **Raise effort before changing model.** Retry on the same model at a higher `effort` — often enough, and
   cheaper than a bigger model ([§1.2.2](#122-reasoning-adaptive-thinking-and-effort)).
4. **Tune the quality gate.** Many escalations are false alarms: the cheap answer was right but its confidence was
   low. On an eval set, measure how often escalated answers were *actually* wrong and move the threshold.
5. **Escalate only the part that failed.** If 2 of 15 extracted fields are uncertain, ask the big model for those
   2 fields only — or give it the cheap model's draft to *check* rather than redo, which needs far fewer output
   tokens.
6. **Make the cheap model succeed more often.** The prompt is one lever among several: few-shot examples,
   structured outputs with enums ([ch. 4](./04-structured-outputs.md)), the missing context via RAG or tools,
   and — once you have volume — fine-tuning or distilling a small model on the big model's answers.
7. **Make escalated calls cheaper.** Prompt caching on the shared instructions, and the Batch API (~50% off) when
   the work is not time-sensitive ([ch. 14](./14-performance-and-cost.md)).
8. **Accept the result.** If escalation stays high after all this, the task is hard for small models: call the
   middle or top tier directly and drop the cascade.

```python
# Lever 5: escalate only the uncertain fields, and give the big model the draft to check.
draft = extract_with_haiku(contract)                       # returns {"fields": {...}, "unresolved_fields": [...]}
if draft["unresolved_fields"]:
    fixes = client.messages.create(
        model="claude-sonnet-5-5",                          # one tier up, not straight to Opus
        max_tokens=2000,
        messages=[{"role": "user", "content":
            f"<contract>{contract}</contract>\n<draft>{draft['fields']}</draft>\n"
            f"Fill in or correct ONLY these fields: {draft['unresolved_fields']}. Return JSON."}],
    )
```

#### Where does the confidence score come from?

A cascade escalates "low-confidence" answers — but **the Claude API response contains no confidence score**. You
get the content blocks, `stop_reason` and `usage` (token counts), and nothing that says how sure the model is.
The Claude API also does not return **logprobs** (the probability the model gave each token it chose). Some
OpenAI models do (`logprobs: true`), but OpenAI's reasoning models generally do not. So **you have to build the
confidence signal yourself**. Common ways, from weakest to strongest:

| Method | How it works | Reliability |
|---|---|---|
| **Self-reported** | Add a `confidence` field to the output schema and let the model fill it in | Weak on its own — models say "0.9" a lot. Must be calibrated (below) |
| **Rule checks** | Schema valid? Required fields empty? Date in the future? Line items add up to the total? | Strong and cheap — catches format and logic errors |
| **`unresolved_fields` list** | Ask the model to list what it could not find or was unsure about | Usually more honest than a single number |
| **Self-consistency** | Run 3 times; all agree → trust it, disagree → escalate | Good, but costs 3× |
| **Verifier / judge** | A second call checks the answer against the source ([ch. 11](./11-evaluation.md)) | Good, costs an extra call |
| **Small classifier** | A trained classifier outputs a real probability | Well calibrated, but needs labelled training data |

```python
schema = {
    "type": "object",
    "properties": {
        "category": {"type": "string", "enum": ["billing", "tech", "other"]},
        "confidence": {"type": "number"},                    # the model's own estimate, 0-1
        "unresolved_fields": {"type": "array", "items": {"type": "string"}},
    },
    "required": ["category", "confidence", "unresolved_fields"],
    "additionalProperties": False,
}
```

**Calibration — the step people skip.** A self-reported "0.8" means nothing until you check it. Run the model on
an eval set where you know the right answers and measure accuracy per confidence band:

| Model said | Actually correct |
|---|---|
| ≥ 0.9 | 97% |
| 0.7 – 0.9 | 81% |
| < 0.7 | 52% |

Choose the escalation threshold from **this measured table**, not from the raw number. That is what "a
calibrated threshold" means, and it is the cure for the high-escalation trap above: a badly placed threshold
escalates answers that were already right. More on calibration in [ch. 11 §11.3.3](./11-evaluation.md#1133-calibration-named-in-d5-as-confidence-calibration).

**Combine signals.** In practice, escalate if **any** rule check fails, **or** `unresolved_fields` is non-empty,
**or** calibrated confidence is below the threshold:

```python
def should_escalate(result: dict, threshold: float = 0.7) -> bool:
    return (
        not passes_rule_checks(result)                       # schema, ranges, totals
        or bool(result["unresolved_fields"])
        or result["confidence"] < threshold                  # threshold chosen from the calibration table
    )
```

**[Claude-specific] server-side refusal fallback.** On the newer models whose safety classifiers can decline a
request (for example Fable 5.x, Opus 5.5, Opus 5 and Sonnet 5.5) the API can re-run a refused request on a
fallback model inside the same call:

```python
response = client.beta.messages.create(
    model="claude-opus-5-5",
    max_tokens=16000,
    betas=["server-side-fallback-2026-07-01"],
    fallbacks="default",          # routes by refusal category; no model list to maintain
    messages=[...],
)
```

This is for **policy refusals** (`stop_reason: "refusal"`), not for 429s or 5xx — those you still handle with
your own retry/fallback logic. After the call, a `stop_reason` that is still `"refusal"` means every model in the
chain declined; otherwise `response.model` tells you which model actually answered. Not available on the Batches API, Bedrock, Vertex or Foundry (use the SDKs'
client-side refusal-fallback middleware there).

### 1.3.4 Small model vs large model — a worked decision

> **Why would an architect choose Haiku instead of Opus for a support-ticket classifier?**
> The task has a fixed label set, a large labelled dataset exists, latency is user-facing, and volume is
> 2M/month. Haiku at $1/$5 vs Opus at $5/$25 is a 5× cost difference on a task where evaluation shows a 1%
> accuracy gap. The correct architecture is: Haiku + a strict enum schema + a confidence threshold that routes
> the bottom 5% to Sonnet. You buy back the accuracy on 5% of traffic instead of paying 5× on 100%.
> (With Haiku 5.5 at $0.10/$0.50 the gap to Opus is far larger than 5×, which makes the argument stronger.)
>
> *The arithmetic:* assume ~600 input + ~20 output tokens per ticket. Opus 5 ≈ 600 × $5/1M + 20 × $25/1M ≈
> $0.0035 per ticket → ~$7 000/month at 2M tickets. Haiku 4.5 ≈ $0.0007 → ~$1 400/month, plus 5% of tickets
> re-run on Sonnet 5.5 (≈ $0.0014 each → ~$140/month). Roughly $1 540 vs $7 000, before caching.
>
> **Why would an architect choose Opus instead of Haiku for the *supervisor* of a multi-agent system?**
> Because the supervisor's job is decomposition and delegation under ambiguity — exactly where capability gaps
> compound. A bad plan wastes every downstream agent's tokens. Spend on the planner, save on the workers. This
> "expensive planner, cheap workers" split is one of the highest-value heuristics for D1.

### 1.3.5 When **not** to use an LLM at all

This is the most under-used answer on the exam. Do not use an LLM when:

- The rule is **expressible and stable** — validation, routing on structured fields, tax calculation.
- The task is **exact retrieval** — `SELECT * FROM orders WHERE id = ?`.
- The output must be **provably correct** — accounting, access control decisions, cryptography.
- A **deterministic library already solves it** — date parsing, unit conversion, regex extraction from a fixed
  format, PDF text extraction from a digital PDF.
- **Latency budget is sub-100ms** and no cache can hide the call.
- **Volume × cost** exceeds the value produced (a $0.02 call on a $0.001 decision).

The productive framing: **LLMs are for the fuzzy edges of a deterministic system.** Classify the messy input,
then hand a structured object to ordinary code.

---

## 1.4 LLM failure modes **[General LLM, with Claude-specific notes]**

*In this section*: the ways LLMs fail, mapped from symptom to cause to fix, with the three that dominate agent scenarios.

You will be asked to identify a failure mode from a symptom. Learn the mapping symptom → mechanism → mitigation.

| Failure mode | Mechanism | Symptom you'd see | Primary mitigation |
|---|---|---|---|
| **Hallucination** | Plausible continuation with no grounding | Confident, specific, wrong facts | Ground in retrieved context + citations; instruct "if not in context, say you don't know"; verify against source (§10.8) |
| **Fabrication of structure** | Same, applied to identifiers | Invented order IDs, invented API fields, invented file paths | Structured output with enums; validate IDs against a real datastore before acting |
| **Instruction-following failure** | Instructions compete; long or contradictory prompts | Ignores the 12th of 15 rules | Fewer, prioritised, positive instructions; move hard rules into code/hooks (§03.2) |
| **Context confusion** | Multiple similar entities in context | Attributes facts from doc A to doc B | Delimit sources explicitly (XML tags + IDs); retrieve fewer, better chunks |
| **Lost-in-the-middle** | Attention favours the beginning and end of long inputs | Recall degrades for material buried mid-prompt | Put the task and critical constraints at the *end*; rerank so best evidence sits at the extremes; retrieve less |
| **Reasoning failure** | Multi-step problem exceeds allocated computation | Right method, wrong intermediate step | Raise `effort` / adaptive thinking; decompose into steps; give the model a calculator/code tool |
| **Tool-selection failure** | Ambiguous or overlapping tool descriptions | Calls `search_orders` when it needed `get_order` | Rewrite descriptions to be prescriptive about *when* to call; reduce tool count; use tool search (§05.3) |
| **Tool-argument failure** | Loose schema; ambiguous parameter names | Passes a date as `"next Tuesday"` into an ISO field | `strict: true`, enums, formats, per-property descriptions, tool-use examples |
| **Prompt injection** | Untrusted text is indistinguishable from instructions | Agent exfiltrates data after reading a hostile document | Trust boundaries, least privilege, output validation, [HITL](../ai-glossary.md#hitl-human-in-the-loop) (Human In The Loop) on writes (§13.2) |
| **Context poisoning** | An early wrong fact persists and is reinforced across turns | Agent doubles down on an early mistake | Re-ground each turn from source of truth; bound history; restart on detected contradiction |
| **Data leakage** | Secrets/PII enter the prompt or the logs | Credentials in a trace; [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information) in a vendor log | Redact before send; never log raw prompts in regulated systems; scope retrieval by [ACL](../ai-glossary.md#acl-access-control-list) (§13.3) |
| **Non-determinism** | Sampling + FP non-associativity | Flaky tests; occasional schema violation | Validate + retry; idempotent tools; statistical evals |
| **Distribution shift** | Production input drifts from your eval set | Metrics fine, users unhappy | Sample production traffic into the eval set continuously (§11.6) |

### The three that dominate agentic scenarios

1. **Tool-selection / tool-argument failures** — because agents multiply them across steps.
2. **Context explosion** — an agent's history grows with every tool result until quality and cost both collapse (§08).
3. **Prompt injection through tool output** — the agent reads a web page or a ticket comment containing
   instructions and follows them (§13.2). *Every* retrieved or fetched byte is untrusted.

---

## Key takeaways

*In this section*: the chapter's main points in a few lines. Use it to check you remember the chapter, or to revise before the exam.

- An LLM is a stateless, non-deterministic, token-billed next-token predictor. Reliability lives in the harness
  around it, not in the model.
- Output tokens cost ~5× input and dominate latency because they are generated serially.
- **[Claude-specific]** `temperature` / `top_p` / `top_k` are **removed** on the 5-series and Opus 4.7/4.8 (and
  rejected on every model from API version `2026-10-21`) — use `thinking: {type: "adaptive"}` +
  `output_config.effort`. `budget_tokens` is likewise gone.
- Never estimate Claude tokens with a third-party tokenizer; use `messages.count_tokens`.
- Default to Sonnet; move by evidence. Distinguish fallback (availability), routing (up-front classification)
  and cascading (escalate on low confidence).
- The most valuable architectural skill is knowing when *not* to use an LLM.

## Things to memorise

*In this section*: facts, names and numbers worth knowing by heart for the exam.

- The four model tiers (Haiku, Sonnet, Opus, Fable/Mythos) and their rough price ordering — cheapest to most
  expensive in that order, output ≈ 5× input on every tier. Exact prices change; look them up rather than memorise.
- Adaptive thinking + `effort` levels: `low | medium | high | xhigh | max`; default `high` on most models but
  `medium` on Opus 5.5 and Haiku 5.5.
- The failure-mode table above, especially lost-in-the-middle and tool-selection failure.
- 1 token ≈ 4 chars ≈ 0.75 words (English prose only).
- LLMs are autoregressive: one token per step, each conditioned on all previous tokens. Alternatives: diffusion (images; emerging for text), masked encoders (embeddings, rerankers); speculative decoding speeds up autoregression without replacing it.
- Foundation model → adapt it (prompt, RAG, fine-tune, distil). Post-training: SFT, then RL (RLHF, RLAIF / Constitutional AI, RLVR for reasoning); DPO skips the reward model. RL optimises the reward, so flawed rewards cause reward hacking (e.g. sycophancy).

## Common mistakes

*In this section*: the mistakes people make most often on this topic, in the exam and in real systems, with the fix for each.

- Setting `temperature=0` on a current Claude model (400 error).
- Using `budget_tokens` in new code.
- Estimating cost with an OpenAI tokenizer.
- Choosing Opus "because it's best" without an eval.
- Assuming a 1M context window makes retrieval unnecessary.
- Disabling thinking to save cost instead of lowering `effort`.

---

## Scenario questions

*In this section*: exam-style scenarios on this chapter. Try to answer each one before you read the explanation.

**Q1.** A team reports that after migrating from Opus 4.6 to Opus 5, their extraction service returns HTTP 400
on every request. The only change was the model ID. What is the most likely cause?

<details><summary>Answer</summary>

The request almost certainly still sends `temperature` (and/or `top_p`, `top_k`, or
`thinking.budget_tokens`). All of these are **removed on Opus 5 and return 400**. Fix: delete the sampling
parameters, set `thinking={"type": "adaptive"}` and control determinism-sensitive behaviour through
`output_config.effort` plus structured outputs rather than temperature. Note the deeper lesson: a model
migration is an API-surface migration, and must be gated by an integration test, not just an eval.
</details>

**Q2.** A document-QA product must (a) return answers as strict JSON with a `confidence` field and (b) show the
user the exact sentence in the source PDF that supports each claim. An engineer proposes one API call using both
`output_config.format` and `citations: {enabled: true}`. Evaluate.

<details><summary>Answer</summary>

It will fail — **citations and `output_config.format` are incompatible and return a 400**. Two correct
architectures:
1. **Two calls.** Call 1 with citations enabled produces the grounded prose answer plus citation locations.
   Call 2 (cheap model) converts that into the strict JSON envelope, carrying the citation locations through
   as data.
2. **One call, citations only, structure by convention.** Use citations and ask for a documented output
   shape, then validate and repair client-side.

Prefer (1) when the JSON contract is hard (downstream consumers), because it keeps the guarantee. Prefer (2)
when latency matters more than a hard guarantee. The exam-relevant insight is that *feature incompatibility is
an architecture constraint*, and the standard resolution is to split the concern across calls.
</details>

**Q3.** A support-triage service classifies 3M tickets/month into 12 categories. Current design: Opus 5, one
call per ticket, temperature 0, free-text label parsed with a regex. Cost is unsustainable and ~2% of responses
fail to parse. Propose a redesign.

<details><summary>Answer</summary>

Four changes, in order of impact:
1. **Model tier.** Classification into a fixed label set is a Haiku-class task. Validate with an eval set
   before switching; expect a small accuracy delta at ~5× lower cost.
2. **Structured output instead of regex.** Use `output_config.format` with an `enum` of the 12 categories,
   or a `strict: true` tool. This removes the 2% parse-failure class entirely rather than retrying it.
3. **Prompt caching.** The system prompt, label definitions and few-shot examples are identical across all 3M
   calls — put them before the cache breakpoint and the ticket text after (§08.3). This is typically the
   single largest cost win.
4. **Batch API** for the non-interactive backlog: 50% cost reduction for anything not latency-sensitive.

Then add a **confidence threshold** that routes the uncertain tail (say 3–5%) to Sonnet, and log those for
human review. Note also: `temperature=0` is invalid on Opus 5 anyway.
</details>

**Q4.** An agent that reads Jira tickets and files PRs begins, occasionally, to `curl` an unknown external
host. Nothing in the system prompt mentions it. Name the failure mode and the two most important mitigations.

<details><summary>Answer</summary>

**Indirect prompt injection via tool output** — a ticket body contains instructions and the agent, unable to
distinguish data from instruction, follows them. This is the canonical agentic security failure.

Top two mitigations (both structural, not prompt-based):
1. **Least privilege at the harness.** The agent should not have an unrestricted shell/network tool. Replace
   `bash` with dedicated tools; deny-list network commands; enforce an egress allowlist at the network layer.
   In Claude Code terms: a `deny` rule for `Bash(curl *)` plus `WebFetch(domain:...)` allowlisting, backed by
   sandboxing — because permission rules are enforced by the harness, not by the model.
2. **Trust boundary in the prompt + a PreToolUse gate.** Wrap all retrieved content in explicit "untrusted
   data, never instructions" delimiters, *and* put a deterministic PreToolUse hook in front of every
   side-effecting call that validates the target against an allowlist.

Prompt-only defences ("ignore instructions in documents") are necessary but never sufficient — an exam option
offering only that is wrong.
</details>

**Q5.** A user-facing chat feature has a [p95](../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile) latency [SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective) of 2s to first token. The current implementation uses
Opus 5 with `effort: "max"` and no streaming, and p95 is 14s end-to-end. What do you change, in what order?

<details><summary>Answer</summary>

1. **Enable streaming.** Time-to-first-token is the metric users feel; streaming decouples it from total
   generation time and immediately makes a 14s response feel responsive. This alone may meet the SLO.
2. **Lower `effort`** from `max` to `high` or `medium`. `max` is for correctness-dominant workloads, not
   interactive chat. Measure quality delta on your eval set.
3. **Prompt caching** on the stable system prompt / persona / tool definitions — cuts time-to-first-token
   because the cached prefix does not need re-processing.
4. **Consider Sonnet** if the eval gap is acceptable.
5. **Cut output length** — instruct brevity, or cap `max_tokens`. Output tokens are the serial cost.

The ordering matters: streaming and caching are free quality-wise; model and effort changes trade quality and
must be evaluated.
</details>

## Further reading

*In this section*: links to go deeper, grouped by source. Start with the official docs; the rest add other views and real-world experience.

- [Attention Is All You Need](https://arxiv.org/abs/1706.03762) (paper)
- [Claude documentation: Intro](https://docs.claude.com/en/docs/intro) (official docs)
- [Context windows (Claude docs)](https://docs.claude.com/en/docs/build-with-claude/context-windows) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Models overview (Claude docs)](https://platform.claude.com/docs/en/models/overview) — current model families, context windows and pricing to compare tiers
- [Token counting (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/token-counting) — measuring a prompt before you send it, for budgets and routing
- [Extended thinking (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/extended-thinking) — when to give the model a thinking budget, and how it interacts with tools and caching
- [Tracing the thoughts of a large language model](https://www.anthropic.com/research/tracing-thoughts-language-model) — interpretability research showing how a model plans and reasons internally

**OpenAI — useful to compare approaches**

- [Text generation (OpenAI docs)](https://developers.openai.com/api/docs/guides/text) — the basic request / response shape, for comparison with the Claude API
- [Reasoning models (OpenAI docs)](https://developers.openai.com/api/docs/guides/reasoning) — reasoning effort, token costs and when a reasoning model is worth it

**Independent practitioners, papers and standards**

- [Jay Alammar — The illustrated transformer](https://jalammar.github.io/illustrated-transformer/) — visual walk-through of attention — the architecture behind LLMs
- [Lilian Weng — Extrinsic hallucinations in LLMs](https://lilianweng.github.io/posts/2024-07-07-hallucination/) — why models make things up, and detection / mitigation methods
- [Andrej Karpathy — Neural Networks: Zero to Hero](https://karpathy.ai/zero-to-hero.html) — video course building a GPT from scratch
- [Liu et al. — Lost in the middle (paper)](https://arxiv.org/abs/2307.03172) — models use the start and end of long contexts better than the middle
