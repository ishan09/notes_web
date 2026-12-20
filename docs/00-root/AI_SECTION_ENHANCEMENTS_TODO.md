# AI Section Enhancements TODO

**Purpose.** This is a working plan for making every page in the AI section (`docs/08-AI`) as easy to follow as the redesigned [evals deep dive](../08-AI/ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) (PR #44). It is about **readability and structure**, not new topics; new topics are tracked in [`AI_STAFF_ENGINEER_TODO.md`](./AI_STAFF_ENGINEER_TODO.md).

Each item lists the pages it covers, what to change, and what "done" means. Future sessions should pick the next unchecked item, do it as one PR per page or small page group, tick it here and add a row to the session log.

Audit done 2026-12-20 on 66 pages (≈ 37,000 lines).

---

## 1. The page standard (definition of done)

Every teaching page in `08-AI` should meet this checklist. It comes from the evals redesign and the user's standing preferences.

| # | Standard | Why | Example to copy |
|---|---|---|---|
| S1 | **Page opener**: a "Before You Start" box, then **"What you will be able to do after this page"** (3–5 bullets), then **"How to read this page"** | The reader knows the goal and the prerequisites before the details | [Evals deep dive](../08-AI/ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) |
| S2 | **Every H2 opens with an *In this section* note** (1–2 sentences: what it covers, when you need it) before any table, list, code or diagram | Reads like a book; the reader can skip sections safely | Same page |
| S3 | **One running example** carried through the page where the topic allows it | No context switching between unrelated examples | ShopCo triage bot on the evals page |
| S4 | **Every Mermaid diagram is followed by a "Diagram label mapping" table** | Diagram words often differ from heading words | Walkthrough design pages |
| S5 | **Every abbreviation is spelled out on first use** and linked to the [glossary](../08-AI/ai-glossary.md); missing terms are added to the glossary | The reader is new to AI | Glossary entries for kappa, McNemar (PR #44) |
| S6 | **Worked example with real numbers and runnable code**, with the printed output shown in a `text` block | Proves the claim; the reader can re-run it | Evals Steps 1, 3, 5, 7 |
| S7 | Explanations cover **what / why / how / when / when not / alternatives** | User's standing preference | Small-classifier card on page 01 |
| S8 | A **"Quick lookup: symptom → section"** table on long reference pages | Lets readers jump in with a problem | Evals page |
| S9 | **Common mistakes table**, a **self-check** and **interview questions with model answers** in `<details>` | Active recall; answers stop readers guessing | Evals page |
| S10 | **Further reading grouped** into Real-world write-ups / How-to guides / Practice; Claude links use `platform.claude.com` or `code.claude.com` | Readers know why to open each link | Design pages 1–6 |

---

## 2. Audit findings

These counts come from a script over every page, followed by spot reads. The abbreviation count is a heuristic (it flags capitalised words like `MUST`), so treat it as a pointer, not a score.

| Area | Pages | What is good | Main gaps |
|---|---|---|---|
| **AI Engineering & Architecture, older pages** (00–08, 10) | 10 | Solid content, a "Before You Start" box on each page, 1–5 diagrams per page, interview questions | **No diagram label mappings** (≈ 34 diagrams); **no section intros**; interview questions **have no answers**; few runnable examples with output (0–5 per page); flat further reading; 4 old `docs.anthropic.com` links |
| **AI Engineering & Architecture, newer pages** (12–19) | 8 | Label mappings, worked examples, one `<details>` block each | No section intros or "What you will be able to do" box; 5–9 H2s per page open straight into a table or list; further reading not grouped; interview answers missing on most pages |
| **System design walkthroughs** (11) | 7 | The most complete pages: worked code, variants, mistakes, self-check, grouped reading | No section intros; the landing page (`index.md`) has 3 H2s that open with a table or list |
| **CCA-F Full Study Guide** | 27 | Deep content, scenario questions with answers, "Reading this diagram" mappings on most diagrams | **Very long chapters** (01: 1,218 lines; 10: 1,121; 07: 1,035); **8–12 of ~12 H2s per chapter open with no lead-in**; **12 chapters have no diagram at all** (04, 05, 08, 11, 13, 14, 15, 17–20); `claude-haiku-4-5` still in code (01:672, 14:30) |
| **CCA-F Quick Revision Notes** | 10 | Condensed, exam-focused | By design little explanation; 5–12 H2s per page with no lead-in; no diagram mappings; abbreviations such as `DAIR` and `ACME` not spelled out |
| **Section landing** (`08-AI/_category_.json`) | 1 | — | The landing page says only "Notes on AI & Claude.": no start-here guide, no reading order, no explanation of the three sub-sections |
| **Glossary** | 1 | 200+ entries in a consistent format | Terms flagged as missing below |

**Terms used without expansion or a glossary entry** (from the scan; check each before adding):

| Page | Terms to expand or add to the glossary |
|---|---|
| 01 Model topology | TTFT, FP16, BF16, KV (link to the existing KV cache entry) |
| 03 Platforms | TCO, SSO, ISO |
| 04 Governance | NIST, OWASP, ISO |
| 07 Data rights | ZDR, DPDP, DPIA (entries exist; link on first use), GDPR |
| 10 Caching | TTL, TTFT, KV |
| 13 Fine-tuning | SFT, DPO, RL, TRL |
| 14 Voice | STT, ASR, TTS, VAD, SIP |
| 15 Capacity | ITL, H100/H200 (explain as GPU models) |
| 16 Red teaming | OWASP, LLM01–LLM10 (explain the OWASP list numbering) |
| 18 Classic ML | TP, FP, FN, ROC, F1 |
| CCA-F 10 RAG | ANN, HNSW, IVF, MRR, RRF |
| CCA-F 13 Security | IDOR, ZDR |
| Quick notes 03 | DAIR |

---

## 3. Work items

Ordered by value to the reader. Each item is one PR per page group unless noted.

### Priority 1: make every page easy to follow

- [x] **1. Section intros and page openers (S1, S2)** on all AI Engineering & Architecture pages (00–08, 10, 12–19) and the walkthrough landing page.
  *Done when*: every H2 has an *In this section* note and every page has a "What you will be able to do" box. Suggested batches: 00–04, 05–08 and 10, 12–15, 16–19.
  *Progress*: all batches done (00–04, 05–08 and 10, 12–19, walkthrough landing); about 190 notes in total.
- [x] **2. Diagram label mappings (S4)** for every diagram on pages 00–08 and 10 (≈ 34 diagrams), plus CCA-F 16, quick notes 04 and 09, and `free-ai-courses.md`.
  *Done when*: every diagram on those pages is followed by a mapping table and the Mermaid render check shows 0 bad diagrams.
  *Progress*: done; 35 mapping tables added (the CCA-F 10, CCA-F 12 and walkthrough 02 diagrams already had mappings or a bullet explanation). Render check: 14 pages, 37 diagrams, 0 bad.
- [x] **3. Model answers for interview questions (S9)** on pages 00–08, 10 and 12–19, each answer in `<details>`.
  *Done when*: every question has a 3–6 line answer that links to the section explaining it. Add a 3–5 question self-check where a page has none.
  *Progress*: done. Pages 01–04, 06, 07 and 10 now have one `<details>` answer per question with a link to the section (46 questions; 06, 07 and 10 had no answers before). Pages 12–18 already had a "Short answers" block. Pages 00, 05, 08 and 19 are interview-prep pages without a question section.
- [x] **4. Abbreviation sweep (S5)** using the table in section 2; add missing glossary entries.
  *Done when*: re-running the scan shows no unexplained real abbreviations on those pages, and the build has no broken anchors.
  *Progress*: done. Most terms in the table had already been expanded by item 1. Added glossary entries: Confusion matrix (TP, FP, FN, TN), FP16 / BF16 / FP8 / INT4, H100 / H200, SIP, WebRTC, ZDR (new W and Z sections). Expanded or linked first uses on pages 00, 01, 03, 04, 07, 08, 12–16, 18–20, CCA-F 13, and "DAIR.AI" on four pages. Re-scan of pages 00–20: remaining hits are labels (PASS/FAIL, D1–D6), plurals of known terms, or already explained in the same sentence.

### Priority 2: worked examples and navigation

- [x] **5. Runnable worked examples with output (S3, S6)** for the older pages:
  - **01 Model topology**: a cost and latency calculator for routing and cascades (input mix → cost per 1,000 requests, p95), reusing the small-classifier example.
  - **02 Document parsing**: a chunker comparison script (fixed-size vs structure-aware) on a sample document, printing chunk boundaries.
  - **03 Build vs buy**: a 3-year TCO (Total Cost of Ownership) calculator, build vs SaaS, with a break-even month.
  - **04 Governance**: a policy-check function for a model-gateway request (allowed model, data class, region), with test cases.
  - **06 LLMOps**: a release-manifest diff plus a canary decision rule, with output.
  - **07 Data rights**: a data-classification router (PII → region-locked model, public → any).
  - **10 Caching**: a break-even calculator for prompt caching (hit rate × reuse count → savings), and a semantic-cache false-hit demo.
  *Done when*: each page has at least one script whose printed output appears on the page.
  *Progress*: done. Scripts with real output: `routing_cost.py` (01), `chunkers.py` (02), `tco.py` (03), `policy_check.py` (04), `release_gate.py` (06), `data_router.py` (07), `cache_maths.py` (10).
- [x] **6. A "Start here" landing page for AI & Claude**: replace the generated index with an `index.md` that explains the three sub-sections (Full Study Guide, Quick Revision Notes, AI Engineering & Architecture) and gives three reading tracks:
  - **Learn Claude**: CCA-F Full Study Guide in order.
  - **Become a production AI engineer**: AI Engineering & Architecture pages 01, 02, 06, 09, 09-tools, 12, 13, 10, 15, 17, 16, 04, 07, 03.
  - **Prepare for interviews**: assessment playbook 00, the walkthroughs, timed drills 05, question bank 08, portfolio 19.
  *Done when*: the landing URL `/docs/AI` still works and every track links resolve.
  *Progress*: done. `docs/08-AI/index.md` (slug `/AI`) is the category page, with the three sub-sections and three tracks.
- [x] **7. Reading order on the AI Engineering & Architecture landing**: the sidebar mixes interview-prep pages (00, 05, 08) with topic pages, and the evals track jumps (09 → 12 → 13). Add a "Suggested order" table to the category description or to a new `index.md`. Moving files into subfolders would change URLs, so only do that if the user asks.
  *Progress*: done. `ai-engineering-architecture/index.md` (slug `/AI/ai-engineering`, same URL as before) has a four-stage reading order, the interview-prep order and a quick-lookup table. Files were not moved; sidebar order is unchanged.
- [x] **8. Grouped further reading (S10)** on pages 00–08, 10 and 12–19 and the CCA-F chapters. Replace the 4 `docs.anthropic.com` links (01:484, 06:538, 06:539, 10:385) with `platform.claude.com` URLs, checking each one.
  *Progress*: done. Pages 00–10 and the CCA-F chapters were already grouped. Pages 15 and 18 regrouped (write-ups / how-to / official docs / papers / practice); pages 12, 13, 14, 16 and 17 got a group label and a Practice group. The 4 old links now point to `platform.claude.com` (both URLs return 200).

### Priority 3: depth, length and freshness

- [x] **9. Section intros for the CCA-F Full Study Guide** (27 chapters; S2 only, keeping the existing tags and scenario questions). Batch 5–6 chapters per PR.
  *Progress*: done. 335 *In this section* notes across chapters 00–26 and the README, each written from the section's own sub-headings and first paragraph; tags and scenario questions unchanged.
- [x] **10. One diagram for each CCA-F chapter that has none** (04, 05, 08, 11, 13, 14, 15, 17, 18, 19, 20), each with a "Reading this diagram" mapping. Candidates:
  - 05: the tool-use loop.
  - 11: the eval ladder.
  - 13: a threat model with trust boundaries.
  - 14: where tokens and latency go in one request.
  - 17: the test pyramid for LLM apps.
  - 18: the deploy and rollback flow.
  *Progress*: done. Re-check showed chapters 05, 08, 13, 14, 15, 17, 18 and 19 already had text diagrams (tool loop, context layers, trust boundaries, scalable shape, pattern architectures, test pyramid, CI/CD pipeline, case-study architectures), each with a "Reading this diagram" table. Added Mermaid diagrams with mappings where none existed: 04 (validation retry loop), 11 (eval ladder, replacing a text list) and 20 (business-to-architecture translation chain). Render check: 3 diagrams, 0 bad.
- [x] **11. Split or map the longest CCA-F chapters** (01, 07, 10, 25). Option A: split into sub-pages like the walkthroughs (changes URLs; remap anchors). Option B: add a "chapter map" box and a symptom → section lookup at the top. **Ask the user before choosing A.**
  *Progress*: done with option B (no URL changes). Chapters 01, 07 and 10 have a "Chapter map" table (each section with its *In this section* note) and a 6-row "Quick lookup: I need to…" table linking to sub-sections. Chapter 25 (practice exam) already had section links; added jump links to each domain's questions and explanations. Option A (splitting into sub-pages) remains available if wanted.
- [x] **12. De-duplicate overlapping explanations**: golden sets and judges (06 vs 09 vs CCA-F 11), caching (10 vs CCA-F 08 and 14), RAG retrieval (02 vs CCA-F 10). Keep one canonical explanation and link to it from the others with a one-line "Deeper:" pointer (as done for 06 in PR #44).
  *Progress*: done with pointers, no content deleted. Canonical homes: evals → Evals deep dive (CCA-F 11.2.2 and 11.6 now point there); caching → Caching page for levels and providers, CCA-F 8.3.1 for Claude mechanics (pointers both ways); RAG → CCA-F 10 for retrieval, page 02 for ingestion operations (pointers both ways from 10.2, 10.3 and the 02 chunking section).
- [x] **13. Section intros for the Quick Revision Notes** (10 pages): one line per H2 only, to keep them short. Spell out `DAIR`, `ACME` and the other flagged terms.
  *Progress*: done. One-line *In this section* notes on all 155 H2s across the 10 pages (shared notes for the repeated Decision framework / Failure modes / Trade-offs / Cheat sheet sections). DAIR.AI explained (item 4); ACME and 10-Q explained in quick notes 05.
- [x] **14. Freshness pass on Claude facts**: model IDs in CCA-F 01 (lineup table and code at 01:672) and CCA-F 14:30; prices; feature names. Check against `platform.claude.com/docs/en/about-claude/models/overview`. Repeat quarterly; this merges with item (2) in the Staff AI Engineer TODO notes.
  *Progress*: pass done 2026-12-20 against the live models overview and pricing pages. Lineup and price tables in CCA-F 01 and 14 were already correct (Haiku 5.5 is $0.10 / $0.50 only up to 100K-token prompts). Updated: example model IDs (CCA-F 01, 02), the CCA-F 08 long-context cost row and the CCA-F 14 worked example to Opus 5.5 / Sonnet 5.5 prices, Sonnet 5 → 5.5 in the CCA-F 19 case studies, a freshness note on the docs' "start with Opus 5.5" advice, and MCP "HTTP+SSE" → Streamable HTTP in quick notes 04. Left on purpose: `claude-haiku-4-5` in the code showing the older `budget_tokens` syntax, and `claude-opus-5` in the refusal-fallback and task-budget beta examples (the docs do not list which models those betas support). Next pass due March 2027.

---

## 4. How to verify each PR

1. `npm run build` prints `[SUCCESS]` (broken links and anchors are set to `throw`).
2. The Mermaid render check over the changed pages shows 0 bad diagrams.
3. Every code block marked as run was actually run; paste the real output.
4. Inbound anchors: `grep -rn "<page>.md#" docs` before renaming any heading, and remap the links found.
5. Spot-check the live page after deploy.

---

## 5. Session log

| Date | Item | Notes |
|---|---|---|
| 2026-12-20 | Audit | Scripted audit of 66 pages plus spot reads; this TODO written. The evals page redesign (PR #44) is the reference implementation of the page standard. |
| 2026-12-20 | Item 1, batch 00–04 | Page openers ("What you will be able to do", "How to read this page") and an *In this section* note under every H2 on pages 00–04 (54 notes). |
| 2026-12-20 | Item 1, batch 05–08 and 10 | Openers and *In this section* notes on pages 05, 06, 07, 08 and 10 (58 notes). Pages 05 and 08 keep their existing "How to use" note instead of a new "How to read". |
| 2026-12-20 | Item 1, batch 12–19 and walkthrough landing | Openers and *In this section* notes on pages 12–19 and `11-ai-system-design-walkthroughs/index.md` (97 notes). Item 1 complete. Each note was checked against its section's content before commit. |
| 2026-12-20 | Page 15 expansion (user request) | Added "Server limits vs AI backend limits", "GPU memory sizing", "Hosted API capacity", "Claude vs OpenAI rate limits compared" and "Choosing how to buy capacity" to the inference capacity planning page, with three run scripts and 4 glossary entries. Limits taken from platform.claude.com and developers.openai.com on 2026-12-20. |
| 2026-12-20 | New page 20 (user request) | Prompting techniques catalogue: 17 technique cards in five families with what / why / how / when / when not / alternatives, a symptom → technique table, cost table, "old tricks" table (prefill, budget_tokens), 4 run scripts, self-check and interview answers; 9 glossary entries. |
| 2026-12-20 | Page 20: in-context learning (user request) | Section on what ICL is and three explanations (Stanford AI Lab Bayesian view, Min et al. demonstrations, induction heads / gradient descent), toy Bayesian script, glossary entry ICL. |
| 2026-12-20 | Page 20: defensive prompt engineering (user request) | Sections "Defensive prompt engineering" (three attack types, six risks with real incidents mapped to existing pages, ranked defences with Mermaid, proprietary prompts and reverse prompt engineering, `prompt_defence.py` CI checks) and "Prompt catalog", from *AI Engineering* ch 5; 4 new glossary entries (Canary token, Prompt catalog, Prompt extraction, Training-data extraction). |
| 2026-12-20 | Items 2 and 3 | 35 diagram label mappings (pages 00–08, 10, CCA-F 16, quick notes 04 and 09, free AI courses); 46 interview answers in `<details>` with section links on pages 01–04, 06, 07, 10. |
| 2026-12-20 | Item 4 | Abbreviation sweep: 7 glossary entries, ~25 first-use expansions or links. |
| 2026-12-20 | Item 5 | Seven runnable worked examples with output on pages 01, 02, 03, 04, 06, 07 and 10. |
| 2026-12-20 | Items 6 and 7 | "Start here" landing for AI & Claude with three tracks; AI Engineering & Architecture landing with reading order and quick lookup. URLs unchanged. |
| 2026-12-20 | Item 8 | Further reading grouped on 12–18 with Practice items; 4 docs.anthropic.com links replaced. |
| 2026-12-20 | Item 9 | 335 section intros on all 27 CCA-F chapters and the guide README. |
| 2026-12-20 | Item 10 | Mermaid diagrams with "Reading this diagram" tables on CCA-F 04, 11 and 20; the other listed chapters already had diagrams. |
| 2026-12-20 | Item 11 | Option B: chapter maps and quick lookups on CCA-F 01, 07, 10; domain jump links on 25. |
| 2026-12-20 | Item 12 | Deeper / Basics pointers between overlapping evals, caching and RAG sections. |
| 2026-12-20 | Item 13 | Section intros on all Quick Revision Notes pages; ACME and 10-Q explained. |
| 2026-12-20 | Item 14 | Freshness pass on model IDs, prices and MCP transport names; all 14 items in this file are now done. |
