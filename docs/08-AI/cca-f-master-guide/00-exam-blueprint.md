# 00 — Exam Blueprint, Provenance, and How to Use This Guide

## 0.1 What CCA-F actually is

*In this section*: what the CCA-F exam is, who it is for and what it certifies.

**Claude Certified Architect – Foundations ([CCA-F](../ai-glossary.md#cca-f-claude-certified-architect--foundations)**, also written **CCAR-F)** is Anthropic's first official
technical certification. It validates that you can *design, deploy and operate production-grade applications
across the Claude ecosystem* — the Claude [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface), the Claude Agent [SDK](../ai-glossary.md#sdk-software-development-kit) (Software Development Kit), Claude Code, and the Model Context
Protocol ([MCP](../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol)).

It is deliberately **not** a "can you write a prompt" exam. Nearly every question is a short scenario with a
constraint (latency, budget, compliance, blast radius) and several plausible architectures. Your job is to pick
the one a competent production architect would pick, and — implicitly — to recognise why the others fail.

---

## 0.2 Format (verify against the official exam guide before booking)

*In this section*: the exam format (questions, time, scoring) and what that means for how you read questions.

| Property | Value |
|---|---|
| Questions | 60 multiple-choice |
| Time | 120 minutes (≈2 min/question) |
| Delivery | Proctored; no AI assistance permitted |
| Scoring | Scaled score, 100–1000 range |
| Passing score | 720 |
| Launched | 12 March 2026 |
| Scope | Claude API, Claude Agent SDK, Claude Code, MCP |

At ~2 minutes per question with scenario stems, **reading speed and pattern recognition matter**. You will not
have time to derive an answer from first principles for all 60. That is exactly why this guide front-loads
*heuristics* (§22) and *decision trees* (§23) — they compress first-principles reasoning into fast recall.

---

## 0.3 The five domains and their weights

*In this section*: the five domains the exam covers and how much each one weighs.

| # | Domain | Weight | What it really tests |
|---|---|---|---|
| 1 | **Agentic Architecture & Orchestration** | **27%** | Agent loop and `stop_reason` handling, coordinator/subagent (hub-and-spoke) patterns, task decomposition, session state, handoffs, orchestration-layer safeguards |
| 2 | **Tool Design & MCP Integration** | **18%** | Tool schemas and descriptions, `is_error` semantics, MCP server configuration, transports, env-var mapping, permissions |
| 3 | **Claude Code Configuration & Workflows** | **20%** | CLAUDE.md hierarchy, `.claude/rules/`, skills, hooks, permissions, slash commands, plan mode, [CI/CD](../ai-glossary.md#ci-continuous-integration) (Continuous Integration / Continuous Delivery) and headless integration |
| 4 | **Prompt Engineering & Structured Output** | **20%** | Explicit criteria, few-shot, [JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) Schema enforcement, validation and retry loops, extraction patterns |
| 5 | **Context Management & Reliability** | **15%** | Long-context preservation, caching, compaction, agent handoff packages, confidence calibration, escalation, error propagation |

The blueprint is reported as spanning **five domains across ~29 task objectives**.

```
Domain weight, visually:

D1 Agentic Architecture & Orchestration   ███████████████████████████  27%
D3 Claude Code Config & Workflows         ████████████████████         20%
D4 Prompt Engineering & Structured Output ████████████████████         20%
D2 Tool Design & MCP Integration          ██████████████████           18%
D5 Context Management & Reliability       ███████████████              15%
```

**Three consequences for how you study:**

1. **D1 alone is over a quarter of the exam.** Sections 09, 15, 16 and 19 of this guide are your highest-leverage
   reading. If you can only do three things, learn the agent loop cold, learn when *not* to build an agent, and
   learn the supervisor/subagent trade-off table.
2. **D3 (Claude Code) is 20% — as heavy as prompt engineering.** Many candidates under-study it because it feels
   like "tooling". It is not: CLAUDE.md vs rules vs skills vs hooks vs permissions is a *configuration
   architecture* question with a right answer per scenario. See §07.
3. **D1 + D5 = 42%.** Agent design and context/reliability are effectively one continuous topic: an agent's
   dominant failure mode *is* context and error propagation. Study §08, §09 and §12 as a block.

---

## 0.4 Blueprint provenance — read this

*In this section*: where the blueprint details in this guide came from and how far to trust them.

I could not reach `anthropic.com` or `anthropic.skilljar.com` from this environment (the network egress proxy
blocks them), so **I did not read the official exam guide PDF directly**. The format and weights above are
triangulated from multiple independent third-party sources that agree exactly on all five domain names, all five
weights (27/20/20/18/15), the 60-question / 120-minute format, and the 720/1000 passing score.

**Action for you:** before you book, download the official
*Claude Certified Architect – Foundations – Exam Guide (PDF)* from Anthropic Academy
(`anthropic.skilljar.com`) and diff it against §0.3. If it differs, the official guide wins.

Consistent with that, this guide marks topics honestly:

- Topics tagged **[Officially tested]** map directly onto a named domain above.
- Topics tagged **[Engineering knowledge]** are not in the published blueprint but are load-bearing for real
  systems and for reasoning about scenario questions. [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) internals, embeddings, vector databases, evaluation
  metrics, and deployment topology fall here — the blueprint mentions RAG only under Context Management &
  Reliability, so do not assume the exam will ask you to compare [HNSW](../ai-glossary.md#hnsw-hierarchical-navigable-small-world) (Hierarchical Navigable Small World) to IVF-PQ ([IVF](../ai-glossary.md#ivf-inverted-file-index) (Inverted File Index) with [PQ](../ai-glossary.md#pq-product-quantisation) (Product Quantisation)).

I have **not** invented any Anthropic feature. Where I describe something Claude-specific (adaptive thinking,
`output_config.format`, context editing, the MCP connector, Claude Code hooks) it is a real, documented surface,
and I say so explicitly.

---

## 0.5 Topics in this guide that the blueprint does *not* explicitly name

*In this section*: topics this guide covers that the blueprint does not name, and how much time to give them.

Keep these in the "useful engineering knowledge, probably not directly tested" bucket. They still earn their
place because scenario questions assume you know them:

| Topic | Where | Why it still matters |
|---|---|---|
| Embeddings, [ANN](../ai-glossary.md#ann-approximate-nearest-neighbour) (Approximate Nearest Neighbour) indexes, rerankers | §10 | You must be able to say *"retrieval quality is the bottleneck, not the model"* |
| Offline/online eval, LLM-as-judge | §11 | "How would you know this works?" is a recurring distractor-killer |
| Fine-tuning vs RAG vs long context | §16 | Classic architecture-decision stem |
| Kubernetes / serverless deployment | §18 | Only as constraint framing |
| [FDE](../ai-glossary.md#fde-forward-deployed-engineer) (Forward Deployed Engineer) discovery method | §20 | Relevant to the role the cert targets, not the blueprint |

---

## 0.6 Additional official topics to confirm

*In this section*: specific items named in the blueprint wording that you should be able to explain.

The blueprint's own wording surfaces a handful of specifics that this guide covers and that you should be able
to answer instantly:

- **`stop_reason` drives the agentic loop** (D1). Know the six core values (`end_turn`, `tool_use`,
  `max_tokens`, `stop_sequence`, `pause_turn`, `refusal`) and the two newer ones
  (`model_context_window_exceeded`, `schema_enforcement_failed`) and what your harness must do for each — e.g. `tool_use` means "run
  the tools and call again", `max_tokens` means "the output is cut off, do not parse it". → §02.4, §09.2
- **Structural `isError` / `is_error` flags** (D2). Know that a failed tool returns a `tool_result` *with*
  `is_error: true` — you do not drop the block, and you do not raise to the user. → §05.6
- **Environment variable mapping in MCP config** (D2). `${VAR}` and `${VAR:-default}` expansion in `.mcp.json`,
  so a committed config file references secrets without containing them, e.g.
  `"env": {"GITHUB_TOKEN": "${GITHUB_TOKEN}"}` or `"url": "${API_BASE:-https://api.example.com}/mcp"`. → §06.6
- **Structured handoff packages and session resumption** (D1/D5). → §09.3, §09.6
- **PreToolUse / PostToolUse hooks as orchestration-layer safeguards** (D1/D3). A hook is your own script that
  Claude Code runs *before* a tool call (and can block it) or *after* it (to check or log the result) — a
  deterministic rule the model cannot talk its way past. → §07.6
- **Confidence calibration and escalation** (D5). → §12.6
- **Hub-and-spoke orchestration** (D1). → §09.6, §15.6

---

## 0.7 The six recurring exam scenarios

*In this section*: the six realistic contexts that exam scenarios are drawn from.

Scenario questions are anchored to a small set of realistic contexts. Expect stems drawn from:

1. **Customer support agent** — multi-turn, escalation, CRM (Customer Relationship Management system) writes
2. **Code generation pipeline** — test generation, PR (pull request) automation
3. **Multi-agent research system** — fan-out, aggregation
4. **Developer productivity tooling** — Claude Code workflows
5. **CI/CD automation** — headless mode, batch
6. **Structured data extraction / transformation** — schemas, validation, retries

§19 builds a full architecture for each of these (plus two more). If you can whiteboard all eight from memory,
you are ready.

---

## 0.8 How to use this guide

*In this section*: study plans for different amounts of time, and how to use the scenario questions.

**If you have 6 weeks.** Read 01 → 26 in order, one section per sitting. Do the scenario questions at the end of
each section *before* reading the answers. Build one small project per fortnight: (a) a structured-extraction
service with a validation loop, (b) a tool-using agent with a supervisor and a human approval gate, (c) an MCP
server plus a Claude Code configuration that consumes it.

**If you have 2 weeks.** §09, §15, §16, §07, §05, §06, §04, §08, §12 — in that order (this follows domain
weight). Then §22 (traps and heuristics), then §25 (practice exam), then re-read only what you got wrong.

**If you have 7 days.** Go straight to §26 and follow the plan.

**Answering technique.** For every scenario question, run this loop in your head before looking at the options:

```
1. What is the actual constraint?      (latency / cost / compliance / blast radius / determinism)
2. Is an LLM required at all?          (§16.1)
3. Is an *agent* required at all?      (§16.2 — the single most common trap)
4. What is the blast radius of a wrong answer?  (drives HITL, write access, sandboxing)
5. How would I know it broke?          (drives eval + observability — often the tiebreaker between two
                                        otherwise-equal options)
```

Here *blast radius* means "how much damage one wrong output can do before someone notices", and
[HITL](../ai-glossary.md#hitl-human-in-the-loop) (Human In The Loop) means a person approves the action before it happens.

#### Worked example: the five-step loop on a sample stem

> *A retailer wants Claude to read inbound supplier invoices (PDF) and write the totals into its ERP (Enterprise
> Resource Planning) system. Volume is 4,000 invoices/night; nobody waits on the result. Which design is best?*
>
> - **A.** A multi-agent system with a planner, an extractor and a verifier agent, each with ERP write access.
> - **B.** One Messages API call per invoice with `output_config.format` (a JSON Schema), a code validator that
>   checks line items sum to the total, the Batch API for the nightly run, and failed records sent to a review queue.
> - **C.** One call per invoice asking for "JSON only" in the prompt, parsed with a regex, written straight to the ERP.
> - **D.** Claude Code in headless mode reading each PDF and editing the ERP database with `bash`.

Running the loop:

1. **Constraint?** Cost and correctness at volume; latency does not matter (nobody is waiting) → Batch API fits.
2. **LLM needed?** Yes — invoice layouts vary, so a fixed parser will not cover them.
3. **Agent needed?** No — the steps are known in advance (extract → validate → write). That rules out **A** and **D**.
4. **Blast radius?** Wrong totals reach the books → you need a deterministic check before the write, not a prompt
   promise. That rules out **C**.
5. **How would I know it broke?** B's validator failures and review-queue rate are the signals.

**Answer: B** — the simplest design that meets the constraint, with a deterministic guardrail.

Options that add autonomy, agents, or model calls without a stated need are usually wrong. Options that add a
*deterministic guardrail around* an [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) are usually right.

---

## Key takeaways

*In this section*: the chapter's main points in a few lines. Use it to check you remember the chapter, or to revise before the exam.

- Five domains, weights 27 / 20 / 20 / 18 / 15. D1 (agentic architecture) dominates; D3 (Claude Code) is
  under-studied relative to its 20%.
- 60 questions / 120 minutes / 720 to pass on a 100–1000 scale — pattern recognition beats derivation.
- Verify the blueprint against Anthropic's official exam guide PDF; this guide's weights are triangulated from
  secondary sources, not read from the primary document.
- The exam rewards *restraint*: the simplest architecture that meets the constraint, with a guardrail, wins.

## Things to memorise

*In this section*: facts, names and numbers worth knowing by heart for the exam.

- The five domain names and their weights, in order.
- The `stop_reason` values: six core, two newer (§02.4).
- The "is an agent required?" test (§16.2).
- The five-step answering loop in §0.8.

## Further reading

*In this section*: links to go deeper, grouped by source. Start with the official docs; the rest add other views and real-world experience.

- [Claude documentation: Intro](https://docs.claude.com/en/docs/intro) (official docs)
- [Claude API overview](https://docs.claude.com/en/api/overview) (official docs)
- [Model Context Protocol](https://modelcontextprotocol.io/) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Building effective AI agents](https://www.anthropic.com/research/building-effective-agents) — workflows vs agents, and the five composable patterns (chaining, routing, parallelisation, orchestrator-workers, evaluator-optimiser)
- [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) — treating the context window as a scarce budget: compaction, note-taking, just-in-time retrieval, sub-agents
- [Models overview (Claude docs)](https://platform.claude.com/docs/en/models/overview) — current model families, context windows and pricing to compare tiers
- [Claude Code best practices](https://code.claude.com/docs/en/best-practices) — CLAUDE.md, explore → plan → code → commit, and working with sub-agents

**Independent practitioners, papers and standards**

- [Latent Space — The rise of the AI engineer](https://latent.space/p/ai-engineer/) — what the AI-engineer role is and how it differs from ML engineering
