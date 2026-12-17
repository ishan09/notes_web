---
title: AI Glossary
sidebar_position: 5
---

# AI Glossary — Key Terms and Abbreviations

> **How to use this page**: terms are alphabetical. Each entry gives the **full form** (for abbreviations), a plain-English **what it is**, **why it matters**, and an example where it helps. Pages across the AI section link here the first time they use a term.

**Jump to**: [A](#a) · [B](#b) · [C](#c) · [D](#d) · [E](#e) · [F](#f) · [G](#g) · [H](#h) · [I](#i) · [J](#j) · [K](#k) · [L](#l) · [M](#m) · [N](#n) · [O](#o) · [P](#p) · [Q](#q) · [R](#r) · [S](#s) · [T](#t) · [U](#u) · [V](#v) · [X](#x) · [Y](#y)

---

---

## A

### ACL (Access Control List)

**What**: a list attached to a resource saying who may access it, e.g., `["group:hr", "region:emea"]`.
**Why it matters in AI**: in RAG, every chunk carries the ACL of its source document, so retrieval can return **only** chunks the current user is allowed to read. If you skip this, the assistant can leak documents a user could never open directly.

### Agent / Agentic AI

**What**: a system where the model decides, step by step, which tools to call and what to do next, in a loop, until the task is done.
**Why it matters**: more flexible than a fixed workflow, but harder to test, more expensive, and riskier when tools have side effects. Use a deterministic workflow when the steps are known in advance.

### Agentic RAG

**What**: RAG where retrieval is a **tool** the model can call repeatedly. It searches, reads, decides what is missing, and searches again.
**When**: open-ended research questions. Classic single-shot RAG is cheaper and more predictable for simple Q&A.

### ANN (Approximate Nearest Neighbour)

**What**: a family of search algorithms that find the vectors **closest** to a query vector **without comparing against every vector**. "Approximate" means it may occasionally miss a true nearest neighbour in exchange for being much faster.
**Why it matters**: exact search over millions of vectors is too slow for interactive use. ANN indexes such as [HNSW](#hnsw-hierarchical-navigable-small-world) and [IVF](#ivf-inverted-file-index) make vector search take milliseconds.
**Trade-off**: speed versus [recall](#recall-and-recallk). You tune it with parameters such as `ef_search`.

### API (Application Programming Interface)

**What**: a defined way for one program to call another, e.g., sending an HTTP request to a model provider and getting a JSON response back.
**In AI**: "the Claude API" or "the OpenAI API" means the web endpoints your code calls to use a model.

---

## B

### Batch API

**What**: an API mode where you submit many requests together and get results later (minutes to hours), usually at a large discount.
**When**: non-interactive jobs such as nightly summaries, bulk classification or evaluation runs.

### Bi-encoder

**What**: a model that turns the query and each document into vectors **separately**. Similarity is then a cheap vector comparison. Embedding models are bi-encoders.
**Contrast**: a [cross-encoder](#cross-encoder) reads the query and document **together**, which is more accurate but much slower. That is why bi-encoders retrieve and cross-encoders [rerank](#reranker--reranking).

### BLEU (Bilingual Evaluation Understudy)

**What**: an old automatic metric that scores generated text by word overlap with a reference text. It was designed for machine translation.
**Why it matters**: it is cheap but correlates poorly with quality for open-ended LLM answers. Prefer rubric-based or task-specific checks.

### BM25 (Best Matching 25)

**What**: the standard **keyword** relevance scoring formula used by search engines such as Elasticsearch, OpenSearch and Lucene. The "25" is simply the version number from the research that produced it.
**How it scores a document for a query**, word by word:
- **Term frequency (TF)**: the more often the query word appears in the document, the higher the score, but with diminishing returns (the 10th mention adds little).
- **Inverse document frequency (IDF)**: rare words count more than common ones. "HNSW" matching is strong evidence; "the" matching is not.
- **Length normalisation**: long documents don't win just by containing more words.

**Why it matters in RAG**: embeddings blur exact tokens like error codes, product SKUs, clause numbers and names. BM25 matches them exactly. Combining the two is called [hybrid search](#hybrid-search).

---

## C

### Canary release

**What**: sending a small share of live traffic (e.g., 1–5%) to a new version, watching metrics, and ramping up only if it stays healthy.
**AI-specific**: gate on **quality** metrics, not only errors and latency.

### CCA-F (Claude Certified Architect — Foundations)

**What**: Anthropic's certification exam for designing and building production systems with Claude. The CCA-F pages on this site are the study material for it.

### CDC (Change Data Capture)

**What**: a way of detecting and streaming every insert, update and delete from a source system as it happens.
**Why it matters in RAG**: it keeps the index fresh and makes **deletes** propagate, so removed documents stop being retrieved.

### CD (Continuous Delivery / Continuous Deployment)

**What**: automatically releasing every change that passes CI, either to a release-ready state (delivery) or straight to production (deployment). Usually written together as **CI/CD**.

### Chunk / Chunking

**What**: a chunk is a piece of a document, often a few hundred [tokens](#token), that is embedded and retrieved as one unit. Chunking is the process of splitting documents into chunks.
**Why it matters**: too small and a chunk lacks context; too large and retrieval is imprecise and wastes the [context window](#context-window). Structure-aware chunking, which splits on headings, sections or functions, is usually best.

### CI (Continuous Integration)

**What**: automatically building and testing every change before it merges.
**AI-specific**: prompt, model and retrieval changes should run the eval suite in CI, just like code changes run unit tests.

### CLI (Command-Line Interface)

**What**: a program you use by typing commands in a terminal, e.g., Claude Code's `claude` command or `git`.

### Context window

**What**: the maximum number of tokens a model can read in one request, counting the system prompt, history, retrieved documents, the question, and usually the output.
**Why it matters**: bigger isn't automatically better. Cost and latency grow with input, and models can overlook information in the middle of long inputs ([lost in the middle](#lost-in-the-middle)).

### Cosine similarity

**What**: a measure of how closely two vectors point in the same direction, from −1 (opposite) to 1 (identical direction). It is the usual way to compare embeddings.
**Note**: on vectors normalised to length 1, cosine similarity equals the **dot product**, which is faster to compute.

### CoT (Chain of Thought)

**What**: prompting or allowing a model to reason step by step before giving its final answer.
**Why it matters**: it improves accuracy on multi-step problems but costs extra output tokens and latency. Keep the reasoning separate from the final structured answer.

### Cross-encoder

**What**: a model that reads the query and a candidate chunk **together** and outputs a relevance score.
**Why**: it is much more accurate than comparing two separately computed embeddings, but too slow to run over a whole corpus. So it is used only to [rerank](#reranker--reranking) the top 20–100 candidates.

### CSAT (Customer Satisfaction score)

**What**: a business metric, usually the share of users rating an interaction as satisfactory. It is often used as an online quality signal for support assistants.

---

## D

### Dense vs sparse retrieval

**Dense**: retrieval with [embeddings](#embedding). Every text becomes a vector of a few hundred to a few thousand numbers, almost all non-zero. Dense retrieval matches **meaning**.
**Sparse**: retrieval with keyword-weight vectors where most entries are zero, one entry per vocabulary word ([BM25](#bm25-best-matching-25), SPLADE). Sparse retrieval matches **exact terms**.
**Hybrid** uses both.

### DLP (Data Loss Prevention)

**What**: policies and tools that stop sensitive data leaving where it should stay, for example blocking an agent from sending customer data to an external connector.

### DLQ (Dead-Letter Queue)

**What**: a queue where messages that keep failing are moved after a set number of retries, so they don't block the main queue and can be inspected and replayed later.

### DPDP Act (Digital Personal Data Protection Act)

**What**: India's 2023 data-protection law covering consent, purpose limits and cross-border transfer of personal data. It is comparable in spirit to [GDPR](#gdpr-general-data-protection-regulation).

### DPIA (Data Protection Impact Assessment)

**What**: a documented assessment of privacy risks and mitigations. GDPR requires one before high-risk processing of personal data.

### DPO (Direct Preference Optimisation)

**What**: a fine-tuning method that trains a model directly on pairs of preferred and rejected answers, without the separate reward model that [RLHF](#rlhf-reinforcement-learning-from-human-feedback) uses.

---

## E

### `ef_search` (HNSW search width)

**What**: an [HNSW](#hnsw-hierarchical-navigable-small-world) query-time parameter: how many candidate nodes the search keeps in its working list while walking the graph.
**Trade-off**: a higher value gives better [recall](#recall-and-recallk) but slower queries. It is the main dial for tuning ANN accuracy against latency.

### Embedding

**What**: a list of numbers (a vector) that represents the meaning of a piece of text, so that similar meanings produce nearby vectors.
**Example**: "reset my password" and "I forgot my login" produce nearby vectors even though they share no words.
**Rules**: queries and documents must be embedded by the **same model**. Changing the model means re-embedding everything.

### Eval / Evaluation

**What**: a repeatable test of an AI system's quality on a fixed dataset, with a defined way of grading outputs.
**See**: [golden set](#golden-set), [LLM-as-judge](#llm-as-judge).

---

## F

### F1 score

**What**: a single score combining **precision** (how many flagged items are correct) and **recall** (how many correct items were found). It is their harmonic mean: `2 × P × R / (P + R)`.
**When**: classification and extraction evals where both false positives and false negatives matter. TP, FP and FN stand for true positives, false positives and false negatives.

### Faithfulness / Groundedness

**What**: whether every claim in an answer is **supported by the retrieved sources**. This is different from being *true*: a true fact that isn't in the sources is still ungrounded.
**Why it matters**: regulated users need to trust that the answer reflects *their* documents.

### FDE (Forward Deployed Engineer)

**What**: an engineer who works directly with customers to design and ship solutions on a platform, combining engineering with solution architecture and consulting.

### Fine-tuning

**What**: further training a pre-trained model on your own examples so it learns a behaviour: format, style, or a narrow task.
**When not to**: for facts that change. Use RAG for those. Fine-tuned knowledge goes stale and can't be cited.

### Full-text index / Inverted index

**What**: the data structure behind keyword search. For every word, it stores the list of documents (and positions) containing that word. It works like the index at the back of a book.
**Why it matters in RAG**: it powers [BM25](#bm25-best-matching-25) keyword search. A RAG index typically stores the **vector**, the **metadata** and the **full text** of each chunk, so it can run dense search, sparse search and filters together.

---

## G

### GDPR (General Data Protection Regulation)

**What**: the EU law governing personal data. Key ideas: lawful basis, data minimisation, the rights to access and erasure, limits on transfers outside the EU, and DPIAs for high-risk processing.
**In AI**: it applies to prompts, logs, embeddings, caches and fine-tuning data that contain personal data.

### GGUF (GPT-Generated Unified Format)

**What**: a file format for storing quantised open-weight models so they run efficiently on local machines (e.g., with llama.cpp).

### Golden set

**What**: a curated, versioned set of test inputs with known-good answers or pass criteria. It is the regression test suite for an LLM system.

### GPU (Graphics Processing Unit)

**What**: a processor with thousands of small cores that run in parallel. It is the hardware that trains and serves most LLMs.
**Why it matters**: GPU memory limits how big a model and how much [KV cache](#kv-cache-keyvalue-cache) you can serve, and GPU cost dominates self-hosting.

### Graph RAG

**What**: RAG over a knowledge graph of entities and relationships, so the system can answer multi-hop questions such as "which suppliers of part X are in region Y?" by following links.

### Guardrail

**What**: a deterministic or model-based check placed before or after the model, such as PII redaction, topic filtering, output schema validation or a toxicity filter.

---

## H

### Hallucination

**What**: a fluent, confident output that is false or unsupported by the sources.

### HELM (Holistic Evaluation of Language Models)

**What**: Stanford's public benchmark suite that compares models across many tasks and metrics.
**Note**: it is useful for comparing **models**, not for proving **your application's** quality.

### HIPAA (Health Insurance Portability and Accountability Act)

**What**: US law protecting health information ([PHI](#phi-protected-health-information)). It requires safeguards, access controls, audit trails and business-associate agreements with vendors.

### HITL (Human In The Loop)

**What**: a design where a person reviews or approves the AI's output or action before it takes effect. It is typically used for irreversible, high-value or high-risk actions.

### HNSW (Hierarchical Navigable Small World)

**What**: the most popular [ANN](#ann-approximate-nearest-neighbour) index. It links vectors into a **multi-layer graph**. The top layers have few nodes with long-distance links, like motorways; lower layers have more nodes with short links, like local streets.
**How a search works**: start at the top layer, greedily move to the neighbour closest to the query, drop down a layer when no neighbour is closer, and repeat until the bottom layer. Then return the best `k` found.
**Trade-offs**: fast with high recall, but uses lots of memory and is slow to build. Tune it with `M` (links per node, set at build time) and [`ef_search`](#ef_search-hnsw-search-width) (set at query time).

### Hybrid search

**What**: running **dense** (embedding) and **sparse** (BM25 keyword) retrieval together and merging the results, usually with [RRF](#rrf-reciprocal-rank-fusion).
**Why**: each catches what the other misses. Meaning comes from vectors; exact codes, IDs and names come from keywords.

### HyDE (Hypothetical Document Embeddings)

**What**: ask the LLM to write a **hypothetical answer** to the question, embed *that* answer, and use its vector to search.
**Why**: questions and documents are often worded very differently ("can I take leave after 8 months?" vs "employees with six months' service are eligible…"). A fake answer looks more like the real document than the question does.
**Cost**: one extra LLM call per query.

---

## I

### IDOR (Insecure Direct Object Reference)

**What**: a security bug where a user can access someone else's data by changing an ID in a request (e.g., `/invoices/1002` → `/invoices/1003`) because the server doesn't check ownership.
**In AI**: agents calling tools with IDs taken from model output must have ownership checks enforced by the tool, not the prompt.

### IR (Information Retrieval)

**What**: the field of finding relevant documents for a query. It includes search engines, ranking and relevance metrics.
**Why it matters**: RAG is an IR system with an LLM at the end. Most RAG failures are retrieval failures.

### ISO/IEC 42001

**What**: the international standard for an **AI management system**. It covers organisational processes for responsible AI: risk assessment, roles, controls, monitoring and improvement. It is certifiable, like ISO 27001 is for information security.

### IVF (Inverted File Index)

**What**: an [ANN](#ann-approximate-nearest-neighbour) index that first **clusters** vectors into buckets. A search looks only in the few buckets nearest the query.
**Trade-off**: uses less memory than HNSW and needs a training step. You tune recall with `nprobe`, the number of buckets searched. It is often combined with [PQ](#pq-product-quantisation).

---

## J

### JSON (JavaScript Object Notation)

**What**: a plain-text data format of keys and values, e.g., `{"name": "Asha", "age": 31}`. It is the standard way to exchange structured data between programs and the format of most structured LLM output.

### JSON-RPC (JSON Remote Procedure Call)

**What**: a lightweight protocol for calling a function on another process by sending JSON messages such as `{"method": "tools/call", "params": {...}, "id": 1}`. [MCP](#mcp-model-context-protocol) is built on it.

---

## K

### KB (Knowledge Base)

**What**: the collection of documents an assistant can search, often the indexed corpus behind RAG. Amazon Bedrock calls its managed RAG feature "Knowledge Bases".

### KMS (Key Management Service)

**What**: a managed service that creates, stores and controls encryption keys (e.g., AWS KMS), with audit logs of every key use.

### `k` / top-k and top-n

**What**: **top-k** is how many candidates the first retrieval stage returns (e.g., 50). **top-n** is how many survive [reranking](#reranker--reranking) and go into the prompt (e.g., 5).
**Why two numbers**: cast a wide net cheaply, then keep only the best few, so the context stays small and precise.

### KV cache (Key–Value cache)

**What**: inside a model, the stored attention "keys" and "values" for tokens already processed, so they aren't recomputed for every new token.
**Why it matters**: it underlies [prompt caching](#prompt-caching--prefix-caching). Reusing the KV cache of a shared prefix saves cost and [TTFT](#ttft-time-to-first-token).

---

## L

### LLM-as-judge

**What**: using a model to grade another model's outputs against a rubric.
**Make it trustworthy**: use pass/fail criteria, give it reference answers, swap positions for pairwise comparisons, and check agreement with human labels.

### LLM (Large Language Model)

**What**: a neural network trained on large amounts of text to predict the next [token](#token). It can follow instructions, write, summarise, reason and call tools.

### LoRA (Low-Rank Adaptation)

**What**: an efficient fine-tuning method that freezes the original model and trains small add-on matrices ("adapters"). **QLoRA** does the same on a quantised (compressed) base model to save more memory.
**Why it matters**: it is much cheaper than full fine-tuning, and you can swap adapters per task or tenant on one base model.

### Lost in the middle

**What**: the observed tendency of models to use information at the **start and end** of a long context better than information in the middle.
**Mitigation**: rerank and keep few chunks; place the best evidence first (and last).

### LSP (Language Server Protocol)

**What**: the protocol code editors use to get language features (go to definition, errors, completions) from a language server. Coding agents can use it to understand code structure.

---

## M

### MCP (Model Context Protocol)

**What**: an open protocol, introduced by Anthropic, for connecting AI applications to tools and data. An **MCP server** exposes tools, resources and prompts; an **MCP client** (in Claude Desktop, Claude Code or your app) discovers and calls them.
**Why it matters**: you write an integration once and any MCP-capable app can use it. It runs over stdio (local) or HTTP (remote) using [JSON-RPC](#json-rpc-json-remote-procedure-call).

### MCQ (Multiple-Choice Question)

**What**: an exam question with options A–D where you pick the best one.

### Metadata filtering (pre-filter vs post-filter)

**What**: restricting search results by fields such as ACL, date, tenant or language.
- **Pre-filter**: apply the filter **during** the search. Correct, and always use it for permissions.
- **Post-filter**: search first, then drop rows. Faster, but it can return fewer than `k` results, or none, and can leak through result counts.

### ML (Machine Learning)

**What**: building systems that learn patterns from data instead of following hand-written rules. LLMs are one kind of ML model.

### MMLU (Massive Multitask Language Understanding)

**What**: a widely used public benchmark of multiple-choice questions across 57 subjects, used to compare models' general knowledge.

### MRR (Mean Reciprocal Rank)

**What**: a retrieval metric. For each query, take 1 ÷ (the rank of the first relevant result), then average over all queries.
**Example**: relevant result at rank 1 → 1.0, rank 2 → 0.5, rank 4 → 0.25. A higher MRR means the right answer appears nearer the top.

### Multi-query retrieval

**What**: generate several rephrasings of the question, retrieve for each, and merge the results (often with [RRF](#rrf-reciprocal-rank-fusion)).
**Why**: improves recall on vague or ambiguous questions, at a multiple of the retrieval cost.

---

## N

### nDCG (normalised Discounted Cumulative Gain)

**What**: a ranking-quality metric that rewards placing **highly relevant** results near the top, with relevance graded (e.g., 0–3) rather than yes/no. Normalised to 0–1 against the perfect ranking.

### NER (Named Entity Recognition)

**What**: finding and labelling names of people, organisations, places, dates, account numbers and so on in text. It is often used for PII detection.

### NIST AI RMF (AI Risk Management Framework)

**What**: a voluntary US framework from NIST (National Institute of Standards and Technology) for managing AI risk. It has four functions: **Govern, Map, Measure, Manage**.

### NLP (Natural Language Processing)

**What**: the field of computing that works with human language: classification, translation, summarisation, question answering. LLMs are the current dominant NLP approach.

---

## O

### OAuth (Open Authorization)

**What**: the standard protocol for letting an app act on a user's behalf without seeing their password. The user approves, and the app receives a scoped, expiring **access token**.
**In AI**: it is how remote MCP servers and agent connectors get permission to call services as the user.

### OCR (Optical Character Recognition)

**What**: converting images of text (scanned PDFs, photos) into machine-readable text.
**Why it matters**: if OCR quality is poor, everything downstream is poor. Measure it per source.

### OWASP (Open Worldwide Application Security Project)

**What**: a non-profit known for security guidance. Its **Top 10 for LLM Applications** lists major risks such as prompt injection, sensitive information disclosure and excessive agency.

---

## P

### p50 / p95 / p99 (percentiles)

**What**: latency or cost values below which 50%, 95% or 99% of requests fall. p95 latency of 2 s means 95% of requests finish within 2 s.
**Why**: averages hide the slow tail that users actually notice.

### Parent–child chunking

**What**: embed **small** chunks for precise matching, but return the larger **parent** section to the model for context.

### PHI (Protected Health Information)

**What**: health data linked to an individual, such as diagnoses, treatments or insurance claims. It is protected under [HIPAA](#hipaa-health-insurance-portability-and-accountability-act).

### PII (Personally Identifiable Information)

**What**: data that identifies a person, such as name, email, phone number, address, account number or national ID.
**Why it matters**: it must be redacted, access-controlled and kept within residency limits, including in embeddings, logs and caches.

### PQ (Product Quantisation)

**What**: a compression technique that stores each vector in a few bytes instead of thousands. It splits the vector into pieces and replaces each piece with the ID of its nearest "codebook" entry.
**Trade-off**: large memory savings with some loss of recall. Often paired with [IVF](#ivf-inverted-file-index).

### Prompt caching / Prefix caching

**What**: reusing the model's processed state for a prompt **prefix** that is identical across requests, such as the system prompt or tool definitions.
**Why**: cheaper input tokens and faster [TTFT](#ttft-time-to-first-token). It caches computation, not answers, so it doesn't change correctness.

### PTC (Programmatic Tool Calling)

**What**: a Claude feature where the model writes code that calls your tools as functions inside a code-execution sandbox. Intermediate results stay in the sandbox instead of flowing back through the model's context, which saves tokens and round trips.

---

## Q

### QPS / RPS (Queries / Requests Per Second)

**What**: throughput, meaning how many requests a system handles each second. It is used to size servers, rate limits and GPU fleets.

### Query rewriting

**What**: rewriting the user's message into a self-contained search query before retrieval.
**Example**: in a conversation about parental leave, "what about contractors?" becomes "does the parental leave policy apply to contractors?".
**Why**: follow-up questions embedded as-is retrieve nothing useful.

---

## R

### RAG (Retrieval-Augmented Generation)

**What**: answer a question by first **retrieving** relevant passages from your documents and then having the LLM **generate** an answer from them, usually with citations.
**Why**: it gives the model current, private, citable knowledge without retraining it.

### RBAC / ABAC (Role-Based / Attribute-Based Access Control)

**What**: **RBAC** grants permissions by role ("HR managers can read HR files"). **ABAC** decides using attributes of the user, the resource and the context ("same region, same department, during work hours").

### ReAct (Reason + Act)

**What**: an agent pattern where the model alternates **reasoning** ("I need the order status") with **actions** (calling a tool), reads the result, and repeats until done. It is the basic loop behind most tool-using agents.

### Recall and recall@k

**What**: recall is the share of all relevant items that were found. **Recall@k** asks whether the relevant chunk appears in the top `k` results, averaged over test queries.
**Example**: recall@10 = 0.9 means that for 90% of questions the right chunk is somewhere in the top 10.
**Precision@k** is the opposite view: what fraction of the top `k` results are relevant.

### Reranker / Reranking

**What**: a second-stage model, usually a [cross-encoder](#cross-encoder), that re-scores the top-k candidates against the query and reorders them, keeping the best top-n.
**Why**: often the single biggest quality gain in RAG. The right chunk retrieved at rank 23 gets promoted into the prompt.

### REST (Representational State Transfer)

**What**: the common style of web API that uses HTTP methods (GET, POST, PUT, DELETE) on URLs representing resources, e.g., `GET /orders/42`.

### RLHF (Reinforcement Learning from Human Feedback)

**What**: a training method where humans rank model answers, a reward model learns those preferences, and the LLM is then trained to produce answers the reward model scores highly. It is a key step in making models helpful and safe.

### RRF (Reciprocal Rank Fusion)

**What**: a simple way to **merge several ranked lists**, such as a BM25 list and a vector list, into one.
**Formula**: each document gets `score = Σ 1 / (k + rank)` summed over every list it appears in, with `k` usually 60.
**Example**: a document ranked 1st by BM25 and 3rd by vectors scores 1/61 + 1/63 ≈ 0.0323. One ranked 2nd by vectors only scores 1/62 ≈ 0.0161.
**Why rank-based**: BM25 scores and cosine similarities are on different scales and can't be added directly. Ranks are comparable, and RRF needs no tuning.

---

## S

### SaaS (Software as a Service)

**What**: software you use over the internet on a subscription, run by the vendor, rather than installing and operating it yourself.

### SDK (Software Development Kit)

**What**: a library that wraps an API so it is easier to use from a programming language, e.g., the `anthropic` Python SDK.

### Semantic cache

**What**: a cache that returns a previous **answer** when a new question is *similar* (by embedding) to an earlier one.
**Risk**: similar questions can need different answers ("EU refund policy" vs "US refund policy"). Scope it tightly and measure false hits.

### SFT (Supervised Fine-Tuning)

**What**: fine-tuning a model on example input–output pairs that show the desired behaviour. It is the most common form of fine-tuning.

### Shadow deployment

**What**: running a new version on a copy of live traffic **without showing its output to users**, then comparing it with the current version.

### SJR (Situational Judgement Response)

**What**: an assessment format that describes a realistic scenario and asks what you would do and why, answered in 2–3 sentences and scored on a rubric.

### SLM (Small Language Model)

**What**: a compact model, roughly 1–15B parameters, that is cheaper and faster and often self-hostable. Strong on narrow tasks such as classification, extraction and routing.

### SLO / SLA (Service Level Objective / Agreement)

**What**: an **SLO** is an internal target, e.g., "p95 latency under 2 s, 99.9% availability". An **SLA** is a contractual promise to customers, usually looser than the SLO.

### SOC 2 (System and Organization Controls 2)

**What**: an independent audit report on a service provider's controls for security, availability, confidentiality and privacy. Enterprises usually require it from AI vendors.

### SSE (Server-Sent Events)

**What**: a simple HTTP mechanism where the server keeps the connection open and pushes a stream of events to the client. LLM APIs use it to **stream** tokens as they are generated.

### SSO (Single Sign-On)

**What**: logging in once with a company identity provider (e.g., Okta, Entra ID) and getting access to many apps without separate passwords.

### stdio (standard input/output)

**What**: the basic text channels every program has (stdin, stdout). Local MCP servers often talk to their client over stdio: the client starts the server as a subprocess and exchanges JSON-RPC messages through these channels.

### Structured output

**What**: forcing the model to return data matching a schema, such as JSON with required fields, instead of free text.

---

## T

### TCO / ROI (Total Cost of Ownership / Return on Investment)

**What**: **TCO** is the full cost of a solution over time: licences, infrastructure, people, operations and upgrades. **ROI** is the benefit gained relative to that cost. They are used in build-vs-buy and self-host-vs-API decisions.

### Token

**What**: the unit models read and write. It is a word or a piece of a word; in English, roughly ¾ of a word on average.
**Why it matters**: cost, latency and context limits are all measured in tokens.

### Tombstone

**What**: a marker recording that a record was **deleted**, so downstream systems such as the vector index also delete it.

### TTFT (Time To First Token)

**What**: the delay between sending a request and receiving the first token of the response. It is dominated by processing the input (prefill).
**Levers**: shorter or cached prompts, smaller models, streaming (which improves *perceived* latency).

### TTL (Time To Live)

**What**: how long a cached item stays valid before it expires.

---

## U

### UAT (User Acceptance Testing)

**What**: testing by business users before go-live to confirm a system meets their needs. For AI, UAT should include faithfulness checks, not just "the answers look plausible".

### UUID (Universally Unique Identifier)

**What**: a 128-bit random-looking ID such as `3f2c1a9e-…`, used to label records and requests uniquely. Never put one in a cached prompt prefix: it changes every request.

---

## V

### Vector database / Vector index

**What**: a store optimised for saving embeddings and finding the nearest ones quickly (via [ANN](#ann-approximate-nearest-neighbour)), usually with metadata filtering and often keyword search.
**Examples**: pgvector (a PostgreSQL extension), OpenSearch, Elasticsearch, Pinecone, Weaviate, Qdrant, Milvus.

### vLLM

**What**: a popular open-source engine for serving LLMs on GPUs. It is known for **PagedAttention** (efficient KV-cache memory), continuous batching and automatic prefix caching.

---

## X

### XML (Extensible Markup Language)

**What**: a tag-based text format, e.g., `<document id="1">…</document>`. In prompts, XML-style tags are a reliable way to separate instructions, documents and examples so the model knows which is which.

---

## Y

### YAML (YAML Ain't Markup Language)

**What**: a human-friendly configuration format that uses indentation instead of braces. It is common for CI pipelines, Kubernetes and eval configs.

---

**Missing a term?** The [CCA-F master cheatsheet](./cca-f-master-guide/24-master-cheatsheet.md) and [decision trees](./cca-f-master-guide/23-decision-trees.md) cover more Claude-specific vocabulary.

---

## Further reading

Curated outside reading for this page — official docs first, then independent write-ups.

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Models overview (Claude docs)](https://platform.claude.com/docs/en/models/overview) — current model families, context windows and pricing to compare tiers
- [Prompting best practices (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/prompt-engineering/claude-prompting-best-practices) — clear instructions, examples, XML tags, chaining and long-context tips in one place
- [What is the Model Context Protocol?](https://modelcontextprotocol.io/docs/getting-started/intro) — official introduction to hosts, clients and servers

**OpenAI — useful to compare approaches**

- [Text generation (OpenAI docs)](https://developers.openai.com/api/docs/guides/text) — the basic request / response shape, for comparison with the Claude API
- [Vector embeddings (OpenAI docs)](https://developers.openai.com/api/docs/guides/embeddings) — what embeddings are, dimensions and similarity search

**Independent practitioners, papers and standards**

- [Google Machine Learning Glossary](https://developers.google.com/machine-learning/glossary) — large, well-written glossary of ML terms
- [Hugging Face Transformers glossary](https://huggingface.co/docs/transformers/glossary) — model-side terms: attention mask, logits, tokenizer, etc.
- [Simon Willison — Embeddings: what they are and why they matter](https://simonwillison.net/2023/Oct/23/embeddings/) — a beginner-friendly explanation with examples
- [Jay Alammar — The illustrated transformer](https://jalammar.github.io/illustrated-transformer/) — visual walk-through of attention — the architecture behind LLMs
