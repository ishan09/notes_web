# LangGraph 2: Persistence and Interrupts

> **Before You Start**: read [LangGraph 1: Graphs and state](./01-graphs-and-state.md) first. This page uses its ideas of state, nodes, edges and reducers, and its `invoices.py` file. It also helps to know:
> - [idempotency](../../ai-glossary.md#idempotency): doing something twice has the same effect as doing it once
> - [durable agent workers](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md#durable-agent-workers), which builds the same idea by hand

**What you will be able to do after this page**

- Save a graph's progress in PostgreSQL, and continue after an error, a restart or a killed process.
- Say exactly which code runs twice after a crash, and make sure a payment does not.
- Pause for a person, check their answer, and continue days later in another process.
- Stop double clicks and two runs on the same thread from doing harm.
- Change graph code while old runs are still waiting.
- Decide what may go into state, how to protect it, and when to delete it.

**How to read this page**: read the first seven sections in order. They build up to a test that kills a real process just after it pays. The later sections can be read alone. If you already use LangGraph in production, go straight to [the kill test](#the-kill-test-pay-once), [two runs on one thread](#two-runs-on-one-thread) and [changing code while runs are waiting](#changing-code-while-runs-are-waiting).

The examples were run in December 2026 with Python 3.13, `langgraph` 1.3.5, `langgraph-checkpoint` 4.4.1, `langgraph-checkpoint-postgres` 3.3.0, `langgraph-checkpoint-sqlite` 3.2.0 and PostgreSQL 16. Nothing on this page calls a model, because saving and pausing work the same with or without one. The database, the crashes and the killed processes are real. The bank is a local stand-in: a table called `payments`.

---

## Table of Contents

1. [The words you need](#the-words-you-need)
2. [The invoice graph](#the-invoice-graph)
3. [Looking at saved state](#looking-at-saved-state)
4. [Choosing a checkpointer](#choosing-a-checkpointer)
5. [Continuing after a failure](#continuing-after-a-failure)
6. [What runs twice](#what-runs-twice)
7. [The kill test: pay once](#the-kill-test-pay-once)
8. [Durability modes](#durability-modes)
9. [Pausing for a person](#pausing-for-a-person)
10. [Several questions at once](#several-questions-at-once)
11. [Reminders and deadlines](#reminders-and-deadlines)
12. [Two runs on one thread](#two-runs-on-one-thread)
13. [Changing code while runs are waiting](#changing-code-while-runs-are-waiting)
14. [Time travel: replay and fork](#time-travel-replay-and-fork)
15. [What to put in state](#what-to-put-in-state)
16. [Encryption and deleting old threads](#encryption-and-deleting-old-threads)
17. [Memory across threads](#memory-across-threads)
18. [LangGraph, Temporal or your own table](#langgraph-temporal-or-your-own-table)
19. [Common mistakes](#common-mistakes)
20. [Interview questions](#interview-questions)

---

## The words you need

*In this section*: four words that the rest of the page depends on.

| Word | Meaning |
|---|---|
| **Checkpoint** | A saved copy of the state, plus which nodes run next. LangGraph makes one after every step |
| **Step** | One round of the graph. Nodes that run in parallel belong to the same step. The docs call it a *super-step* |
| **Thread** | One saved history, found by its `thread_id`. For us, one invoice is one thread |
| **[Checkpointer](../../ai-glossary.md#checkpointer)** | The object that writes checkpoints to memory, SQLite or PostgreSQL |

Every checkpoint also has a `checkpoint_id`. You normally give only the `thread_id`, and LangGraph uses the newest checkpoint. Give a `checkpoint_id` too, and you start from that older point.

---

## The invoice graph

*In this section*: the one graph that all later examples use. It checks an invoice, asks a person if it is large, and pays it.

```python title="invoice_graph.py"
from typing import TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import interrupt
from pydantic import BaseModel

import invoices
from invoices import Invoice


class Approval(BaseModel):
    """The answer we expect from the approval page."""
    approved: bool
    approver: str


class State(TypedDict, total=False):
    invoice_id: str
    invoice: Invoice
    status: str
    approver: str


def check_order(state: State):
    return {"status": invoices.check(state["invoice"])}


def ask_approver(state: State):
    question = {"invoice_id": state["invoice_id"], "total_cents": state["invoice"].total_cents}
    answer = interrupt(question, response_schema=Approval)      # stops here until a person answers
    return {"status": "approved" if answer.approved else "rejected", "approver": answer.approver}


def route(state: State):
    if state["status"] in ("ok", "approved"):
        return "pay_invoice"
    return "ask_approver" if state["status"] == "needs_approval" else END


def build_graph(checkpointer, pay=invoices.pay):
    def pay_invoice(state: State):
        pay(f"invoice:{state['invoice_id']}", state["invoice"].total_cents)
        return {"status": "paid"}

    builder = StateGraph(State)
    builder.add_node(check_order)
    builder.add_node(ask_approver)
    builder.add_node(pay_invoice)
    builder.add_edge(START, "check_order")
    builder.add_conditional_edges("check_order", route, ["pay_invoice", "ask_approver", END])
    builder.add_conditional_edges("ask_approver", route, ["pay_invoice", END])
    builder.add_edge("pay_invoice", END)
    return builder.compile(checkpointer=checkpointer)


def sample(invoice_id: str, total_cents: int = 90_000) -> State:
    return {"invoice_id": invoice_id,
            "invoice": Invoice(supplier="Nordic Paper", order_number="PO-7", total_cents=total_cents)}
```

Three choices matter later:

- The payment is **alone in its own node**. Nothing else is repeated if that node runs again.
- The payment has a **key** made from the invoice ID. `invoices.pay` from page 1 ignores a key that it has already seen.
- The checkpointer and the `pay` function are **passed in**, so a test can use memory and production can use PostgreSQL.

---

## Looking at saved state

*In this section*: read the newest checkpoint, list the older ones, and correct the state by hand.

```python title="look_at_state.py"
from langgraph.checkpoint.memory import InMemorySaver

from invoice_graph import build_graph, sample

graph = build_graph(InMemorySaver())
thread = {"configurable": {"thread_id": "invoice:INV-1"}}
graph.invoke(sample("INV-1"), thread)

now = graph.get_state(thread)
print("status:", now.values["status"], "| next:", now.next)

for old in graph.get_state_history(thread):       # newest first
    print(old.metadata["step"], old.next, old.values.get("status"))
```

It prints:

```text
status: paid | next: ()
2 () paid
1 ('pay_invoice',) ok
0 ('check_order',) None
-1 ('__start__',) None
```

Read it from the bottom up. Step -1 is the input, before anything ran. An empty `next` means the graph has finished.

`get_state` returns a snapshot. These fields are the useful ones:

| Field | What it tells you |
|---|---|
| `values` | The state |
| `next` | Which nodes are waiting to run |
| `interrupts` | Questions waiting for a person |
| `tasks` | Each node of the current step, with its error or result |
| `config` | The `thread_id` and `checkpoint_id` of this snapshot |

### Correcting the state

`update_state` adds a new checkpoint with your change. It does not edit the old one, so the history stays complete. Here a person fixes a total that was read wrongly while the invoice waits for approval:

```python title="correct_state.py"
from langgraph.checkpoint.memory import InMemorySaver

from invoice_graph import build_graph, sample

graph = build_graph(InMemorySaver())
thread = {"configurable": {"thread_id": "invoice:INV-2"}}
graph.invoke(sample("INV-2", 110_000), thread)                 # really 11,000: a reading mistake
print("waiting at:", graph.get_state(thread).next)

fixed = sample("INV-2", 11_000)["invoice"]
graph.update_state(thread, {"invoice": fixed}, as_node="__start__")    # as if it were new input
print("now at:", graph.get_state(thread).next)

print(graph.invoke(None, thread)["status"])                    # checked again, no approval needed
```

It prints `waiting at: ('ask_approver',)`, then `now at: ('check_order',)`, then `paid`.

`as_node` says which node the change pretends to come from, and that decides **what runs next**. With `as_node="__start__"` the check runs again. With `as_node="check_order"` the graph would keep the old "needs approval" result and only choose the route again. Always give `as_node`, and look at `next` afterwards. Your update also goes through the reducers, so on a list with `operator.add` it appends instead of replacing.

---

## Choosing a checkpointer

*In this section*: which one to use, and a correct PostgreSQL setup for normal and async code.

| Checkpointer | Use it for | Do not use it for |
|---|---|---|
| `InMemorySaver` | Tests | Anything that must survive a restart |
| `SqliteSaver` | A tool on one computer | Several servers, or many writes at once |
| `PostgresSaver` | Production | |

Install the packages and start a local database for the examples:

```bash
pip install "langgraph==1.3.5" "langgraph-checkpoint-postgres==3.3.0" "langgraph-checkpoint-sqlite==3.2.0" "psycopg[binary,pool]" pycryptodome
docker run -d --rm --name notes-pg -p 5432:5432 -e POSTGRES_PASSWORD=local postgres:16
export DATABASE_URL=postgresql://postgres:local@localhost:5432/postgres
```

A web server handles many requests at once, so give the checkpointer a **pool** of connections:

```python title="db.py"
import os
import time

import psycopg
from langgraph.checkpoint.postgres import PostgresSaver
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

URL = os.environ["DATABASE_URL"]          # postgresql://user:password@host:5432/name
OPTIONS = {"autocommit": True, "prepare_threshold": 0, "row_factory": dict_row}


def open_pool() -> ConnectionPool:
    return ConnectionPool(URL, min_size=1, max_size=10, kwargs=OPTIONS)


def setup(pool: ConnectionPool) -> None:
    """Create the tables. Run it once when you deploy. The lock makes two at the same time safe."""
    with psycopg.connect(URL, autocommit=True) as connection:
        while not connection.execute("SELECT pg_try_advisory_lock(4201)").fetchone()[0]:
            time.sleep(0.2)
        PostgresSaver(pool).setup()
        connection.execute("""CREATE TABLE IF NOT EXISTS payments (
            payment_key text UNIQUE, reference text NOT NULL, amount_cents bigint NOT NULL)""")


def pay(key: str | None, amount_cents: int, reference: str | None = None) -> bool:
    """Our stand-in bank. It ignores a key it has already seen. With no key, it always pays."""
    with psycopg.connect(URL) as connection:
        done = connection.execute(
            "INSERT INTO payments VALUES (%s, %s, %s) ON CONFLICT (payment_key) DO NOTHING",
            (key, reference or key, amount_cents))
        return done.rowcount == 1


def times_paid(reference: str) -> int:
    with psycopg.connect(URL) as connection:
        return connection.execute(
            "SELECT count(*) FROM payments WHERE reference = %s", (reference,)).fetchone()[0]
```

Three details are easy to miss:

- **Keep the connection options.** Without `autocommit=True`, `setup()` fails, because PostgreSQL cannot build its indexes inside a transaction. The other two are the values that LangGraph uses itself.
- **`setup()` creates and updates the tables.** Run it again when you upgrade the package. Do it in the deploy step, so that your web server does not need permission to change tables.
- **The lock in `setup` asks again and again instead of waiting.** Our first version used `pg_advisory_lock`, which waits. Four processes starting on an empty database then hung forever: `setup()` builds an index that waits for all running statements, and those statements were waiting for the lock.

Now run the graph with one pool, close it, and read the result with another:

```python title="postgres_run.py"
from uuid import uuid4

from langgraph.checkpoint.postgres import PostgresSaver

import db
from invoice_graph import build_graph, sample

invoice_id = f"INV-{uuid4()}"
thread = {"configurable": {"thread_id": f"invoice:{invoice_id}"}}

with db.open_pool() as pool:
    db.setup(pool)
    build_graph(PostgresSaver(pool), db.pay).invoke(sample(invoice_id), thread)

with db.open_pool() as pool:                      # like a new process: nothing left in memory
    saved = build_graph(PostgresSaver(pool), db.pay).get_state(thread)
    print(saved.values["status"], saved.values["invoice"].total_cents)      # paid 90000
```

In async code, use the async checkpointer and the `a...` methods. The normal `PostgresSaver` does not work with `ainvoke`:

```python title="async_run.py"
import asyncio
from uuid import uuid4

from langgraph.checkpoint.postgres.aio import AsyncPostgresSaver
from psycopg_pool import AsyncConnectionPool

import db
from invoice_graph import build_graph, sample


async def main():
    with db.open_pool() as pool:
        db.setup(pool)
    async with AsyncConnectionPool(db.URL, kwargs=db.OPTIONS) as pool:
        graph = build_graph(AsyncPostgresSaver(pool), db.pay)
        invoice_id = f"INV-{uuid4()}"
        thread = {"configurable": {"thread_id": f"invoice:{invoice_id}"}}
        await graph.ainvoke(sample(invoice_id), thread)
        print((await graph.aget_state(thread)).values["status"])            # paid


asyncio.run(main())
```

Keep a `thread_id` under 255 characters, and **build it on the server**. If the browser can send any thread ID, one customer can open another customer's saved state.

---

## Continuing after a failure

*In this section*: how to retry a failed run without repeating the work that succeeded.

To continue a run, call `invoke` with `None` as the input and the same thread. `None` means "nothing new, carry on from the last checkpoint".

This example has two checks running in parallel. One works, and the other fails the first time:

```python title="resume_failure.py"
import operator
import time
from typing import Annotated, TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph


class State(TypedDict, total=False):
    supplier: str
    findings: Annotated[list[str], operator.add]


calls = []


def check_tax_number(state: State):
    calls.append("tax")
    return {"findings": ["tax number ok"]}


def check_bank_account(state: State):
    time.sleep(0.2)                       # the tax check finishes first
    calls.append("bank")
    if calls.count("bank") == 1:
        raise ConnectionError("bank service is down")
    return {"findings": ["bank account ok"]}


graph = (StateGraph(State).add_node(check_tax_number).add_node(check_bank_account)
         .add_edge(START, "check_tax_number").add_edge(START, "check_bank_account")
         .compile(checkpointer=InMemorySaver()))
thread = {"configurable": {"thread_id": "supplier-1"}}

try:
    graph.invoke({"supplier": "Nordic Paper"}, thread)
except ConnectionError as error:
    print("failed:", error, "| still to do:", graph.get_state(thread).next)

print(graph.invoke(None, thread)["findings"])
print(calls)
```

It prints:

```text
failed: bank service is down | still to do: ('check_bank_account',)
['bank account ok', 'tax number ok']
['tax', 'bank', 'bank']
```

The tax check ran once. Its result was saved as a **pending write**: the output of a finished node, kept while the rest of its step is not finished. After the resume, only the failed node ran again.

The `sleep` is there for a reason. We first ran this without it, so both nodes ended at almost the same moment. In one run out of eight, the tax result was lost and the tax check ran again. So a node that is **still finishing** when its neighbour fails may also run twice.

What you pass to `invoke` changes everything:

| Call | What happens |
|---|---|
| `invoke(None, thread)` | Continues from where it stopped |
| `invoke(new_input, thread)` | Starts again from `START`, on top of the saved state |
| `invoke(Command(resume=...), thread)` | Answers a waiting question |
| `invoke(None, thread)` on a finished thread | Runs nothing, and returns the final state |

A common bug is a job queue that retries with the original input. The graph then starts from the beginning. In the retry code, check `get_state(thread).next` first. If it has something in it, pass `None`.

For a short network problem, let `RetryPolicy` on the node try again inside the same run. Page 1 covers it. Use `invoke(None, ...)` when the run itself has ended.

---

## What runs twice

*In this section*: the one rule to remember, and four ways to live with it.

**A node always restarts from its first line.** LangGraph saves between nodes, not between lines. If the process stops on line 9 of a node, lines 1 to 8 run again.

| Situation | What runs again |
|---|---|
| The node failed or the process died inside it | The whole node |
| The node paused with `interrupt()` | The whole node, up to and past the pause |
| Another node in the same step failed | The failed one, and sometimes one that was still finishing |
| The node finished and its result was saved | Nothing |

So for each node, ask: "What if this ran twice?" Reading a database is fine. Sending an email is annoying. Paying is a real loss.

1. **One side effect for each node.** A side effect is anything the outside world notices: a payment, an email, a new record. Put it alone in a node.
2. **Give it an idempotency key**, made from your own data, such as `invoice:INV-7`. Do not make the key with `uuid4()` or the time inside the node, because the second run would make a different key.
3. **If the other system has no keys**, ask it first: "Is there already a payment for INV-7?" This is weaker, because two runs can ask at the same moment. Write the reference into the payment itself, so that you can search for it.
4. **Use `@task` for several steps inside one node.** The result of a finished task is saved, and is reused when the node restarts.

```python title="task_steps.py"
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.func import task
from langgraph.graph import START, StateGraph

calls = []


@task
def download(url: str) -> str:
    calls.append("download")
    return "invoice text"


@task
def translate(text: str) -> str:
    calls.append("translate")
    if calls.count("translate") == 1:
        raise ConnectionError("translation service is down")
    return text.upper()


class State(TypedDict, total=False):
    url: str
    text: str


def prepare(state: State):
    original = download(state["url"]).result()
    return {"text": translate(original).result()}


graph = StateGraph(State).add_node(prepare).add_edge(START, "prepare").compile(checkpointer=InMemorySaver())
thread = {"configurable": {"thread_id": "doc-1"}}
try:
    graph.invoke({"url": "https://example.com/inv.pdf"}, thread)
except ConnectionError:
    pass
print(graph.invoke(None, thread)["text"], calls)      # INVOICE TEXT ['download', 'translate', 'translate']
```

The download ran once. But a task has the same small gap as a node: if the process dies after the work and before the save, the task runs again. **`@task` saves time and money. It does not replace the key.** Also call tasks in the same order every time, because LangGraph matches saved results by order.

---

## The kill test: pay once

*In this section*: kill a real process between paying and saving, then continue in a new one. This is the test to copy into your own project.

An exception is a gentle failure, because Python still runs your cleanup code. A real crash is not gentle: the server loses power, or the system kills the process for using too much memory. `SIGKILL` behaves like that. No cleanup runs at all.

The dangerous moment is short, but real:

```mermaid
sequenceDiagram
    participant W1 as Worker 1
    participant B as Bank
    participant D as Database
    participant W2 as Worker 2
    W1->>D: checkpoint: next is pay_invoice
    W1->>B: pay
    B-->>W1: paid
    Note over W1: killed here
    W2->>D: read checkpoint
    D-->>W2: next is pay_invoice
    W2->>B: pay again
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Worker 1 | The first process, which is killed |
| Bank | The system that moves the money. In our test, the `payments` table |
| Database | PostgreSQL with the checkpoints |
| Worker 2 | A new process that continues the same thread |
| pay again | The second request. The key decides whether money moves twice |

The worker is a small script. It can crash on purpose, and it can leave out the key:

```python title="crash_worker.py"
"""python crash_worker.py INVOICE_ID start|resume with_key|no_key [crash]"""
import os
import signal
import sys

from langgraph.checkpoint.postgres import PostgresSaver

import db
from invoice_graph import build_graph, sample

invoice_id, action, key_mode = sys.argv[1:4]
crash = "crash" in sys.argv


def pay(key: str, amount_cents: int) -> bool:
    paid = db.pay(key if key_mode == "with_key" else None, amount_cents, reference=key)
    print(f"  asked the bank to pay: {'money moved' if paid else 'already paid'}", flush=True)
    if crash:
        os.kill(os.getpid(), signal.SIGKILL)        # dies here: the node never finishes
    return paid


thread = {"configurable": {"thread_id": f"invoice:{invoice_id}"}}
with db.open_pool() as pool:
    graph = build_graph(PostgresSaver(pool), pay)
    result = graph.invoke(sample(invoice_id) if action == "start" else None, thread, durability="sync")
    print("  finished:", result["status"], flush=True)
```

The test starts it, lets it die, and starts it again:

```python title="crash_test.py"
import signal
import subprocess
import sys
from uuid import uuid4

import db


def worker(*arguments: str) -> int:
    return subprocess.run([sys.executable, "crash_worker.py", *arguments]).returncode


with db.open_pool() as pool:
    db.setup(pool)

for key_mode, expected in (("with_key", 1), ("no_key", 2)):
    print(key_mode, flush=True)
    invoice_id = f"INV-{uuid4()}"
    assert worker(invoice_id, "start", key_mode, "crash") == -signal.SIGKILL
    assert worker(invoice_id, "resume", key_mode) == 0
    paid = db.times_paid(f"invoice:{invoice_id}")
    print(f"  payments in the bank: {paid}", flush=True)
    assert paid == expected
```

The result:

```text
with_key
  asked the bank to pay: money moved
  asked the bank to pay: already paid
  finished: paid
  payments in the bank: 1
no_key
  asked the bank to pay: money moved
  asked the bank to pay: money moved
  finished: paid
  payments in the bank: 2
```

Look carefully at what happened:

- **LangGraph asked the bank twice in both cases.** The checkpointer cannot know that the payment worked, because the process died before it could say so.
- **The key made it safe**, not the checkpointer. The bank saw the same key and moved no money.
- **Without the key, everything looks fine.** The graph says "paid", there is no error in any log, and the supplier has been paid twice.

No checkpointer setting fixes this. LangGraph runs each node **at least once**. "Exactly once" comes from "at least once" plus a key on the other side.

One thing is still missing: somebody must start worker 2. LangGraph the library does not watch for dead workers. You need a job queue that gives the job to another worker, or a scheduled job that looks for unfinished work. The [durable worker chapter](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md#durable-agent-workers) shows one.

---

## Durability modes

*In this section*: when checkpoints are written, and what each choice can lose.

| Mode | When it saves | What a killed process can lose |
|---|---|---|
| `"exit"` | Only when the run ends, fails with an exception, or pauses | Everything since the run started |
| `"async"` (default) | In the background, while the next step runs | The last save or so, if it was not finished |
| `"sync"` | Before the next step starts | Only the step that was running |

This test kills a process in the third of three nodes, once for each mode:

```python title="durability.py"
import os
import signal
import subprocess
import sys
import time
from typing import TypedDict

from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.graph import START, StateGraph


class State(TypedDict, total=False):
    done: str


def third(state: State):
    if "crash" in sys.argv:
        time.sleep(0.5)                             # gives "async" time to finish its save
        os.kill(os.getpid(), signal.SIGKILL)
    return {"done": "third"}


builder = StateGraph(State)
builder.add_sequence([("first", lambda s: {"done": "first"}), ("second", lambda s: {"done": "second"}),
                      ("third", third)])
builder.add_edge(START, "first")

if "crash" in sys.argv:                             # the process that dies
    mode = sys.argv[1]
    with SqliteSaver.from_conn_string("runs.db") as saver:
        builder.compile(checkpointer=saver).invoke({}, {"configurable": {"thread_id": mode}}, durability=mode)
else:                                               # the test
    for mode in ("exit", "async", "sync"):
        subprocess.run([sys.executable, __file__, mode, "crash"])
        with SqliteSaver.from_conn_string("runs.db") as saver:
            state = builder.compile(checkpointer=saver).get_state({"configurable": {"thread_id": mode}})
            print(mode, "->", state.next or "nothing was saved")
```

It prints:

```text
exit -> nothing was saved
async -> ('third',)
sync -> ('third',)
```

With `"exit"` the thread does not exist. Calling `invoke(None, ...)` on it raises `EmptyInputError`, so you would have to start from the beginning with the original input. In this test `"async"` had half a second to finish its save. Without that time, it can be one step behind.

**How to choose**: use `"sync"` for work with side effects. The save takes a few milliseconds, and a model call takes seconds. Use `"async"` for chats, where repeating one step is harmless. Use `"exit"` for short runs that are cheap to repeat.

---

## Pausing for a person

*In this section*: stop the graph, show a question, and continue with the answer, even in another process weeks later.

`interrupt(value)` stops the run and saves it. The value goes to the caller. Later, `Command(resume=answer)` continues, and `interrupt` returns that answer. No process waits in between: the paused run is just rows in the database.

```python title="approval.py"
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command
from pydantic import ValidationError

from invoice_graph import build_graph, sample

graph = build_graph(InMemorySaver())
thread = {"configurable": {"thread_id": "invoice:INV-3"}}

paused = graph.invoke(sample("INV-3", 110_000), thread, version="v2")
print("question:", paused.interrupts[0].value)

try:
    graph.invoke(Command(resume={"approved": "perhaps"}), thread)
except ValidationError as error:
    print("bad answer:", error.error_count(), "problems | still waiting:", graph.get_state(thread).next)

answer = {"approved": True, "approver": "eva@shop.example"}
print(graph.invoke(Command(resume=answer), thread)["status"])
```

It prints:

```text
question: {'invoice_id': 'INV-3', 'total_cents': 110000}
bad answer: 2 problems | still waiting: ('ask_approver',)
paid
```

- `version="v2"` returns an object with `.value` and `.interrupts`. Without it, you get a dictionary, and the questions are under the key `"__interrupt__"`.
- `response_schema=Approval` checks the answer and turns it into an `Approval` object. A wrong answer raises `ValidationError`, nothing is saved, and the question can be answered again. This needs `langgraph` 1.2.12 or newer. If you pass a plain JSON Schema dictionary instead of a class, LangGraph shows it to the client but does **not** check the answer.
- **The schema checks the shape, not the person.** Your server must check that the user is logged in and may approve this amount. Fill in `approver` from the login. Never take it from the form.

### Code before the pause runs again

When the answer arrives, the node starts from its first line. So this sends two emails:

```python title="email_twice.py"
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph
from langgraph.types import Command, interrupt

emails = []


class State(TypedDict, total=False):
    answer: str


def ask(state: State):
    emails.append("please approve")               # runs on the pause AND on the answer
    return {"answer": interrupt("approve?")}


graph = StateGraph(State).add_node(ask).add_edge(START, "ask").compile(checkpointer=InMemorySaver())
thread = {"configurable": {"thread_id": "1"}}
graph.invoke({}, thread)
graph.invoke(Command(resume="yes"), thread)
print("emails sent:", len(emails))                # 2
```

Send the email from its own node, **before** the node that pauses. Then it is sent once.

Three more rules for `interrupt`:

- **Do not catch it.** It works by raising a special exception. A bare `except Exception:` around it swallows the pause, and the graph runs on without an answer.
- **Do not resume with `None` or `{}`.** On this version, `None` crashes with `UnboundLocalError`, and `{}` is ignored, so the graph asks again. `False` works. An object such as `{"approved": False}` is clearest.
- **Send simple values**: text, numbers, lists and dictionaries. The question travels to a web page as JSON.

---

## Several questions at once

*In this section*: two people approve in parallel, in any order, and one node asks two questions.

When parallel nodes pause, each question has its own `id`. Answer with a dictionary from ID to answer. This is how to wait for finance and legal together:

```python title="two_approvers.py"
import operator
from typing import Annotated, TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph
from langgraph.types import Command, interrupt


class State(TypedDict, total=False):
    approvals: Annotated[list[str], operator.add]


def finance(state: State):
    return {"approvals": [f"finance: {interrupt({'team': 'finance'})}"]}


def legal(state: State):
    return {"approvals": [f"legal: {interrupt({'team': 'legal'})}"]}


def decide(state: State):
    print("all answers:", state["approvals"])


graph = (StateGraph(State).add_node(finance).add_node(legal).add_node(decide)
         .add_edge(START, "finance").add_edge(START, "legal").add_edge(["finance", "legal"], "decide")
         .compile(checkpointer=InMemorySaver()))
thread = {"configurable": {"thread_id": "contract-1"}}
graph.invoke({}, thread)


def answer(team: str, text: str) -> None:
    waiting = {item.value["team"]: item.id for item in graph.get_state(thread).interrupts}
    graph.invoke(Command(resume={waiting[team]: text}), thread)
    print("still waiting for:", [item.value["team"] for item in graph.get_state(thread).interrupts])


try:
    graph.invoke(Command(resume="yes"), thread)       # whose answer is this?
except RuntimeError as error:
    print("refused:", str(error)[:46])
answer("legal", "yes")
answer("finance", "yes")
```

It prints:

```text
refused: When there are multiple pending interrupts, yo
still waiting for: ['finance']
all answers: ['finance: yes', 'legal: yes']
still waiting for: []
```

Legal answered first, and `decide` waited for both. Always answer by `id`, even when there is only one question today. Then a second question added next month cannot receive the wrong answer.

If **one node** calls `interrupt` twice, the questions come one after the other. The saved answers are matched **by order**: the first answer goes to the first call. So never put an `interrupt` inside an `if` that can change between runs, and never reorder the calls while threads are waiting. One question for each node is safer.

---

## Reminders and deadlines

*In this section*: what happens when nobody answers. The short version: nothing, forever.

A paused graph has no clock. LangGraph will not remind anyone, and a `timeout` on a node limits running time, not waiting time. The deadline belongs in your own table, with a scheduled job that reads it:

```sql
CREATE TABLE approvals (
    thread_id    text NOT NULL,
    interrupt_id text NOT NULL,
    approver     text NOT NULL,
    due_at       timestamptz NOT NULL,
    reminded_at  timestamptz,
    answered_at  timestamptz,
    PRIMARY KEY (thread_id, interrupt_id)
);

-- every hour: who needs a reminder?
SELECT thread_id, approver FROM approvals
WHERE answered_at IS NULL AND reminded_at IS NULL AND due_at < now() + interval '1 day';
```

When the run pauses, your code writes a row. When the deadline passes, the job makes a normal decision and sends it as an answer, such as `{"approved": False, "approver": "system:deadline"}`. The graph needs no special case, and the reason is recorded.

This table also answers questions that checkpoints answer badly, such as "What is waiting for Eva?" The library has no search over thread state, so keep the list of work in your own table, and use the checkpoint only to continue the run.

---

## Two runs on one thread

*In this section*: the most common cause of strange bugs. Someone clicks twice, or sends new input while the graph is paused.

**LangGraph does not lock a thread.** We tested two threads of Python code sending the same approval at the same time. Both continued, and the payment node ran twice. The key would save the payment, but not everything has a key.

**New input while paused** is not refused either. The graph starts again from `START`, the old question is dropped, and a new one appears with a new `id`. If the approval page still shows the old question, Eva may approve an amount she never saw.

Both problems have one fix. Take a lock for the thread, then check that the question is still the one the person saw:

```python title="safe_run.py"
from contextlib import contextmanager

import psycopg
from langgraph.types import Command

import db


class Busy(Exception):
    """Another run is using this thread. Return HTTP 409."""


class OutOfDate(Exception):
    """The question was already answered or replaced. Reload the page."""


@contextmanager
def only_one_run(thread_id: str):
    with psycopg.connect(db.URL, autocommit=True) as connection:
        got_it = connection.execute(
            "SELECT pg_try_advisory_lock(hashtextextended(%s, 0))", (thread_id,)).fetchone()[0]
        if not got_it:
            raise Busy(thread_id)
        yield            # closing the connection releases the lock, even after a crash


def start(graph, thread_id: str, new_input: dict):
    thread = {"configurable": {"thread_id": thread_id}}
    with only_one_run(thread_id):
        if graph.get_state(thread).next:
            raise Busy(f"{thread_id} is not finished")
        return graph.invoke(new_input, thread, durability="sync")


def answer(graph, thread_id: str, interrupt_id: str, value: dict):
    thread = {"configurable": {"thread_id": thread_id}}
    with only_one_run(thread_id):
        if interrupt_id not in [item.id for item in graph.get_state(thread).interrupts]:
            raise OutOfDate(interrupt_id)
        return graph.invoke(Command(resume={interrupt_id: value}), thread, durability="sync")
```

```python title="double_click.py"
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.types import Command

import db
import safe_run
from invoice_graph import build_graph, sample

attempts = []


def slow_pay(key: str, amount_cents: int) -> bool:
    attempts.append(key)
    time.sleep(0.5)
    return db.pay(key, amount_cents)


def click_twice(action) -> list[str]:
    def one_click(_):
        try:
            return action()["status"]
        except (safe_run.Busy, safe_run.OutOfDate) as error:
            return type(error).__name__

    attempts.clear()
    with ThreadPoolExecutor(2) as clicks:
        return sorted(clicks.map(one_click, range(2)))


with db.open_pool() as pool:
    db.setup(pool)
    graph = build_graph(PostgresSaver(pool), slow_pay)
    yes = {"approved": True, "approver": "eva@shop.example"}

    plain = f"invoice:{uuid4()}"
    config = {"configurable": {"thread_id": plain}}
    graph.invoke(sample(plain, 110_000), config)
    print("no lock:", click_twice(lambda: graph.invoke(Command(resume=yes), config)), len(attempts), "attempts")

    safe = f"invoice:{uuid4()}"
    safe_run.start(graph, safe, sample(safe, 110_000))
    question = graph.get_state({"configurable": {"thread_id": safe}}).interrupts[0].id
    print("lock:", click_twice(lambda: safe_run.answer(graph, safe, question, yes)), len(attempts), "attempt")

    try:
        safe_run.answer(graph, safe, question, yes)       # Eva clicks again the next day
    except safe_run.OutOfDate:
        print("too late: already answered")
```

It prints:

```text
no lock: ['paid', 'paid'] 2 attempts
lock: ['Busy', 'paid'] 1 attempt
too late: already answered
```

Things to know before you copy it:

- The lock belongs to a **database connection**. Each running graph therefore holds one extra connection. If you connect through PgBouncer in transaction mode, this kind of lock does not work. Use a direct connection for it, or a `locked_until` column in your own table.
- `start` refuses new input when a run is unfinished. For a chat you may prefer to queue the message, or to cancel the old question first. Choose one on purpose.
- If a run crashed, `start` keeps refusing. That is correct: the thread must first be continued with `invoke(None, ...)`.

---

## Changing code while runs are waiting

*In this section*: an approval can wait for days, and you will deploy in that time. What breaks, tested.

LangGraph does not remember which version of your code started a thread. **An old thread continues with the new code.** We paused threads with one version, changed the graph, and continued:

| Change | What happened to the paused thread |
|---|---|
| Add a node after the paused one, or change edges | Works. The new route is used |
| Rename or remove the **paused node** | **No error. The answer is thrown away, and nothing runs** |
| Rename a state key | No error. The old value is not visible under the new name |
| Reorder two `interrupt` calls in one node, after the first answer | No error. The saved answer goes to the wrong question |

The second row is the dangerous one. The docs say that such a run fails. On 1.3.5 it did not fail for us. It ended quietly, as if the graph had finished:

```python title="renamed_node.py"
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph
from langgraph.types import Command, interrupt


class State(TypedDict, total=False):
    request: str
    answer: str


def ask(state: State):
    return {"answer": interrupt("approve?")}


def version(node_name: str, checkpointer):
    return StateGraph(State).add_node(node_name, ask).add_edge(START, node_name).compile(checkpointer=checkpointer)


saver = InMemorySaver()
old, new = version("ask", saver), version("ask_manager", saver)
thread = {"configurable": {"thread_id": "1"}}
old.invoke({"request": "buy a printer"}, thread)


def broken_by_deploy(old, new, thread_ids: list[str]) -> list[str]:
    """Run this before a deploy, with the thread IDs that are not finished."""
    configs = [{"configurable": {"thread_id": thread_id}} for thread_id in thread_ids]
    return [c["configurable"]["thread_id"] for c in configs if old.get_state(c).next != new.get_state(c).next]


print("old code sees:", old.get_state(thread).next)
print("new code sees:", new.get_state(thread).next)
print("would break:", broken_by_deploy(old, new, ["1"]))
print("result:", new.invoke(Command(resume="yes"), thread))
```

It prints:

```text
old code sees: ('ask',)
new code sees: ()
would break: ['1']
result: {'request': 'buy a printer'}
```

The manager said yes, and nobody bought a printer. The check in `safe_run.py` also protects you here: the new code sees no waiting question, so `answer` raises `OutOfDate` instead of losing the answer.

**Rules for a safe change**

1. **Add first, remove later.** Keep the old node name in the graph, and point it to the same function. Send new runs to the new name. Remove the old one when no thread waits there.
2. **New state keys are optional.** Read them with `state.get("currency", "EUR")`, because old threads do not have them.
3. **Rename a key in two deploys.** First write both and read either. Remove the old one after the old threads have finished.
4. **When the meaning changes, save a version.** Set `flow_version` in the first node, and choose the route from it. Old invoices then keep the old rules. This is a business decision, so ask who owns the process.
5. **Look before you deploy.** Get the unfinished threads from your own table, and compare what the old and the new code see, as above.

---

## Time travel: replay and fork

*In this section*: go back to an older checkpoint to study a bug, or to try another path.

**Replay** means running again from an old checkpoint. **Fork** means changing the state there first. Both add new checkpoints, and the old history stays.

```python title="time_travel.py"
from langgraph.checkpoint.memory import InMemorySaver

from invoice_graph import build_graph, sample

payments = []
graph = build_graph(InMemorySaver(), pay=lambda key, amount: payments.append((key, amount)))
thread = {"configurable": {"thread_id": "invoice:INV-4"}}
graph.invoke(sample("INV-4"), thread)

before_pay = next(s for s in graph.get_state_history(thread) if s.next == ("pay_invoice",))

graph.invoke(None, before_pay.config)                               # replay
print("after replay:", len(payments), "payments")

changed = {"invoice": sample("INV-4", 50_000)["invoice"]}
fork = graph.update_state(before_pay.config, changed, as_node="check_order")
graph.invoke(None, fork)                                            # fork
print("after fork:", payments[-1], len(payments), "payments")
```

It prints:

```text
after replay: 2 payments
after fork: ('invoice:INV-4', 50000) 3 payments
```

**A replay is not a simulation.** Every node after the checkpoint really runs: models are called, and money moves. This example uses a `pay` with no protection to show it. So study production bugs on a copy of the thread, in a test environment, with the outside systems replaced.

With the real `pay`, the key stops the replay, and it stops the fork too, although the amount is different. That is what you want: "INV-4 is paid" stays true whatever the graph does. A correction is a new payment, with its own key and its own approval.

If you go back to a point before a pause, the graph asks the question again. It does not reuse the old answer.

---

## What to put in state

*In this section*: what can be saved, a warning you will meet, and why less is better.

The default serializer (the code that turns state into bytes) handles text, numbers, lists, dictionaries, dates, UUIDs, dataclasses, Pydantic models and LangChain messages. It refuses live objects, with an error such as `TypeError: Type is not msgpack serializable`.

Database connections, API clients and open files are live objects. Create them outside the graph, or pass them in the runtime context.

**Your own classes and the warning.** Loading a saved object means creating it again from a class name in the database. Someone who can write to that database could name a dangerous class. So LangGraph warns when it loads a class of yours: `Deserializing unregistered type invoices.Invoice from checkpoint. This will be blocked in a future version`. You will see it when you run the examples on this page.

Set the environment variable `LANGGRAPH_STRICT_MSGPACK=true`, in tests **and** production. Then:

- Classes named in your state's type hints, such as `invoice: Invoice`, are allowed, and the warning goes away.
- A class hidden inside `Any` or a plain `dict` comes back as a **plain dictionary**, with only a log message. So put the real type in the hints.

Do not turn on `pickle_fallback=True`. Loading a pickle can run any code.

If you rename or move a saved class, old checkpoints still hold the old name. Plain dictionaries in state do not have this problem, which is a good reason to prefer them for runs that wait for weeks.

**Keep it small.** Each time a key changes, its new value is saved again. A 5 MB PDF in state that changes ten times is 50 MB for one thread. Store the file elsewhere, and keep its ID.

**Never put these in state**: passwords, API keys and login tokens. State is copied into every checkpoint, into traces and into debug output, and it stays there until you delete it.

---

## Encryption and deleting old threads

*In this section*: protect what you must save, and remove it on time. There is a gap in the built-in encryption that you should know about.

`EncryptedSerializer` encrypts values with AES before they reach the database. It needs the `pycryptodome` package. But look at what it leaves readable:

```python title="encrypted.py"
import os
from typing import TypedDict
from uuid import uuid4

from langgraph.checkpoint.postgres import PostgresSaver
from langgraph.checkpoint.serde.encrypted import EncryptedSerializer
from langgraph.graph import START, StateGraph

import db

TABLES = ("checkpoints", "checkpoint_blobs", "checkpoint_writes")


class State(TypedDict, total=False):
    iban: str                # a plain string at the top level
    bank: dict               # the same kind of data inside a dictionary


key = os.urandom(32)         # in production: from your secret store, always the same key
thread_id = f"secret-{uuid4()}"
thread = {"configurable": {"thread_id": thread_id}}

with db.open_pool() as pool:
    db.setup(pool)
    saver = PostgresSaver(pool, serde=EncryptedSerializer.from_pycryptodome_aes(key=key))
    graph = (StateGraph(State).add_node("noop", lambda state: {}).add_edge(START, "noop")
             .compile(checkpointer=saver))
    graph.invoke({"iban": "PLAIN-IBAN", "bank": {"iban": "NESTED-IBAN"}}, thread)

    with pool.connection() as connection:
        def rows() -> list:
            return [row for table in TABLES for row in
                    connection.execute(f"SELECT * FROM {table} WHERE thread_id = %s", (thread_id,))]

        print("top-level string readable:", "PLAIN-IBAN" in str(rows()))
        print("nested value readable:", "NESTED-IBAN" in str(rows()))
        saver.delete_thread(thread_id)
        print("rows after delete:", len(rows()))
```

It prints:

```text
top-level string readable: True
nested value readable: False
rows after delete: 0
```

`PostgresSaver` stores simple top-level values (text, numbers, true and false) directly in a JSON column, and that path skips the encryption. So:

- Put sensitive values **inside a dictionary or a model**, never in a top-level text field. Then check it with a test like this one.
- Thread IDs and metadata are not encrypted either. Do not use an email address as a thread ID.
- Turn on disk encryption and limit who can read the database. The serializer is an extra layer, not the only one.
- Losing the key means losing every paused run.

**Deleting.** Nothing is removed on its own. `delete_thread` removes all checkpoints of one thread. Decide a period for each kind of thread, for example 30 days after the invoice is closed, and run a nightly job over **your own table**, which knows what is closed. Do not delete by age alone, because an old thread may still wait for an approval.

Keep the business record (who approved, what was paid, when) in your own tables. You need it for years. The checkpoint is a working copy, not an audit log.

---

## Memory across threads

*In this section*: where to keep facts that belong to a customer or a supplier, not to one run.

A checkpointer remembers inside **one** thread. A **store** keeps facts for all threads, such as "Nordic Paper sends invoices in Swedish". You pass it with `compile(store=...)`, and a node reads it with `runtime.store.get(("suppliers", name), "language")`. Use `InMemoryStore` in tests and `PostgresStore` in production.

[LangChain 2](../01-langchain/02-agents-and-middleware.md) has a complete example. If you already have a `suppliers` table, use it. A store is useful for loose facts that have no table yet.

---

## LangGraph, Temporal or your own table

*In this section*: LangGraph is not the only way to survive a crash, and often not the simplest.

[Durable execution](../../ai-glossary.md#durable-execution) means that a program continues after a crash from its saved progress. Three common choices:

| | Your own table and a queue | LangGraph with PostgreSQL | Temporal |
|---|---|---|---|
| Best for | Two to five fixed steps | AI steps, branches, approvals, streaming | Long business processes across many services |
| Restarts dead work | Your queue does | **You must build it** | Yes |
| Timers and reminders | Your scheduler | Your scheduler | Built in |
| Old code versions | Your problem | Your problem | Has tools for it |
| Extra things to run | None | None beyond PostgreSQL | A Temporal server, or the paid cloud |
| Idempotency keys needed | Yes | Yes | Yes |

Look at the last row. No tool removes the need for a key on a payment.

**A simple way to choose**

- The process is "read, check, save": use a table with a `status` column and a queue.
- The model decides part of the route, people approve steps, and users watch it live: use LangGraph.
- The process lasts for weeks, has many timers, and involves several teams: use a workflow engine such as Temporal. It can start a LangGraph run as one of its steps.

---

## Common mistakes

*In this section*: a list to check your own code against.

| Mistake | What happens | Fix |
|---|---|---|
| Payment without a key | Paid twice after a crash, with no error | A key from your own data |
| Renaming a node while threads wait there | The answer is lost in silence | Add first, remove later |
| Key made with `uuid4()` inside the node | Every run has a new key | Build it from the invoice ID |
| Work before `interrupt()` in the same node | It runs twice | Move it to its own node |
| `except Exception` around `interrupt()` | The pause is swallowed | Catch only the errors you expect |
| No lock on the thread | A double click runs the node twice | `safe_run.py` |
| Replaying a production thread | Real payments and emails | Copy it to a test environment |

**Before production**

- [ ] The kill test runs in CI (your automatic tests), for every node with a side effect.
- [ ] Something restarts runs whose worker died.
- [ ] Every start and every answer goes through the lock.
- [ ] The server builds the thread ID and checks who may approve.
- [ ] `LANGGRAPH_STRICT_MSGPACK=true` is set.
- [ ] Each deploy checks the unfinished threads first.
- [ ] A job deletes closed threads after an agreed time.

---

## Interview questions

*In this section*: six questions, with answers you could say out loud.

**Q1.** What does a checkpointer give you, and what does it not give you?

<details><summary>Answer</summary>

It saves the state and the next nodes after every step, so I can continue after a crash, pause for a person, and look at the history. It doesn't make side effects happen exactly once, because a node can die after the payment and before the save. It also doesn't restart dead runs, lock a thread or send reminders. I add idempotency keys, a queue, a lock and a scheduled job for those.
</details>

**Q2.** A worker is killed just after it pays an invoice. What happens when the run continues?

<details><summary>Answer</summary>

The last checkpoint says that the payment node is next, so the whole node runs again and calls the bank a second time. If I send the same idempotency key, the bank answers "already paid" and no money moves. Without the key it pays twice, and the graph still reports success. I would prove it with a test that kills a real process at that line, resumes in a new one, and counts the payments.
</details>

**Q3.** Your approval emails are sent twice. Why?

<details><summary>Answer</summary>

Probably the email is sent in the same node as `interrupt()`, above it. When the person answers, the node starts from its first line, so the email goes out again. I would move the email to its own node before the pause. It could also be two runs on one thread, so I would check for a lock too.
</details>

**Q4.** You need to rename a node, and 300 invoices are waiting for approval in it. How do you do it?

<details><summary>Answer</summary>

I don't rename it in one step. If I do, the waiting threads can't find their node. In the version I tested, the answer was dropped without an error. I add the new name, keep the old one with the same function, and send only new runs to the new name. When my own table shows that no thread waits at the old name, I remove it. Before each deploy, I compare what the old and new code see for the unfinished threads.
</details>

**Q5.** When would you use the durability mode `"sync"`?

<details><summary>Answer</summary>

When a step is expensive or has a side effect, such as a payment process. Each checkpoint is written before the next step starts, so a crash repeats at most the step that was running. It costs a few milliseconds for each step, which is little next to a model call. The default, `"async"`, can lose the last save. `"exit"` loses the whole run if the process is killed. None of them replaces an idempotency key.
</details>

**Q6.** Would you choose LangGraph or Temporal for invoices?

<details><summary>Answer</summary>

It depends on what is hard. If the difficult part is AI steps, with branches, approvals and live progress, LangGraph with PostgreSQL is enough, and I add a queue and a scheduled job. If the difficult part is a process that lasts weeks, with many timers and services, I prefer Temporal, because it restarts work and handles timers. If it is three fixed steps, I would use a status column and a queue. All three need idempotency keys.
</details>

---

## Navigation

**Previous:** [LangGraph 1: Graphs and state](./01-graphs-and-state.md)

**Next:** [LangGraph 3: Multi-agent and production](./03-multi-agent-and-production.md)

**Related:** [Frameworks and tools](../index.md) · [LangGraph staff project](./04-staff-project.md) · [LangChain 2: Agents and middleware](../01-langchain/02-agents-and-middleware.md) · [Production runbook](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: the official pages behind this one. LangGraph changes quickly, so check them against the version you install.

- [LangGraph: Persistence](https://docs.langchain.com/oss/python/langgraph/persistence) and [checkpointers](https://docs.langchain.com/oss/python/langgraph/checkpointers)
- [LangGraph: Durable execution](https://docs.langchain.com/oss/python/langgraph/durable-execution)
- [LangGraph: Interrupts](https://docs.langchain.com/oss/python/langgraph/interrupts)
- [LangGraph: Time travel](https://docs.langchain.com/oss/python/langgraph/use-time-travel)
- [LangGraph: Backward compatibility](https://docs.langchain.com/oss/python/langgraph/backward-compatibility)
- [LangGraph: Stores](https://docs.langchain.com/oss/python/langgraph/stores)
- [PostgreSQL: Advisory locks](https://www.postgresql.org/docs/16/explicit-locking.html#ADVISORY-LOCKS)
- [Temporal: Workflows](https://docs.temporal.io/workflows)

**Practice**

- Add a second approver for invoices above 1,000,000 cents. Use parallel nodes, and answer in both orders.
- Pause an invoice, rename `ask_approver`, and send the answer through `safe_run.answer`. Then make the change safely with both names.
