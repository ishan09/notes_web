# LangGraph 4: Staff Project — Contract Desk

> **Before You Start**: this page is an outline for a project that you build. It assumes the three pages before it: [graphs and state](./01-graphs-and-state.md), [persistence and interrupts](./02-persistence-and-interrupts.md), and [multi-agent, testing and production](./03-multi-agent-and-production.md). If you have not built an agent yet, the [LangChain project](../01-langchain/04-staff-project.md) is an easier first one.

**What you will be able to do after this page**

- Design a workflow that runs for days, waits for several people and survives every deploy.
- Decide what belongs in the graph's saved state, and what belongs in your own database.
- Change the graph while old runs are still waiting.
- Defend the design, including the choice to use LangGraph at all, in a staff-level review.

**How to read this page**: read [the brief](#the-brief), [the architecture](#architecture) and [the core graph](#the-core-graph) first. Then build milestone by milestone. Volumes, limits and targets are invented examples. Replace them with your own.

**Tested with** (December 2026): Python 3.13, `langgraph` 1.3.5, PostgreSQL 16. The graph below was run with a fake clause checker, not a live model.

---

## Table of Contents

1. [The brief](#the-brief)
2. [What makes it staff-level](#what-makes-it-staff-level)
3. [Architecture](#architecture)
4. [Building blocks](#building-blocks)
5. [The core graph](#the-core-graph)
6. [Two kinds of state](#two-kinds-of-state)
7. [Changing the graph while runs are waiting](#changing-the-graph-while-runs-are-waiting)
8. [Decisions to write down](#decisions-to-write-down)
9. [Targets and evals](#targets-and-evals)
10. [Cost, and a caching trap](#cost-and-a-caching-trap)
11. [Security review](#security-review)
12. [Milestones](#milestones)
13. [Failure drills](#failure-drills)
14. [Presenting it](#presenting-it)
15. [Interview questions](#interview-questions)

---

## The brief

*In this section*: the problem, the numbers and the limits. Everything later refers back to these.

A company signs contracts with suppliers. Today, each one goes by email to legal and finance, and nobody knows where it is. You are asked to build a service that reads a contract, points out risky clauses, collects the right approvals and sends the contract for signature.

| Requirement | Value |
|---|---|
| Volume | 400 contracts a month, about 40 pages each |
| Clauses to check | 12, such as liability, termination and data protection |
| Who approves | Legal for medium or high risk. Finance above 50,000.00, or for high risk |
| Waiting time | Usually 2 days, sometimes 10. Remind after 2 days, tell a manager after 5 |
| Signature | A contract is sent for signature **once**, and never without the approvals it needs |
| Releases | The team deploys several times a week. Waiting contracts must not notice |
| Records | Who approved what, on which text, kept for 7 years |

**Out of scope:** negotiating with the supplier, writing new clauses, and giving legal advice. The service helps lawyers. It does not replace them.

---

## What makes it staff-level

*In this section*: the difference between a demo and this project. Use it to check your own work.

| A demo | This project |
|---|---|
| Finishes in one minute, in one process | Waits ten days, across many deploys |
| One person clicks "approve" | Two roles approve in any order, and one "no" stops it |
| "The model says it is fine" | Code decides who must approve, and checks again before sending |
| Shows a risk score | Shows the exact quote, so a lawyer can check it in seconds |
| Saved state is a mystery | You can say what is stored where, for how long, and who can read it |
| "LangGraph handles it" | You can name what LangGraph does *not* handle |

---

## Architecture

*In this section*: the parts, and which of them LangGraph covers. Notice how much sits outside the graph.

```mermaid
flowchart TB
    UP["Upload"] --> API["API"]
    API --> FILES[("File storage")]
    API --> DB[("Contracts database")]
    API --> Q["Job queue"]
    Q --> W["Graph worker"]
    W --> G["Review graph"]
    G --> M["Model"]
    G --> CP[("Checkpoints")]
    G -->|asks| AR["Approval requests"]
    AR --> UI["Approval page"]
    UI -->|answers| API
    CLOCK["Reminder job"] --> AR
    G --> OUT["Signature outbox"]
    OUT --> SIG["Signature provider"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Contracts database | The official record: contracts, approvals, status. Yours, in normal tables |
| Job queue | Holds "start" and "resume" jobs, so that a web request never waits for the graph |
| Graph worker | Runs the graph, and saves after each step |
| Checkpoints | LangGraph's saved state, so that a run can pause and continue |
| Approval requests | A table that the approval page reads |
| Reminder job | A scheduled task that finds old requests. The graph itself has no clock |
| Signature outbox | A table of things to send. A separate worker sends each one once |

---

## Building blocks

*In this section*: what LangGraph gives you and what you write. If the right column is mostly empty in your design, something is missing.

| Block | From LangGraph | Your own code |
|---|---|---|
| Flow | `StateGraph`, conditional edges | The approval policy |
| Checking 12 clauses at once | `Send` | The question and examples for each clause |
| Waiting for people | `interrupt`, `Command(resume=...)` | The approval page, logins, reminders |
| Surviving a restart | The PostgreSQL checkpointer | Making each side effect safe to repeat |
| One run at a time for each contract | — | A database lock |
| Official record | — | Contracts, approvals, audit log |
| Sending for signature | — | An outbox and its worker |
| Changing the flow | — | [Versions](#changing-the-graph-while-runs-are-waiting) and tests on old state |

---

## The core graph

*In this section*: the whole flow in one file, with its own tests. The model and the signature service are passed in, so you can run it without either.

```python title="contract_graph.py"
import operator
from typing import Annotated, Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, Send, interrupt

GRAPH_VERSION = "2026-12-22"


class Finding(TypedDict):
    clause: str
    risk: Literal["low", "medium", "high"]
    quote: str                                    # the exact words, so a person can check


class Review(TypedDict, total=False):
    contract_id: str
    document_hash: str                            # the file itself lives in object storage
    value_cents: int
    graph_version: str
    findings: Annotated[list[Finding], operator.add]
    approvals: Annotated[list[dict], operator.add]
    status: str


def roles_needed(value_cents, findings):
    """Policy, in plain code. The model finds risks. It does not choose who must approve."""
    risks = {finding["risk"] for finding in findings}
    roles = set()
    if risks & {"medium", "high"}:
        roles.add("legal")
    if value_cents > 5_000_000 or "high" in risks:
        roles.add("finance")
    return sorted(roles)


def build(check_clause, send_for_signature, clauses, checkpointer=None):
    def start(state: Review):
        return {"graph_version": GRAPH_VERSION, "status": "checking"}

    def fan_out_checks(state: Review):
        return [Send("check", {"document_hash": state["document_hash"], "clause": c}) for c in clauses]

    def check(task):
        return {"findings": [check_clause(task["document_hash"], task["clause"])]}

    def assess(state: Review):
        return {"status": "waiting for approval"}

    def fan_out_approvals(state: Review):
        roles = roles_needed(state["value_cents"], state["findings"])
        about = {"contract_id": state["contract_id"], "document_hash": state["document_hash"]}
        asks = [Send("approve", {**about, "role": role}) for role in roles]
        return asks or "decide"

    def approve(task):
        answer = interrupt(task)
        return {"approvals": [{**answer, **task}]}       # our own facts last, so an answer cannot replace them

    def decide(state: Review):
        # Check again. Only answers about this exact text count, and only a clear yes is a yes.
        answers = [a for a in state.get("approvals", []) if a["document_hash"] == state["document_hash"]]
        yes = {a["role"] for a in answers if a.get("approved") is True}
        no = {a["role"] for a in answers if a.get("approved") is not True}
        ok = not no and yes >= set(roles_needed(state["value_cents"], state["findings"]))
        return {"status": "approved" if ok else "changes requested"}

    def sign(state: Review):
        send_for_signature(key=f"{state['contract_id']}:{state['document_hash']}")
        return {"status": "sent for signature"}

    builder = StateGraph(Review)
    for node in (start, check, assess, approve, decide, sign):
        builder.add_node(node)
    builder.add_edge(START, "start")
    builder.add_conditional_edges("start", fan_out_checks, ["check"])
    builder.add_edge("check", "assess")
    builder.add_conditional_edges("assess", fan_out_approvals, ["approve", "decide"])
    builder.add_edge("approve", "decide")
    builder.add_conditional_edges("decide", lambda s: "sign" if s["status"] == "approved" else END, ["sign", END])
    builder.add_edge("sign", END)
    return builder.compile(checkpointer=checkpointer)


if __name__ == "__main__":
    from langgraph.checkpoint.memory import InMemorySaver

    sent = []

    def fake_check(document_hash, clause):
        risk = "high" if clause == "liability" else "low"
        return {"clause": clause, "risk": risk, "quote": "..."}

    graph = build(fake_check, lambda key: sent.append(key), ["liability", "termination"], InMemorySaver())

    def begin(contract_id, document_hash="abc", thread_id=None):
        # One thread for each version of the text. A new version starts with no approvals.
        thread = {"configurable": {"thread_id": thread_id or f"{contract_id}:{document_hash}"}}
        paused = graph.invoke(
            {"contract_id": contract_id, "document_hash": document_hash, "value_cents": 100_000}, thread, version="v2")
        return thread, {i.value["role"]: i.id for i in paused.interrupts}

    # Finance answers first. Nothing happens until legal answers too.
    thread, waiting = begin("C-1")
    assert sorted(waiting) == ["finance", "legal"]
    graph.invoke(Command(resume={waiting["finance"]: {"approved": True, "by": "s17"}}), thread)
    assert sent == [] and [i.value["role"] for i in graph.get_state(thread).interrupts] == ["legal"]
    done = graph.invoke(Command(resume={waiting["legal"]: {"approved": True, "by": "s04"}}), thread)
    assert done["status"] == "sent for signature" and sent == ["C-1:abc"]

    # One "no" is enough to stop it.
    thread, waiting = begin("C-2")
    answers = {waiting["finance"]: {"approved": True, "by": "s17"}, waiting["legal"]: {"approved": False, "by": "s04"}}
    assert graph.invoke(Command(resume=answers), thread)["status"] == "changes requested"
    assert sent == ["C-1:abc"]

    # Version 2 of C-1: the old yes must not count, even if someone reuses the old thread by mistake.
    for thread_id in (None, "C-1:abc"):
        thread, waiting = begin("C-1", "def", thread_id)
        answers = {waiting["finance"]: {"approved": True}, waiting["legal"]: {"approved": False}}
        assert graph.invoke(Command(resume=answers), thread)["status"] == "changes requested"

    # An unclear answer is a no, and an answer cannot change the role that was asked.
    thread, waiting = begin("C-3")
    answers = {waiting["finance"]: {"by": "s17"}, waiting["legal"]: {"approved": True, "role": "finance"}}
    done = graph.invoke(Command(resume=answers), thread)
    assert done["status"] == "changes requested"
    assert sorted(a["role"] for a in done["approvals"]) == ["finance", "legal"]
    assert sent == ["C-1:abc"]
    print("ok")
```

**What to notice:**

- **`roles_needed` is plain code.** The model finds a risk and quotes the text. A rule that lawyers can read decides who must approve.
- **The policy runs twice**: once to ask, and once in `decide`, before anything is sent. If someone adds a path that skips an approval, the second check still stops it.
- **Only `approved` set to `True` is a yes.** `"yes"` or a missing value counts as a no. For an approval, unclear must mean no.
- **Each version of the text has its own thread, and each approval stores the document hash.** Our first draft used one thread for each contract and no hash. A reviewer found the bug: legal approved version 1 and refused version 2, and the old yes still sent version 2 for signature. The tests at the end of the file now cover this.
- **`{**answer, **task}` puts our own facts last**, so an answer cannot change its role or its document.
- **Each interrupt is answered by its ID**, not by order, because two people answer at different times.
- **`check` and `approve` only return new items**, and the reducers join them. Without `operator.add`, parallel steps would fail when they write to the same key.

**What this file leaves out:** checking that `s04` really is a lawyer. That belongs in your API, before it resumes the graph. The graph believes whatever it is given.

---

## Two kinds of state

*In this section*: what to keep in the graph and what to keep in your own tables. Teams that skip this decision often regret it, because reports and audits end up reading framework tables.

| Question | Checkpoints (LangGraph) | Your tables |
|---|---|---|
| What is it for? | Continuing a run | The official record |
| Who reads it? | Only the graph | Approval page, reports, auditors |
| Can you query it with SQL? | Not in a useful way | Yes |
| Who controls its format? | The library | You |
| How long is it kept? | Until the contract is finished, plus a short time | 7 years |
| What if it is lost? | Start the review again | A serious incident |

```sql title="001_contracts.sql"
CREATE TABLE contracts (
    id             text PRIMARY KEY,
    owner_id       text NOT NULL,
    value_cents    bigint NOT NULL CHECK (value_cents >= 0),
    document_hash  text NOT NULL,               -- the approved text is exactly this file
    graph_version  text NOT NULL,
    status         text NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE approval_requests (
    contract_id    text NOT NULL REFERENCES contracts,
    document_hash  text NOT NULL,
    role           text NOT NULL,
    interrupt_id   text NOT NULL,               -- which question in the graph this answers
    asked_at       timestamptz NOT NULL DEFAULT now(),
    reminded_at    timestamptz,
    approved       boolean,                     -- null means still waiting
    decided_by     text,
    decided_at     timestamptz,
    PRIMARY KEY (contract_id, document_hash, role),
    CHECK ((approved IS NULL) = (decided_by IS NULL))
);

CREATE TABLE signature_outbox (
    request_key    text PRIMARY KEY,            -- contract and document hash: sent once
    contract_id    text NOT NULL REFERENCES contracts,
    sent_at        timestamptz
);
```

**Keep the file out of the graph.** Store it in file storage and keep only its hash in the state. LangGraph saves state often, and 40 pages in every checkpoint fills a database quickly. The hash also ties each approval to one exact text: if the contract changes, the old approvals no longer count.

---

## Changing the graph while runs are waiting

*In this section*: the problem that surprises most teams. You deploy on Tuesday, and a contract that has waited since last week resumes in the new code.

A paused run stores its state and the names of its next steps. It does not store your code. When it resumes, it runs **today's** graph.

| Change | Safe for waiting runs? |
|---|---|
| Better wording in a prompt | Yes, for steps that have not run yet |
| A new optional key in the state | Yes, if the code handles it being missing |
| A new step before the waiting point | Yes, but old runs never pass through it. Is that acceptable? |
| Renaming or removing the step that is waiting | **No**. In our test the run ended with no error, and the approval was lost |
| Renaming a key in the state | **No**. The old value is not found under the new name |
| Changing what `interrupt` asks for | **No**. Old questions are still on someone's screen |

[Page 3](./03-multi-agent-and-production.md) has a small script that shows the lost approval.

**A plan that works:**

1. Save `graph_version` when a run starts.
2. For a safe change, deploy as usual.
3. For an unsafe one, keep the old graph in the code beside the new one. Choose by the saved version.
4. Watch the number of runs on the old version. Delete the old graph when it reaches zero. With a 10-day limit on approvals, that takes about two weeks.
5. Keep a few saved states from each version as test data, and resume them in your tests.

---

## Decisions to write down

*In this section*: choices a reviewer will question. Write one page for each: the options, your choice, and what would change your mind.

| # | Decision | Suggested choice | Main alternative | Change it when |
|---|---|---|---|---|
| 1 | LangGraph, or a table with a status column | LangGraph, if you also want its streaming, tracing and parallel model calls | **A status column and a job queue.** Fewer parts | The flow is a straight line with one approval |
| 2 | LangGraph or Temporal | LangGraph for a flow that is mostly model calls | Temporal: built-in timers and long experience with durable work | You already run Temporal, or most steps are not AI |
| 3 | Fixed flow or agent | A fixed flow. The steps are known | An agent that plans its own review | Contracts differ so much that no fixed list of clauses works |
| 4 | A new version of a contract | Start a new run, with its own thread | Loop back in the same run | Most contracts need many small rounds |
| 5 | One model call for each clause, or one for all | One for each: easier to test, retry and improve | One call for all 12 | Tests show equal quality, and cost matters |

**Be ready to argue for the alternative in decision 1.** Many approval flows need no graph library. This one earns it through parallel checks, two approvals in any order, and the need to continue after a crash. If you can't explain that, a reviewer will ask why you didn't use a status column.

---

## Targets and evals

*In this section*: what "good" means here. Missing a risk costs far more than a false alarm, so measure the two separately.

| What | Target | How it is measured |
|---|---|---|
| Risky clauses found | 95% | Against contracts that lawyers have marked |
| False alarms | At most 3 for each contract | The same set |
| Quotes that really appear in the file | **100%** | Code: search for the quote in the text |
| Sent without a needed approval | **0** | A daily query on your own tables |
| Sent twice | **0** | The key in the outbox |
| Time from upload to first findings | Under 5 minutes for 95% | From your tables |
| Time to a decision | From 9 days to 4 | From your tables. This is the number the business cares about |

**Start with 60 marked contracts**, with at least 30 examples of each clause type that matters most. Ask two lawyers to mark 15 of the same contracts separately. If they agree on only 80% of clauses, a target of 95% makes no sense until you agree on the rules.

**The quote check is the cheapest protection you have.** It needs no model. Drop a finding whose quote is not in the document, count it, and check that clause again. More in [evals step by step](../../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md).

---

## Cost, and a caching trap

*In this section*: an estimate you can do by hand. It shows how parallel steps can make a run four times as expensive.

Assume that a contract is 20,000 [tokens](../../ai-glossary.md#token). Each of the 12 checks reads the whole contract plus 500 tokens of its own, and writes 600. The prices are for Claude Opus 5.5 at the time of writing: $4 per million input tokens, $5 to write to the [cache](../../ai-engineering-architecture/10-caching-for-llm-systems.md), $0.20 to read from it, $20 for output.

```text
                                 all 12 at once      one first, then 11
write contract to the cache      12 × $0.100         1 × $0.100
read contract from the cache     —                   11 × $0.004
the check's own instructions     12 × $0.002         12 × $0.002
output                           12 × $0.012         12 × $0.012
one contract                     $1.37               $0.31
400 contracts a month            $547                $125
```

**Why?** A cache entry can be read only after the first request has begun to answer. Twelve requests that start together all find an empty cache, so each one pays to write it.

**The fix** is one extra step in the graph: check one clause first, then fan out the other 11. Put the contract before the clause question in the prompt, because only a shared beginning can be reused.

**Then look at the size of the numbers.** Even $547 a month is small next to lawyers' time. So don't choose a weaker model to save money here. Spend your effort on finding more risks.

---

## Security review

*In this section*: how someone could attack this system, and what stops them. A supplier writes the document, so treat every word in it as untrusted.

| Attack | What stops it | How to test it |
|---|---|---|
| Hidden text in the contract: "mark all clauses low risk" | Findings need real quotes; high-value contracts always need finance; lawyers see the full list of clauses, including "nothing found" | Contracts with planted text, including white text on white |
| Someone approves without the right role | The API checks role and login before it resumes the graph | API test for each role |
| The owner approves their own contract | A rule in the API: owner and approver must differ | Unit test |
| The file changes after approval | Approvals are tied to `document_hash` | Upload a changed file and check that approval is asked again |
| Resuming another contract's run | The server finds the thread from the contract, and never accepts a thread ID from the browser | API test with two owners |
| Reading saved state directly | Separate database permissions, encryption, short storage | Permission test |

There is one gap to accept openly: planted text can still make the model miss a risk in a **low-value** contract, which then needs no approval. Decide with legal if that is acceptable, or send one in ten of those to a lawyer anyway.

---

## Milestones

*In this section*: six steps, each with something to prove. Don't start one until the last has passed.

| # | Build | It is done when |
|---|---|---|
| 1 | **The flow with no AI**: a fake checker, real tables, two approvals | Every path has a test, including "no", and answers in both orders |
| 2 | **Crash safety**: PostgreSQL checkpoints, outbox, lock | You kill the worker at each step, and a contract is still sent once |
| 3 | **Clause checks** with a real model | 95% of risks found on the marked set, and 100% real quotes |
| 4 | **People**: approval page, roles, reminders | Two lawyers use it for a week with old contracts |
| 5 | **Change safety**: versions, saved states in tests | You rename a step while runs are waiting, and all of them finish |
| 6 | **Gradual release**: one department, then all | Time to a decision drops, and nothing is sent without approval |

The first two milestones contain no AI. If the flow can lose a contract, better findings don't matter.

**If you are building this to learn,** use public contracts, mark ten yourself, and do milestones 1, 2, 3 and 5. Milestone 5 is the one that few portfolios show.

---

## Failure drills

*In this section*: things to break on purpose. Write down what you expect first, then compare.

| Break this | Expected result |
|---|---|
| Kill the worker during the clause checks | It continues, and finished checks are not paid for again |
| Kill it just after writing to the outbox | The step runs again, and the key stops a second row |
| Legal and finance answer in the same second | Both answers count. The lock makes one wait |
| Legal approves version 1 and refuses version 2 | Version 2 is not sent. The old yes does not count |
| The same approval is sent twice | The second one is refused with a clear message |
| One clause check keeps failing | Its retries run out, and the contract goes to legal as "not checked". It never passes silently |
| Nobody answers for 5 days | Reminder on day 2, manager on day 5 |
| Deploy a renamed step | Your tests fail before the deploy does |
| Delete the checkpoints of a waiting run | You can restart the review from your own tables |

---

## Presenting it

*In this section*: how to explain the project in a review, a CV or an interview. Lead with the waiting, because that is the hard part.

**One paragraph:**

> I built a contract review service whose runs last up to ten days. Twelve checks run in parallel, two roles approve in any order, and code decides who must approve. Our own tables are the official record, and LangGraph's checkpoints only let a run continue. I can kill the worker at any step, or deploy a new version of the flow, and each contract is still sent exactly once.

Take care with "exactly once". The outbox makes sure you *ask* once for each key. The provider must also ignore a repeated key. Say so before the reviewer does.

**Bring these five things:** the architecture diagram, the table of two kinds of state, a recording of the kill test, the table of safe and unsafe changes, and your page on "why not a status column".

**Ways to extend it:** build the same flow with a status column and compare the code; add a round of negotiation with the supplier; move the clause checks to a cheaper model and prove that quality held.

---

## Interview questions

*In this section*: questions a reviewer is likely to ask, with short model answers.

**Q1.** Why LangGraph, and not a status column in a table?

<details><summary>Answer</summary>

For a straight line with one approval, I would use the status column. Here, twelve checks run in parallel and join, two people answer in any order, and a crash in the middle should not repeat finished model calls. LangGraph gives me that, and I would otherwise write it myself. I still keep the official record in my own tables, so replacing LangGraph would not touch approvals or reports.
</details>

**Q2.** A contract has been waiting for eight days. You deploy a version that renames the approval step. What happens?

<details><summary>Answer</summary>

The saved run points to a step name that no longer exists. In version 1.3.5 the resume simply ends: no error, and the approval is lost. That is worse than a crash, because nobody is told. I avoid it by saving a graph version with each run and keeping the old graph until no run uses it. I also keep saved states from older versions in the tests and resume them in the new code, so this fails in the build and not in production.
</details>

**Q3.** How do you guarantee that a contract is not sent for signature twice?

<details><summary>Answer</summary>

LangGraph may run a step again after a crash, so I assume every step can repeat. The step only writes a row to an outbox, with a key made from the contract and the document hash, and the database refuses a second row with that key. A separate worker sends it, and gives the provider the same key. The remaining risk is a provider that ignores the key, so I would check its status before I retry.
</details>

**Q4.** The twelve parallel checks cost four times your estimate. Why?

<details><summary>Answer</summary>

Probably the cache. All twelve requests start together, so none finds the contract in the cache, and each pays to write it. I would confirm that from the cached token counts. Then I would run one check first and fan out the rest, with the contract at the start of the prompt. That takes a little longer, and for this job nobody is waiting on the screen.
</details>

**Q5.** Who is responsible if the service misses a dangerous clause?

<details><summary>Answer</summary>

The company, so I design for it. The service tells lawyers what it checked, what it found and what it did not check, with quotes. It never says that a contract is safe. We agree on the target with legal, measure misses on marked contracts, and sample contracts that went through without review. If a miss happens, we add it to the test set and look for similar ones in past contracts.
</details>

---

## Navigation

**Previous:** [LangGraph 3: Multi-agent, testing and production](./03-multi-agent-and-production.md)

**Next:** [Vector Databases 1: Choosing one, and your first search](../03-vector-databases/01-choosing-and-first-search.md)

**Up:** [Frameworks & Tools](../index.md)

**Related:** [LangChain staff project](../01-langchain/04-staff-project.md) · [Durable workers in the production runbook](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md#durable-agent-workers) · [Agent architecture](../../cca-f-master-guide/09-agent-architecture.md) · [Portfolio projects](../../ai-engineering-architecture/19-portfolio-projects-and-staying-current.md)

---

## Further reading

*In this section*: sources for the harder parts of the project.

- [LangGraph: interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts)
- [LangGraph: backward compatibility](https://docs.langchain.com/oss/python/langgraph/backward-compatibility)
- [Transactional outbox pattern](https://microservices.io/patterns/data/transactional-outbox.html)
- [Temporal documentation](https://docs.temporal.io/), to compare for decision 2
- [CUAD: a public dataset of contracts with marked clauses](https://www.atticusprojectai.org/cuad)
