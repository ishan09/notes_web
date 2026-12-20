# Staff AI Engineer Gap TODO

**Purpose.** A working plan for taking the AI section (`docs/08-AI`) from "strong on Claude, RAG and evals" to
"covers what a **staff-level AI engineer** is expected to know and do". Each item lists the target file, the
scope, the sources to read **before** writing, and what "done" means. Future sessions should pick the next
unchecked item, research it fresh (sources move fast), write it, and tick it here.

Started 2026-12-19. Companion to [`JD_GAP_TODO.md`](./JD_GAP_TODO.md).

---

## 1. What the market expects (research summary, Dec 2026)

Signals from staff-level job postings and interview guides. These are **samples, not a survey**. Re-check them
when starting a new item.

| Signal | Evidence |
|---|---|
| **Evaluation ownership is the core of the role**: eval sets, rubrics, regression measurement for non-deterministic outputs, and using that evidence to choose prompting vs RAG vs fine-tuning vs agents | Staff AI Engineer postings seen via search snippets, Dec 2026 (Perform AI, now removed: `employmenthero.com/jobs/position/perform-ai-staff-ai-engineer-exyg8/`; Factored, blocks automated checks: `moaijobs.com/job/staff-ai-engineer-factored-2334`); [KORE1 AI engineer JD template 2026](https://www.kore1.com/ai-engineer-job-description/) |
| **Agent evaluation and quality gates**: test suites for non-determinism, red-teaming, golden datasets, CI/CD quality gates, eval pipelines at scale | ID.me "Staff Software Engineer – AI Agent Evaluations" (posting now closed; seen via search snippet: `job-boards.greenhouse.io/idme/jobs/7766372003`) |
| **Setting technical direction and the AI roadmap across teams**, best practices, design reviews, mentoring | [Xometry Staff ML Engineer – Generative AI](https://builtin.com/job/staff-machine-learning-engineer-generative-ai/7111644); Adobe Sr/Staff MLE and Uber Staff MLE Applied AI (owns foundation-model strategy across Search, Recommendations, Conversational AI) — Uber page blocks automated checks: `jobs.uber.com/en/jobs/145860/` |
| **Multimodal document processing / structured extraction** | Xometry posting (text + images + 3D data) |
| **Tooling named in postings**: LangSmith / Langfuse, LangGraph / LangChain / LlamaIndex | Staff AI Engineer postings above |
| **Interview format**: GenAI system design rounds (chatbot, document Q&A / RAG, coding agent, voice assistant); staff candidates are judged on **leading the trade-off analysis**, especially cost per token, latency, risk, RAG vs fine-tuning | [GenAI system design interview: worked examples](https://myengineeringpath.dev/genai-engineer/system-design-interview/), [DataTalks.Club LLM system design interview wiki](https://datatalks.club/wiki/llm-system-design-interview), igotanoffer GenAI system design guide (blocks automated checks: `igotanoffer.com/en/advice/generative-ai-system-design-interview`) |
| **Platform thinking**: "make the governed path easier than the ungoverned one", golden-path templates, gateways, adoption OKRs | [Chip Huyen: Building a generative AI platform](https://huyenchip.com/2024/07/25/genai-platform.html), [InfoQ: Platform engineering playbook for production LLMs](https://www.infoq.com/articles/platform-engineering-playbook-production-llms/), [InfoQ: DoorDash GenAI platform architecture](https://www.infoq.com/presentations/doordash-genai-platform-architecture/), [Will Larson: How should you adopt LLMs?](https://lethain.com/llm-adoption-strategy/) |

**Takeaway for the site.** We cover the *components* well. We under-cover (a) **end-to-end designs** with
trade-offs, (b) **production measurement** (online evals, experiments, feedback loops), (c) **model
customization** beyond prompting, and (d) **staff behaviours** applied to AI: strategy, platform, design docs,
eval culture.

---

## 2. Already covered (do not duplicate; link to these)

- [x] Claude API, prompting, structured outputs, tool use, MCP, Claude Code, agents: `08-AI/cca-f-master-guide/01–09`, `08-AI/claude-architect-exam/*`
- [x] RAG end to end, including BM25, reranking and metadata cards: [`10-rag-and-knowledge.md`](../08-AI/cca-f-master-guide/10-rag-and-knowledge.md)
- [x] Offline evals, LLM-as-judge, statistics: [`09-evals-deep-dive-tools-and-levers.md`](../08-AI/ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md), [`11-evaluation.md`](../08-AI/cca-f-master-guide/11-evaluation.md)
- [x] LLMOps, release gates, observability: [`06-llmops-release-evaluation-and-observability.md`](../08-AI/ai-engineering-architecture/06-llmops-release-evaluation-and-observability.md)
- [x] Cost, latency, caching, routing and cascades, self-hosting basics: [`01-model-topology-and-inference-economics.md`](../08-AI/ai-engineering-architecture/01-model-topology-and-inference-economics.md), [`10-caching-for-llm-systems.md`](../08-AI/ai-engineering-architecture/10-caching-for-llm-systems.md)
- [x] Governance, data rights, residency, autonomy: `08-AI/ai-engineering-architecture/04`, `07`
- [x] General leadership, strategy, mentoring, AI adoption in teams: `06-leadership/*`

---

## 3. Conventions for every new page

Match the rest of the AI section:

- [ ] Plain Markdown (`markdown.format: 'md'`): no MDX/JSX. No front matter in `ai-engineering-architecture/` (it reorders the sidebar).
- [ ] What / Why / When / When not / How / Alternatives explanations; the reader is **new to AI**.
- [ ] Spell out every abbreviation on first use and link the [glossary](../08-AI/ai-glossary.md); add missing glossary entries.
- [ ] At least one Mermaid diagram per page, plus a **Diagram label mapping** table.
- [ ] Worked numbers (cost, latency, sample sizes) and small runnable code (Python, `anthropic` SDK, current model IDs from the `claude-api` skill).
- [ ] Interview questions with answers at the end; `## Further reading` + `### More from Anthropic, OpenAI and independent writers`.
- [ ] Verify volatile facts (prices, limits, model support) at writing time; phrase as "at the time of writing".
- [ ] Check every external link with `curl -sL -A 'Mozilla/5.0…' -w '%{http_code} %{url_effective}'` (GitHub: `git ls-remote`).
- [ ] `npm run build` must print `[SUCCESS]` (strict links/anchors); render-check Mermaid with the Playwright script.

---

## 4. Work plan

Priority order. Tier 1 first.

### Tier 1: high interview and role impact, no coverage today

#### 1. AI system design walkthroughs
**File:** `08-AI/ai-engineering-architecture/11-ai-system-design-walkthroughs.md` (split into a folder if it gets too long)

- [x] **Framework page section**: a 45-minute plan for the interview: restate product (user, task, risk, source of truth) → requirements and non-goals → back-of-envelope (QPS, tokens per request, $/month, latency budget) → architecture → **eval plan** → rollout (shadow, canary) → failure modes → "what breaks at 10×" → trade-off summary.
- [x] **Design 1: Customer-support copilot / chatbot** for a SaaS company (answer only from docs; citations; handoff to human; 10M users).
- [x] **Design 2: Enterprise search / document Q&A** over complex PDFs (tables, scans, charts) with per-user ACLs and multi-tenancy.
- [x] **Design 3: Coding agent platform** (sandboxing, tool permissions, long-running tasks, evals on real repos, cost per task).
- [x] **Design 4: Document-processing / extraction pipeline** at batch scale (Batch API, caching, cascades, human review queue).
- [x] **Design 5: Multi-tenant AI gateway / internal LLM platform** (routing, quotas, PII scanning, audit, cost attribution, fallbacks).
- [x] **Design 6 (stretch): Voice assistant**, linking to item 5.
- [x] Each design: a Mermaid architecture diagram, a cost table, an eval plan, a "staff-level trade-offs" box, and 3 follow-up questions an interviewer would ask, with answers.

**Read first:** [myengineeringpath GenAI system design](https://myengineeringpath.dev/genai-engineer/system-design-interview/) ·
[DataTalks.Club LLM system design wiki](https://datatalks.club/wiki/llm-system-design-interview) ·
[Chip Huyen: GenAI platform](https://huyenchip.com/2024/07/25/genai-platform.html) ·
[Anthropic: Building effective agents](https://www.anthropic.com/research/building-effective-agents) ·
[Eugene Yan: Patterns for LLM systems](https://eugeneyan.com/writing/llm-patterns/) ·
[a16z: Emerging architectures for LLM applications](https://a16z.com/emerging-architectures-for-llm-applications/) ·
real-world case studies: [LLMs in production (curated company blogs)](https://github.com/primaprashant/llms-in-production), [650+ ML system design case studies](https://github.com/mallahyari/ml-practical-usecases) ·
company posts to locate and verify: Uber GenAI gateway / QueryGPT, Pinterest text-to-SQL (reported first-shot acceptance 20% → 40%+, verify), LinkedIn "Musings on building a generative AI product", DoorDash GenAI platform (InfoQ above).

**Done when:** a reader can run any of the six designs as a mock interview using only the page.

#### 2. Online evaluation, experiments and feedback loops
**File:** `08-AI/ai-engineering-architecture/12-online-evals-experiments-and-feedback-loops.md`

- [x] Offline vs online evaluation, and why offline scores do not predict production.
- [x] Product metrics vs model metrics: task success, deflection, acceptance/edit rate, time saved, CSAT; leading vs lagging indicators; guardrail metrics (cost, latency, safety).
- [x] **A/B testing LLM features**: unit of randomisation, power analysis with noisy outputs, novelty effects, interleaving, canary vs A/B. Worked sample-size example.
- [x] **Feedback capture**: explicit (thumbs, ratings) vs implicit (regenerate, copy, edit distance, abandonment, escalation); why explicit feedback is sparse and biased.
- [x] **The data flywheel**: production traces → sampled online scoring → failure clustering → new eval cases and fine-tuning data → release. Mermaid loop diagram.
- [x] Instrumentation from day 1: trace IDs, prompt/model versions, cohort, feedback events joined together.
- [x] Treat production labels as signals, not ground truth; LLM-as-judge to focus human review.

**Read first:** [Statsig: LLM optimisation through online experimentation](https://statsig.com/blog/llm-optimization-online-experimentation) ·
[Kinde: Online evals and A/B for AI features](https://kinde.com/learn/ai-for-software-engineering/ai-devops/online-evals-ab-for-ai-features-safely-ship-prompt-changes/) ·
[GitHub Blog: How to evaluate LLMs before production](https://blog.github.com/ai-and-ml/llms/how-to-evaluate-llms-before-production/) ·
[CharacterFlywheel (Meta et al., arXiv 2603.01973)](https://arxiv.org/abs/2603.01973) ·
[Hamel Husain: Your AI product needs evals](https://hamel.dev/blog/posts/evals/) ·
[Hamel Husain: Evals FAQ](https://hamel.dev/blog/posts/evals-faq/) ·
[applied-llms.org](https://applied-llms.org/) ·
[Anthropic: Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents).

**Done when:** the page answers "how do we know this feature helped the business, and how does production make it better?"

#### 3. Model customization: fine-tuning, distillation, synthetic data
**File:** `08-AI/ai-engineering-architecture/13-fine-tuning-distillation-and-synthetic-data.md`

- [x] Decision ladder: prompt → RAG → fine-tune → distill. Fine-tune for **behaviour, format, tone or cost**, not for missing facts. Rule-of-thumb data needs (hundreds to thousands of good examples); verify current guidance.
- [x] Methods in plain words: SFT (supervised fine-tuning), LoRA/QLoRA adapters, preference tuning (DPO, RLHF), what each needs and costs.
- [x] **Distillation**: train a small model on a large model's outputs for a narrow task; cost and latency maths; licence and terms-of-use checks for using a provider's outputs.
- [x] **Synthetic data**: seed → generate → filter → dedupe → human spot-check; risks (model collapse, leaking eval data, homogeneity); use it as augmentation.
- [x] **Embedding and reranker fine-tuning**: when domain vocabulary breaks retrieval; hard-negative mining; measuring recall@k before and after.
- [x] Data curation and labelling workflow: guidelines, inter-annotator agreement (link to Cohen's kappa in the evals page), versioned datasets.
- [x] Evaluating a fine-tuned model against the prompted baseline; regression on general ability.
- [x] Current provider fine-tuning options: verify at writing time (Anthropic, OpenAI, cloud platforms, open-weight).

**Read first:** [BigData Boutique: Fine-tuning LLMs when RAG isn't enough](https://bigdataboutique.com/blog/fine-tuning-llms-when-rag-isnt-enough) ·
[Little Giants: synthesizing embedding data at scale (arXiv 2410.18634)](https://arxiv.org/abs/2410.18634) ·
existing site page [Prompt vs RAG vs Fine-Tuning](../08-AI/ai-engineering-architecture/01-model-topology-and-inference-economics.md#prompt-vs-rag-vs-fine-tuning) ·
OpenAI fine-tuning and distillation docs, already linked in that page's further reading (re-verify URLs).

**Done when:** a reader can justify, scope and evaluate a fine-tuning or distillation project, or argue against one.

### Tier 2: expected at staff level, partly covered

#### 4. Staff-level AI leadership: strategy, platform, design docs, eval culture
**File:** `06-leadership/06-leading-ai-engineering-at-staff-level.md`, linked from `08-AI`

- [x] **AI design doc / RFC template** with a filled-in example: problem, success metrics, eval plan, data rights, cost model, risks, rollout, kill switch.
- [x] **AI platform strategy**: the paved road (shared gateway, eval harness, prompt registry, golden-path templates); adoption OKRs; build vs buy for each layer.
- [x] **Creating an eval culture across teams**: shared datasets, review rituals, "no launch without an eval".
- [x] **AI incident postmortems**: what is different (non-determinism, silent quality drift, model upgrades); a template.
- [x] Communicating model risk and uncertainty to executives; saying no to bad AI projects.
- [x] Interview talking points and STAR prompts specific to AI leadership.

**Read first:** [Will Larson: How should you adopt LLMs?](https://lethain.com/llm-adoption-strategy/) ·
[InfoQ: Platform engineering playbook for production LLMs](https://www.infoq.com/articles/platform-engineering-playbook-production-llms/) ·
[InfoQ: DoorDash GenAI platform](https://www.infoq.com/presentations/doordash-genai-platform-architecture/) ·
[Chip Huyen: GenAI platform](https://huyenchip.com/2024/07/25/genai-platform.html) ·
[Martin Fowler: Engineering practices for LLM application development](https://martinfowler.com/articles/engineering-practices-llm.html) ·
existing `06-leadership/04-strategy-to-technical-vision.md` and `05-leading-ai-augmented-development.md`.

#### 5. Real-time voice and multimodal systems
**File:** `08-AI/ai-engineering-architecture/14-voice-and-multimodal-systems.md`

- [x] Cascaded (speech-to-text → LLM → text-to-speech) vs speech-to-speech models; why cascaded stays the default when guardrails matter (a text checkpoint before speaking).
- [x] **Latency budget** ("mouth-to-ear" turn gap) per stage, with vendor benchmark targets labelled as directional; tool calls as the hidden latency killer.
- [x] Turn-taking: endpointing / end-of-turn detection, barge-in (interruptions), keeping interrupted partial replies in history, acknowledgements during slow reasoning.
- [x] Image, PDF and video pipelines: when to use vision vs OCR and parsing; cost of image tokens.
- [x] Eval for voice: word error rate, task success, latency percentiles.

**Read first:** [Twilio: Core latency in AI voice agents](https://www.twilio.com/en-us/blog/developers/best-practices/guide-core-latency-ai-voice-agents) ·
[Picovoice: Voice UX, latency, turn-taking and barge-in](https://picovoice.ai/guide/voice-agents/voice-ux-latency-turn-taking/) ·
[Deepgram: Voice agent architecture (STT, LLM, TTS pipeline)](https://deepgram.com/learn/voice-agent-architecture-stt-llm-tts-pipeline-design) ·
[AWS Builder Center: Five rules for a voice agent's latency budget](https://builder.aws.com/content/3JDEQi9AVukeX7JbxagjF0eROCf/five-rules-that-keep-a-voice-agent-inside-its-latency-budget).
Most numbers come from vendors; present them as directional.

#### 6. Self-hosting and inference capacity planning (deep dive)
**File:** extend `01-model-topology-and-inference-economics.md` or add `15-inference-capacity-planning.md`

- [x] Throughput vs latency vs batch size; why throughput plateaus (batch ~64–256 in one vLLM study); input/output length effects.
- [x] Capacity maths: users per GPU under a p95 latency SLO; why the practical ceiling is below raw GPU utilisation; non-linear scaling across GPU types.
- [x] Offline (batch) vs online (serving) benchmarks; how to run a load test.
- [x] Autoscaling on queue depth and KV-cache usage; multi-region failover; choosing an open-weight model; self-hosted $/1M tokens vs API.

**Read first:** [VMware: How many users can your LLM server really handle?](https://blogs.vmware.com/cloud-foundation/2026/04/30/how-many-users-can-your-llm-server-really-handle/) ·
[Impact of hyperparameters on LLM inference (vLLM vs HF, arXiv 2408.01050)](https://arxiv.org/abs/2408.01050) ·
vLLM docs (verify current URL).

#### 7. Responsible AI and red teaming in practice
**File:** extend `08-AI/cca-f-master-guide/13-security.md` or add `16-red-teaming-and-responsible-ai.md`

- [x] Red-teaming method: threat model → manual exploration → automated probes at scale → measure **attack success rate** per category → CI gate → regression suite.
- [x] Tools and what each is for: Promptfoo (config-driven, CI), garak (probe scanner), PyRIT (programmable multi-turn campaigns). Verify current features.
- [x] Bias and fairness testing on real outputs (counterfactual prompts, slice metrics); model and system cards; abuse monitoring.

**Read first:** [Promptfoo: How to red team LLM applications](https://promptfoo.dev/docs/guides/llm-redteaming) ·
[garak (NVIDIA)](https://github.com/NVIDIA/garak) · [PyRIT (Microsoft)](https://github.com/Azure/PyRIT) ·
[OWASP Top 10 for LLM applications](https://genai.owasp.org/llm-top-10/) ·
[NIST AI Risk Management Framework](https://www.nist.gov/itl/ai-risk-management-framework) ·
[Lilian Weng: Adversarial attacks on LLMs](https://lilianweng.github.io/posts/2023-10-25-adv-attack-llm/) ·
[Simon Willison: The lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/).

### Tier 3: rounding out

#### 8. Agent memory design
- [x] Write–manage–read loop; working memory (context) vs long-term stores (vector, structured, archive); consolidation (episodic → semantic) and forgetting; privacy and deletion; shared vs per-agent memory; recall vs tokens/latency trade-off. Link to the Claude memory tool and context engineering pages.
- **Read first:** [Memory for autonomous LLM agents (survey, arXiv 2603.07670)](https://arxiv.org/abs/2603.07670) · [Redis: Long-term memory architectures for AI agents](https://redis.io/blog/long-term-memory-architectures-ai-agents/) · [Lilian Weng: LLM-powered autonomous agents](https://lilianweng.github.io/posts/2023-06-23-agent/) · [Anthropic: Effective context engineering](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents).

#### 9. Classic ML basics for AI engineers
- [x] Precision/recall curves, ROC-AUC (receiver operating characteristic, area under the curve), calibration; training–serving skew; feature stores; when gradient-boosted trees beat an LLM. Extend the existing small-classifiers section rather than duplicating it.

#### 10. Portfolio projects and staying current
- [x] 2–3 project blueprints that show staff-level judgement: an eval harness with CI gates, a RAG system with an eval dashboard and feedback loop, an agent with guardrails and red-team suite. Expand the weekend project in `free-ai-courses.md`.
- [x] A "how to stay current" routine: provider changelogs, a short list of practitioner blogs (Eugene Yan, Hamel Husain, Chip Huyen, Simon Willison, Lilian Weng), conference talks (AI Engineer), papers.

---

## 5. Session log

| Date | Session | Done |
|---|---|---|
| 2026-12-19 | Gap analysis + research | Created this plan; no content pages yet |
| 2026-12-19 | Item 1 started | `11-ai-system-design-walkthroughs.md`: framework, back-of-envelope maths, staff vs senior table, Design 1 (support copilot) with all nine steps; glossary: Deflection rate. Next: Design 2 |
| 2026-12-19 | Item 1: Design 2 | Enterprise document Q&A: corpus and query maths (360M chunks, routed Haiku/Sonnet ≈ $141K/month), ingestion + query diagrams, ACL pre-filter, revocation path, tenancy, canary leak evals, 10× re-indexing. Next: Design 3 |
| 2026-12-19 | Item 1: Design 3 | Coding-agent platform: cost per task with growing context (≈ $0.70 cached vs $2.94 uncached on Sonnet), concurrency and rate limits, microVM sandbox, egress allowlist, budgets, verification and test-tampering checks, internal SWE-bench-style benchmark, 10× (capacity, warm pools, review limits). Next: Design 4 |
| 2026-12-19 | Item 1: Design 4 | Document-extraction pipeline: Batch API costs (Haiku→Sonnet cascade ≈ $3.2K/month for 2M docs) vs human review (≈ $60K/month) — review dominates; validation rules as escalation signal instead of confidence; review-screen design; audit sampling for silent errors; shadow rollout; 10× (review cost, ERP write limits). Glossary: STP. Next: Design 5 |
| 2026-12-19 | Item 1: Design 5 | Internal AI gateway: 60M requests/month, ~900 concurrent streams, ~$780K/month flowing through vs ~$10K gateway cost; native passthrough vs unified API, virtual keys, token/dollar quotas with priorities, versioned model aliases, same-model failover, data-class routing, per-app scan modes, metadata-vs-body logging, cost from usage fields incl. cache tokens, fail-open/closed per control, build vs buy; 10× (distributed quotas, regional gateways, self-hosting). Glossary: AI gateway, Showback/Chargeback. Next: Design 6 |
| 2026-12-19 | Item 1: Design 6 — item 1 done | Voice assistant (airline contact centre, 1M calls/month): voice-to-voice latency budget (~800–1,050 ms by stage), cost per call (≈ $0.12 with a small model; speech + telephony dominate), cascaded vs speech-to-speech, streaming overlap, endpointing, barge-in with history truncation, fillers + prefetch for tool latency, writing for the ear, confirm-before-change, no voice-only auth, ASR confidence; simulated-caller evals. Glossary: Barge-in, Containment rate, Endpointing, STT/ASR, TTS, VAD, WER. Next: item 2 |
| 2026-12-19 | Item 2 done | `12-online-evals-experiments-and-feedback-loops.md`: offline vs online, product/model/guardrail metrics, OEC, leading vs lagging, instrumentation schema with trace IDs, explicit vs implicit feedback, sampled online judging (code), A/B testing issues for LLM features, worked sample-size example with design effect (code), canary vs A/B vs interleaving vs bandits, data flywheel diagram (CharacterFlywheel example), signals vs ground truth. Glossary: A/B test, Data flywheel, Design effect/ICC, Interleaving, OEC, Statistical power. Next: item 3 |
| 2026-12-19 | Item 3 done | `13-fine-tuning-distillation-and-synthetic-data.md`: decision ladder (diagram), methods table (full FT, SFT, LoRA, QLoRA, DPO, RLHF, RL fine-tuning), LoRA parameter/memory maths + TRL code, distillation with Batch-API teacher labels (code) and terms/licence checks, worked distil-vs-Haiku cost comparison, synthetic-data pipeline (diagram) and risks, embedding fine-tuning with hard negatives (code), labelling workflow, evaluating vs prompted baseline, provider options Dec 2026 (no Claude self-serve FT; OpenAI self-serve FT shut down 15 Dec 2026; Bedrock Nova/Llama + Claude 3 Haiku; Gemini SFT/preference/RL). Glossary: Catastrophic forgetting, Distillation, Hard negatives, Synthetic data; Fine-tuning entry updated. Next: item 4 |
| 2026-12-19 | Item 4 done | `06-leadership/06-leading-ai-engineering-at-staff-level.md`: what changes with AI (table), AI design doc template + filled example, paved-road platform (diagram), build vs buy per layer, adoption OKRs, eval culture practices + maturity levels, AI incidents (differences, severities, postmortem template), communicating model risk to executives, saying no (warning signs + script), STAR prompts. Linked from 05-leading-ai-augmented-development and the walkthroughs page. Next: item 5 |
| 2026-12-19 | Item 5 done | `14-voice-and-multimodal-systems.md`: cascaded vs speech-to-speech vs hybrid (diagram), Twilio mouth-to-ear benchmarks (STT 350, TTFT 375, TTS 100 ms, ≈1.1 s total; directional) and levers ranked, endpointing approaches, barge-in state diagram + history truncation code, telephony/WebRTC/frameworks, vision vs OCR table, Claude image/PDF code, verified visual-token rule (⌈w/28⌉×⌈h/28⌉, standard-tier cap ≈1,560; PDF page = 1.5–3K text + ≤1,568 visual tokens), cost examples (10K PDF pages, 1 min video), voice/multimodal evals with WER code. Next: item 6 |
| 2026-12-19 | Item 6 done | `15-inference-capacity-planning.md`: prefill vs decode, chunked prefill, throughput–latency–batch trade-off (diagram), SLOs per product, worked users-per-server example (load-test table → Little's law → fleet size, code), why GPU utilization misleads (VMware study: ~37% SM active at ceiling, ~10% KV use, 4×H100 300 users vs 2×H200 85 = 3.5× non-linear), offline vs online benchmarks + `vllm bench serve`, autoscaling signals, cold starts, failover, open-weight model checklist, self-hosted $/request vs hosted small model at utilization levels. Glossary: ITL, Little's law, MoE, Prefill/Decode, Tensor parallelism. Note: the '64–256 batch plateau' claim was not verified, so the page cites the irregular-peaks finding instead. Next: item 7 |
| 2026-12-19 | Item 7 done | `16-red-teaming-and-responsible-ai.md`: what red teaming is/isn't, method loop (diagram), OWASP LLM Top 10 (2025, verified) mapped to attacks and controls, tools (Promptfoo plugins/strategies + config, garak, PyRIT, safety classifiers), ASR with Wilson intervals (code) and severity gates, counterfactual bias testing (code) and slice metrics, model/system cards, abuse monitoring, NIST AI RMF / OWASP / MITRE ATLAS / EU AI Act. Glossary: ASR (attack success rate), Jailbreak, Model card/System card, Red teaming. Linked from CCA-F security. Next: item 8 |
| 2026-12-19 | Item 8 done | `17-agent-memory-design.md`: why/when memory, four memory types and stores, write–manage–read loop (diagram), what/when to write + extraction code with structured output, consolidation/dedup/conflicts/forgetting, recall ranking (relevance + recency + importance), worked cost example (400K-token history ≈ $0.80/turn vs ≈ $0.004 with profile + top-5), shared vs per-agent memory, privacy/deletion, memory poisoning, tested Claude memory-tool handler with path-traversal protection, memory evals (LoCoMo, LongMemEval). Glossary: Agent memory, Memory poisoning. Linked from CCA-F context engineering. Next: item 9 |
| 2026-12-19 | Item 9 done | `18-classic-ml-basics-for-ai-engineers.md` (linked from the small-classifiers section): confusion matrix and metrics, 99%-accuracy worked example, thresholds with PR vs ROC (diagram), calibration (reliability diagram, Brier, Platt/isotonic; LLM self-confidence caveat), runnable scikit-learn 1.10 example (ROC-AUC 0.89 vs PR-AUC 0.61, precision 0.20 at 80% recall; calibration no gain), splits and leakage, training–serving skew table, drift and feature stores, when boosted trees beat an LLM. Glossary: Feature store, Gradient-boosted trees, Precision, ROC-AUC, Training–serving skew. Next: item 10 |
| 2026-12-19 | Item 10 done — plan complete | `19-portfolio-projects-and-staying-current.md` (linked from the weekend project in `free-ai-courses.md`): staff-level signals, three project blueprints (eval harness + CI gate with tested runner code and GitHub Actions workflow; RAG + dashboard + feedback loop with experiment table; agent + guardrails + red-team suite), README structure, weekly/monthly/quarterly staying-current routine with verified changelog and practitioner links, checklist for judging new releases. All 10 items done. |
| 2026-12-20 | Follow-up 1: split walkthroughs | `11-ai-system-design-walkthroughs.md` became the folder `11-ai-system-design-walkthroughs/`: `index.md` (framework, maths, staff answer, one card per design keeping the old `#design-N-…` anchors, shared further reading; same URL as before) plus `01-…`–`06-…` one page per design. 24 inbound links rewritten. Next: enrich each design page (own further reading, tested code, interviewer variants, common mistakes, self-check). |
| 2026-12-20 | Enrich Design 1 | `01-customer-support-copilot.md`: tested cost/value calculator (break-even 1% true resolution), show-or-hand-off check (code + Mermaid), 5-row starter golden set, 3 interviewer variants, common mistakes, self-check, own further reading (LinkedIn, DoorDash via ZenML summary, Klarna launch + 2025 reversal, Claude support guide, citations, cookbook). Next: Design 2. |
| 2026-12-20 | Enrich Design 2 | `02-enterprise-document-qa.md`: tested permission-aware hybrid retrieval (pre-filter vs post-filter, deny by default, RRF, canary leak test, ACL-keyed cache), alternatives table, 3 variants (Slack/email, live CRM, ethical wall), common mistakes, self-check, own further reading (Dropbox Dash + InfoQ context engine, Contextual Retrieval, Azure security trimming, Pinecone multitenancy, Ragas, cookbook). Next: Design 3. |
| 2026-12-20 | Enrich Design 3 | `03-coding-agent-platform.md`: tested agent loop (turn/token/time budgets, command allow-list, path check, read-only tests, harness-verified done) with a fake-client test harness and Mermaid diagram; found and fixed a stale-.pyc bug while testing; 3 variants (flaky tests, 500-repo migration, no code leaves network), common mistakes, self-check, own further reading (Stripe Minions, Spotify Honk, SWE-bench post, Claude Code sandboxing, Agent SDK, Firecracker, mini-SWE-agent). Next: Design 4. |
| 2026-12-20 | Enrich Design 4 | `04-document-extraction-pipeline.md`: tested extract → validate → cascade code (JSON schema via output_config, Decimal arithmetic, IBAN mod-97, extraction vs business errors), fake-client test, Batch API sketch, Mermaid diagram, 3 variants (handwritten photos, 0.1% error target with Wilson bounds, new vendor format), common mistakes, self-check, own further reading (Uber via InfoQ/ZenML, Claude PDF/structured outputs/batch docs, cookbook). Next: Design 5. |
| 2026-12-20 | Enrich Design 5 | `05-internal-ai-gateway.md`: tested gateway policy core (virtual keys, versioned aliases, equivalent-only failover, data-class routing beats availability, dollar budgets with critical priority, cost from usage + versioned price table, metadata log), Mermaid diagram, 3 variants (self-hosted models, prompt scanning, SPOF), common mistakes, self-check (incl. Uber's unified API vs native pass-through), own further reading (Uber GenAI Gateway, Chip Huyen, LiteLLM, Envoy AI Gateway, Claude rate limits/caching, Bedrock cross-region). Also added the original Uber invoice post to Design 4. Next: Design 6. |
| 2026-12-20 | Enrich Design 6 — enrichment complete | `06-voice-assistant-contact-centre.md`: Monte Carlo latency-budget simulation (5 designs; sum of stage p95s 1,530 ms vs simulated p95 1,247 ms; faster endpointing as the first lever; filler-then-tool), 3 variants (spelled codes, storm surge, speech-to-speech), common mistakes, self-check, own further reading (Cisco Webex, Cresta, AAIF, Twilio, LiveKit, Pipecat). All six design pages now have worked code, variants, mistakes, self-check and further reading. |
| 2026-12-20 | Evals page redesign | Split `09-evals-deep-dive-tools-and-levers.md` into a step-by-step loop page (running ShopCo triage example; Steps 1–7 + agents; each section opens with *In this section*; 5 runnable scripts with real output; label mappings; self-check and interview answers; grouped further reading) and a new `09-evals-tools-landscape.md` reference page. Added 9 glossary terms (kappa, McNemar, pass@k/pass^k, confidence interval, leakage, error analysis, rubric, stratified reporting, trajectory); remapped inbound anchors; cross-links from page 06 and CCA-F ch. 11. PR #44. |

---

## 6. Notes for the next session

- **All 10 items are done** (pages `11`–`19` in `08-AI/ai-engineering-architecture/`, plus `06-leadership/06-leading-ai-engineering-at-staff-level.md`). Suggested next work: (1) ~~split the walkthroughs page and enrich each design page~~ done 2026-12-20 (PRs #37–#43); (2) quarterly refresh of volatile facts (prices, model parameters, fine-tuning availability, OWASP list); (3) re-run the job-posting research to see whether new skills have appeared.
- Many sources above are vendor blogs or prep sites. Prefer company engineering blogs and primary docs where you can find them, and mark vendor numbers as directional.
- Re-run the job-posting search when starting a new tier; postings close quickly (the ID.me one already has).
- Search terms that worked: `"Staff AI Engineer" job description LLM evaluation RAG agents`, `GenAI system design interview staff`, `online evaluation A/B testing LLM implicit feedback flywheel`, `voice agent latency budget turn-taking`, `LLM red teaming promptfoo garak PyRIT`, `vLLM capacity planning batch size throughput`.
