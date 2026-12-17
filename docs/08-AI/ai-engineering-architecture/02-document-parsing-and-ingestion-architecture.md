# Document Parsing and Ingestion Architecture

> **New to the vocabulary?** Abbreviations and key terms ([RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), [ANN](../ai-glossary.md#ann-approximate-nearest-neighbour) (Approximate Nearest Neighbour), [BM25](../ai-glossary.md#bm25-best-matching-25) (Best Matching 25 — keyword relevance scoring), [RRF](../ai-glossary.md#rrf-reciprocal-rank-fusion) (Reciprocal Rank Fusion), [TTFT](../ai-glossary.md#ttft-time-to-first-token) (Time To First Token), [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information)…) are explained in the [AI Glossary](../ai-glossary.md).

> **Before You Start**: Read [RAG and knowledge](../cca-f-master-guide/10-rag-and-knowledge.md) for chunking, embeddings, retrieval and reranking basics. This page covers what happens *before* retrieval: turning messy enterprise documents into a fresh, permission-aware index — the part that decides most RAG quality.

**In 3 sentences**:
- RAG quality is capped by ingestion quality: if a table is flattened into nonsense, a heading is lost or a deleted document stays indexed, no prompt or model fixes it later.
- A production ingestion pipeline has stages — **connect → detect changes → parse → clean → chunk → enrich with metadata → embed → index** — each idempotent, observable and re-runnable.
- The architect's concerns are **freshness** (incremental updates and deletes), **permissions** (users only retrieve what they may read), **re-indexing** (changing chunking or embedding models safely) and **cost at scale**.

---

## Table of Contents

1. [The Pipeline at a Glance](#the-pipeline-at-a-glance)
2. [Parsing — Turning Files into Structured Text](#parsing--turning-files-into-structured-text)
3. [Chunking — Choosing a Strategy](#chunking--choosing-a-strategy)
4. [Metadata and Enrichment](#metadata-and-enrichment)
5. [Embeddings and Indexing](#embeddings-and-indexing)
6. [Freshness — Incremental Ingestion and Deletes](#freshness--incremental-ingestion-and-deletes)
7. [Permissions — Security-Trimmed Retrieval](#permissions--security-trimmed-retrieval)
8. [Re-Indexing Safely (Blue/Green Index)](#re-indexing-safely-bluegreen-index)
9. [Data Readiness Checklist](#data-readiness-checklist)
10. [Anti-Patterns](#anti-patterns)
11. [Interview Questions](#interview-questions)

---

## The Pipeline at a Glance

```mermaid
flowchart LR
    SRC["Sources<br/>SharePoint, Confluence, S3,<br/>Google Drive, DBs, tickets"] --> CON["Connectors<br/>(pull or webhook/CDC)"]
    CON --> CD{"Changed?<br/>(hash / version / mtime)"}
    CD -- no --> SKIP["Skip"]
    CD -- yes --> PARSE["Parse<br/>text, layout, tables, OCR"]
    PARSE --> CLEAN["Clean<br/>headers/footers, boilerplate,<br/>PII redaction if required"]
    CLEAN --> CHUNK["Chunk<br/>structure-aware"]
    CHUNK --> META["Enrich metadata<br/>source, section, ACL,<br/>dates, doc type"]
    META --> EMB["Embed<br/>(batched)"]
    EMB --> IDX[("Index<br/>vector + keyword")]
    PARSE -. failures .-> DLQ["Dead-letter queue<br/>+ alert"]
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Connectors (pull or webhook/CDC) | Code that reads each source system; CDC = change data capture | [Freshness — Incremental Ingestion and Deletes](#freshness--incremental-ingestion-and-deletes), [glossary](../ai-glossary.md#cdc-change-data-capture) |
| Changed? (hash / version / mtime) | Change detection so only new or edited documents are re-processed (incremental ingestion) | [Freshness — Incremental Ingestion and Deletes](#freshness--incremental-ingestion-and-deletes) |
| Parse | Extraction of text, layout, tables, OCR | [Parsing — Turning Files into Structured Text](#parsing--turning-files-into-structured-text) |
| Clean | Normalisation: boilerplate removal, PII redaction | [10.2.1 Cleaning (normalisation)](../cca-f-master-guide/10-rag-and-knowledge.md#1021-cleaning-normalisation) |
| Chunk | Splitting into retrievable pieces | [Chunking — Choosing a Strategy](#chunking--choosing-a-strategy) |
| Enrich metadata | Attach source, section, ACL, dates (enrichment) | [Metadata and Enrichment](#metadata-and-enrichment) |
| Embed / Index | Vectorise; store vectors + keyword index | [Embeddings and Indexing](#embeddings-and-indexing) |
| Dead-letter queue | Where failed documents go for inspection | [glossary](../ai-glossary.md#dlq-dead-letter-queue) |

**Why a pipeline, not a script**: enterprise corpora change daily, contain millions of files in many formats, and fail in partial ways. Each stage needs retries, a dead-letter queue, metrics (documents per stage, parse failures, embedding cost) and the ability to re-run one document.

**How to make it robust**:
- Make every stage **idempotent**: key chunks by `doc_id + chunk_index` (or a content hash) so re-runs overwrite instead of duplicating.
- Drive it with a **queue** (SQS, Kafka, Pub/Sub) so parsing and embedding scale independently.
- Store the **parsed intermediate output** (e.g., Markdown/JSON per document) so you can re-chunk or re-embed without re-parsing.

---

## Parsing — Turning Files into Structured Text

**What**: extracting text *and structure* (headings, lists, tables, page numbers, reading order) from PDFs, Office documents, HTML, emails, images and scans.

**Why it is hard**:
- PDFs store positioned characters, not paragraphs; multi-column layouts and headers/footers break reading order.
- Tables flattened to text lose which number belongs to which row and column.
- Scanned documents need **[OCR](../ai-glossary.md#ocr-optical-character-recognition) (Optical Character Recognition)**; handwriting and low-quality scans need better models.
- Slides, spreadsheets and emails each have their own structure (speaker notes, sheets, quoted replies).

**How — choose the parser by document type**:

| Document type | Approach | Example tools |
|---|---|---|
| Born-digital PDF, simple layout | Text extraction library | PyMuPDF, pdfplumber |
| Complex layout, tables, mixed content | Layout-aware parser that outputs Markdown/JSON | Docling, Unstructured, LlamaParse |
| Scans, forms, invoices | OCR + form/table extraction service | AWS Textract, Azure AI Document Intelligence, Google Document AI |
| Office files, HTML, email | Format-specific extractors | Apache Tika, python-docx, BeautifulSoup |
| Charts, diagrams, images | Vision-capable [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) to describe them (store description as text) | Multimodal models |

**Tables**: keep them as Markdown or HTML tables (or one row per chunk with column headers repeated) so the model can still read row/column relationships. For numeric questions, consider sending the table to a SQL/structured path instead of vector search.

**Quality check**: sample parsed output per source type and inspect it. Track parse failure rate and "empty text" rate per format; a scanned PDF that produced zero text is a silent failure.

---

## Chunking — Choosing a Strategy

**What**: splitting parsed text into retrievable units.

**Why**: chunks too large dilute relevance and waste tokens; chunks too small lose context ("it" with no referent, a table row without headers).

```mermaid
flowchart TD
    D{"Document structure?"} -->|"Clear headings<br/>(policies, manuals, docs)"| S["Structure-aware:<br/>split by section/heading,<br/>keep heading path in each chunk"]
    D -->|"Short independent items<br/>(FAQs, tickets, products)"| O["One item = one chunk"]
    D -->|"Long unstructured prose"| R["Recursive split<br/>(paragraph → sentence)<br/>~300-800 tokens, 10-20% overlap"]
    D -->|"Code"| C["Split by function/class<br/>(AST-aware)"]
    D -->|"Answers need surrounding context"| PC["Parent-child:<br/>retrieve small chunks,<br/>return the parent section"]
```

| Strategy | Good for | Trade-off |
|---|---|---|
| Fixed size + overlap | Quick baseline | Splits mid-thought |
| Recursive (paragraph → sentence) | General prose | Ignores document semantics |
| Structure-aware (headings) | Manuals, policies, wikis | Needs good parsing |
| Semantic (split where topic shifts) | Long mixed documents | Extra embedding cost; harder to debug |
| Parent-child / small-to-big | Precise match + full context | Two levels to store |
| Contextual chunk headers | Chunks that lose meaning alone | Extra LLM or rule-based step at ingest |

**How to pick**: build a small eval (questions with known source passages), try 2–3 strategies, and measure retrieval recall. Don't pick by intuition.

**Contextual enrichment**: prepend a short context line to each chunk before embedding (document title, section path, or an LLM-generated one-sentence summary of where the chunk sits). This often improves retrieval noticeably for chunks like "The limit is 30 days" that are meaningless alone.

---

## Metadata and Enrichment

**What**: fields stored with each chunk alongside its text and vector.

| Field | Why |
|---|---|
| `doc_id`, `chunk_id`, `source_url` | Citations, updates, deletes |
| `title`, `section_path` | Context for the model; better ranking |
| `doc_type`, `product`, `region`, `language` | Filtering before vector search |
| `created_at`, `updated_at`, `version` | Freshness filters, "latest policy only" |
| `allowed_principals` / `acl_groups` | Permission filtering |
| `content_hash`, `embedding_model`, `chunker_version` | Change detection and safe re-indexing |
| `pii_flags`, `classification` | Governance (exclude restricted data from some uses) |

**How**: extract from source systems (owner, groups, labels), from parsing (headings, page), and optionally with an LLM (summary, entities, questions this chunk answers).

---

## Embeddings and Indexing

**What**: an embedding model turns each chunk into a vector; the index supports nearest-neighbour search, ideally combined with keyword (BM25) search.

**Why hybrid search**: vectors capture meaning ("reset password" ≈ "forgot login"), keywords capture exact terms (error codes, product SKUs, names). Combining both (e.g., reciprocal rank fusion) and then **reranking** the top results with a cross-encoder usually beats either alone.

**How to choose**:
- **Embedding model**: test on your data; consider language coverage, max input length, dimensions (storage cost) and whether you can self-host it.
- **Index**: a vector extension in your existing database (e.g., pgvector, OpenSearch) is often enough; a dedicated vector database helps at very large scale or with heavy filtering needs.
- **Batch embedding** calls and track cost per document.
- **Never mix embedding models** in one index — vectors from different models are not comparable.

---

## Freshness — Incremental Ingestion and Deletes

```mermaid
sequenceDiagram
    participant SRC as Source system
    participant CDC as Change feed / webhook / poller
    participant Q as Queue
    participant W as Ingestion worker
    participant IDX as Index
    SRC->>CDC: doc 42 updated (version 7)
    CDC->>Q: {doc_id: 42, op: upsert, version: 7}
    Q->>W: deliver
    W->>W: hash changed? yes → parse, chunk, embed
    W->>IDX: delete chunks of doc 42 with version < 7
    W->>IDX: upsert new chunks (doc 42, v7)
    SRC->>CDC: doc 17 deleted
    CDC->>Q: {doc_id: 17, op: delete}
    Q->>W: deliver
    W->>IDX: delete all chunks of doc 17
```

**Why**: stale or deleted content in answers is both a quality bug and a compliance risk (e.g., a withdrawn policy or a document someone was removed from).

**How**:
- Prefer **event-driven** change feeds (webhooks, [CDC](../ai-glossary.md#cdc-change-data-capture) (Change Data Capture) from databases, storage events) over full re-crawls; keep a periodic **reconciliation** job to catch missed events.
- Use **content hashes** to skip unchanged documents (saves parsing and embedding cost).
- **Handle deletes explicitly**: tombstone events, or reconciliation that removes index entries whose source no longer exists.
- Track **index lag** (time from source change to searchable) as an [SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective).

---

## Permissions — Security-Trimmed Retrieval

**What**: users must only retrieve chunks from documents they are allowed to read in the source system.

**Why**: an assistant that searches everything and returns it to anyone is a data leak with a chat interface. Prompting "don't reveal confidential data" is not a control.

```mermaid
flowchart LR
    U["User (groups: sales, emea)"] --> API["RAG service"]
    API --> IDP["Resolve user's groups<br/>(IdP / directory)"]
    API --> SEARCH["Search with filter:<br/>acl_groups ∩ user groups ≠ ∅"]
    SEARCH --> IDX[("Index with ACL metadata<br/>per chunk")]
    IDX --> API
    API --> LLM["LLM sees only permitted chunks"]
```

**How**:
- Copy ACLs (users/groups) into chunk metadata at ingestion and **filter at query time**, before results reach the LLM.
- Sync **permission changes** as events too — revoking access must remove it from search quickly.
- For very sensitive sources, use **separate indexes** per tenant or classification, or check permissions against the source system at query time.
- Log which chunks were retrieved for which user (audit).

---

## Re-Indexing Safely (Blue/Green Index)

**What**: changing the embedding model, chunker or parser requires rebuilding the index.

**Why**: vectors from old and new models can't be mixed, and a half-built index gives inconsistent results.

**How**:
1. Build a **new index** (green) in parallel from stored parsed output.
2. Run the **retrieval eval** on both; compare recall and answer quality.
3. **Dual-write** new changes to both during the transition.
4. **Switch an alias** to green; keep blue for quick rollback; delete later.

Record `embedding_model` and `chunker_version` on every chunk so mismatches are detectable.

---

## Data Readiness Checklist

Before promising a RAG solution, check:

- [ ] **Ownership**: who owns each source, and who approves its use?
- [ ] **Access**: are connectors and permissions available (APIs, service accounts)?
- [ ] **Quality**: duplicates, outdated versions, scans without text, conflicting documents?
- [ ] **Sensitivity**: PII, confidential or regulated data — allowed for this use?
- [ ] **Freshness need**: minutes, hours or days?
- [ ] **Volume and growth**: documents, pages, update rate (drives cost and design)
- [ ] **Evaluation set**: real user questions with known correct sources

---

## Anti-Patterns

- One-off ingestion script with no change detection or deletes.
- Flattening tables and losing headers.
- Fixed-size chunking everywhere without testing alternatives.
- No metadata, so no filtering, citations or permission checks.
- Relying on the prompt to hide documents users shouldn't see.
- Mixing embedding models in one index.
- Re-parsing everything to try a new chunk size (store parsed output).
- No parse-failure monitoring; scanned PDFs silently indexed as empty.

---

## Interview Questions

1. **RAG answers cite a policy that was withdrawn last month. Why, and how do you fix it?** Deletes/updates aren't propagated. Add change events with tombstones, reconciliation jobs, version metadata and an index-lag SLO.
2. **How do you stop users seeing documents they lack access to?** [ACL](../ai-glossary.md#acl-access-control-list) (Access Control List) metadata on chunks, filtered at query time using the user's groups, with permission changes synced as events.
3. **Answers about numbers in tables are wrong.** Use a layout-aware parser, keep tables as Markdown/HTML with headers, or route numeric questions to a structured/SQL path.
4. **How do you change the embedding model with zero downtime?** Blue/green index from stored parsed output, compare with evals, dual-write, switch alias, keep rollback.
5. **How do you choose chunk size?** Build a retrieval eval, test a few strategies and sizes, pick by recall and answer quality — and prefer structure-aware chunking when documents have headings.
6. **Ingestion costs too much.** Skip unchanged docs with content hashes, batch embeddings, store parsed output, embed only needed fields, use a cheaper embedding model if evals allow.

---

## Navigation

**Previous:** [Model topology and inference economics](./01-model-topology-and-inference-economics.md) · **Next:** [AI platforms, low-code and build vs buy](./03-ai-platforms-low-code-build-vs-buy.md)

**Related:** [RAG and knowledge (CCA-F)](../cca-f-master-guide/10-rag-and-knowledge.md) · [SQS, SNS and EventBridge](../../05-aws/messaging/01-sqs-sns-eventbridge.md) · [Step Functions](../../05-aws/workflows/01-step-functions.md)

## Further reading

- [Introducing Contextual Retrieval](https://www.anthropic.com/news/contextual-retrieval) (Anthropic)
- [Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks](https://arxiv.org/abs/2005.11401) (original RAG paper)
- [Docling documentation](https://docling-project.github.io/docling/) (document parsing)
- [Unstructured documentation](https://docs.unstructured.io/) (document parsing)
- [What is Amazon Textract?](https://docs.aws.amazon.com/textract/latest/dg/what-is.html) (official docs)
- [pgvector](https://github.com/pgvector/pgvector) (vector search in PostgreSQL)
- [Reciprocal Rank Fusion outperforms Condorcet and individual rank learning methods](https://plg.uwaterloo.ca/~gvcormac/cormacksigir09-rrf.pdf) (RRF paper)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Citations (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/citations) — grounding answers in source passages so they can be checked
- [Files API (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/files) — upload a document once and reference it in many requests

**OpenAI — useful to compare approaches**

- [Retrieval (OpenAI docs)](https://developers.openai.com/api/docs/guides/retrieval) — managed vector stores, chunking settings and attribute filters
- [Vector embeddings (OpenAI docs)](https://developers.openai.com/api/docs/guides/embeddings) — what embeddings are, dimensions and similarity search

**Independent practitioners, papers and standards**

- [Pinecone — Chunking strategies for LLM applications](https://www.pinecone.io/learn/chunking-strategies/) — fixed, recursive, document-aware and semantic chunking compared
- [Unstructured — open-source overview](https://docs.unstructured.io/open-source/introduction/overview) — partitioning PDFs, HTML and Office files into elements for RAG
- [Docling (GitHub)](https://github.com/docling-project/docling) — open-source layout-aware document conversion (tables, reading order)
- [MTEB leaderboard (Hugging Face)](https://huggingface.co/spaces/mteb/leaderboard) — compare embedding models by task and language
- [Simon Willison — Embeddings: what they are and why they matter](https://simonwillison.net/2023/Oct/23/embeddings/) — a beginner-friendly explanation with examples
