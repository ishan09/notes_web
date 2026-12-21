# Timed Scenario Drills — AI Engineer and AI Architect

> **Before You Start**: Work through the [assessment playbook](./00-assessment-playbook.md) and the domain pages first. These drills practise the test-day skill: spot the constraint, choose the simplest adequate design, check governance, move on.

**What you will be able to do after this page**

- Answer a scenario question in about 90 seconds by naming the hidden constraint first.
- Eliminate over-engineered and ungoverned options quickly, and say why each one is wrong.
- Find your weak domains from your score, and know which page to re-read for each miss.

**How to use this page**:
- Do one set of 6 questions at a time. Allow **90 seconds per question** (9 minutes per set).
- Cover the answers, pick an option, and write one line on *why*.
- Then read the explanation. The **"why the others are wrong"** part matters most — it trains elimination.
- Questions are tagged **[Eng]** (AI Engineer angle) or **[Arch]** (AI Architect angle) and by domain (D1–D6).

```mermaid
flowchart LR
    R["Read scenario<br/>(~20s)"] --> C["Name the constraint<br/>latency · cost · privacy ·<br/>scale · freshness · risk"]
    C --> E["Eliminate over-engineered<br/>and ungoverned options"]
    E --> P["Pick simplest option<br/>that meets the constraint"]
    P --> N["Next — don't overrun"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Read scenario | Read once, quickly |
| Name the constraint | The one requirement that decides the answer |
| Eliminate | Cross out over-built options and options without governance |
| Pick simplest option | The least complex choice that still meets the constraint |
| Next | Move on within the time limit |

---

## Set 1 — Foundations and Prompt Fluency

*In this section*: six questions on model choice, token cost, latency and prompt design (domains 1 and 2). Set a 9-minute timer before you start.

**1. [Eng · D1]** A classification endpoint labels support tickets into 12 categories. It uses the largest available model and costs $18k/month. Accuracy is 96%. What first?
- A. Fine-tune the large model
- B. Evaluate a smaller model on a labelled sample and route to it if it meets the accuracy bar
- C. Add few-shot examples to the large model's prompt
- D. Self-host an open-weight model

**Answer: B.** The constraint is cost with a quality bar. Classification is usually easy for smaller models; measure first. *A* adds cost and work without addressing price. *C* raises input tokens (cost goes up). *D* adds major ops burden before proving a cheaper hosted model fails.

**2. [Arch · D1]** A bank must keep customer data inside its own data centre. Volume is steady at millions of requests a day for summarizing internal case notes. Which topology?
- A. Hosted frontier model [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) with a no-training agreement
- B. Self-hosted open-weight model on in-house GPUs, behind a gateway, evaluated against the task
- C. Fine-tuned hosted model
- D. Low-code tool with a built-in model

**Answer: B.** Hard constraint: data residency on-prem; steady high volume also makes GPUs cost-effective. *A* and *C* send data outside. *D* doesn't meet residency and lacks control.

**3. [Eng · D2]** A downstream service fails 3% of the time because model output isn't valid [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation). Best fix?
- A. Add "ALWAYS return valid JSON" in capitals
- B. Use the provider's structured output / schema-constrained mode where available, validate against the schema, and retry with the validation error on failure
- C. Increase temperature
- D. Switch to a larger model

**Answer: B.** Deterministic validation plus constrained decoding or a retry loop is the production pattern. (Example: on the Claude API, structured outputs via `output_config.format` with a JSON schema, or `strict: true` on a tool definition, constrain the output to the schema.) *A* helps a little but isn't a guarantee. *C* makes it worse. *D* is expensive and still not a guarantee.

**4. [Arch · D2]** Three product teams each wrote their own safety prompts and [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information) filters, and an audit found inconsistent behaviour. What should the architect do?
- A. Write a shared prompt document all teams copy
- B. Move PII redaction, content filtering and logging into a shared AI gateway with central policy; keep task-specific instructions in each app
- C. Ban teams from using LLMs until reviewed
- D. Ask each team to add more test cases

**Answer: B.** Consistent, deterministic controls belong in one enforcement point. *A* still drifts and prompts aren't controls. *C* blocks value. *D* doesn't fix inconsistency.

**5. [Eng · D1]** A chat assistant's time-to-first-token is 4 seconds. The system prompt and tool definitions (6k tokens) are identical across requests. Best first step?
- A. Enable prompt caching for the stable prefix and stream responses
- B. Fine-tune to remove the system prompt
- C. Move to a self-hosted model
- D. Reduce the retrieval top-k from 5 to 1

**Answer: A.** Large identical prefix → caching cuts prefill time and cost (the provider reuses the already-processed 6k-token prefix instead of recomputing it); streaming improves perceived latency. *B* is heavy and risky. *C* is unjustified. *D* may hurt answer quality and the prefix is the bigger cost.

**6. [Arch · D1]** Leadership asks for "the best model everywhere" for a new platform serving 40 use cases. Your response?
- A. Agree; quality matters most
- B. Use one mid-size model for everything
- C. Put models behind a gateway, define tiers, and choose per use case by the cheapest model that passes its eval, with fallback
- D. Let each team pick any model they like

**Answer: C.** Topology by evidence, centrally governed, swappable. *A* wastes cost and latency. *B* fails hard tasks or overpays on easy ones. *D* loses governance and cost control.

---

## Set 2 — Data Tooling and Automation

*In this section*: six questions on parsing, chunking, freshness, permissions, re-indexing and embedding cost (domain 3). Same rule: 9 minutes, answer before you read.

**7. [Eng · D3]** [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) answers about pricing tables in PDFs are often wrong, though the right document is retrieved. Most likely fix?
- A. Larger chunk size
- B. A layout-aware parser that preserves tables (Markdown/HTML with headers), or routing numeric questions to structured data
- C. A bigger [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model)
- D. More few-shot examples

**Answer: B.** Retrieval works; the *content* is broken by flattening tables. Fix parsing. *A*, *C*, *D* don't repair row/column relationships.

**8. [Arch · D3]** Users complain the assistant still quotes a policy withdrawn two weeks ago. Root cause and fix?
- A. Model hallucination — add "only use current policies" to the prompt
- B. Ingestion doesn't propagate deletes/updates — add change events with tombstones, reconciliation, version metadata and an index-lag [SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective)
- C. Embedding model too old — switch models
- D. Lower temperature

**Answer: B.** Stale index content is an ingestion problem. *A* can't know which policy is withdrawn. *C* and *D* are unrelated.

**9. [Eng · D3]** You must choose a chunking strategy for an employee handbook with clear headings. Best approach?
- A. Fixed 200-token chunks, no overlap
- B. Structure-aware chunking by section with the heading path in each chunk, validated with a retrieval eval
- C. One chunk per document
- D. Semantic chunking because it's the most advanced

**Answer: B.** The document has structure; use it and verify with data. *A* splits mid-thought. *C* dilutes relevance and wastes tokens. *D* is chosen by fashion, not evidence.

**10. [Arch · D3]** A company-wide assistant searches HR, finance and engineering documents. How do you ensure users see only what they're allowed to?
- A. Tell the model which departments the user belongs to
- B. Store source [ACLs](../ai-glossary.md#acl-access-control-list) (Access Control Lists) as chunk metadata, filter at query time using the user's groups from the IdP (identity provider), and sync permission changes
- C. Build one index per user
- D. Only index public documents

**Answer: B.** Security-trimmed retrieval enforced before the LLM. *A* is not a control. *C* doesn't scale. *D* removes most of the value (sometimes acceptable for a first phase, but not the design answer).

**11. [Arch · D3]** You need to switch embedding models across a 20M-chunk index without downtime. Approach?
- A. Re-embed in place, overwriting vectors as you go
- B. Build a new index from stored parsed output, compare with retrieval evals, dual-write changes, switch an alias, keep the old index for rollback
- C. Embed new documents with the new model and keep old vectors
- D. Pause the service for a weekend

**Answer: B.** Blue/green re-indexing. *A* and *C* mix incompatible vectors. *D* is unnecessary downtime.

**12. [Eng · D3]** Monthly embedding cost is high because the nightly job re-embeds every document. Fix?
- A. Use a cheaper LLM for answers
- B. Detect changes with content hashes or source versions and process only changed documents; batch embedding calls
- C. Run the job weekly
- D. Reduce vector dimensions to 2

**Answer: B.** Incremental ingestion. *A* is unrelated. *C* hurts freshness. *D* destroys retrieval quality.

---

## Set 3 — Modern AI Patterns (RAG, Agents, Evals)

*In this section*: six questions on retrieval, agents and evaluation (domain 4), the most heavily weighted domain.

**13. [Eng · D4]** Users search for error codes like "E-4012" and RAG often misses the right article. Fix?
- A. Hybrid search (keyword/BM25 + vector) with reranking
- B. Larger embedding model
- C. Fine-tune the LLM on error codes
- D. Increase top-k to 50

**Answer: A.** Exact identifiers are a keyword-matching problem. *B* still struggles with exact tokens. *C* is the wrong tool for retrieval. *D* floods context and cost.

**14. [Eng · D4]** You changed the prompt and answers "feel better." How do you decide whether to ship?
- A. Ship; qualitative feedback is enough
- B. Run the regression eval set (retrieval and answer metrics, e.g. groundedness and correctness) against the baseline and ship only if it meets the release gate
- C. Ask the model whether the new prompt is better
- D. A/B test in production without offline checks

**Answer: B.** Eval gates before release. *A* is anecdotal. *C* alone is unreliable without a rubric and a dataset. *D* exposes users to unvalidated changes (A/B testing is fine *after* offline checks).

**15. [Arch · D4]** A customer-service workflow always follows the same 4 steps: classify → retrieve → draft → check policy. A team proposes 4 autonomous collaborating agents. Recommendation?
- A. Approve; multi-agent is more scalable
- B. Implement it as a deterministic workflow (prompt chain) with tool calls; use an agent only where steps aren't predictable
- C. One agent with all tools and no structure
- D. Fine-tune a model to do all 4 steps

**Answer: B.** Fixed steps → workflow is cheaper, faster, easier to test. *A* is over-engineering. *C* loses control and predictability. *D* is costly and opaque.

**16. [Arch · D4]** A research agent sometimes loops for 40+ steps and costs $8 per task. Controls?
- A. Larger context window
- B. Step and token limits, per-task budget in the gateway, better stopping criteria, and logging/tracing of each step to find the loop cause
- C. Remove tools
- D. Retry the whole task when it's slow

**Answer: B.** Bound and observe agents. *A* allows longer loops. *C* breaks the agent. *D* multiplies cost.

**17. [Eng · D4]** Which metrics best evaluate a RAG system?
- A. Only [BLEU](../ai-glossary.md#bleu-bilingual-evaluation-understudy) score against reference answers
- B. Retrieval metrics (recall@k / hit rate, precision, [MRR](../ai-glossary.md#mrr-mean-reciprocal-rank) (Mean Reciprocal Rank)) plus generation metrics (faithfulness/groundedness, answer relevance, correctness), on a dataset of real questions
- C. Average response length
- D. User thumbs-up rate only

**Answer: B.** Evaluate retrieval and generation separately so you know which part failed. *A* is poor for open-ended answers. *C* is irrelevant. *D* is useful but sparse and biased.

**18. [Arch · D4]** An agent must process refunds. What makes this safe to automate?
- A. Instructions in the system prompt about refund limits
- B. A refund tool with server-side limits and validation, idempotency keys, human approval above a threshold, and audit logging
- C. A larger model that understands policy better
- D. Running it only during office hours

**Answer: B.** Hard limits in the tool, approvals for high impact, audit. *A* and *C* rely on model compliance. *D* doesn't reduce risk.

---

## Set 4 — Platforms, Low-Code, Risk and Governance

*In this section*: six questions on build vs buy, low-code, guardrails and regulation (domains 5 and 6).

**19. [Arch · D5]** HR wants meeting summaries for all staff. Your office suite vendor offers this feature with acceptable data terms. Build or buy?
- A. Build a custom summarizer for full control
- B. Buy/enable the vendor feature, verify data terms and controls, measure adoption and quality
- C. Low-code flow calling a public API
- D. Self-host a model

**Answer: B.** Commodity capability, existing product meets needs. *A*, *C*, *D* spend effort with no differentiation and add risk.

**20. [Arch · D5]** A low-code bot built by the sales team now has 2,000 users, complex branching and frequent breakages. What next?
- A. Keep adding branches
- B. Graduate it to code on the managed platform: version control, tests, eval gates, gateway, owner and SLOs
- C. Shut it down
- D. Buy a second low-code tool

**Answer: B.** It has crossed graduation criteria (scale, complexity, criticality). *A* compounds debt. *C* loses proven value. *D* adds sprawl.

**21. [Eng · D5]** You must demo a document Q&A prototype in one week. What do you keep even in the prototype?
- A. Nothing; it's a prototype
- B. A small evaluation set with real questions, approved/synthetic data, no hard-coded keys (gateway or secrets manager), and a named owner
- C. Full production ingestion pipeline
- D. Fine-tuned model

**Answer: B.** Cheap habits that prevent "accidental production" problems. *A* creates debt. *C* and *D* are over-engineering for a week.

**22. [Eng · D6]** Support transcripts contain names, emails and card numbers; they're sent to an external model for summarization. Correct approach?
- A. Ask the model not to repeat personal data
- B. Detect and mask PII (patterns + [NER](../ai-glossary.md#ner-named-entity-recognition) (Named Entity Recognition)) before sending, reversible pseudonymization only if needed, approved model/region, and redacted logs
- C. Encrypt the transcript before sending it to the model
- D. Summarize only on weekends

**Answer: B.** Minimize and mask before data leaves; protect logs. *A* is not a control. *C* — the model can't read encrypted text. *D* is irrelevant.

**23. [Arch · D6]** An agent reads incoming emails and can send emails and access the CRM. Which risk is most serious and how do you mitigate it?
- A. Hallucination — lower temperature
- B. Prompt injection leading to excessive agency — treat email content as untrusted, least-privilege tools, approval before sending externally, block exfiltration links, monitor tool calls
- C. Latency — add caching
- D. Cost — use a smaller model

**Answer: B.** Untrusted input + powerful tools = injection with high impact. *A*, *C*, *D* address other concerns.

**24. [Arch · D6]** An auditor asks: "Which AI systems process customer data, with which models, and who approved them?" You can't answer. What do you build?
- A. A spreadsheet updated yearly
- B. An AI system inventory and model registry linked to the gateway (which logs which app uses which model and data class), with a risk-tiered approval workflow and periodic reviews
- C. A policy document
- D. Block all AI use

**Answer: B.** Governance needs live inventory and evidence from the control plane. *A* goes stale. *C* has no enforcement or evidence. *D* is not proportionate.

---

## Scoring and Review

*In this section*: what your score means and what to do next for each score band. Read it after you finish all four sets.

| Score | Meaning | Next step |
|---|---|---|
| 21–24 | Ready on judgment | Do mixed timed sets from the [CCA-F practice exam](../cca-f-master-guide/25-practice-exam.md) to keep pace |
| 16–20 | Mostly there | Re-read the domain page for each miss; redo that set in a week |
| Below 16 | Gaps in patterns | Study the [playbook](./00-assessment-playbook.md) mapping for weak domains first |

**Patterns behind most correct answers**:
1. Measure (evals, metrics) before changing models.
2. Simplest adequate solution: prompt → RAG → tools/workflow → agent → fine-tune.
3. Hard rules in code, tools or the gateway — never only in the prompt.
4. Data problems are fixed in the pipeline, not with bigger models.
5. Governance is part of the design, not an afterthought.

---

## Navigation

**Previous:** [AI governance and control plane](./04-ai-governance-and-control-plane.md) · **Next:** [LLMOps — release, evaluation and observability](./06-llmops-release-evaluation-and-observability.md)

**More practice:** [Assessment question bank](./08-assessment-question-bank.md) — about 80 more questions in the real format (Conceptual, [SJR](../ai-glossary.md#sjr-situational-judgement-response) (Situational Judgement Response) and [MCQ](../ai-glossary.md#mcq-multiple-choice-question) (Multiple-Choice Question)) with model answers and the 0–4 scoring rubric.

**Longer cases:** [Assessment scenario bank](./21-assessment-scenario-bank.md) — 26 vendor-neutral cases with model answers and follow-up twists.

**Related:** [CCA-F scenario bank](../cca-f-master-guide/21-scenario-bank.md) · [CCA-F decision trees](../cca-f-master-guide/23-decision-trees.md)

---

## Further reading

*In this section*: outside reading on the patterns these drills test, official documentation first.

Curated outside reading for this page — official docs first, then independent write-ups.

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Building effective AI agents](https://www.anthropic.com/research/building-effective-agents) — workflows vs agents, and the five composable patterns (chaining, routing, parallelisation, orchestrator-workers, evaluator-optimiser)
- [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) — treating the context window as a scarce budget: compaction, note-taking, just-in-time retrieval, sub-agents

**OpenAI — useful to compare approaches**

- [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/) — OpenAI's take on when to build an agent, single vs multi-agent, and guardrails
- [API deployment checklist (OpenAI docs)](https://developers.openai.com/api/docs/guides/deployment-checklist) — a go-live checklist covering evals, safety, rate limits and monitoring

**Independent practitioners, papers and standards**

- [What we learned from a year of building with LLMs](https://applied-llms.org/) — tactical, operational and strategic lessons from six practitioners
- [Eugene Yan — Patterns for building LLM-based systems & products](https://eugeneyan.com/writing/llm-patterns/) — evals, RAG (retrieval-augmented generation), fine-tuning, caching, guardrails, defensive UX and feedback in one catalogue
- [Chip Huyen — Building LLM applications for production](https://huyenchip.com/2023/04/11/llm-engineering.html) — ambiguity, cost, latency and composing tasks — prototype-to-production problems
