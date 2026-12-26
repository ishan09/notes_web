# Search and RAG at Scale — Perplexity

> **Before You Start**: read the [study method](./index.md#how-to-study-a-team). The techniques are explained in depth in [CCA-F ch. 10 RAG and knowledge](../cca-f-master-guide/10-rag-and-knowledge.md).

**What you will be able to do after this page**

- Describe Perplexity's search architecture: a constantly refreshed index, AI-improved parsing into sub-document spans, hybrid retrieval and multi-stage ranking.
- Explain why each design choice exists, and map it to the RAG techniques you already know.
- Show with numbers why ranking is done in stages.
- Explain how Perplexity evaluated its search API, and why it open-sourced the framework.

**How to read this page**: the card, the architecture diagram, a runnable latency funnel, then a build exercise.

---

## Table of Contents

1. [Perplexity: an AI-first search architecture](#perplexity-an-ai-first-search-architecture)
2. [The architecture, mapped to RAG techniques](#the-architecture-mapped-to-rag-techniques)
3. [How they evaluated it](#how-they-evaluated-it)
4. [Worked example: why ranking is done in stages](#worked-example-why-ranking-is-done-in-stages)
5. [Build exercise](#build-exercise)
6. [Further reading](#further-reading)

---

## Perplexity: an AI-first search architecture

*In this section*: the problem Perplexity set out to solve, and the four design decisions in its write-up.

**The problem**: search APIs built for humans return **whole documents as blue links**. AI models need **compact, relevant passages**, fresh results and low latency. Perplexity's post, *Architecting and evaluating an AI-first search API*, describes the system behind its Search API, which it says handles **200 million queries a day**.

**Four design decisions**:

| Decision | What they did | Why |
|---|---|---|
| **A huge, fresh index** | Tracks **over 200 billion unique URLs**, tens of thousands of indexing operations per second. An **ML model predicts which URLs need (re)indexing**, because refreshing old pages competes with indexing new ones for a fixed budget | Stale or incomplete indexes were a main weakness of other APIs |
| **AI-improved parsing** | A content-understanding module parses pages with **dynamic rulesets**. Frontier LLMs assess parsing quality across real traffic and propose ruleset changes, which are validated and deployed: a self-improving loop | Clean extraction decides what can be retrieved later |
| **Sub-document units** | Pages are split into **sections and spans** that are retrieved and ranked as units in their own right | "Each token of context is precious": models do worse with long, polluted context |
| **Hybrid retrieval, multi-stage ranking** | Retrieve with **both lexical and semantic** search and merge (priority: completeness). Then rank in stages: fast lexical and embedding scorers first, **cross-encoder rerankers** last on the small remaining set | Completeness first, precision later, inside a tight latency budget |

**What to copy**: sub-document chunks; hybrid retrieval by default; staged ranking with a reranker at the end; an automated, reproducible eval comparing you with alternatives on quality **and** latency.

**Be careful**: you are not running a 200-billion-URL web index. The pattern scales down (hybrid search, rerank, compact passages); the crawling and freshness machinery usually does not apply to an internal knowledge base.

---

## The architecture, mapped to RAG techniques

*In this section*: Perplexity's pipeline as a diagram, with each stage linked to the technique explained on this site.

```mermaid
flowchart LR
    W[The web] --> CR["Crawl and refresh<br/>ML picks what to index"]
    CR --> PA["Parse with dynamic rulesets<br/>LLM-improved"]
    PA --> SP["Split into<br/>sub-document spans"]
    SP --> IX[("Index<br/>lexical + vector")]
    Q[Query] --> HR["Hybrid retrieval<br/>lexical + semantic, merged"]
    IX --> HR
    HR --> R1["Fast scorers<br/>lexical, embeddings"]
    R1 --> R2["Cross-encoder<br/>reranker"]
    R2 --> OUT["Compact, ranked spans<br/>for the AI model"]
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Crawl and refresh, ML picks what to index | Deciding which pages to fetch or re-fetch within a budget (crawl scheduling, freshness) | [Ingestion architecture](../ai-engineering-architecture/02-document-parsing-and-ingestion-architecture.md) |
| Parse with dynamic rulesets | Extracting clean content per site type; LLMs judge quality and propose rule changes (content understanding) | [CCA-F §10.2](../cca-f-master-guide/10-rag-and-knowledge.md#102-data-ingestion) |
| Split into sub-document spans | Chunking: sections and passages become the retrievable units | [CCA-F §10.3](../cca-f-master-guide/10-rag-and-knowledge.md#103-chunking) |
| Index (lexical + vector) | A keyword (inverted) index and a vector index over the same spans | [CCA-F §10.5](../cca-f-master-guide/10-rag-and-knowledge.md#105-vector-databases) |
| Hybrid retrieval | Both searches, merged, tuned for completeness (recall) | [CCA-F §10.5.3](../cca-f-master-guide/10-rag-and-knowledge.md#1053-fusing-dense-and-keyword-results-rrf) |
| Fast scorers | Cheap ranking over thousands of candidates | Worked example below |
| Cross-encoder reranker | The precise, expensive scorer on the final few | [CCA-F §10.7](../cca-f-master-guide/10-rag-and-knowledge.md#107-reranking) |
| Compact, ranked spans | The context handed to the model: few tokens, high relevance | [CCA-F ch. 8](../cca-f-master-guide/08-context-engineering.md) |

---

## How they evaluated it

*In this section*: benchmarks, metrics and results from the write-up.

- **Open-source framework**: they found no plug-and-play way to benchmark search APIs for AI agents, so they built and open-sourced one (`search_evals`). It stores task-level scores and agent outputs for every run, so results can be reproduced.
- **Benchmarks**: SimpleQA and FRAMES (single-step search), BrowseComp and HLE (deep research), graded with the prompted-classifier method from the original papers.
- **Latency**: reported at p50, p75 and p95 from the same cloud region for every provider. Their median was **358 ms**, over 150 ms ahead of the next-fastest provider, and p95 stayed under 800 ms.
- **Claim**: fastest and highest quality among the APIs they tested. Treat a vendor's own benchmark as a starting point, which is exactly why publishing the framework matters: others can rerun it.

**What to copy**: measure quality **and** latency percentiles together; use public benchmarks plus your own; make runs reproducible by storing outputs, not just scores.

---

## Worked example: why ranking is done in stages

*In this section*: the latency arithmetic behind a ranking funnel.

```python
"""Why multi-stage ranking: run cheap scorers on many candidates and the
expensive cross-encoder on only a few. Costs are illustrative compute times
per candidate; stages run with parallel workers. Run: python funnel.py"""
WORKERS = 32                                   # parallel scoring workers per query
stages = [  # (name, candidates in, keep, ms of compute per candidate)
    ("hybrid retrieval (lexical + vector)", 100_000_000, 2_000, None),   # index lookup
    ("fast lexical + embedding scorer",      2_000,       300,   0.05),
    ("small neural ranker",                  300,         50,    1.0),
    ("cross-encoder reranker",               50,          10,    20.0),
]
INDEX_LOOKUP_MS = 40
total = INDEX_LOOKUP_MS
print(f"{'stage':<38}{'in':>12}{'out':>7}{'ms':>8}")
for name, n_in, keep, ms in stages:
    t = INDEX_LOOKUP_MS if ms is None else n_in * ms / WORKERS
    total += 0 if ms is None else t
    print(f"{name:<38}{n_in:>12,}{keep:>7,}{t:>8.1f}")
print(f"{'funnel total':<57}{total:>8.1f}")
naive = 2_000 * 20.0 / WORKERS + INDEX_LOOKUP_MS
print(f"{'cross-encoder on all 2,000 candidates':<57}{naive:>8.1f}")
```

Output:

```text
stage                                           in    out      ms
hybrid retrieval (lexical + vector)    100,000,000  2,000    40.0
fast lexical + embedding scorer              2,000    300     3.1
small neural ranker                            300     50     9.4
cross-encoder reranker                          50     10    31.2
funnel total                                                 83.8
cross-encoder on all 2,000 candidates                      1290.0
```

**How to read it**: with illustrative per-candidate costs, the four-stage funnel takes about **84 ms** of compute per query, while running the cross-encoder on all 2,000 retrieved candidates would take about **1.3 seconds**, 15 times more, before the AI model even starts. Each stage cuts the candidate list so the next, more expensive stage can afford to look closely. This is the same reason RAG systems retrieve 20–50 chunks and rerank to 5 ([§10.7](../cca-f-master-guide/10-rag-and-knowledge.md#107-reranking)).

---

## Build exercise

*In this section*: apply the pattern to a small corpus.

1. Index 1,000 of your own documents as **passages** (not whole documents) with both BM25 and vectors.
2. Build: hybrid retrieval (top 100) → reranker (top 5). Measure recall@5 on 30 questions, and p50/p95 latency.
3. Remove one stage at a time (vector only, BM25 only, no reranker) and record the change in quality and latency.
4. Write a one-paragraph design decision, Perplexity-style: what you kept, what you dropped, and the numbers that justify it.

---

## Further reading

*In this section*: the primary sources for this page.

- [Perplexity — Architecting and evaluating an AI-first search API](https://research.perplexity.ai/articles/architecting-and-evaluating-an-ai-first-search-api) and the [search_evals framework](https://github.com/perplexityai/search_evals)
- On this site: [CCA-F ch. 10 RAG and knowledge](../cca-f-master-guide/10-rag-and-knowledge.md), [enterprise document Q&A walkthrough](../ai-engineering-architecture/11-ai-system-design-walkthroughs/02-enterprise-document-qa.md)
