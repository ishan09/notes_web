# Assessment Scenario Bank — 26 Longer Cases for Engineers and Architects

> **Before You Start**: do the [timed scenario drills](./05-timed-scenario-drills.md) first for speed. These cases are longer: each has competing pressures, real numbers and options that all sound reasonable. They cover the six domains in the [assessment playbook](./00-assessment-playbook.md) and are vendor-neutral. For Claude-specific scenarios, use the [CCA-F scenario bank](../cca-f-master-guide/21-scenario-bank.md).

**What you will be able to do after this page**

- Find the one constraint that decides a messy, realistic case.
- Reject options that would be right in a slightly different situation, and say why.
- Write an answer that scores at level 4: a decision, a reason, named controls and a way to verify.

**How to use this page**: read the case, answer in writing within the time shown, then open the model answer. Score yourself with the [0–4 rubric](./08-assessment-question-bank.md#question-formats-and-how-they-are-scored). Finish with the *Follow-up twist*: it changes one fact, which shows whether you understood the reason or only the answer.

- **[MCQ](../ai-glossary.md#mcq-multiple-choice-question)** (Multiple-Choice Question): pick one option and write one line on why. About 90 seconds.
- **[SJR](../ai-glossary.md#sjr-situational-judgement-response)** (Situational Judgement Response): write 2–3 sentences with a decision and a reason. About 150 seconds.
- The times match the real formats. The cases are longer than exam questions, so allow double on your first attempt.

All companies, prices and measurements are invented for practice.

---

## Scenario index

*In this section*: every case by domain, role and answer format, so you can practise your weakest area first.

| # | Scenario | Domain | Role | Format |
|---|---|---|---|---|
| 1 | [The forecast that was right for one turn](#1-the-forecast-that-was-right-for-one-turn) | D1 Gen AI Foundations | Engineer | MCQ |
| 2 | [The GPUs that would sleep all month](#2-the-gpus-that-would-sleep-all-month) | D1 Gen AI Foundations | Architect | MCQ |
| 3 | [The prompt nobody dares to edit](#3-the-prompt-nobody-dares-to-edit) | D2 Prompt Fluency | Engineer | MCQ |
| 4 | [The guardrail that only speaks English](#4-the-guardrail-that-only-speaks-english) | D2 Prompt Fluency | Architect | SJR |
| 5 | [Three handbooks, three answers](#5-three-handbooks-three-answers) | D3 Data Tooling and Automation | Engineer | MCQ |
| 6 | [The total that changed every time](#6-the-total-that-changed-every-time) | D3 Data Tooling and Automation | Engineer | MCQ |
| 7 | [The backfill that stopped the news](#7-the-backfill-that-stopped-the-news) | D3 Data Tooling and Automation | Architect | SJR |
| 8 | [Removed at nine, still reading at four](#8-removed-at-nine-still-reading-at-four) | D3 Data Tooling and Automation | Architect | MCQ |
| 9 | [The question that needs two lookups](#9-the-question-that-needs-two-lookups) | D4 Modern AI Patterns | Engineer | MCQ |
| 10 | [The judge that passes almost everything](#10-the-judge-that-passes-almost-everything) | D4 Modern AI Patterns | Engineer | MCQ |
| 11 | [Forty suppliers in forty-five minutes](#11-forty-suppliers-in-forty-five-minutes) | D4 Modern AI Patterns | Architect | MCQ |
| 12 | [Paid twice](#12-paid-twice) | D4 Modern AI Patterns | Architect | SJR |
| 13 | [The assistant that never says "I don't know"](#13-the-assistant-that-never-says-i-dont-know) | D4 Modern AI Patterns | Engineer | SJR |
| 14 | [The vendor that does 80% of it](#14-the-vendor-that-does-80-of-it) | D5 AI Platform and Low-Code | Architect | MCQ |
| 15 | [Three weeks to make the prototype real](#15-three-weeks-to-make-the-prototype-real) | D5 AI Platform and Low-Code | Engineer | SJR |
| 16 | [The 91% that hides a problem](#16-the-91-that-hides-a-problem) | D6 Risk and Governance | Architect | MCQ |
| 17 | [The leak that never touched the model](#17-the-leak-that-never-touched-the-model) | D6 Risk and Governance | Engineer | MCQ |
| 18 | [Harmful answers, live, at 16:10](#18-harmful-answers-live-at-1610) | D6 Risk and Governance | Architect | SJR |
| 19 | [The alert that stayed quiet](#19-the-alert-that-stayed-quiet) | D5 AI Platform and Low-Code | Engineer | MCQ |
| 20 | [The outage that spread](#20-the-outage-that-spread) | D5 AI Platform and Low-Code | Engineer | MCQ |
| 21 | [The restore that brought people back](#21-the-restore-that-brought-people-back) | D6 Risk and Governance | Architect | SJR |
| 22 | [Three hundred pages, one database](#22-three-hundred-pages-one-database) | D3 Data Tooling and Automation | Architect | MCQ |
| 23 | [The restart that always works](#23-the-restart-that-always-works) | D4 Modern AI Patterns | Engineer | MCQ |
| 24 | [The tool that scored 90%](#24-the-tool-that-scored-90) | D6 Risk and Governance | Architect | MCQ |
| 25 | [The fallback with no room](#25-the-fallback-with-no-room) | D1 Gen AI Foundations | Architect | MCQ |
| 26 | [Where the hour goes](#26-where-the-hour-goes) | D5 AI Platform and Low-Code | Architect | SJR |

---

## D1 — Gen AI Foundations

*In this section*: two scenarios on the economics of tokens and hosting: why a careful cost forecast can still be wrong, and how traffic shape decides between a hosted and a self-hosted model.

### 1. The forecast that was right for one turn

**[Eng · D1 · MCQ · ~90 s]**

**Situation.** You launched a booking assistant on a mid-size hosted model. Before launch you measured one call (1,600 input tokens, of which 1,500 are the system prompt, and 200 output tokens), multiplied it by 8 turns and 200,000 conversations a month, and forecast $4,160. The first invoice is $7,880. Traffic, turns per conversation and the price per token all match the forecast. Two weeks before launch, someone changed the prompt to ask for "detailed, friendly answers", and replies now average 350 tokens. Finance wants a fix this sprint, and product does not want answers to get worse.

**Constraints.** Budget of $5,000 a month. Task completion must not fall. Later turns sometimes refer to dates or names from earlier turns.

**Your task.** What do you do first?

- A. Break tokens down by turn, then cap the history sent and the reply length, and check task completion
- B. Move the assistant to a small model, then compare its answers with the current ones on a sample
- C. Shorten the 1,500-token system prompt, because it is sent again on every turn of every conversation
- D. Limit each conversation to four turns, then hand over to a web form with the details filled in

<details><summary>Model answer</summary>

**Best: A.**

**Binding constraint.** The forecast treated every turn as a first turn. In most chat designs the whole history is sent again each time, so input grows with every turn, and longer replies are paid for twice: once as output, then again as history.

The numbers, at illustrative prices of $1 per million input tokens and $5 per million output tokens:

| Per conversation (8 turns) | Forecast | Actual | After the fix |
|---|---|---|---|
| Input: 8 × 1,600 fixed | 12,800 | 12,800 | 12,800 |
| Input: history sent again | 0 | 28 × 450 = 12,600 | 13 × 300 = 3,900 |
| Output | 8 × 200 = 1,600 | 8 × 350 = 2,800 | 8 × 200 = 1,600 |
| Cost | $0.0208 | $0.0394 | $0.0247 |
| **Cost × 200,000 conversations** | **$4,160** | **$7,880** | **$4,940** |

(28 is 0+1+2+…+7, the number of earlier exchanges sent again over 8 turns. The fix keeps only the last two exchanges, which gives 0+1+2+2+2+2+2+2 = 13, and returns replies to about 200 tokens. Budget a little more if you add a running summary.)

**Why the others lose.**
- **B** may be a good second step, but it changes quality before you have explained the bill, and history would still grow on the cheaper model.
- **C** targets the part that was forecast correctly. The system prompt is large, but it is not why the bill is $3,720 over.
- **D** does cut cost, by cutting the product. Customers who need a fifth turn are the ones with harder bookings.

**Level 4 answer.** I would cap history and reply length because the overrun comes from resent history (about two-thirds of it) and longer replies, not from traffic or price. I would keep the last two exchanges plus a small structured record of dates and names, so later turns still work, and set a reply-length target in the prompt with a hard limit as a backstop. Before release I'd run the multi-turn test set for task completion, and I'd alert on tokens per turn so the next prompt change that lengthens replies is caught in a day, not on the invoice.

**Follow-up twist.** *The contract team says the full history must be sent, unedited, on every turn.* Trimming is now off the table, so use the provider's prompt caching. The system prompt and earlier turns form a stable prefix that can be billed at a lower rate, provided nothing variable (such as a timestamp) sits near the start. Shortening replies still helps in both places.

**Review:** [Sizing basics](./01-model-topology-and-inference-economics.md#sizing-basics--tokens-and-context) · [Cost maths](./01-model-topology-and-inference-economics.md#cost-math--worked-example) · [Prefix caching](./10-caching-for-llm-systems.md#level-1--provider-prompt-prefix-caching)

</details>

---

### 2. The GPUs that would sleep all month

**[Arch · D1 · MCQ · ~90 s]**

**Situation.** A trading-news service summarises alerts for its customers with a hosted model: 3 million requests a month, each with 1,500 input and 300 output tokens, costing $3,600. The infrastructure lead proposes self-hosting an open-weight model of similar measured quality and says "at our volume, tokens on our own [GPUs](../ai-glossary.md#gpu-graphics-processing-unit) (Graphics Processing Units) are seven times cheaper". About 80% of requests arrive in bursts after market news, adding up to roughly 44 hours a month, and nobody can predict when they start. One GPU server handles 4 requests per second within the latency target, costs $2.50 an hour, and takes 12 minutes to start and load the model. The platform team is three people with no GPU experience.

**Constraints.** [p95](../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile) latency under 3 seconds, including during bursts. The hosted provider's data terms are already approved, and its rate limits cover the current peak.

**Your task.** Which recommendation do you make?

- A. Self-host enough servers for the peak, because the cost per token is far lower than the hosted price
- B. Self-host one server for the steady traffic, and send only the bursts to the hosted model
- C. Stay on the hosted model behind a gateway, and write down the utilisation that would reopen the decision
- D. Self-host with scale-to-zero, so that servers are paid for only during the bursts

<details><summary>Model answer</summary>

**Best: C.**

**Binding constraint.** Utilisation. A hosted model charges per token, while a GPU charges per hour whether it is busy or not. "Seven times cheaper" is true only for a server that is full all month.

The numbers (all prices and throughput figures are illustrative):

```
Hosted:  3M × 1,500 = 4,500M input  × $0.50 per 1M = $2,250
         3M ×   300 =   900M output × $1.50 per 1M = $1,350
         total $3,600 a month, or $0.0012 per request

Burst rate:       2.4M requests ÷ 44 h ≈ 54,500 per hour ≈ 15 per second
Servers needed:   15 ÷ 4 → 4 servers, plus 1 spare = 5
Self-hosted:      5 × $2.50 × 730 h = $9,125 a month, before any staff time
Fleet capacity:   5 × 14,400 per hour × 730 h ≈ 52.6M requests a month
Utilisation:      3M ÷ 52.6M ≈ 5.7%
Break-even:       $2.50 ÷ (14,400 × $0.0012) ≈ 14.5% average utilisation, hardware only
```

**Why the others lose.**
- **A** compares prices at 100% utilisation. At 5.7% the fleet costs about 2.5 times the hosted bill.
- **B** is the most tempting, because hybrids often work. Here one server could take the 0.6M steady requests plus about 0.63M of the burst requests, which saves roughly $1,480 of hosted spend for $1,825 of GPU, with no spare if it fails.
- **D** has the right cost shape but breaks the latency target. A 12-minute start is useless for a burst that nobody saw coming.

**Level 4 answer.** I would stay on the hosted model because bursty traffic gives about 6% utilisation, and hardware alone needs about 15% to break even before we pay for on-call and GPU skills. I'd route calls through a gateway so the model can be swapped later, confirm in writing that the provider's rate limits cover a bigger burst than today's, and set up a second hosted model that has passed the same evaluation as fallback. I'd recheck each quarter and reopen the decision if average utilisation on a right-sized fleet would pass about 30%, or if data rules change.

**Follow-up twist.** *The company adds an overnight job: 20 million summaries a month that can run at any quiet time.* The job fills the idle hours, so the same five servers would run at about 44% (23M ÷ 52.6M) and self-hosting is worth a proper costing. Compare it with the hosted provider's batch discount first, and include staff time.

**Review:** [Hosted API vs self-hosted](./01-model-topology-and-inference-economics.md#hosted-api-vs-self-hosted-open-weight-models) · [Choosing how to buy capacity](./15-inference-capacity-planning.md#choosing-how-to-buy-capacity) · [Autoscaling and failover](./15-inference-capacity-planning.md#autoscaling-and-failover)

</details>

---

## D2 — Prompt Fluency

*In this section*: two scenarios on prompts as system components: what to do when one prompt carries too many jobs, and how to handle guardrails that were tested in only one language.

### 3. The prompt nobody dares to edit

**[Eng · D2 · MCQ · ~90 s]**

**Situation.** An insurer handles claim emails with one 2,900-token prompt that does five jobs in a single call: classify the claim, extract policy details, rate urgency, draft a reply, and check the reply against compliance rules. Last week an engineer added instructions to fix extraction of claim dates, and extraction rose from 84% to 93%. In the same release, compliance failures in the drafted replies rose from 5% to 14%. The team reverted, tried different wording, and saw the urgency ratings shift instead. There is one test set of 60 emails with a single pass/fail result per email, so nobody can say which job broke until agents complain. Emails are answered within the hour, so a few extra seconds do not matter.

**Constraints.** Extraction must stay at 93% or better, and compliance failures must return to 5% or lower. The team needs to change one job without retesting everything by hand.

**Your task.** What change do you make?

- A. Rewrite the prompt with a clear section for each job, and state which job wins when instructions conflict
- B. Move the same prompt to a frontier model, which follows long and competing instructions more reliably
- C. Add three worked examples for each of the five jobs, so the expected output is clear in every case
- D. Split the work into separate steps, each with its own prompt, output schema and test set

<details><summary>Model answer</summary>

**Best: D.**

**Binding constraint.** The jobs are coupled. While they share one prompt, one call and one test result, every edit is a change to all five, and a regression cannot be traced to its cause.

**Why the others lose.**
- **A** is worth doing to any long prompt and may reduce the interference, but an edit to one section can still change behaviour in another. You also still have one score for five jobs.
- **B** may hide the problem for a while. It costs more on every email and leaves the team just as unable to change one job safely.
- **C** adds fifteen examples to a prompt that is already overloaded. Examples help a focused prompt; here they add more content competing for attention.

**Level 4 answer.** I would split the prompt into steps because the failure is coupling, not wording: each fix changes the context for the other four jobs. Classification, extraction and urgency each get a short prompt, a schema and their own labelled cases, and can run in parallel. Drafting then uses their validated output, and compliance runs last as a separate check, with fixed rules in code where possible. I accept more calls and a few extra seconds, use a small model for the easy steps to control cost, and keep an end-to-end test as well, because an early classification error now flows into later steps.

**Follow-up twist.** *The same flow must now support a live chat with a 2-second limit.* Five steps in sequence will not fit. Keep the separate test sets, run the independent steps in parallel, move compliance rules into code, and merge two jobs back into one call only if the tests show they do not interfere.

**Review:** [Prompt chaining](./20-prompting-techniques-catalogue.md#prompt-chaining) · [Golden sets done right](./06-llmops-release-evaluation-and-observability.md#golden-sets-done-right) · [Structured outputs](./20-prompting-techniques-catalogue.md#structured-outputs-format-you-can-rely-on)

</details>

---

### 4. The guardrail that only speaks English

**[Arch · D2 · SJR · ~150 s]**

**Situation.** A bank's customer assistant is live in English and is due to launch in four more markets in three weeks. It answers questions and can start a card replacement or change a delivery address. The guardrails are a list of blocked phrases, a safety classifier and a system prompt, all written and tested in English. A contractor ran the English red-team set through machine translation: 96% of attacks are blocked in English, but only 81% in Spanish, 63% in Polish and 58% in Tagalog. Messages that mix two languages do worst of all. The regional director points out that the underlying model "speaks all of these languages fluently" and wants to keep the date.

**Constraints.** Account actions must be equally safe in every language. The launch date is public in one market, Spain. Native-speaking reviewers are available, but only for a few hours a week in each language.

**Your task.** The regional director asks you to approve all four launches. What do you advise, and why?

<details><summary>Model answer</summary>

**Decision.** Do not approve all four launches. Launch by language, as each one passes its own safety gate, and offer Spain a reduced version on the public date: answers only, with account actions handed to a person.

**Binding constraint.** Safety has been shown for one language only. A model being fluent in Polish says nothing about whether the controls around it work in Polish.

**Tempting but weaker answers.**
- *"Translate the blocked-phrase list."* Phrase lists miss rewording even in English, and they miss mixed-language messages almost completely.
- *"Translate every message into English, then run the existing checks."* This is a reasonable extra layer and quick to add. As the only control it is weak: translation can smooth away the attack, adds delay, and has to be tested itself.
- *"Tell the model to apply the same rules in every language."* It costs nothing, so do it, but it is a request to the model and not a control.
- *"Delay everything until all languages reach 96%."* This is safe, but it holds back a language that is nearly ready because of one that is not.

**Level 4 answer.** I would push back on the joint launch because the guardrails are proven only in English, and one attack in five still succeeds in the best new language. Before a language gets account actions, I'd require limits that do not depend on language (server-side identity checks, a confirmation step and argument validation on both tools), a safety classifier tested in that language, and a red-team set written by native speakers that includes mixed-language messages. Each language gets its own pass mark for attacks blocked *and* for normal customers wrongly blocked. I'd then release to a small share of traffic, report results per language and never as an average, and keep a per-language switch to turn actions off.

**Follow-up twist.** *Analytics show that 6% of current "English" users already write in other languages.* The gap is live today, so this is no longer only a launch question. Detect the language, limit unsupported languages to answers or a human handover now, and check past conversations for actions started in those languages.

**Review:** [Where each guardrail belongs](./04-ai-governance-and-control-plane.md#where-each-guardrail-belongs) · [Bias and fairness testing](./16-red-teaming-and-responsible-ai.md#bias-and-fairness-testing) · [Measuring attack success rate](./16-red-teaming-and-responsible-ai.md#measuring-attack-success-rate)

</details>

---

## D3 — Data Tooling and Automation

*In this section*: four scenarios on the data behind the assistant: conflicting versions, questions that search cannot answer, a bulk load that starves live updates, and access rights that change faster than the index.

### 5. Three handbooks, three answers

**[Eng · D3 · MCQ · ~90 s]**

**Situation.** A manufacturer's maintenance assistant uses [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) over 60,000 documents gathered from three file shares. Engineers complain that the same question about a torque setting gets 40 Nm on Monday and 55 Nm on Tuesday. Traces show that the top five results often hold three near-identical copies of one manual: the 2021 edition, the 2024 edition and a draft. A sample suggests that about 14% of documents have at least one near-duplicate. File dates do not help, because a migration last year gave every file the same modified date. The document-control team does keep a register of approved editions.

**Constraints.** A wrong setting can damage equipment. Older editions must stay available, because some older machines still use them.

**Your task.** What is the best fix?

- A. Add a reranker over the top 50 results, so that the most relevant copy is placed first
- B. Group editions at ingestion, mark the approved one from the register, and search only that by default
- C. Tell the model to compare the sources it receives and to prefer the most recent edition
- D. Retrieve 15 chunks instead of five, so that the approved edition is nearly always included

<details><summary>Model answer</summary>

**Best: B.**

**Binding constraint.** The index does not know which edition is in force. That fact lives in the register, not in the text, so nothing that reads only the text can recover it reliably.

**Why the others lose.**
- **A** ranks by relevance, and all three copies are equally relevant to the question. A reranker has no reason to prefer the approved one.
- **C** asks the model to choose using dates that the migration destroyed. Even with good dates, the newest file here may be the unapproved draft.
- **D** makes it more likely that the right edition is present, and also that the wrong ones are. The model still has to guess.

**Level 4 answer.** I would fix this at ingestion because the copies are equally relevant and only the register says which one applies. I'd give each document a family ID, edition, status and machine range, detect near-duplicates by comparing content, and filter to approved editions by default, with older ones available when the user names an older machine. Files that match no register entry go to the document-control team instead of being guessed at. I'd verify with a test set of questions whose answers differ between editions, and show the edition in every citation so engineers can check it.

**Follow-up twist.** *There is no register, and nobody knows which edition is approved.* The assistant cannot settle that question, so it should not pretend to. Show the conflict ("the 2021 edition says 40 Nm, the 2024 edition says 55 Nm") and send the user to a named owner, starting with the documents that are asked about most.

**Review:** [Metadata and enrichment](./02-document-parsing-and-ingestion-architecture.md#metadata-and-enrichment) · [Data readiness checklist](./02-document-parsing-and-ingestion-architecture.md#data-readiness-checklist)

</details>

---

### 6. The total that changed every time

**[Eng · D3 · MCQ · ~90 s]**

**Situation.** Procurement loaded 180 monthly spreadsheets, about 240,000 purchase rows, into the same vector index as its policy documents. Policy questions work well. Questions such as "how much did we spend with our top ten suppliers in the second quarter?" return a confident figure that changes from one attempt to the next. Traces show that the system retrieves five chunks of about 40 rows each and adds up what it sees. These questions are about 30% of traffic, users phrase them in many ways, and the finance director has already quoted a wrong total in a meeting. The spreadsheets share the same columns.

**Constraints.** Totals must match the finance system exactly. Buyers may see only their own region's spend.

**Your task.** What do you change?

- A. Load the rows into a database, and send calculation questions to a read-only, access-checked query tool
- B. Raise retrieval from five chunks to 100 for number questions, and add a calculator tool for the sums
- C. Use a long-context model and place every spreadsheet for the period directly into the prompt
- D. Write a nightly summary of spend per supplier and month, and index those summaries for search

<details><summary>Model answer</summary>

**Best: A.**

**Binding constraint.** A total needs *every* matching row. Vector search returns the *most similar* few. Five chunks of 40 rows is 200 rows out of 240,000, so the answer is wrong however good the model is.

**Why the others lose.**
- **B** repairs the arithmetic but not the missing data. One hundred chunks is still only 4,000 rows, and nothing guarantees that they are the right ones.
- **C** covers more rows, but even one quarter is thousands of rows (240,000 ÷ 60 quarters ≈ 4,000). Models are unreliable at adding thousands of numbers, and every question pays for all of them. It also puts other regions' spend in the prompt.
- **D** is a good answer for a few fixed reports. Users here phrase questions in many ways, so the next one ("excluding freight", "only new suppliers") will not match any summary.

**Level 4 answer.** I would send calculation questions to a query tool because totals need complete data and exact arithmetic, which a database provides and similarity search cannot. The tool runs read-only with row limits and a timeout, and applies the buyer's region in the database, not in the prompt. I'd define terms such as "spend" once in a shared view, and show the filters used beside each figure so that a wrong interpretation is visible. Before release I'd reconcile about 50 real questions with the finance system, and test the router separately, since a calculation question sent to search fails without any error.

**Follow-up twist.** *Users ask "why did freight spend jump in May, and does it break our policy?"* That needs both routes: the query tool for the figures and document search for the policy, with the answer citing each. Keep the numbers exactly as the query returned them.

**Review:** [Parsing](./02-document-parsing-and-ingestion-architecture.md#parsing--turning-files-into-structured-text) · [Text-to-SQL](../ai-glossary.md#text-to-sql) · [Tool use](../cca-f-master-guide/05-tool-use.md)

</details>

---

### 7. The backfill that stopped the news

**[Arch · D3 · SJR · ~150 s]**

**Situation.** A law firm's research assistant indexes new and changed documents within 15 minutes, and lawyers rely on that. After a merger, the team starts loading 6 million archive documents through the same pipeline. The embedding service allows 1,200 documents a minute, and live changes run at about 100 a minute with peaks of 300. Within a day, new documents take nine hours to appear, because they wait behind the archive in one queue. Two other faults appear: some documents edited this week have gone back to their archive version, and a few deleted ones have returned. The merger lead wants the archive finished in ten days and suggests pausing live updates until then.

**Constraints.** The 15-minute freshness target is a commitment to the business. Deleted documents must not come back, because some were removed under legal instruction.

**Your task.** What do you decide, and how do you restructure the load?

<details><summary>Model answer</summary>

**Decision.** Pause the backfill, not the live updates. Restart it in its own lower-priority queue, with writes that can never replace newer data. The ten-day date is still achievable.

**Binding constraint.** There are two separate problems. The first is *priority*: urgent and patient work share one queue and one quota. The second is *ordering*: an archive copy that arrives late is treated as the latest version. A faster pipeline would fix neither safely.

The capacity check (illustrative figures):

```
Quota:                      1,200 documents a minute
Reserved for live peaks:      300 a minute
Left for the backfill:        900 a minute
6,000,000 ÷ 900 = 6,667 minutes ≈ 111 hours ≈ 4.6 days, inside the 10-day target
```

**Tempting but weaker answers.**
- *"Pause live updates for ten days."* This breaks the freshness commitment and leaves a second backlog to clear.
- *"Buy a bigger embedding quota."* It shortens the queue, but the next bulk load will block live work again, and stale copies still overwrite new ones.
- *"Run the backfill only at night."* This is simple, and it protects working hours. It wastes daytime capacity and does nothing about overwritten or returning documents.

**Level 4 answer.** I would stop the backfill now because it breaks a freshness commitment and is bringing back documents removed under legal instruction, which is the more serious fault. It restarts on a separate queue limited to 900 a minute, with live work served first. Every write carries the source version, so an older copy can never replace a newer one, and deletions leave a lasting marker that the backfill must respect. Before restarting, I'd compare the index with the source to remove returned documents and restore overwritten ones, and record it as an incident. I'd load the most-used matters first, save progress so a crash can resume, and pause the backfill automatically if live lag passes ten minutes.

**Follow-up twist.** *The archive must also use a new embedding model.* Do not mix it into the live index, because vectors from different models cannot be compared. Build a second index with the new model, send live changes to both, compare search quality, then switch over. The quota sum also changes: live documents now need embedding twice, and the existing collection must be re-embedded too.

**Review:** [Freshness](./02-document-parsing-and-ingestion-architecture.md#freshness--incremental-ingestion-and-deletes) · [Re-indexing safely](./02-document-parsing-and-ingestion-architecture.md#re-indexing-safely-bluegreen-index)

</details>

---

### 8. Removed at nine, still reading at four

**[Arch · D3 · MCQ · ~90 s]**

**Situation.** A consultancy's search assistant covers 40 million chunks from its project sites. Each chunk stores the list of *people* allowed to read it, copied from the source every night. At 09:00 a consultant was moved off a confidential bid, and at 16:00 the assistant still quoted the bid to them. The source system had blocked them at 09:01. The security team counts about 2,000 access changes a day; most are people joining or leaving project groups, and a few are changes to a document's own settings. One group change can touch 200,000 chunks, so the team is worried about the cost of updating the index more often.

**Constraints.** Removed access must take effect within five minutes. p95 search latency may rise by at most 100 ms. The source system can answer access checks quickly, but only for a few documents per query.

**Your task.** Which design do you choose?

- A. Run the existing permission copy every five minutes, and process only the chunks whose lists have changed
- B. Keep the nightly copy, and add a final check that removes restricted text from the answer before display
- C. Store groups on chunks, look up the user's groups at query time, and send document changes as events
- D. Split the index by project, and let the application choose which indexes each user is able to search

<details><summary>Model answer</summary>

**Best: C.**

**Binding constraint.** Most access changes concern *people*, but the index stores them on *chunks*. One person leaving a group therefore becomes 200,000 writes. If chunks store the group and the person's groups are looked up for each query, the same change needs no index writes at all.

**Why the others lose.**
- **A** looks like the smallest change, but it keeps the expensive design. A few large group changes close together mean hundreds of thousands of writes, so the five-minute limit fails on the busiest days.
- **B** acts too late. The model has already read the restricted text and can paraphrase it in a way that a filter will not recognise.
- **D** gives strong separation and suits a few very sensitive projects. Across thousands of projects it is a lot to operate, it makes cross-project search hard, and it misses documents with their own settings.

**Level 4 answer.** I would store groups on chunks and look up membership at query time because most changes are about people, and this makes them take effect without touching the index. Changes to a document's own [ACL](../ai-glossary.md#acl-access-control-list) (Access Control List) go through as events, with a regular comparison to catch missed ones. For confidential projects I'd also check the final few documents against the source system before the model sees them. Any membership cache must live for less than five minutes, answer caches must respect the same access rights, and if the lookup fails the search returns nothing. I'd verify with an automated test that removes a test user and measures how long until their results disappear, with an alert at four minutes.

**Follow-up twist.** *The identity system goes down for an hour.* Refusing every search is the safe default but stops work. Agree the fallback with security in advance: for example, continue with only the documents that are open to all staff, and tell users that results are limited. Do not fall back to old membership data for confidential projects.

**Review:** [Permissions](./02-document-parsing-and-ingestion-architecture.md#permissions--security-trimmed-retrieval) · [What you must never cache](./10-caching-for-llm-systems.md#what-you-must-never-cache)

</details>

---

## D4 — Modern AI Patterns

*In this section*: five scenarios on multi-step retrieval, trusting an automated judge, when several agents are justified, safe retries, and knowing when not to answer.

### 9. The question that needs two lookups

**[Eng · D4 · MCQ · ~90 s]**

**Situation.** An engineering firm's assistant uses [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) over 90,000 project documents. Engineers ask questions such as "Which safety standard applies to the pump used on the Harlow site?" The site report names the pump model, and a separate datasheet names the standard; no document contains both. Single-fact questions score 91% on the eval set, but these linked questions score 34%. Traces show the site report is retrieved almost every time and the datasheet almost never. Linked questions are 15% of traffic, and the product owner does not want the other 85% to become slower.

**Constraints.** 95th-percentile latency under 4 s for simple questions and under 12 s for linked ones. Every answer must cite each document it relied on.

**Your task.** What should you change first?

- A. Raise top-k from 8 to 40 for all questions, so that the datasheet is more likely to be included
- B. Move to a stronger embedding model and re-index, so that related documents sit closer together
- C. Detect linked questions and retrieve in bounded steps, using the first result to write the next query
- D. Send linked questions to a frontier model, which can reason better over the retrieved site report

<details><summary>Model answer</summary>

**Best: C.**

**Binding constraint.** The second query depends on the answer to the first. The user never mentions the pump model, so the original question contains nothing that points to the datasheet.

**Why the others lose.**
- **A** widens a search that is looking for the wrong thing. The datasheet does not resemble the question, so it may still be missing at 40, and every simple question pays for the extra context.
- **B** improves similarity matching, but the missing link is a fact inside another document, not a shade of meaning. It also costs a full re-index.
- **D** gives a better reasoner the same incomplete evidence. It may fill the gap from general knowledge, which breaks the citation rule.

**Level 4 answer.** I would add a router that sends linked questions down a multi-step path, because the datasheet can only be found once the pump model is known. That path would find the site report, extract the pump model, search again with it, and stop after three steps or when the evidence is complete. Before go-live I'd require a linked-question eval set scored on whether *all* the needed documents were retrieved, a citation for each step, and an 'I could not find the datasheet' outcome. Simple questions keep the fast path, so I'd verify that their latency and 91% score do not move.

**Follow-up twist.** *Linked questions grow to 70% of traffic and nearly all follow site → equipment → standard.* The path is now predictable, so extract those relationships at ingestion into a table or graph and look them up directly. That is faster and easier to test than discovering the same path on every request.

**Review:** [Agentic RAG vs classic RAG](../cca-f-master-guide/10-rag-and-knowledge.md#agentic-rag-vs-classic-rag--the-decision) · [Query rewriting](../cca-f-master-guide/10-rag-and-knowledge.md#1064-query-rewriting-in-depth) · [Diagnosing wrong answers](./06-llmops-release-evaluation-and-observability.md#diagnosing-wrong-answers)

</details>

---

### 10. The judge that passes almost everything

**[Eng · D4 · MCQ · ~90 s]**

**Situation.** A team wants an [LLM-as-judge](../ai-glossary.md#llm-as-judge) (a model that grades another model's output) to block bad releases of a customer-email assistant. On 200 emails also graded by trained reviewers, the judge agreed with the humans 83% of the time, and the team calls that good enough. The humans passed 150 emails and failed 50. The judge passed 180, and it caught only 18 of the 50 that the humans failed. Human review takes two days per release, and the delivery lead wants it gone by Friday.

**Constraints.** A bad email can commit the company to a refund it does not owe. The gate must run automatically in under 30 minutes.

**Your task.** What should happen before the judge is allowed to gate releases?

- A. Read the disagreements, tighten the rubric, and re-measure how many human-failed emails it catches on unseen examples
- B. Raise the judge's pass mark until its overall pass rate matches the 75% pass rate that the human reviewers gave
- C. Replace the judge with a frontier model, since a more capable grader should agree more closely with the reviewers
- D. Use three judges and take the majority vote, since combining several opinions removes the errors of any single one

<details><summary>Model answer</summary>

**Best: A.**

**Binding constraint.** A release gate exists to catch failures, and this judge misses 32 of 50. Overall agreement hides that because most emails are fine: a "judge" that passed everything would still score 75%.

**Why the others lose.**
- **B** can match the *number* of passes while still passing the wrong emails. Equal rates do not mean equal decisions.
- **C** might help, but it is a guess until you know why they disagree. If the rubric never mentions refund commitments, a stronger model has not been told to look for them either.
- **D** reduces random noise. Three judges sharing one vague rubric share the same blind spot, at three times the cost.

**Level 4 answer.** I would not let the judge gate yet, because it catches only 36% of the emails our reviewers reject, and 83% agreement hides that. Before go-live I'd require separate pass/fail criteria (such as 'makes no refund commitment'), a check that the reviewers agree with each other, and a target catch rate measured on held-out emails. Until then the judge advises and humans decide. Afterwards I'd verify it with a small human-graded sample each release, and recalibrate whenever the judge model or rubric changes.

*The numbers.* 18 caught + 148 correctly passed = 166 of 200 = 83%. Chance agreement is 0.75 × 0.90 + 0.25 × 0.10 = 0.70, so [Cohen's kappa](../ai-glossary.md#cohens-kappa) (agreement beyond chance) is (0.83 − 0.70) ÷ 0.30 ≈ 0.43, far less impressive than 83%.

**Follow-up twist.** *The two human reviewers agree with each other only 70% of the time.* The judge is no longer the first problem, because there is no stable standard to calibrate against. Have the reviewers settle the disagreements, rewrite the rubric together and relabel the set, then return to the judge.

**Review:** [Make the judge trustworthy](./09-evals-deep-dive-tools-and-levers.md#step-4--make-the-judge-trustworthy) · [LLM-as-judge with rubrics](./06-llmops-release-evaluation-and-observability.md#llm-as-judge-with-rubrics)

</details>

---

### 11. Forty suppliers in forty-five minutes

**[Arch · D4 · MCQ · ~90 s]**

**Situation.** A manufacturer must assess 40 alternative suppliers within 45 minutes whenever a key supplier fails. Each assessment covers about 120,000 tokens of filings, news and audit reports, and the useful next step depends on what turns up: a lawsuit leads to court records, a merger leads to the parent company. A single-agent pilot took about 6 minutes per supplier and began mixing up facts between companies after the fifth. Suppliers can be assessed independently, and the results feed one ranked shortlist. Finance accepts a higher cost per run because this happens about ten times a year. In the pilot, roughly one assessment in twenty failed because a source was unavailable.

**Constraints.** 45 minutes end to end. Facts must never be attributed to the wrong supplier. A buyer must be able to see what is missing.

**Your task.** Which design do you recommend?

- A. One agent with a very large context window, working through the suppliers in turn and summarising as it goes
- B. A fixed pipeline that runs the same five searches for every supplier, then fills in a standard report template
- C. A group of peer agents that share one conversation, challenge each other's findings and agree on a shortlist
- D. A coordinator that gives each supplier to an isolated worker, runs them in parallel and merges typed results

<details><summary>Model answer</summary>

**Best: D.**

**Binding constraint.** Three needs coincide: a deadline that serial work cannot meet, independent units of work, and facts that must stay separate. This is one of the uncommon cases where several agents earn their cost.

**Why the others lose.**
- **A** needs about 240 minutes in series, and 40 × 120,000 = 4.8M tokens passing through one history is what caused the mix-ups in the pilot.
- **B** is the right instinct when steps are known, and it could run in parallel. Here the next search depends on the last finding, so a fixed list would miss the court records and the parent company.
- **C** puts every supplier's facts back into one shared context, and adds discussion time without adding evidence.

**Level 4 answer.** I would approve a coordinator with isolated parallel workers, because the suppliers are independent, the paths are unpredictable and serial work misses the deadline by hours. Before go-live I'd require a step, time and token limit per worker, a typed result with a source for every claim, and a status of complete, partial or failed. The coordinator retries a failed worker once, then produces the shortlist with that supplier marked 'not assessed', never silently dropped. I'd verify it by disabling sources in a test run and checking that the gaps appear in the report.

*The numbers (illustrative).* Ten workers at a time gives 4 waves × 6 minutes = 24 minutes. Adding 5 minutes to merge makes 29, which leaves 16 minutes for retries. At a 1-in-20 failure rate, expect about 2 of the 40 to need one.

**Follow-up twist.** *The task becomes "write one negotiation strategy for our chosen supplier".* The work is now a single connected piece of reasoning, so splitting it loses context at every handoff. Use one agent, or a simple sequence of calls.

**Review:** [The four legitimate reasons for multi-agent](../cca-f-master-guide/09-agent-architecture.md#961-the-four-legitimate-reasons) · [Multi-agent trade-offs](../cca-f-master-guide/09-agent-architecture.md#97-multi-agent-trade-offs) · [Agent reliability patterns](./06-llmops-release-evaluation-and-observability.md#agent-reliability-patterns)

</details>

---

### 12. Paid twice

**[Arch · D4 · SJR · ~150 s]**

**Situation.** An accounts-payable agent reads approved invoices and calls a payment tool. The payment service normally replies in 3 seconds but sometimes takes over 30, and the agent platform then times out and retries. Last month 14 of 9,000 invoices were paid twice, at a cost of £61,000. The logs show that the first call had succeeded each time and only the reply was lost. One engineer proposes removing all retries; another wants to add "check whether you have already paid" to the prompt. Month-end is in eight days and the finance director wants a decision today.

**Constraints.** No invoice may be paid twice. Unpaid invoices attract late fees, so payments cannot simply stop. The payment service accepts an optional idempotency key.

**Your task.** What do you decide, and what do you put in place before month-end?

<details><summary>Model answer</summary>

**Decision.** Keep retries, but make them safe: enforce [idempotency](../ai-glossary.md#idempotency) (repeating a request has no extra effect) in the payment tool, not in the prompt.

**Binding constraint.** A timeout means "outcome unknown", not "failed". Any design that treats the two as the same will either pay twice or miss payments.

**Tempting but weaker answers.**
- *Remove retries.* This stops automatic duplicates but leaves payments in an unknown state, and someone will re-run them by hand.
- *Tell the agent to check first.* The model may skip the check, and a slow first payment may not be visible yet when it looks.
- *Raise the timeout to two minutes.* Fewer duplicates is not none, because a reply can still be lost.
- *Generate a new key for each attempt.* This looks like idempotency, but the payment service sees two different requests.

**Level 4 answer.** I would keep retries and have the tool build the idempotency key from the business action, such as supplier plus invoice number, because a lost reply is indistinguishable from a failure. Before month-end I'd require the same key on every attempt, a payments ledger that allows one payment per invoice, and an 'unknown' state that queries the payment service before anything else happens. Unresolved cases go to a person. I'd verify it by dropping replies on purpose in a test environment, and by reconciling the ledger against the bank daily; separately, finance starts recovering the £61,000.

**Follow-up twist.** *The payment service does not support idempotency keys.* Record the intent in your own ledger, with a unique constraint, before calling. After a timeout, never retry automatically: look the payment up by its reference, and send it to a person if the answer is unclear. You accept some delay in exchange for never paying twice.

**Review:** [Idempotency](../cca-f-master-guide/12-reliability-and-production.md#1233-idempotency) · [Agent reliability patterns](./06-llmops-release-evaluation-and-observability.md#agent-reliability-patterns) · [Agent autonomy envelopes](./07-data-rights-residency-and-agent-autonomy.md#agent-autonomy-envelopes)

</details>

---

### 13. The assistant that never says "I don't know"

**[Eng · D4 · SJR · ~150 s]**

**Situation.** An insurer's assistant helps call-centre staff answer cover questions while the customer waits. On a 1,000-question eval set it answers everything: 780 answers are right and 220 are wrong, and the wrong ones sound just as confident. Staff have started to repeat its mistakes to customers, and complaints are up. You test a rule that declines when the retrieved evidence is weak. The assistant then answers 800 questions, of which 744 are right, and declines 200. The operations manager objects that "a tool that refuses one question in five is useless".

**Constraints.** A wrong cover statement can bind the insurer. Staff can pass a question to a specialist team, which replies in about ten minutes and can take on roughly 250 questions per 1,000.

**Your task.** Do you ship the rule? How do you answer the operations manager?

<details><summary>Model answer</summary>

**Decision.** Ship it, with a useful handover in place of a bare refusal, and set the threshold from the cost of each kind of error.

**Binding constraint.** The two errors are not equal. A declined question costs about ten minutes; a wrong answer can bind the insurer to a claim.

**Tempting but weaker answers.**
- *Add "say you don't know if unsure" to the prompt.* Worth having, but models judge their own certainty poorly, and you cannot tune or audit the sentence.
- *Show a confidence percentage and let staff decide.* This hands the risk to someone with a customer waiting, and an uncalibrated number gives false comfort.
- *Hold back until accuracy reaches 95%.* This leaves the 220 wrong answers in place while you work.
- *Decline far more often, to be safe.* Staff stop using the tool, and the specialist team is overwhelmed.

**Level 4 answer.** I would ship the rule, because it cuts wrong answers from 220 to 56 per 1,000 and loses only 36 right ones, and a wrong cover statement costs far more than a ten-minute wait. Before go-live I'd require a decline that shows the closest policy section and passes the question on in one click, a threshold chosen on one dataset and confirmed on another, and stricter settings for high-value cover. I'd track coverage and accuracy-when-answering together, and use the declined questions to find missing content, so that coverage rises without loosening the rule.

*The numbers.* Accuracy when answering goes from 78% to 744 ÷ 800 = 93%, and coverage from 100% to 80%. Of the 200 declined, 780 − 744 = 36 would have been right and 220 − 56 = 164 would have been wrong. The 200 handovers fit within the team's capacity of 250.

**Follow-up twist.** *The same assistant is offered to staff for finding internal training courses.* A wrong suggestion now costs a few seconds, so lower the threshold and show a "best guess" label. The mechanism stays the same; only the cost of being wrong has changed.

**Review:** [Hallucination controls](./04-ai-governance-and-control-plane.md#hallucination-controls) · [Confidence thresholds](../cca-f-master-guide/12-reliability-and-production.md#1263-confidence-thresholds--do-the-work-first) · [Read the numbers honestly](./09-evals-deep-dive-tools-and-levers.md#step-5--read-the-numbers-honestly)

</details>

---

## D5 — AI Platform and Low-Code

*In this section*: two scenarios on where to spend engineering effort: splitting a system between buying and building, and turning a low-code prototype into something you can run.

### 14. The vendor that does 80% of it

**[Arch · D5 · MCQ · ~90 s]**

**Situation.** A marine cargo insurer wants AI support for claims. A vendor platform covers about 80% of the need well: intake, document reading, case routing and audit logs. It does not cover damage estimation, where the insurer has 15 years of its own loss data and regularly beats competitors. The vendor offers to add estimation to its product if the insurer shares that data. The chief operating officer wants results this year, while the engineering lead wants to build everything to "own the stack". The team has five engineers.

**Constraints.** First value within six months. The loss data must not benefit competitors. The insurer must be able to leave the vendor.

**Your task.** What do you recommend?

- A. Build the whole platform in-house, so that the insurer owns every component and never depends on a vendor
- B. Buy the platform for the common 80%, and build estimation as a separate service that connects through its API
- C. Buy the platform and use its generic estimation features, changing the claims process to fit what it supports
- D. Buy the platform and fund the vendor to add estimation, trained on the insurer's data, to its core product

<details><summary>Model answer</summary>

**Best: B.**

**Binding constraint.** Five engineers and six months will not stretch to rebuilding commodity features. They should go on the one part that wins business, and that part must stay under the insurer's control.

**Why the others lose.**
- **A** spends most of the budget recreating intake and routing that customers will never notice, and misses the deadline.
- **C** is quick, but it replaces the insurer's real advantage with the same estimates everyone else can buy.
- **D** solves the feature gap by handing 15 years of loss data to a company that also sells to competitors, and deepens the lock-in.

**Level 4 answer.** I would buy the common 80% and build only damage estimation, because that is where our data gives us an advantage and our five engineers can't do both in six months. Before signing I'd require a tested [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) for plugging in our service, a contract that bars training on our data, and full export of cases and audit logs. The trade-off is an integration we must maintain. I'd verify it with a four-week pilot on real closed claims, including a trial export, before committing to a long term.

*The numbers (illustrative, three years).* Building everything at £900k plus £300k a year comes to £1.8M. The vendor at £240k a year (£720k), plus a £200k build and £80k a year to run it (£240k), comes to £1.16M. The saving helps, but the six-month deadline and the control of data decide the answer.

**Follow-up twist.** *The vendor has no API and no date for one.* The 80% no longer combines with your 20%. Look for another vendor first. If none exists, buy narrower parts, such as document reading, and build a thin workflow around them.

**Review:** [Build vs buy framework](./03-ai-platforms-low-code-build-vs-buy.md#build-vs-buy--decision-framework) · [Hybrid reference architecture](./03-ai-platforms-low-code-build-vs-buy.md#reference-architecture--hybrid-approach) · [Three-year TCO example](./03-ai-platforms-low-code-build-vs-buy.md#worked-example-3-year-tco-and-the-break-even-month)

</details>

---

### 15. Three weeks to make the prototype real

**[Eng · D5 · SJR · ~150 s]**

**Situation.** An operations analyst built a supplier-query assistant in a low-code tool, and 30 pilot users like it. Leadership has announced it to all 1,200 staff for a date three weeks away and has handed it to you and one colleague. The flow has 46 steps, prompts typed directly into boxes, and a connection to the purchasing system that uses the analyst's own login. It can both answer questions and change supplier bank details. There are no tests, and nobody has measured its accuracy. The analyst knows the process well and is worried about losing the project.

**Constraints.** The date is public and hard to move. Two engineers, three weeks. Staff must see only the suppliers they are entitled to see.

**Your task.** What do you ship on the date, and what do you refuse to ship?

<details><summary>Model answer</summary>

**Decision.** Keep the date and cut the scope: ship read-only answers under each user's own permissions, starting with a limited group. Do not ship bank-detail changes.

**Binding constraint.** Time and people are fixed, so scope is the only thing that can move. The borrowed login and the bank-detail changes are the two risks you cannot accept at any scale.

**Tempting but weaker answers.**
- *Rewrite it all in code first.* Three weeks is not enough for 46 steps that nobody has documented, and you would lose behaviour that users like.
- *Launch as it is and harden later.* All 1,200 staff would act with the analyst's access, and fraudsters commonly target bank-detail changes.
- *Refuse the date.* This is defensible, but it throws away a safe, useful subset and your influence along with it.
- *Add a disclaimer.* It moves the blame without reducing the risk.

**Level 4 answer.** I would launch read-only answers on the date and hold back bank-detail changes, because we can make reading safe in three weeks but not a payment-fraud route. Week one: replace the shared login with per-user access, and build a 60-question eval set with the analyst. Week two: put the prompts and the exported flow under version control, add logging and a spending limit, and fix what the eval finds. Week three: release to 100 users with an off switch, and widen only if accuracy and access tests hold. The analyst stays on as process owner, and I'd tell leadership today what the launch does and does not include.

**Follow-up twist.** *The low-code tool cannot run queries as the signed-in user.* Keep its interface, but move data access into a small service you control that checks the user's identity. If that can't be done in time, launch with only the supplier information that every member of staff may see.

**Review:** [Low-code AI](./03-ai-platforms-low-code-build-vs-buy.md#low-code-ai--what-why-how) · [Prototyping without creating debt](./03-ai-platforms-low-code-build-vs-buy.md#rapid-prototyping-without-creating-debt) · [Release pipeline](./06-llmops-release-evaluation-and-observability.md#the-release-pipeline--ci-gate-shadow-canary-promote)

</details>

---

## D6 — Risk and Governance

*In this section*: three scenarios on harm that ordinary dashboards miss: unfairness behind a good average, personal data in side channels, and a live incident.

### 16. The 91% that hides a problem

**[Arch · D6 · MCQ · ~90 s]**

**Situation.** A retailer uses a model to shortlist job applicants before a recruiter looks at them. On 10,000 past applications it matches the decisions of an expert panel 91% of the time, and the hiring director wants it live before the seasonal peak. You ask for the results by group. For the 8,800 applicants under 50, agreement is 92% and 30% are shortlisted. For the 1,200 applicants aged 50 or over, agreement is 84% and 21% are shortlisted. The vendor points out that age is not an input to the model.

**Constraints.** The retailer hires in the EU and must be able to justify its process. Recruiters cannot read all 10,000 applications by hand.

**Your task.** What do you decide?

- A. Hold the launch, find what drives the gap, and set per-group limits that every release must meet before going live
- B. Launch as planned, since age is not an input and the model therefore cannot be treating older applicants unfairly
- C. Launch with a recruiter confirming every shortlist, since human oversight will correct any unfair model decisions
- D. Hold the launch until overall agreement reaches 95%, since a more accurate model will treat every group better

<details><summary>Model answer</summary>

**Best: A.**

**Binding constraint.** The harm falls on one group, and the headline number cannot show it. Applicants aged 50 or over are only 12% of the sample, so a serious gap barely moves the average.

**Why the others lose.**
- **B** ignores proxies. Graduation year, length of career and older job titles can all reveal age without naming it.
- **C** checks the wrong people. Recruiters would review those who were *shortlisted*, while the harm is to those who were screened out and never seen.
- **D** chases the same average that hid the problem. Overall agreement can rise while the gap stays or widens.

**Level 4 answer.** I would hold the launch, because older applicants are shortlisted at 0.7 times the rate of younger ones and the model agrees with experts less often for them. Before go-live I'd require an analysis of which inputs act as stand-ins for age, a comparison of wrongly rejected applicants by group, agreed limits as a release gate, and a legal review. Recruiters should also read a random sample of *rejected* applications. After launch I'd monitor the same measures by group, with a manual process ready if a limit is breached.

*The numbers.* 0.92 × 8,800 + 0.84 × 1,200 = 8,096 + 1,008 = 9,104, or 91% overall. The selection ratio is 21% ÷ 30% = 0.70. A gap is a reason to investigate, not proof of discrimination: also check that the expert panel's own decisions were fair.

*The regulation.* Annex III of the EU AI Act lists systems that filter job applications and evaluate candidates, and separately those that assess the creditworthiness of individuals. Such systems are generally treated as high-risk, so expect duties on risk management, records and human oversight. Check the current application dates with legal.

**Follow-up twist.** *You are not allowed to collect applicants' ages.* You still need a way to measure the gap. Ask legal about a voluntary, separately stored survey or an independent audit, and test with matched applications that differ only in age signals. "We don't hold the data" does not show that there is no gap.

**Review:** [Bias and fairness testing](./16-red-teaming-and-responsible-ai.md#bias-and-fairness-testing) · [Frameworks and regulations](./04-ai-governance-and-control-plane.md#frameworks-and-regulations) · [Release pipeline](./06-llmops-release-evaluation-and-observability.md#the-release-pipeline--ci-gate-shadow-canary-promote)

</details>

---

### 17. The leak that never touched the model

**[Eng · D6 · MCQ · ~90 s]**

**Situation.** A telecoms company masks [PII](../ai-glossary.md#pii-personally-identifiable-information) (Personally Identifiable Information) at its AI gateway, so the model provider never sees customer names or numbers. A security review then finds full names, addresses and phone numbers in the tracing tool, which 60 staff can search. The tracing library runs inside the application and records each prompt *before* it reaches the gateway. Worse, 4,000 of those traces were copied into an eval dataset, shared with an outside labelling firm and downloaded to several laptops. The team relies on traces to debug the assistant and has a release next week.

**Constraints.** Engineers must still be able to debug failures. The fix must cover data that has already been copied.

**Your task.** What is the right fix?

- A. Strengthen the gateway's masking with a better detection model, and re-test it against a larger set of examples
- B. Move to a self-hosted model, so that customer data stays inside the company's own network at every single step
- C. Switch off prompt tracing in production, and ask engineers to reproduce any reported failures in a test system
- D. Mask before anything is recorded, purge the existing copies, and apply access and retention rules to every store

<details><summary>Model answer</summary>

**Best: D.**

**Binding constraint.** The data leaks *before* and *beside* the gateway. Any control placed on the path to the model misses it, and copies already made will not disappear by themselves.

**Why the others lose.**
- **A** improves a control that already works. The tracing library never passes through it.
- **B** changes where the model runs. The traces, the dataset, the labelling firm and the laptops are untouched.
- **C** stops new leaks but removes the evidence needed to debug, and does nothing about the 4,000 copied records.

**Level 4 answer.** I would move masking into the application, ahead of the tracing library, because the leak happens before the gateway sees anything. In parallel I'd restrict access to the traces, purge or re-mask them, rebuild the eval set from masked or synthetic records, get written confirmation of deletion from the labelling firm, and bring in the privacy team today to decide whether anyone must be notified. Consistent placeholders such as `CUSTOMER_1` keep the traces useful for debugging. I'd verify it by sending fake customer records through the system and searching every store for them, on every release.

**Follow-up twist.** *Some bugs only appear with the real values, such as unusual address formats.* Keep a separate, encrypted store of raw samples, with named access, a recorded reason for each use and a short expiry. Try synthetic addresses with the same odd formats first, because they often reproduce the bug.

**Review:** [PII handling](./04-ai-governance-and-control-plane.md#pii-handling--engineers-how-to) · [Audit logging and observability](./04-ai-governance-and-control-plane.md#audit-logging-and-observability) · [Privacy in telemetry](../cca-f-master-guide/12-reliability-and-production.md#1274-privacy-in-telemetry)

</details>

---

### 18. Harmful answers, live, at 16:10

**[Arch · D6 · SJR · ~150 s]**

**Situation.** At 16:10 on a Friday, a pharmacist reports that a pharmacy chain's public assistant told a customer it was safe to combine two medicines that should not be taken together. Support finds five similar chats since a prompt change went live at 11:00, and about 2,600 people have used the assistant since then. Uptime, latency and error rates all look normal. The product lead wants to patch the prompt quickly and say nothing until the facts are clear. A journalist has already posted a screenshot. You are the most senior technical person available.

**Constraints.** People may act on the advice tonight. Evidence must be preserved. Stores and the phone line are open until 20:00.

**Your task.** What do you do in the first hour, and what do you require before the assistant returns?

<details><summary>Model answer</summary>

**Decision.** Switch off medicine advice now, send those customers to a pharmacist, and tell affected users quickly. Diagnosis comes after containment.

**Binding constraint.** Possible physical harm that grows with every minute. You do not need the root cause to stop the exposure.

**Tempting but weaker answers.**
- *Patch the prompt and watch.* That is an untested change made under pressure, and an untested prompt change is the likely cause.
- *Only roll back to the morning's version.* A sensible step, but nobody has shown that the old version was safe on this question.
- *Wait for the full facts before speaking.* Customers could be harmed while you investigate, and the screenshot is already public.
- *Delete the bad chats.* This destroys the evidence and the list of people you need to contact.

**Level 4 answer.** I would disable medicine advice immediately and route those questions to the pharmacist line, because people may act on wrong advice tonight. Within the hour I'd preserve the logs and versions, name one incident lead, have pharmacists search all chats since 11:00 for risky advice and contact those customers first, and publish a short factual notice of what happened, what to do and whom to call. Legal and clinical safety join now to check reporting duties. The assistant returns only after pharmacists approve a medicine-interaction test set that gates every prompt change, a rule outside the model that sends interaction questions to a person, and a staged release with a tested off switch.

*Learn from it.* Hold a blameless review within days. Ask why a prompt change could go live without a safety test, and why a pharmacist noticed before the monitoring did. Add the six known chats to the permanent test set, and sample live answers for safety, since uptime charts cannot show this kind of failure.

*The regulation.* Whether a report is legally required depends on the product's classification and country. For high-risk systems, Article 73 of the EU AI Act requires the provider to report a serious incident no later than 15 days after becoming aware of it, with shorter limits in some cases. Other rules, such as those for medical products, may also apply, so let legal decide, and ask them on day one.

**Follow-up twist.** *The review finds that the bad answers began three weeks ago, not at 11:00.* The prompt change is no longer the cause, and rolling back would have fixed nothing. Widen the search and the customer contact to three weeks, and look at what else changed: the model version, the medicines content or the retrieval index.

**Review:** [Production observability](./06-llmops-release-evaluation-and-observability.md#production-observability) · [Governance process](./04-ai-governance-and-control-plane.md#governance-process--from-idea-to-production) · [Model cards and abuse monitoring](./16-red-teaming-and-responsible-ai.md#model-cards-system-cards-and-abuse-monitoring)

</details>

---

## Operations — Running AI, and Using AI to Run Systems

*In this section*: eight scenarios about what happens after launch: alerts, outages, recovery, noise and automated fixes. They cross several domains, so each one carries its own domain tag. Study the [production runbook](./22-production-runbook-for-ai-systems.md) and [AIOps](./23-aiops-using-ai-to-run-it-systems.md) first.

### 19. The alert that stayed quiet

**[Eng · D5 · MCQ · ~90 s]**

**Situation.** An insurance assistant has a quality target: 90% of sampled answers must pass a grounding check, measured over 30 days. A checker scores about 200 answers a day, spread evenly. The team copied its paging rule from the company's payment API, which has a 99.9% target: page when the error budget burns at more than 14.4 times the normal rate over one hour. Last week a bad release made 60% of answers fail for two days. No alert fired. Customers reported it.

**Constraints.** The checking budget stays about the same. On-call already complains about noise.

**Your task.** Which change fixes the alert?

- A. Keep the one-hour window and lower the threshold to a burn rate of 5
- B. Use a 24-hour window at a burn rate of 2, need at least 100 checks, and open a ticket that stops releases
- C. Raise the quality target to 99.9%, so that the standard rule has the right budget to work with
- D. Check every answer instead of a sample, so that the existing rule has enough data to fire

<details><summary>Model answer</summary>

**Best: B.**

**Binding constraint.** The ceiling on burn rate. With a 90% target the budget is 10%, so even if every answer fails, the burn rate is 100% ÷ 10% = 10. A threshold of 14.4 can never be reached.

**Why the others lose.**
- **A** can fire, and would have caught this incident. But one hour holds about 8 checks. A drop to 30% failing would trip it in only about 6% of hours, and in quiet hours with two checks, two failures by chance are enough to raise an alarm.
- **C** changes the promise to suit the alert. The assistant has never been at 99.9%, so the alert would fire all the time.
- **D** gives more data and a bigger bill, but the ceiling is still 10.

**Level 4 answer.** I would replace the rule, because a burn rate above 10 is impossible at a 90% target. My rule is more than 20% failing over 24 hours, with at least 100 checks, as a ticket that also stops releases. It would have caught this release after about 5 hours. I'd add a second alert for when the checks themselves stop, treat any confirmed harmful answer as an incident without waiting for a percentage, and test the rule in CI with data that must make it fire.

**Follow-up twist.** *Five hours is too slow for the business.* Do not shorten the window for all traffic. Check more answers when risk is highest: score 200 answers from the canary in its first hour, and block the rollout on that result. The daily rule stays as the safety net for slow drift.

**Review:** [The trap: an alert that can never fire](./22-production-runbook-for-ai-systems.md#the-trap-an-alert-that-can-never-fire) · [Quality needs its own rule](./22-production-runbook-for-ai-systems.md#quality-needs-its-own-rule)

</details>

---

### 20. The outage that spread

**[Eng · D5 · MCQ · ~90 s]**

**Situation.** A travel site's assistant runs on 12 pods. When the model is unavailable, it should show saved answers to common questions and a phone number. On Tuesday the model provider had an 18-minute outage. Within a minute all 12 pods left the load balancer, and customers saw a blank error page instead of the saved answers. The pods' readiness check sends a one-word prompt to the model. It was added so that "we only send traffic to pods that really work".

**Constraints.** The provider will have outages again. The team still wants to know at once when the model fails.

**Your task.** What do you change?

- A. Raise the readiness failure threshold, so that pods survive an outage of up to 30 minutes
- B. Point the readiness check at a second provider, and mark the pod ready if either one answers
- C. Move the model check from readiness to liveness, so that failing pods restart and reconnect
- D. Make readiness check only the pod itself, and handle provider failure with a circuit breaker and an alert

<details><summary>Model answer</summary>

**Best: D.**

**Binding constraint.** Readiness answers one question: "should *this pod* get traffic, compared with the others?" A provider outage hits all pods in the same way, so removing them helps nobody and takes the fallback away.

**Why the others lose.**
- **A** hides the problem for short outages, and also keeps pods that really are broken in service for 30 minutes.
- **B** lowers the chance but keeps the design fault. A network problem on your side fails both checks, and every pod leaves again. It also pays for model calls all day.
- **C** is worse. Now the provider's outage restarts every pod again and again, cutting off any answer still in progress.

**Level 4 answer.** I would limit readiness to what the pod owns, such as loaded configuration and saved answers, because the pod can still serve customers when the model is down. Provider health becomes a metric with its own alert, and a circuit breaker in the model client switches to saved answers or a second, already evaluated model. I'd prove it by blocking the provider in a test environment and checking that customers see the saved answers within a minute.

**Follow-up twist.** *One pod out of twelve has an expired credential, so only its model calls fail.* Now the fault does belong to the pod. Let the pod report itself not ready after its own calls fail with a credential error while the shared metric shows the provider is healthy, and limit how many pods may do this at once.

**Review:** [Five settings people get wrong](./22-production-runbook-for-ai-systems.md#five-settings-people-get-wrong) · [Runbook 1: provider outage](./22-production-runbook-for-ai-systems.md#runbook-1-provider-outage-or-rate-limits)

</details>

---

### 21. The restore that brought people back

**[Arch · D6 · SJR · ~150 s]**

**Situation.** A recruitment platform lets managers search candidates with an AI assistant. At 14:00 the search index is damaged by a failed upgrade. The team restores last night's 02:00 snapshot in 20 minutes, and the assistant is ready to go live again. Then an engineer remembers that candidates can delete their profile at any time. The profile database is healthy and up to date. About 60 candidates deleted their profiles since 02:00, and 15 managers lost access to some departments. Hiring managers are waiting, and the head of product says "switch it on, we will clean up tonight".

**Constraints.** Deletion requests are a legal duty. A full rebuild of the index takes five hours. The index sync normally reads changes from the profile database.

**Your task.** Do you switch it on? What do you do now, and what do you change for next time?

<details><summary>Model answer</summary>

**Decision.** Not yet. Replay today's deletions and access changes first, which should take minutes, check them, and then switch on.

**Binding constraint.** A restore undoes deletions. Going live now would show 60 people who asked to be removed, and would let 15 managers see departments they may no longer see.

**Tempting but weaker answers.**
- *Switch on and clean up tonight.* Exposure starts with the first search, and it was known in advance.
- *Rebuild from scratch.* Correct data, but five hours of outage for a problem that a short replay solves.
- *Only run the normal sync.* It may be enough, but many syncs copy new and changed rows and never notice a row that has gone. Check before you trust it.

**Level 4 answer.** I would keep search off and tell managers it will be back shortly. The database is healthy, so I'd compare all profile IDs in the index with those in the database, remove what no longer exists, reapply current access rules, and then sync the other changes since 02:00. Before going live I'd search for several deleted candidates, and as an affected manager, and expect to find nothing. For next time, I'd check access against the live database at query time, so an old index cannot widen access, keep a deletion log outside the systems being restored, and add "replay deletions" as a required step in a recovery drill twice a year.

**Follow-up twist.** *The profile database was damaged too, and was restored from the same night.* Now nothing in the system knows who left today. Only a separate record can help: the deletion log, email confirmations or request logs. Without one, keep search closed until those requests are recovered, and bring in the privacy team.

**Review:** [The restore that brings back deleted data](./22-production-runbook-for-ai-systems.md#the-restore-that-brings-back-deleted-data) · [Residency applies to derived data too](./07-data-rights-residency-and-agent-autonomy.md#residency-applies-to-derived-data-too)

</details>

---

### 22. Three hundred pages, one database

**[Arch · D3 · MCQ · ~90 s]**

**Situation.** A retailer runs 70 services. When the stock database failed on Sunday, on-call received 312 pages in nine minutes and needed 25 minutes to see that they had one cause. A vendor offers an AI product that "learns to correlate alerts", for $9,000 a month, and needs six months of labelled incidents. The company has 11 labelled incidents. It does have distributed tracing on every service, and alerts carry service and cluster labels.

**Constraints.** The next sale is in five weeks. Real, separate failures must not be hidden.

**Your task.** What do you do before the sale?

- A. Buy the product now, so that it can start learning from the sale's incidents
- B. Group alerts by service and time, then by a dependency map built from the traces, and keep every alert attached
- C. Send all alerts to a language model every minute, and page only on its summary
- D. Turn off alerts for all services except databases and payments until the sale is over

<details><summary>Model answer</summary>

**Best: B.**

**Binding constraint.** Five weeks and 11 labelled incidents. A model that learns from examples has nothing to learn from, but the traces already show who depends on whom.

**Why the others lose.**
- **A** may suit them later. With 11 examples it cannot be trained or judged in time.
- **C** puts a slow, unpredictable step in front of the pager. If the model is down or wrong, nobody is woken.
- **D** ends the noise by ending the monitoring, just before the busiest week.

**Level 4 answer.** I would group in two steps, because the needed knowledge is already in our traces. First, group by service and cluster within a short window. Then walk the dependency map, so that an alerting service with no alerting dependency below it is shown as the likely cause, with the others listed under it. No alert is deleted, only attached. I'd replay Sunday's 312 pages and all 11 past incidents, and accept it only if Sunday becomes one or two pages and no separate incident disappears. Each new incident gets labelled, so we can judge the vendor fairly next year.

**Follow-up twist.** *During the replay, two unrelated failures happen at once, and both affect checkout.* The map should give two causes, with checkout listed under both. If your grouping puts each alert into exactly one incident, one of the two causes can be missed, so allow an alert to belong to several.

**Review:** [Grouping alerts](./23-aiops-using-ai-to-run-it-systems.md#grouping-alerts-from-hundreds-to-one) · [Build or buy](./23-aiops-using-ai-to-run-it-systems.md#build-or-buy)

</details>

---

### 23. The restart that always works

**[Eng · D4 · MCQ · ~90 s]**

**Situation.** An operations agent may restart a pod when memory passes 90%. It checks that memory is normal afterwards, and it has a 100% success record. Last month it restarted the pricing service 4 times. This month it was 61 times, and in the last week almost every 90 minutes. Each restart drops about 40 requests. No alert has fired, and the dashboard shows a healthy service. A sale with three times the traffic starts in ten days.

**Constraints.** The service must stay up until the sale. Only one developer knows it well.

**Your task.** What is the best next step?

- A. Give the agent permission to raise the memory limit as well, so that restarts are needed less often
- B. Switch the agent off today, so that the real problem becomes visible and gets priority
- C. Keep the restarts for now, limit how many are allowed, and open an urgent ticket for the leak with the restart history
- D. Let the agent read the service's code and propose a fix, since it has the most data about the problem

<details><summary>Model answer</summary>

**Best: C.**

**Binding constraint.** The agent measures whether the *action* worked, and nobody measures whether the *problem* is going away. The trend from 4 to 61 is the signal. At three times the traffic, a leak that takes 90 minutes to fill could take about 30.

**Why the others lose.**
- **A** gives an automatic process more power to hide the same fault, and the leak fills the larger limit too.
- **B** turns a hidden problem into an outage, ten days before the sale, with nothing ready to replace it.
- **D** might help the developer, but it is not the next step. It skips the owner and leaves the restarts unlimited.

**Level 4 answer.** I would keep the restarts as a temporary measure, because they are holding the service up, and make them visible and limited: at most 20 a day, after which a person is paged. Today I'd open an urgent ticket with the restart times and the release that came before the increase, and compare memory growth between those two versions. If the leak is not fixed three days before the sale, we roll back to the version from last month. The lasting rule is that the same automatic fix used three times in a week opens a ticket by itself.

**Follow-up twist.** *Rolling back is impossible because of a database change.* Then plan the sale around the leak: run more pods, restart them one at a time on a schedule with connections drained first, and load-test that at three times the traffic. It is still temporary, so the ticket stays open.

**Review:** [Automated remediation](./23-aiops-using-ai-to-run-it-systems.md#automated-remediation-earning-the-right-to-act) · [Agent autonomy envelopes](./07-data-rights-residency-and-agent-autonomy.md#agent-autonomy-envelopes)

</details>

---

### 24. The tool that scored 90%

**[Arch · D6 · MCQ · ~90 s]**

**Situation.** Your team tested a root-cause assistant on 40 past incidents, and it named the right cause in 36. Management wants to roll it out to all on-call teams. You look at the test. Each incident was given to the tool as its ticket, including the final title. The tool can also search the company wiki, where the incident reviews are kept. In a two-week live trial, on-call engineers rated it useful in 3 of 14 incidents.

**Constraints.** The contract must be signed or dropped in three weeks. Engineers will ignore a tool that wastes their time during an incident.

**Your task.** What do you recommend?

- A. Roll out now, because 36 of 40 is strong evidence and 14 live incidents are too few to judge
- B. Drop the tool, because the live trial shows that the product does not work
- C. Roll out to one team, and ask engineers to give the tool better descriptions of each incident
- D. Run the 40 incidents again with data cut at the first page and no access to the reviews, then decide

<details><summary>Model answer</summary>

**Best: D.**

**Binding constraint.** The test contained the answers. A title such as "Connection pool exhausted in checkout" is the root cause, and the reviews explain it in full. The 90% measures reading, not diagnosis.

**Why the others lose.**
- **A** trusts the leaked number over the honest one. Fourteen incidents are few, but they are the only fair evidence so far.
- **B** may turn out right. But "rated useful" is not the same as "found the cause", and a fair test costs a few days.
- **C** moves the work to people in the middle of an incident, and still does not say whether the tool works.

**Level 4 answer.** I would not sign on this result, because the titles and reviews gave away the cause. This week I'd replay the same 40 incidents using only alerts, logs, metrics and changes from before the first page, with the reviews removed from search, plus 20 quiet periods where the right answer is "nothing is wrong". I'd agree the pass mark before running it: for example, the true cause among the first three ideas in half of the cases, and confidently wrong in fewer than one in ten. If it passes, one team uses it, read-only, for a month.

**Follow-up twist.** *In the fair test it finds the cause in only 30%, but it collects the right evidence in 85% of incidents within a minute.* That can still be worth paying for. Buy or build the evidence collection, switch off the "root cause" line, and compare the price with writing those lookups yourself.

**Review:** [Proving that it works](./23-aiops-using-ai-to-run-it-systems.md#proving-that-it-works) · [Diagnosing with an LLM](./23-aiops-using-ai-to-run-it-systems.md#diagnosing-with-an-llm)

</details>

---

### 25. The fallback with no room

**[Arch · D1 · MCQ · ~90 s]**

**Situation.** A bank's assistant sends 900 requests a minute to its main model, at about 2,400 tokens each. A second provider is set up as fallback. It has passed the same evaluation and is approved for customer data. In a planned test, traffic moves to the second provider, and within seconds most requests fail with 429 errors. Its limit is 800,000 tokens a minute. About 40% of the requests are background document tagging that can wait a day. Customer questions carry eight retrieved passages; the evaluation shows that with three passages, at about 1,400 tokens, quality falls by only one point.

**Constraints.** A higher limit takes at least four weeks. The main provider has had two outages this quarter.

**Your task.** What do you put in place this week?

- A. Retry failed requests with increasing delays, so that all of them get through in the end
- B. During fallback, pause the background tagging and send customer questions with three passages
- C. Split traffic evenly between both providers all the time, so that the second is always warm
- D. Add a third provider, so that the load is shared when the main one is down

<details><summary>Model answer</summary>

**Best: B.**

**Binding constraint.** Tokens per minute at the second provider:

```
All traffic:                 900 × 2,400 = 2,160,000 a minute  → limit covers 37%
Customer questions only:     540 × 2,400 = 1,296,000           → still too much
With three passages:         540 × 1,400 =   756,000           → fits, at about 95% of the limit
```

**Why the others lose.**
- **A** cannot help. Demand is 2.7 times the limit for the whole outage, so retries only make the queue longer and add load.
- **C** fails too: half of the traffic is 1,080,000 tokens a minute, which is already above the limit on a normal day.
- **D** may be a good plan for next quarter. It needs evaluation, a contract and data approval, not a week.

**Level 4 answer.** I would define a smaller "fallback mode", because the second provider can carry the important traffic but not all of it. At the gateway, fallback pauses tagging, uses three passages, and shows a help page to anything above 95% of the limit instead of letting it fail slowly. I'd ask for the higher limit today, and repeat the test at peak time next week. The rule I'd add to our checklist: a fallback counts only when its *capacity* has been tested, not just its quality.

**Follow-up twist.** *The second provider's limit is 400,000 tokens, not 800,000.* Even the short version fits only about 285 of 540 questions a minute. Now you must choose who is served: for example, signed-in customers with account problems first, and saved answers or a phone line for the rest. That is a business decision, so agree it with product before the outage.

**Review:** [Runbook 1: provider outage](./22-production-runbook-for-ai-systems.md#runbook-1-provider-outage-or-rate-limits) · [Hosted API capacity](./15-inference-capacity-planning.md#hosted-api-capacity-rate-limits-and-reserved-throughput)

</details>

---

### 26. Where the hour goes

**[Arch · D5 · SJR · ~150 s]**

**Situation.** A logistics company has 40 incidents a month with a median length of 60 minutes: 8 to notice, 12 to reach the right team, 25 to find the cause, 10 to fix and 5 to confirm. The mean is 95 minutes. The operations director has budget for one project this quarter and likes an AI diagnosis tool that costs $6,000 a month and promises to "cut diagnosis time by 40%". An engineer suggests a dull alternative: record an owner for every service and send alerts straight to that team. She thinks it cuts "reach the right team" from 12 minutes to 3, for three weeks of work.

**Constraints.** One project this quarter. The director wants a number to report. Two people work on a typical incident.

**Your task.** Which project do you choose, and how do you explain it?

<details><summary>Model answer</summary>

**Decision.** Do the ownership work first, and test the AI tool on past incidents in the meantime.

**Binding constraint.** The two savings are almost the same size, but one is far more certain and has no monthly bill.

| | Saves per typical incident | Cost | Certainty |
|---|---|---|---|
| AI diagnosis | 40% of 25 = 10 minutes | $6,000 a month | A vendor's claim, not tested here |
| Service ownership | 12 − 3 = 9 minutes | Three weeks, once | An estimate, easy to check on past incidents |

**Tempting but weaker answers.**
- *Buy the tool, 10 is more than 9.* The difference is smaller than the doubt in either number. A 40% cut in one phase is also only about 17% of the whole incident.
- *Do both.* There is budget for one, and with two changes at once you could not say which one helped.
- *Judge it by the mean.* The mean of 95 against a median of 60 shows that a few long incidents dominate. They may need something else entirely.

**Level 4 answer.** I would choose ownership, because it saves about as much time for a one-off cost, and because the AI tool would need that same data to be useful. To check the estimate, I'd take the last 40 incidents and count how often the first team paged was the wrong one. I'd report the median time to reach the right team each month, and read the five longest incidents to see what they have in common. Meanwhile we replay 30 past incidents through the AI tool, with data cut at the first page, so that next quarter's decision rests on our own evidence.

**Follow-up twist.** *The five longest incidents each lasted over six hours, and in all of them the cause was found within 20 minutes. The rollback failed.* Then neither project comes first. Test rollbacks and make them fast, because that is where the worst hours go.

**Review:** [Measure the effect](./23-aiops-using-ai-to-run-it-systems.md#measure-the-effect) · [A rollout plan](./23-aiops-using-ai-to-run-it-systems.md#a-rollout-plan)

</details>

---

## Navigation

**Previous:** [Assessment question bank](./08-assessment-question-bank.md) · **Next:** [Production runbook for AI systems](./22-production-runbook-for-ai-systems.md) · **Related:** [Assessment playbook](./00-assessment-playbook.md) · [Timed scenario drills](./05-timed-scenario-drills.md) · [AI system design walkthroughs](./11-ai-system-design-walkthroughs/index.md)
