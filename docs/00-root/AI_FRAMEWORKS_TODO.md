# AI Frameworks & Tools TODO

**Purpose.** The working plan for [`08-AI/frameworks-and-tools`](../08-AI/frameworks-and-tools/index.md): one sub-section per framework or tool. Pick the next unchecked section, check its sources (these libraries change monthly), write it, and tick it here.

Started 2026-12-22. Companion to [`AI_STAFF_ENGINEER_TODO.md`](./AI_STAFF_ENGINEER_TODO.md).

---

## 1. Rules for every section

- [ ] Its own folder: `NN-name/` with a `_category_.json`. No empty placeholder pages. Merging to `main` publishes them.
- [ ] Follow the page conventions in [`AI_STAFF_ENGINEER_TODO.md`](./AI_STAFF_ENGINEER_TODO.md).
- [ ] Explain the tool, not the theory. Link to the concept pages instead of repeating them.
- [ ] **Plenty of code**: short how-to recipes, each with a `title="file.py"`, taken from the page and run.
- [ ] State the tested versions. Follow the installed package where it disagrees with the docs.
- [ ] Check the **real request** the library sends. A fake model accepts requests that the real one rejects.
- [ ] Include: when *not* to use it, how to leave it, an "old tutorial → current API" table, common mistakes, interview questions.
- [ ] **End with a staff-level project page.** It needs: a brief with numbers, architecture, building blocks (library or your own code), data model, key contracts in code, decisions with alternatives, targets and evals, cost, security, milestones with exit criteria, failure drills, and how to present it.
- [ ] Update the status table in the section index, the glossary and `08-AI/index.md`.

---

## 2. Sections

### 1. LangChain: `01-langchain/`

- [x] `01-building-blocks.md`: models, messages, streaming, structured output, tools
- [x] `02-agents-and-middleware.md`: `create_agent`, memory, approval, retries, MCP
- [x] `03-rag-testing-and-production.md`: retrieval, tests, serving, tracing, cost
- [x] `04-staff-project.md`: Returns Desk

### 2. LangGraph: `02-langgraph/`

- [x] `01-graphs-and-state.md`: state, reducers, nodes, edges, routing, loops, parallel steps
- [x] `02-persistence-and-interrupts.md`: checkpointers, threads, resume, what runs twice after a resume, time travel
- [x] `03-multi-agent-and-production.md`: subgraphs, supervisor and handoff patterns, testing, deployment, migrations of saved state
- [x] `04-staff-project.md`: Contract Desk, a review pipeline that runs for days, with people approving steps
- **Read first:** LangGraph docs (persistence, interrupts, durable execution), release notes
- **Link, don't repeat:** [agent architecture](../08-AI/cca-f-master-guide/09-agent-architecture.md), [durable workers](../08-AI/ai-engineering-architecture/22-production-runbook-for-ai-systems.md#durable-agent-workers)
- **Done when:** a test kills a run half-way and it resumes without repeating a payment

### 3. Vector databases: `03-vector-databases/`

- [x] `01-choosing-and-first-search.md`: pgvector, Qdrant, Weaviate, Milvus, Chroma, Pinecone; when PostgreSQL is enough
- [x] `02-pgvector-how-to.md`: schema, HNSW (Hierarchical Navigable Small World) and IVFFlat indexes, filters, hybrid search, query plans
- [x] `03-qdrant-how-to.md`: collections, payload filters, hybrid search, quantization, snapshots
- [x] `04-operations-and-benchmarks.md`: measuring recall, memory sizing, changing the embedding model, tenants, backup
- [x] `05-staff-project.md`: Tenant Search, for many tenants, with permissions and a zero-downtime re-index
- **Read first:** pgvector README, Qdrant docs, ANN-Benchmarks
- **Link, don't repeat:** [RAG chapter](../08-AI/cca-f-master-guide/10-rag-and-knowledge.md), [ingestion](../08-AI/ai-engineering-architecture/02-document-parsing-and-ingestion-architecture.md)
- **Done when:** recall and latency are measured by us on one public dataset, with the script on the page

### 4. LlamaIndex: `04-llamaindex/`

- [ ] `01-indexing-and-querying.md`: readers, nodes, indexes, retrievers, query engines, response modes
- [ ] `02-workflows-agents-and-evals.md`: workflows, agents over documents, retrieval metrics
- [ ] `03-staff-project.md`: idea: contract questions and answers with page-level citations
- **Read first:** LlamaIndex docs and migration notes
- **Done when:** it is compared with the LangChain RAG page on the same documents and questions

### 5. Agent SDKs: `05-agent-sdks/`

- [x] `01-one-task-four-sdks.md`: the same support agent in Claude Agent SDK, OpenAI Agents SDK, Pydantic AI and CrewAI
- [x] `02-claude-agent-sdk-how-to.md`: tools, permissions, hooks, subagents, sessions, hosting
- [x] `03-staff-project.md`: Repo Keeper, an agent that makes patches while plain code opens the pull requests
- **Read first:** each SDK's docs and changelog
- **Link, don't repeat:** [Claude Code](../08-AI/cca-f-master-guide/07-claude-code.md), [MCP](../08-AI/cca-f-master-guide/06-mcp.md)
- **Done when:** the comparison uses the same tools, prompts and test cases for all four

### 6. Gateways: `06-gateways/`

- [ ] `01-litellm-how-to.md`: proxy setup, virtual keys, budgets, routing, fallbacks, caching, logs
- [ ] `02-staff-project.md`: idea: a gateway for 50 teams, with budgets and audit
- **Read first:** LiteLLM proxy docs and security advisories
- **Link, don't repeat:** [governance and control plane](../08-AI/ai-engineering-architecture/04-ai-governance-and-control-plane.md)
- **Done when:** a budget limit and a provider failure are both shown working

### 7. Tracing and evals in practice: `07-tracing-and-evals/`

- [ ] `01-one-app-three-tools.md`: LangSmith, Langfuse and Phoenix on the same LangChain agent
- [ ] `02-staff-project.md`: idea: an evaluation platform that blocks bad releases
- **Link, don't repeat:** [eval tools landscape](../08-AI/ai-engineering-architecture/09-evals-tools-landscape.md), [evals deep dive](../08-AI/ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md)
- **Done when:** one bad answer is followed from trace to dataset to failing test

### 8. Model serving: `08-model-serving/`

- [ ] `01-ollama-and-vllm-how-to.md`: running, batching, quantization, tool calling, measuring throughput
- [ ] `02-staff-project.md`: idea: an internal model service with autoscaling and a hosted fallback
- **Read first:** current vLLM and Ollama docs; do not write serving flags or tuning advice from memory
- **Link, don't repeat:** [inference capacity planning](../08-AI/ai-engineering-architecture/15-inference-capacity-planning.md)
- **Done when:** every throughput number is measured, with the hardware named

---

## 3. Order and why

1. LangChain, LangGraph, vector databases and agent SDKs: done.
2. **Gateways**: next, because every team with more than one agent needs budgets and one place for keys.
3. **Tracing**, **LlamaIndex**, **model serving**.
