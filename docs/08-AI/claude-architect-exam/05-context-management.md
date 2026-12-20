# Context Management & Reliability (Domain 5 — 15%)

> **Before you start**: Do you know what happens when a conversation exceeds Claude's context window? And more importantly, do you know how to prevent it from being a problem?

---

## The Context Window Constraint

*In this section*: what has to fit in the context window.

Claude's context window is finite. Everything that matters must fit: system prompt + conversation history + tool results + the current request + the response to generate.

**Current Claude limits** (approximate, at the time of writing — check the models page or the Models API, whose `max_input_tokens` field gives each model's window):
- Current Opus / Sonnet / Haiku 5.x models: 1,000,000 tokens (roughly 750,000 English words); older models such as Claude Haiku 4.5: 200,000 tokens
- A [token](../ai-glossary.md#token) is a chunk of text of about ¾ of an English word on average; code and non-English text use more tokens per word
- This sounds large — but long agentic sessions, [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) documents, and tool outputs fill it fast. Bigger is also not free: every token you send is billed on every call, adds latency, and models tend to use information in the middle of a very long context less reliably ([lost in the middle](../ai-glossary.md#lost-in-the-middle))

**When context is exceeded**: the Messages API does **not** silently drop old messages — a request whose input plus `max_tokens` is too large is rejected with an error. The silent failures happen one level up: an application (or Claude Code's auto-compaction) trims or summarises history to fit, and whatever it drops — an early instruction, a customer's original complaint — is simply gone, leading to forgotten instructions, repeated work, or contradictory responses. That is why you design what to keep, instead of letting truncation decide.

---

## Context Bloat Prevention

*In this section*: where context bloat comes from and three ways to stop it.

### The Four Sources of Context Bloat

1. **Conversation history accumulation** — every turn adds tokens
2. **Verbose tool responses** — tools returning full objects when summaries suffice
3. **Redundant system prompt content** — repeating things Claude already knows
4. **Inefficient document inclusion** — pasting full documents when chunks suffice

### Strategy 1: Conversation Compression

```python
def manage_context(messages, system_prompt, max_tokens=150000):
    current_tokens = count_tokens(system_prompt) + count_tokens(messages)

    if current_tokens > max_tokens * 0.8:  # 80% threshold triggers compression
        # Keep first message (task) + last 5 messages (recent context)
        important = messages[:1] + messages[-5:]

        # Summarize the middle
        middle = messages[1:-5]
        summary = claude.create(f"Summarize these conversation turns in 200 words: {middle}")

        messages = [
            messages[0],
            {"role": "assistant", "content": f"[Summary of previous work]: {summary}"},
            *messages[-5:]
        ]

    return messages
```

Two practical cautions for code like this: (1) messages must still alternate correctly, and you must never cut between an assistant `tool_use` block and the user `tool_result` that answers it — the API rejects a `tool_result` whose `tool_use` is gone; (2) the summary is lossy, so copy hard facts (IDs, amounts, decisions, user constraints) into it explicitly.

**Built-in alternatives** (check the docs for current status — both were in beta at the time of writing):
- **Server-side compaction**: the API summarises earlier context automatically when input passes a threshold and returns a compaction block you send back on the next request.
- **Context editing**: clears old tool results (or thinking blocks) from the conversation before the model sees it — ideal for agents whose context is mostly stale tool output.

Claude Code does the same thing for you: it auto-compacts a long session, and you can run `/compact` (optionally with focus instructions) or `/clear` to start fresh.

### Strategy 2: Trim Tool Responses

❌ Tool returns everything:
```json
{"customer": {"id": "CUST-1234", "name": "Alice", "email": "alice@co.com",
  "address": {...}, "preferences": {...}, "full_order_history": [500 items], ...}}
```

✅ Tool returns what's needed:
```json
{"id": "CUST-1234", "name": "Alice", "email": "alice@co.com", "plan": "enterprise",
  "recent_orders": [3 items], "open_issues": 1}
```

**Rule**: Tool responses should be the minimum information needed for the next decision, not the full record.

### Strategy 3: Preserve Critical Information Explicitly

When conversations will be long, repeat critical constraints periodically:

```python
# In agent loop — remind Claude of key constraints every 10 iterations
if iteration % 10 == 0:
    messages.append({
        "role": "user",
        "content": "Reminder: You are working on task X. Current goal: Y. Constraints: Z."
    })
```

---

## Prompt Caching

*In this section*: what to cache, what not to, and how.

**[Prompt caching](../ai-glossary.md#prompt-caching--prefix-caching)** stores portions of the prompt at Anthropic's infrastructure, avoiding reprocessing the same tokens on every call.

### What to cache:
- Large, stable system prompts (company policies, codebases)
- Long reference documents that don't change per request
- Few-shot examples that are reused across many calls

### What NOT to cache:
- Dynamic user-specific content
- Per-request context that changes every time

### Implementation:
```python
response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=1024,
    system=[
        {
            "type": "text",
            "text": large_stable_document,  # 50,000 tokens of reference docs
            "cache_control": {"type": "ephemeral"}  # Cache everything up to and including this block
        }
    ],
    messages=[{"role": "user", "content": user_question}],  # Dynamic — after the breakpoint, not cached
)

print(response.usage.cache_creation_input_tokens)  # > 0 on the first call (cache write)
print(response.usage.cache_read_input_tokens)      # > 0 on later calls (cache hit)
```

**Cost savings**: Cached tokens cost ~10% of regular input token price.
**Cache duration**: Ephemeral cache lasts ~5 minutes of inactivity.

**How it works**: caching is a **prefix match**. The request is processed in the order `tools` → `system` → `messages`; a `cache_control` marker says "remember everything up to here". On the next call, if every byte before the marker is identical, the API reuses the stored work instead of re-processing that part. Change one character early on (a timestamp in the system prompt, tools in a different order) and everything after it is a miss. So: stable content first, volatile content last. There is also a minimum cacheable length (from about 1,000 to a few thousand tokens depending on the model); shorter prefixes are simply not cached.

**The pricing has three parts** (multipliers of the normal input price, at the time of writing): a cache **write** costs 1.25× (5-minute TTL) or 2× (optional 1-hour TTL), a cache **read** costs 0.1×, and the TTL (time to live) resets every time the cache is hit.

**Worked example**: a 50,000-token policy manual, 1,000 questions per day, model input price $4 per million tokens.
- Without caching: 1,000 × 50,000 = 50M tokens → **$200/day**
- With caching, traffic steady enough that the cache never expires: 1 write (50,000 × 1.25 = 62,500 token-equivalents) + 999 reads (999 × 50,000 × 0.1 ≈ 5M) ≈ 5.06M → **about $20/day**, roughly 90% less, plus a faster time to first token.
- If traffic is bursty and the 5-minute cache keeps expiring, every burst pays the 1.25× write again — consider the 1-hour TTL.

---

## RAG Architecture for Knowledge-Heavy Apps

*In this section*: retrieving only the relevant pieces of a knowledge base.

### What is RAG?

**Retrieval Augmented Generation** — instead of including an entire knowledge base in the context, retrieve only the relevant pieces for each query.

```
User Query
    ↓
[Embed query] → Query vector
    ↓
[Search vector DB] → Top K relevant chunks
    ↓
[Inject chunks into context] → Claude generates answer grounded in retrieved docs
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Embed query | Step 7 in the full RAG pipeline (query encoding) | [10.1.2 The architecture](../cca-f-master-guide/10-rag-and-knowledge.md#1012-the-architecture) |
| Search vector DB / Top K | ANN search returning the k closest chunks (dense retrieval, top-k) | [10.5.1 How ANN search works at query time](../cca-f-master-guide/10-rag-and-knowledge.md#1051-how-ann-search-works-at-query-time), [glossary](../ai-glossary.md#k--top-k-and-top-n) |
| Inject chunks into context | Context assembly (the "augmentation" in RAG) | [10.8.1 Context assembly](../cca-f-master-guide/10-rag-and-knowledge.md#1081-context-assembly) |

### When to use RAG:
- Knowledge base too big to send with every request (Anthropic's own guidance: below roughly 200,000 tokens — about 500 pages — you can often just put the whole knowledge base in the prompt and use prompt caching; 10,000 words is only ~13,000 tokens and fits easily)
- Knowledge updates frequently (don't want to retrain)
- Need citations/traceability
- Compliance requires knowing which documents were used

### When NOT to use RAG:
- Knowledge base is small and stable (just include it)
- Query doesn't require factual lookup (creative tasks, code generation)
- Latency is critical (retrieval adds 100-500ms)
- When accuracy of retrieval itself is uncertain (garbage in, garbage out)

### RAG Architecture Diagram:
```
[Documents]
     ↓
[Chunker] → chunks
     ↓
[Embedder] → vectors
     ↓
[Vector DB] (Pinecone, Weaviate, pgvector)
     
User Query → [Embedder] → query vector → [Search] → Top K chunks
                                                           ↓
                                                    [Inject into prompt]
                                                           ↓
                                                    Claude → Answer
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Chunker | Chunking step (splitting) | [10.3 Chunking](../cca-f-master-guide/10-rag-and-knowledge.md#103-chunking) |
| Embedder | Embedding model (vectorise / encode) | [10.4 Embeddings](../cca-f-master-guide/10-rag-and-knowledge.md#104-embeddings-engineering-knowledge) |
| Vector DB | Index / vector store | [10.5 Vector databases](../cca-f-master-guide/10-rag-and-knowledge.md#105-vector-databases) |
| Search → Top K chunks | Retrieval; production systems add keyword search, fusion and reranking | [10.5.3 Fusing dense and keyword results (RRF)](../cca-f-master-guide/10-rag-and-knowledge.md#1053-fusing-dense-and-keyword-results-rrf), [10.7 Reranking](../cca-f-master-guide/10-rag-and-knowledge.md#107-reranking) |
| Inject into prompt | Context assembly | [10.8.1 Context assembly](../cca-f-master-guide/10-rag-and-knowledge.md#1081-context-assembly) |

---

## Retrieval Quality

*In this section*: chunking, hybrid search and contextual embeddings.

The quality of RAG answers depends entirely on retrieval quality. Claude can't answer well with wrong documents.

### Chunking strategies:
| Strategy | Size | Best for |
|---|---|---|
| Fixed size | 512 tokens | Uniform docs |
| Sentence | Varies | Prose documents |
| Paragraph | Varies | Documents with clear structure |
| Semantic | Varies | Maximum relevance |

**Key principle**: Chunks should be self-contained — a chunk that requires context from the previous chunk is a bad chunk.

### Hybrid search (BM25 + semantic):
```python
# Semantic search alone misses exact matches
# BM25 alone misses semantic similarity
# Hybrid captures both

def hybrid_search(query, k=5):
    semantic_results = vector_db.search(embed(query), k=k*2)
    keyword_results = bm25_index.search(query, k=k*2)

    # Reciprocal Rank Fusion to merge
    combined = reciprocal_rank_fusion(semantic_results, keyword_results)
    return combined[:k]
```

**When to use hybrid**: Always. Pure semantic misses exact product names, codes, IDs. Pure [BM25](../ai-glossary.md#bm25-best-matching-25) (Best Matching 25 — keyword relevance scoring) misses paraphrase queries.

### Contextual embeddings:
Instead of embedding raw chunks, prepend document context:
```python
chunk_text = f"""
Document: {document.title}
Section: {chunk.section}
Content: {chunk.text}
"""
# Embed this enriched chunk (49% improvement in retrieval accuracy)
```

**Where the 49% comes from**: it is from Anthropic's "Contextual Retrieval" write-up, and it measures something slightly different from the snippet above. There, an LLM reads the *whole document* and writes a short, chunk-specific context ("This chunk is from ACME's Q2 2023 10-Q; the previous quarter's revenue was $314M...") which is prepended before **both** embedding and BM25 indexing. That combination cut the top-20 retrieval failure rate by 49%, and by 67% when a reranker was added. Prepending title and section headings, as above, is the cheap version of the same idea — helpful, but don't quote the 49% for it. Prompt caching keeps the per-chunk LLM calls affordable, because the full document is cached across all its chunks. (ACME is a made-up company name; a 10-Q is the quarterly financial report US public companies file.)

**Why it matters — a mini example**: the chunk "Revenue grew 3% over the previous quarter" embeds almost identically for every company and every quarter. A query like "ACME Q2 2023 revenue growth" can then retrieve the wrong one. With context prepended, the chunk carries "ACME" and "Q2 2023", so both the embedding and the keyword index can match it.

---

## Error Handling & Graceful Degradation

*In this section*: retries with backoff and degrading gracefully.

### Retry with exponential backoff:
```python
import time

def call_with_retry(func, max_retries=3):
    for attempt in range(max_retries):
        try:
            return func()
        except RateLimitError:
            if attempt == max_retries - 1:
                raise
            wait_time = 2 ** attempt  # 1s, 2s, 4s
            time.sleep(wait_time)
        except APIError as e:
            if e.status_code >= 500:  # Retryable
                time.sleep(2 ** attempt)
            else:  # Not retryable (400s)
                raise
```

The sketch above shows the idea. With the real Python SDK, two details matter: the SDK **already retries** connection errors, 408, 409, 429 and 5xx responses twice with exponential backoff (configurable with `max_retries`), and the exception classes are `anthropic.RateLimitError` (429), `anthropic.InternalServerError` (5xx, including 529 "overloaded") and `anthropic.APIStatusError` (any HTTP error, with `.status_code`). So in practice you tune the SDK and add jitter-based retries only at the job level:

```python
import random, time
import anthropic

client = anthropic.Anthropic(max_retries=4)   # SDK handles transient errors with backoff

def ask(prompt: str, attempts: int = 3) -> str:
    for attempt in range(attempts):
        try:
            r = client.messages.create(model="claude-opus-5-5", max_tokens=1024,
                                       messages=[{"role": "user", "content": prompt}])
            return r.content[0].text
        except (anthropic.RateLimitError, anthropic.InternalServerError):
            if attempt == attempts - 1:
                raise
            time.sleep(2 ** attempt + random.uniform(0, 1))   # backoff + jitter
        except anthropic.APIStatusError:
            raise   # 400/401/403/404: retrying the same request won't help — fix it
```

**Why jitter**: if 500 workers all hit a rate limit at the same moment and all wait exactly 2 s, they all retry at the same moment and hit it again (a "thundering herd"). A random extra delay spreads them out.

### Graceful degradation pattern:
```python
def get_answer(query):
    try:
        # Primary: full RAG with context
        docs = retrieve_documents(query)
        return claude.answer_with_docs(query, docs)
    except RetrievalError:
        # Fallback 1: answer without retrieval (may hallucinate)
        return claude.answer(query + " (Note: reference docs unavailable)")
    except APIError:
        # Fallback 2: cached response for common queries
        if query in response_cache:
            return response_cache[query] + " (cached response)"
        raise  # Can't degrade further
```

---

## Escalation Patterns

*In this section*: when a system should stop and involve a person.

**When should a system stop and involve a human?**

Define escalation conditions explicitly:
```python
def needs_escalation(response, context):
    return any([
        context.iteration_count >= MAX_ITERATIONS,
        response.confidence < CONFIDENCE_THRESHOLD,
        context.failed_tool_calls >= MAX_TOOL_FAILURES,
        is_sensitive_action(response.next_action),
        context.context_usage > 0.9,  # Context nearly full
    ])

def escalate(context, reason):
    return {
        "escalated": True,
        "reason": reason,
        "work_completed": context.completed_steps,
        "last_state": context.current_state,
        "resume_instructions": context.resumption_point,
        "recommended_next_step": context.last_plan_step
    }
```

**Key**: Never just say "I failed." Return everything the human needs to resume.

---

## 🧠 Decision Framework

*In this section*: how to choose between the options in this domain.

### Context strategy selection:

| Situation | Strategy |
|---|---|
| Knowledge base fits comfortably (≲ 200K tokens), stable | Include directly in context + prompt caching |
| Knowledge base too large for every request | RAG |
| Knowledge updates frequently | RAG |
| Very long agent sessions | Conversation compression |
| Repeated large system prompts | Prompt caching |
| Latency critical | Avoid RAG (or pre-warm cache) |
| Compliance / citation required | RAG with source tracking |

### RAG vs No RAG decision:

| Factor | Use RAG | Don't Use RAG |
|---|---|---|
| Knowledge base size | Large (too big to send every time) | Small (fits in context; cache it) |
| Knowledge update frequency | Frequent | Rare/never |
| Latency tolerance | High | Low |
| Factual grounding needed | Yes | No (creative tasks) |
| Citation required | Yes | No |

### Caching vs Retrieval:

| Factor | Caching | RAG Retrieval |
|---|---|---|
| Content changes | Rare | Frequent |
| Content size | Large, stable | Dynamic |
| Latency | Lower | Higher (retrieval step) |
| Cost | Lower on cache hit | Higher (embedding + search) |

---

## 🔍 Failure Modes & Debugging

*In this section*: what goes wrong in this domain and how to find the cause.

| Failure | Root Cause | Fix |
|---|---|---|
| Context truncation | History grew too long | Add compression at 80% threshold |
| Claude forgets instructions | Old context displaced | Periodically re-inject key constraints |
| RAG returns wrong docs | Poor chunking or embedding | Improve chunking; use hybrid search |
| RAG hallucination | Retrieved docs don't cover query | Add "only use provided documents" + cite source |
| Cache miss on every call | Dynamic content cached | Move dynamic content outside cache block |
| Retry storm | All retries fire simultaneously | Add jitter to backoff: `wait + random(0, 1)` |
| Tool responses fill context | Tools return full objects | Trim tool responses to needed fields only |
| Escalation rate too high | Thresholds too sensitive | Tune thresholds; expand agent capabilities |

---

## ⚖️ Trade-offs

*In this section*: the main trade-offs in this domain, side by side.

| Choice | Latency | Cost | Accuracy | Complexity |
|---|---|---|---|---|
| Include docs directly | Low | Higher (tokens) | Highest | Low |
| RAG | Medium (retrieval) | Lower | Good (depends on retrieval) | High |
| Prompt caching | Low | Much lower | Same | Medium |
| Conversation compression | Low | Lower | Slightly lower (info loss) | Medium |
| Hybrid search | Higher | Higher | Best retrieval | High |
| Semantic-only search | Medium | Medium | Good | Medium |

---

## 📊 Evaluation & Metrics

*In this section*: what to measure to know this part of the system works.

| Metric | What it tells you | Target |
|---|---|---|
| Context utilization % | Are you staying well below the limit? | <80% |
| RAG retrieval precision | Are retrieved docs relevant? | >85% |
| RAG answer faithfulness | Is answer grounded in retrieved docs? | >90% |
| Cache hit rate | How often is caching saving cost? | >60% for stable systems |
| Escalation rate | How often does context fill force escalation? | <5% |
| Retry success rate | Do retries actually work? | >70% |

---

## 🔗 Cross-domain Connections

*In this section*: how this domain links to the others.

- **→ Agentic Architecture**: Long agent sessions are the primary source of context bloat
- **→ Prompt Engineering**: Token-efficient prompts directly reduce context pressure; caching is a prompt technique
- **→ Tool Design**: Tool response verbosity is a major context consumer — design tools to return minimal data
- **→ Claude Code**: Long Claude Code sessions on large codebases hit context limits — use worktrees + focused prompts

---

## Quick Check

*In this section*: questions to answer from memory before you move on.

1. At what context utilization % should you start compression? (80%)
2. When should you NOT use RAG? (Small/stable knowledge base, latency-critical, creative tasks)
3. What does hybrid search combine? (Semantic embedding search + BM25 keyword search)
4. What's the cost of cached tokens vs regular? (~10% of regular price for cache reads; cache writes cost ~1.25×)
5. What must an escalation response always include? (Work completed, last state, resumption instructions)

---

## Interview / Exam Questions

*In this section*: exam-style questions with answers.

**Q: A RAG system returns factually wrong answers 20% of the time. What's the most likely cause and fix?**
A: Poor retrieval quality — wrong chunks are being retrieved. Fix: implement hybrid search (BM25 + semantic), improve chunking strategy, add contextual embeddings (prepend document title/section to chunks). Secondarily, add "only answer from the provided documents" instruction and require citations.

**Q: A long-running customer support agent session is losing the customer's initial complaint after 30 turns. What's happening and how do you fix it?**
A: Context truncation — conversation history has grown so large that early messages are being cut (by the application's trimming or compaction, not by the API itself). Fix: implement conversation compression at 80% context threshold. Preserve the first message (original complaint), summarize middle turns, keep last 5 turns. Even better, keep key facts (the complaint, order ID, promises made) in a structured state object that is re-inserted on every turn, so they never depend on surviving a summary.

**Q: Your RAG system costs too much. What are the first two optimizations to try?**
A: 1) Implement prompt caching for the stable system prompt and any fixed reference documents. 2) Switch to Message Batches [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) for non-real-time queries (50% cost reduction). Then evaluate if retrieval depth (top K) can be reduced without hurting accuracy.

**Q: How do you ensure a Claude agent doesn't retry a failed API call indefinitely?**
A: Set a max_retries limit (typically 3), use exponential backoff with jitter between retries, distinguish retryable errors (5xx, rate limits) from non-retryable ones (4xx validation), and surface structured error information after max retries so the orchestrator or human can decide next steps.

---

## ⚡ Cheat Sheet

*In this section*: this page on one screen, for last-minute revision.

```
CONTEXT MANAGEMENT:
  - Compress at 80% of limit
  - Keep: first message + last 5 turns + summary
  - Cache: stable system prompts (saves ~90% on cached tokens; writes cost 1.25×)
  - API errors if input is too long — it never silently truncates
  - Trim tool responses to minimum needed

RAG DECISION:
  Use when: large/dynamic knowledge, citations needed
  Skip when: small/stable knowledge, latency critical, creative tasks

HYBRID SEARCH = Semantic (embedding) + BM25 (keyword)
  Always better than either alone

CONTEXTUAL EMBEDDING:
  Prepend "Document: X, Section: Y" to each chunk (cheap version)
  Anthropic's Contextual Retrieval (LLM-written context + BM25):
  49% fewer failed retrievals, 67% with reranking

RETRY PATTERN:
  Max 3 retries, exponential backoff (1s, 2s, 4s), add jitter
  Distinguish retryable (5xx) vs non-retryable (4xx)

ESCALATION RESPONSE must include:
  - Work completed so far
  - Current state
  - Resumption instructions
  - Recommended next step

KEY METRICS:
  - Context utilization < 80%
  - RAG precision > 85%
  - Cache hit rate > 60%
  - Escalation rate < 5%
```

---

## Related Topics

*In this section*: what to read before and after this page.

- **Previous**: `04-tool-design-and-mcp.md`
- **Next**: `06-practice-scenarios.md`
- **Related**: `01-agentic-architecture.md` (escalation patterns), `03-prompt-engineering.md` (caching, token efficiency)
- **Decision guide**: `07-decision-frameworks.md`

## Further reading

*In this section*: links to go deeper, starting with the official docs.

- [Effective context engineering for AI agents (Anthropic)](https://www.anthropic.com/engineering/effective-context-engineering-for-ai-agents) (article)
- [Context windows (Claude docs)](https://docs.claude.com/en/docs/build-with-claude/context-windows) (official docs)
- [Prompt caching (Claude docs)](https://docs.claude.com/en/docs/build-with-claude/prompt-caching) (official docs)
- [Lost in the Middle: How Language Models Use Long Contexts](https://arxiv.org/abs/2307.03172) (paper)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) — how to keep an agent productive across many context windows (progress files, tests as the source of truth)
- [Context editing (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/context-editing) — automatically clearing stale tool results in long agent runs

**OpenAI — useful to compare approaches**

- [Conversation state (OpenAI docs)](https://developers.openai.com/api/docs/guides/conversation-state) — managing multi-turn history and context-window limits

**Independent practitioners, papers and standards**

- [Simon Willison — Context engineering](https://simonwillison.net/2025/Jun/27/context-engineering/) — why "context engineering" is a better name than prompt engineering
