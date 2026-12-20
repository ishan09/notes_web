# Document Parsing and Ingestion Architecture

> **New to the vocabulary?** Abbreviations and key terms ([RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), [ANN](../ai-glossary.md#ann-approximate-nearest-neighbour) (Approximate Nearest Neighbour), [BM25](../ai-glossary.md#bm25-best-matching-25) (Best Matching 25 — keyword relevance scoring), [RRF](../ai-glossary.md#rrf-reciprocal-rank-fusion) (Reciprocal Rank Fusion), [TTFT](../ai-glossary.md#ttft-time-to-first-token) (Time To First Token), [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information)…) are explained in the [AI Glossary](../ai-glossary.md).

> **Before You Start**: Read [RAG and knowledge](../cca-f-master-guide/10-rag-and-knowledge.md) for chunking, embeddings, retrieval and reranking basics. This page covers what happens *before* retrieval: turning messy enterprise documents into a fresh, permission-aware index — the part that decides most RAG quality.

**In 3 sentences**:
- RAG quality is capped by ingestion quality: if a table is flattened into nonsense, a heading is lost or a deleted document stays indexed, no prompt or model fixes it later.
- A production ingestion pipeline has stages — **connect → detect changes → parse → clean → chunk → enrich with metadata → embed → index** — each idempotent, observable and re-runnable.
- The architect's concerns are **freshness** (incremental updates and deletes), **permissions** (users only retrieve what they may read), **re-indexing** (changing chunking or embedding models safely) and **cost at scale**.

**What you will be able to do after this page**

- Draw the ingestion pipeline from source system to search index and say what each stage does.
- Choose a parser and a chunking strategy for a document type, and justify the choice.
- Decide which metadata to store with each chunk, and explain hybrid search with Reciprocal Rank Fusion.
- Keep an index fresh (updates and deletes) and enforce document permissions at query time.
- Change the embedding model or chunker safely with a blue/green index.

**How to read this page**: start with the pipeline diagram; each later section zooms into one stage, in pipeline order. The last sections (checklist, anti-patterns, interview questions) are for review. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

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

*In this section*: every ingestion stage on one diagram, from source systems to the index. Read it first; each later section is one box of this picture.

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

**Example — idempotent chunk ids and change detection** (what "idempotent" means in practice: running the same document through twice leaves the index in the same state as running it once):

```python
import hashlib

def content_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()

def ingest(doc_id: str, version: int, parsed_text: str, index, state_store):
    new_hash = content_hash(parsed_text)
    if state_store.get(doc_id) == new_hash:
        return "skipped"                                  # unchanged: no parse/embed cost

    chunks = chunk(parsed_text)                           # your chunker
    vectors = embed_batch([c.text for c in chunks])       # one batched call, not one per chunk

    index.delete(filter={"doc_id": doc_id})               # remove old chunks (handles shrinking docs)
    index.upsert([
        {"id": f"{doc_id}:{i}",                           # deterministic id → re-runs overwrite
         "vector": v, "text": c.text,
         "metadata": {"doc_id": doc_id, "version": version, "content_hash": new_hash}}
        for i, (c, v) in enumerate(zip(chunks, vectors))
    ])
    state_store.set(doc_id, new_hash)                     # record only after a successful write
    return "indexed"
```

Two details matter: the id is derived from the document, not random (so a retry cannot create duplicates), and the state is written *after* the index write (so a crash in the middle causes a retry, not a silently skipped document).

---

## Parsing — Turning Files into Structured Text

*In this section*: why extracting text and structure from PDFs, Office files and scans is hard, and which kind of parser fits which document. Read it when answers about tables or headings are wrong.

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

**Before / after — the same pricing table**:

```
Naive text extraction (row/column links lost):
  Plan Monthly Annual Users Basic 10 100 5 Pro 25 250 20 Enterprise Contact us Unlimited

Layout-aware parse to Markdown (relationships kept):
  | Plan       | Monthly | Annual | Users     |
  |------------|---------|--------|-----------|
  | Basic      | 10      | 100    | 5         |
  | Pro        | 25      | 250    | 20        |
  | Enterprise | Contact us | Contact us | Unlimited |

Row-per-chunk variant (headers repeated so each chunk stands alone):
  "Pricing table, plan Pro: Monthly = 25, Annual = 250, Users = 20"
```

Ask "How many users does Pro allow?" against the first version and the model has to guess which number belongs to which column; against the other two it can read the answer.

**Example — Claude reading a PDF directly** (useful for low volumes or for checking what a parser *should* have produced; for millions of pages, a dedicated parser is cheaper):

```python
import base64
import anthropic

client = anthropic.Anthropic()
pdf_b64 = base64.standard_b64encode(open("price-list.pdf", "rb").read()).decode()

resp = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=16000,
    messages=[{
        "role": "user",
        "content": [
            {"type": "document",
             "source": {"type": "base64", "media_type": "application/pdf", "data": pdf_b64}},
            {"type": "text",
             "text": "Convert every table in this PDF to a Markdown table. Keep all headers."},
        ],
    }],
)
print(next(b.text for b in resp.content if b.type == "text"))
```

The model sees both the extracted text and an image of each page, so it handles layout and charts that plain text extraction misses. Request size and page limits apply — check the current PDF support docs.

**Quality check**: sample parsed output per source type and inspect it. Track parse failure rate and "empty text" rate per format; a scanned PDF that produced zero text is a silent failure.

---

## Chunking — Choosing a Strategy

*In this section*: how to split parsed text into retrievable pieces, with a decision diagram by document type. Read it before choosing a chunk size.

> **Basics**: why chunk size is a trade-off, practical defaults and overlap are explained once in [CCA-F §10.3 Chunking](../cca-f-master-guide/10-rag-and-knowledge.md#103-chunking); this section adds the decision flow and a runnable comparison.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Document structure? | Pick the chunking method from the shape of the document |
| Structure-aware | Split at headings and keep the heading path in each chunk |
| One item = one chunk | Each FAQ, ticket or product is its own chunk |
| Recursive split | Split by paragraph, then sentence, to a target size with some overlap |
| Split by function/class | For code, split along the AST (abstract syntax tree), not by line count |
| Parent-child | Search small chunks but give the model the larger section they came from |

| Strategy | Good for | Trade-off |
|---|---|---|
| Fixed size + overlap | Quick baseline | Splits mid-thought |
| Recursive (paragraph → sentence) | General prose | Ignores document semantics |
| Structure-aware (headings) | Manuals, policies, wikis | Needs good parsing |
| Semantic (split where topic shifts) | Long mixed documents | Extra embedding cost; harder to debug |
| Parent-child / small-to-big | Precise match + full context | Two levels to store |
| Contextual chunk headers | Chunks that lose meaning alone | Extra LLM or rule-based step at ingest |

**How to pick**: build a small eval (questions with known source passages), try 2–3 strategies, and measure retrieval recall. Don't pick by intuition.

(In the diagram, **AST-aware** means splitting code along its abstract syntax tree — the parsed structure of functions and classes — so a function is never cut in half.)

**Contextual enrichment**: prepend a short context line to each chunk before embedding (document title, section path, or an LLM-generated one-sentence summary of where the chunk sits). This often improves retrieval noticeably for chunks like "The limit is 30 days" that are meaningless alone. Anthropic's *Contextual Retrieval* write-up (see Further reading) reported that adding LLM-generated context to chunks before both embedding and BM25 indexing cut retrieval failures by about half in their tests, and by about two-thirds when combined with reranking — results on your own data will differ, so measure.

**Before / after**:

```
Chunk as split (meaningless alone):
  "The limit is 30 days from the date of purchase."

Chunk after contextual enrichment (this text is what gets embedded and keyword-indexed):
  "Document: Acme Returns Policy 2026 > Section 3: Refunds for online orders.
   The limit is 30 days from the date of purchase."
```

A query like "how long do I have to return an online order?" now matches on "returns", "refunds" and "online orders", which the raw chunk never mentions.

**Example — generating the context line with a cheap model at ingest time**:

```python
import anthropic

client = anthropic.Anthropic()

def contextualize(doc_text: str, chunk_text: str) -> str:
    resp = client.messages.create(
        model="claude-haiku-5-5",
        max_tokens=150,
        system=[{"type": "text", "text": f"<document>\n{doc_text}\n</document>",
                 "cache_control": {"type": "ephemeral"}}],   # whole doc cached across its chunks
        messages=[{"role": "user", "content":
            f"<chunk>\n{chunk_text}\n</chunk>\n"
            "Write one short sentence that situates this chunk within the document, "
            "to improve search retrieval. Answer with the sentence only."}],
    )
    context = next(b.text for b in resp.content if b.type == "text")
    return f"{context}\n{chunk_text}"
```

Prompt caching matters here: the same long document is sent once per chunk, so caching it makes the per-chunk cost mostly the short chunk and the one-line answer.

### Worked example: fixed-size vs structure-aware chunking

*In this section*: a script that chunks a short refund policy both ways and checks whether the chunk holding a table row also holds its heading and table header, which is what retrieval needs.

```python
# chunkers.py: fixed-size vs structure-aware chunking on a small policy document
DOC = """# Refund policy
## Eligibility
Items can be returned within 30 days of delivery. Items must be unused.
## Refund amounts
| Item type | Refund |
|---|---|
| Unopened | 100% |
| Opened | 80% |
## Exceptions
Gift cards and digital downloads are not refundable."""

def fixed_size(text, size=80, overlap=10):
    chunks, start = [], 0
    while start < len(text):
        chunks.append(text[start:start + size])
        start += size - overlap
    return chunks

def structure_aware(text):
    chunks, path, cur = [], [], []
    for line in text.split("\n"):
        if line.startswith("#"):
            if cur: chunks.append(" > ".join(path) + "\n" + "\n".join(cur)); cur = []
            level = len(line) - len(line.lstrip("#"))
            path = path[:level - 1] + [line.lstrip("# ")]
        else:
            cur.append(line)
    if cur: chunks.append(" > ".join(path) + "\n" + "\n".join(cur))
    return chunks

for name, chunks in [("fixed-size (80 chars, 10 overlap)", fixed_size(DOC)), ("structure-aware", structure_aware(DOC))]:
    print(f"== {name}: {len(chunks)} chunks")
    for i, c in enumerate(chunks, 1):
        print(f"  {i}. {c.replace(chr(10), ' / ')!r}")
    # The question "how much do I get back for an opened item?" needs the 80% row AND to know it is a refund amount
    hit = [c for c in chunks if "Opened | 80%" in c]
    ok = bool(hit) and "Refund amounts" in hit[0] and "Item type" in hit[0]
    print(f"  chunk with the 80% row also has its heading and table header: {ok}\n")
```

Output:

```text
== fixed-size (80 chars, 10 overlap): 4 chunks
  1. '# Refund policy / ## Eligibility / Items can be returned within 30 days of delivery.'
  2. ' delivery. Items must be unused. / ## Refund amounts / | Item type | Refund | / |---|-'
  3. 'd | / |---|---| / | Unopened | 100% | / | Opened | 80% | / ## Exceptions / Gift cards and '
  4. 'cards and digital downloads are not refundable.'
  chunk with the 80% row also has its heading and table header: False

== structure-aware: 3 chunks
  1. 'Refund policy > Eligibility / Items can be returned within 30 days of delivery. Items must be unused.'
  2. 'Refund policy > Refund amounts / | Item type | Refund | / |---|---| / | Unopened | 100% | / | Opened | 80% |'
  3. 'Refund policy > Exceptions / Gift cards and digital downloads are not refundable.'
  chunk with the 80% row also has its heading and table header: True
```

**What it shows**: fixed-size chunking cut the table away from its heading and header row, so a search for "refund for an opened item" finds a chunk that says `| Opened | 80% |` with no sign that 80% is a refund amount. The structure-aware chunker keeps each section whole and prefixes the heading path (`Refund policy > Refund amounts`), so the chunk is understandable on its own. Real documents need a size limit too: split long sections by paragraph, but never inside a table.

---

## Metadata and Enrichment

*In this section*: the fields to store with each chunk and what each one enables (citations, filters, deletes, permissions). Use it as a schema checklist.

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

*In this section*: how chunks become vectors, why hybrid (vector plus keyword) search beats either alone, and a worked example of Reciprocal Rank Fusion. Read it when exact terms such as error codes are missed.

**What**: an embedding model turns each chunk into a vector; the index supports nearest-neighbour search, ideally combined with keyword (BM25) search.

**Why hybrid search**: vectors capture meaning ("reset password" ≈ "forgot login"), keywords capture exact terms (error codes, product SKUs — stock-keeping units, names). Combining both (e.g., reciprocal rank fusion) and then **reranking** the top results with a [cross-encoder](../ai-glossary.md#cross-encoder) usually beats either alone.

**How RRF combines two result lists** — it ignores the raw scores (which are on different scales) and uses only rank positions: `score(doc) = Σ 1 / (k + rank)`, with `k` usually 60.

```
Query: "error E-4012 when syncing"

Rank   Vector search     BM25 keyword search
1      doc_A             doc_C  (contains "E-4012")
2      doc_C             doc_B
3      doc_D             doc_A

RRF (k = 60):
  doc_C = 1/(60+2) + 1/(60+1) = 0.0161 + 0.0164 = 0.0325   ← top: strong in both lists
  doc_A = 1/(60+1) + 1/(60+3) = 0.0164 + 0.0159 = 0.0323
  doc_B =            1/(60+2) =                  0.0161
  doc_D = 1/(60+3)            =                  0.0159
```

The fused top results then go to a reranker (a cross-encoder reads the query and each candidate *together* and scores relevance more accurately than either search alone), and only the best few reach the LLM.

**How to choose**:
- **Embedding model**: test on your data; consider language coverage, max input length, dimensions (storage cost) and whether you can self-host it.
- **Index**: a vector extension in your existing database (e.g., pgvector, OpenSearch) is often enough; a dedicated vector database helps at very large scale or with heavy filtering needs.
- **Batch embedding** calls and track cost per document.
- **Never mix embedding models** in one index — vectors from different models are not comparable.

---

## Freshness — Incremental Ingestion and Deletes

*In this section*: how changes and deletions in the source reach the index, shown as a sequence diagram. Read it if answers cite documents that were changed or withdrawn.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Source system | Where documents live (wiki, drive, database) |
| Change feed / webhook / poller | How you learn that a document changed or was deleted |
| Queue | Buffers change events so the worker can catch up |
| Ingestion worker | Parses, chunks and embeds changed documents |
| Index | The search index the RAG system queries |
| version | Lets the worker delete old chunks so stale text never stays searchable |
| op: delete | A deleted source document must remove all its chunks |

**Why**: stale or deleted content in answers is both a quality bug and a compliance risk (e.g., a withdrawn policy or a document someone was removed from).

**How**:
- Prefer **event-driven** change feeds (webhooks, [CDC](../ai-glossary.md#cdc-change-data-capture) (Change Data Capture) from databases, storage events) over full re-crawls; keep a periodic **reconciliation** job to catch missed events.
- Use **content hashes** to skip unchanged documents (saves parsing and embedding cost).
- **Handle deletes explicitly**: [tombstone](../ai-glossary.md#tombstone) events (a "this document is gone" record that flows through the pipeline like an update), or reconciliation that removes index entries whose source no longer exists. Reconciliation in practice: periodically list all `doc_id`s in the source and in the index, and delete index entries whose `doc_id` is missing from the source.
- Track **index lag** (time from source change to searchable) as an [SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective).

---

## Permissions — Security-Trimmed Retrieval

*In this section*: how to make sure users only retrieve chunks from documents they may read, and why the prompt cannot enforce this. Read it before any internal assistant goes live.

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

**Diagram label mapping**

| Label | Meaning |
|---|---|
| User (groups) | The person asking, with the groups they belong to |
| RAG service | Your retrieval-augmented generation backend |
| IdP / directory | Identity provider that says which groups the user is in |
| Search with filter | Only return chunks whose ACL (access control list) groups overlap the user's groups |
| Index with ACL metadata | Each chunk stores which groups may read it |
| LLM sees only permitted chunks | The model never receives text the user may not read |

**How**:
- Copy [ACLs](../ai-glossary.md#acl-access-control-list) (Access Control Lists: users/groups) into chunk metadata at ingestion and **filter at query time**, before results reach the LLM. The user's groups come from the IdP (identity provider, e.g. Entra ID or Okta), never from the user's message or the model.

**Example — the filter inside the search query** (PostgreSQL with pgvector; `<=>` is cosine distance, `&&` means "arrays overlap"):

```sql
-- $1 = query embedding, $2 = user's groups from the IdP, e.g. '{sales,emea}'
SELECT chunk_id, text, source_url
FROM   chunks
WHERE  acl_groups && $2::text[]          -- permission filter applied *inside* the search
  AND  doc_status = 'active'             -- withdrawn/deleted documents excluded
ORDER  BY embedding <=> $1
LIMIT  20;
```

Filtering *inside* the query (pre-filtering) matters: if you take the top 20 by similarity first and then drop forbidden ones, a user may get 2 results instead of 20, or the forbidden text may already have been logged.
- Sync **permission changes** as events too — revoking access must remove it from search quickly.
- For very sensitive sources, use **separate indexes** per tenant or classification, or check permissions against the source system at query time.
- Log which chunks were retrieved for which user (audit).

---

## Re-Indexing Safely (Blue/Green Index)

*In this section*: how to rebuild the index with a new embedding model or chunker without downtime or mixed results. Read it before you change either.

**What**: changing the embedding model, chunker or parser requires rebuilding the index.

**Why**: vectors from old and new models can't be mixed, and a half-built index gives inconsistent results.

**How**:
1. Build a **new index** (green) in parallel from stored parsed output.
2. Run the **retrieval eval** on both; compare recall and answer quality.
3. **Dual-write** new changes to both during the transition.
4. **Switch an alias** to green; keep blue for quick rollback; delete later.

**Mini scenario with numbers**: 20M chunks, average 400 tokens each = 8B tokens to re-embed. At an illustrative $0.02 per 1M tokens that is about $160 of embedding cost — usually small next to the engineering time. The real constraints are throughput (embedding API rate limits, or GPU hours if self-hosted) and storage for two full indexes during the switch, so estimate both before promising a date.

Record `embedding_model` and `chunker_version` on every chunk so mismatches are detectable.

---

## Data Readiness Checklist

*In this section*: questions to answer about the data before you promise a RAG solution. Use it in the first meeting about a new project.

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

*In this section*: common ingestion mistakes. Use it to review a pipeline design.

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

*In this section*: questions interviewers ask about ingestion, with the key points of a good answer.

<details><summary>1. RAG answers cite a policy that was withdrawn last month. Why, and how do you fix it?</summary>

Deletes and updates were never sent to the index, so the old chunks are still searchable. Add change events (webhooks or a change feed) that delete all chunks of a removed document, store a version on each chunk, run a daily reconciliation job to catch missed events, and set an SLO (service level objective) for index lag. See [Freshness](#freshness--incremental-ingestion-and-deletes).
</details>

<details><summary>2. How do you stop users seeing documents they lack access to?</summary>

Store [ACL](../ai-glossary.md#acl-access-control-list) (access control list) groups on every chunk, and filter the search by the user's groups **before** results reach the model. Sync permission changes as events. Never filter the answer afterwards: the model has already seen the text. See [Permissions](#permissions--security-trimmed-retrieval).
</details>

<details><summary>3. Answers about numbers in tables are wrong.</summary>

The parser probably flattened tables into word soup. Use a layout-aware parser, keep each table whole with its header row (as Markdown or HTML), and consider sending numeric questions to a structured path (SQL over extracted tables). Build eval cases with table questions to prove the fix. See [Parsing](#parsing--turning-files-into-structured-text).
</details>

<details><summary>4. How do you change the embedding model with zero downtime?</summary>

Build a new index next to the old one (blue/green) from stored parsed output, compare the two with retrieval evals, write updates to both while you switch, then move the alias to the new index and keep the old one for rollback. Vectors from different embedding models cannot be mixed. See [Re-indexing safely](#re-indexing-safely-bluegreen-index).
</details>

<details><summary>5. How do you choose chunk size?</summary>

Measure it. Build a retrieval eval (questions with known source passages), test a few strategies and sizes, and pick by recall and answer quality. When documents have headings, structure-aware chunking usually beats any fixed size. See [Chunking](#chunking--choosing-a-strategy).
</details>

<details><summary>6. Ingestion costs too much.</summary>

Skip unchanged documents using content hashes, batch embedding calls, store parsed output so re-indexing doesn't re-parse, embed only the fields you search, and try a cheaper embedding model if evals allow. See [Freshness](#freshness--incremental-ingestion-and-deletes) and [Embeddings and indexing](#embeddings-and-indexing).
</details>

---

## Navigation

**Previous:** [Model topology and inference economics](./01-model-topology-and-inference-economics.md) · **Next:** [AI platforms, low-code and build vs buy](./03-ai-platforms-low-code-build-vs-buy.md)

**Related:** [RAG and knowledge (CCA-F)](../cca-f-master-guide/10-rag-and-knowledge.md) · [SQS, SNS and EventBridge](../../05-aws/messaging/01-sqs-sns-eventbridge.md) · [Step Functions](../../05-aws/workflows/01-step-functions.md)

## Further reading

*In this section*: documentation for parsers and papers on retrieval, for going deeper.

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
