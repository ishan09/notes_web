# LangGraph 1: Graphs and State

> **Before You Start**: this page teaches you to build a workflow as a graph: steps, shared state, branches, loops and parallel work. You need basic Python, including type hints. It helps to know:
> - [how to call a model with LangChain, and get structured output](../01-langchain/01-building-blocks.md)
> - [what an agent loop is](../01-langchain/02-agents-and-middleware.md)
> - [whether you need a framework at all](../index.md)

**What you will be able to do after this page**

- Explain what LangGraph gives you, and when a plain function is the better choice.
- Build a graph with nodes, edges and typed state, and predict the order in which it runs.
- Choose the right reducer, and fix the error you get when two nodes write the same key.
- Branch, loop with a safe exit, run work in parallel, and join the results.
- Write an agent loop by hand, so you know what `create_agent` does for you.
- Give each node its own retries, time limit, fallback and cache, and avoid the surprising defaults.

**How to read this page**: read it in order the first time, and run the examples. Later, use it as a how-to list. If you have time for only two sections, read [how a step works](#how-a-step-works) and [reducers](#reducers-how-updates-are-merged). Most LangGraph bugs come from those two ideas.

**Tested with** (December 2026): Python 3.13, `langgraph` 1.3.5, `langchain` 1.7.1, `langgraph-checkpoint` 4.4.1 and `langchain-anthropic` 1.9.2. The titled examples were run against a local stand-in for the Claude API that rejects the bad requests described on this page. They were not run against a live model, so your answers will be worded differently.

---

## Table of Contents

1. [What LangGraph is](#what-langgraph-is)
2. [When to use it, and when not](#when-to-use-it-and-when-not)
3. [Set up](#set-up)
4. [Your first graph](#your-first-graph)
5. [How a step works](#how-a-step-works)
6. [State: what the nodes share](#state-what-the-nodes-share)
7. [Reducers: how updates are merged](#reducers-how-updates-are-merged)
8. [Choosing the next node](#choosing-the-next-node)
9. [Loops with an exit](#loops-with-an-exit)
10. [Parallel branches and joins](#parallel-branches-and-joins)
11. [One worker per item, with Send](#one-worker-per-item-with-send)
12. [An agent loop by hand](#an-agent-loop-by-hand)
13. [Runtime context: settings for one run](#runtime-context-settings-for-one-run)
14. [When a node fails: retries, fallbacks and time limits](#when-a-node-fails-retries-fallbacks-and-time-limits)
15. [Caching a node](#caching-a-node)
16. [Subgraphs](#subgraphs)
17. [Seeing the graph, and watching it run](#seeing-the-graph-and-watching-it-run)
18. [The Functional API](#the-functional-api)
19. [Translating old tutorials](#translating-old-tutorials)
20. [Common mistakes](#common-mistakes)
21. [Interview questions](#interview-questions)

---

## What LangGraph is

*In this section*: the four words you need, and what LangGraph does not do.

**LangGraph** is a Python library that runs your program as a **graph**: a set of steps, with rules for which step comes next. It was made for programs that call an [LLM](../../ai-glossary.md#llm-large-language-model) (Large Language Model), but it does not need one. A graph of plain functions works too.

| Word | Meaning | In code |
|---|---|---|
| **State** | The data the steps share | A `TypedDict` |
| **Node** | One step | A Python function: state in, changes out |
| **Edge** | What runs next | `add_edge`, `add_conditional_edges` |
| **Checkpointer** | Saves the state after each step | Optional. See [page 2](./02-persistence-and-interrupts.md) |

The first three let you *describe* a workflow. The fourth is the main reason to use the library: once every step is saved, a run can pause for three days, survive a restart, or go back to an earlier step. This page builds the graphs, and page 2 makes them last.

**What it is not**

- **Not an agent.** It has no prompts and makes no decisions. You write those. `create_agent` in LangChain is a ready-made graph built with it.
- **Not a job queue.** It does not start a new worker when a server dies. Something must call the graph again.
- **Not tied to LangChain models.** A node can call any SDK, or no model at all.

---

## When to use it, and when not

*In this section*: four options compared. Read it before you turn a ten-line function into a graph.

| Option | Choose it when | Example |
|---|---|---|
| **Plain functions** | The steps are few and always run in the same order, and a failure can start again from the top | Read an invoice, check it, return the result |
| **`create_agent`** | The model should decide which tool to use next | A support assistant with five tools |
| **LangGraph** | *You* decide the order, and need branches, loops, pauses for a person, or saved progress | Invoice approval that waits for a manager |
| **A workflow engine** (such as Temporal) | Work runs for weeks across many services, and must restart on its own after a crash | Order fulfilment for the whole company |

You can combine them. A LangGraph node can call an agent, and a workflow engine can run a graph as one of its steps.

**A useful test**: do you need to *stop in the middle and continue later*? If yes, LangGraph earns its place. If no, first write the plain function. `if`, `for` and `try` are easier to read than edges.

**What it costs you**: more code for simple flows, a new set of rules to learn (this page), and shared state that any node can change.

---

## Set up

*In this section*: install the packages, and create two small files that later examples import.

```bash
python -m venv .venv && source .venv/bin/activate
pip install "langgraph==1.3.5" "langchain==1.7.1" "langchain-anthropic==1.9.2"
export ANTHROPIC_API_KEY="..."     # use your secret store in production, never the code
```

The first file chooses the model. It is the same file as in [LangChain page 1](../01-langchain/01-building-blocks.md), which explains each setting.

```python title="models.py"
from langchain.chat_models import init_chat_model

MAIN = "anthropic:claude-opus-5-5"
FAST = "anthropic:claude-haiku-5-5"


def chat_model(name=MAIN, **settings):
    """One place to choose the model, its limits and its retries."""
    options = {"max_tokens": 16_000, "timeout": 60, "max_retries": 2} | settings
    return init_chat_model(name, **options)
```

The second file holds the business rules for our running example: paying a supplier's invoice.

```python title="invoices.py"
"""Plain Python: no AI and no LangGraph. Amounts are in cents."""
from typing import Literal

from pydantic import BaseModel, Field


class Invoice(BaseModel):
    """The facts we need from a supplier's invoice."""
    supplier: str
    order_number: str | None = Field(description="Purchase order, like PO-7. Null if there is none")
    total_cents: int


ORDERS = {"PO-7": {"supplier": "Nordic Paper", "total_cents": 120_000}}
PAYMENTS = {}          # payment key -> amount; stands in for the bank
APPROVAL_LIMIT = 100_000


def check(invoice: Invoice) -> Literal["ok", "needs_approval", "mismatch"]:
    """Compare the invoice with our own purchase order."""
    order = ORDERS.get(invoice.order_number)
    if order is None or order["supplier"] != invoice.supplier or invoice.total_cents > order["total_cents"]:
        return "mismatch"
    return "needs_approval" if invoice.total_cents > APPROVAL_LIMIT else "ok"


def pay(key: str, amount_cents: int) -> bool:
    """Pay once for each key. Returns False if this key was already paid."""
    if key in PAYMENTS:
        return False
    PAYMENTS[key] = amount_cents
    return True
```

Notice what is *not* in this file: any AI. The model reads messy text. Ordinary code decides whether to pay. Keep that split in your own projects, because you can test ordinary code without a model.

- Amounts are whole cents, so there are no rounding errors.
- `pay` takes a **key**. Paying twice with the same key does nothing the second time. This is called [idempotency](../../ai-glossary.md#idempotency), and you will see soon why every graph needs it.

---

## Your first graph

*In this section*: a complete graph with three nodes and one decision. Everything later is a variation of it.

```mermaid
flowchart LR
    S(["START"]) --> R["read"]
    R --> C["check_order"]
    C -->|"ok"| P["pay_invoice"]
    C -->|"needs_approval"| E(["END"])
    C -->|"mismatch"| E
    P --> E
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| START, END | Markers for the beginning and the end. They are not functions |
| read | The model turns invoice text into fields |
| check_order | Plain code compares the invoice with our order |
| pay_invoice | Pays, only when the check says `ok` |
| ok, needs_approval, mismatch | The three possible results of the check |

```python title="invoice_graph.py"
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph

from invoices import Invoice, check, pay
from models import chat_model


class State(TypedDict, total=False):
    invoice_id: str
    text: str
    invoice: Invoice
    result: str


def read(state: State):
    model = chat_model().with_structured_output(Invoice, method="json_schema")
    prompt = f"Extract the invoice facts:\n<invoice>\n{state['text']}\n</invoice>"
    return {"invoice": model.invoke(prompt)}


def check_order(state: State):
    return {"result": check(state["invoice"])}


def pay_invoice(state: State):
    pay(state["invoice_id"], state["invoice"].total_cents)
    return {"result": "paid"}


def after_check(state: State) -> Literal["pay_invoice", "__end__"]:
    return "pay_invoice" if state["result"] == "ok" else END


builder = StateGraph(State)
builder.add_node(read)
builder.add_node(check_order)
builder.add_node(pay_invoice)
builder.add_edge(START, "read")
builder.add_edge("read", "check_order")
builder.add_conditional_edges("check_order", after_check)
builder.add_edge("pay_invoice", END)
graph = builder.compile()

if __name__ == "__main__":
    final = graph.invoke({"invoice_id": "INV-1", "text": "Nordic Paper, PO-7, total 900.00"})
    print(final["result"])                    # paid
    print(sorted(final))                      # every key that was written
```

Read it in four parts:

1. **State** lists the shared data. `total=False` means that keys may be missing, which is true at the start.
2. **Nodes** are functions. Each one takes the state and returns only the keys it changes. The node's name is the function's name.
3. **Edges** set the order. `after_check` is a **routing function**: it looks at the state and returns the name of the next node.
4. **`compile()`** checks the structure and gives you an object with `invoke`, `stream`, and the async versions `ainvoke` and `astream`.

**Always write the `Literal[...]` return type on a routing function.** (`"__end__"` is the text value of `END`.) LangGraph reads it to know the possible targets, and `compile()` then checks that each one exists. Without it, the graph still runs, but the drawing is wrong, and a spelling mistake can end the run without an error.

**What `compile()` checks**: that something follows `START`, and that each edge points to a real node. **What it does not check**: nodes that nothing leads to, or a loop without an exit.

> **Careful:** we send only `ok` to payment. The other two results end the run without paying. When you route, make the *safe* path the default, so a new or unexpected value never reaches the risky node.

---

## How a step works

*In this section*: the rule that explains almost every surprise in LangGraph. Take your time here.

LangGraph runs in rounds. It calls one round a **superstep**, and this page says "step". In each step:

1. **Choose.** Find every node that should run now.
2. **Run.** Run them all, at the same time if there are several. Each gets the state *as it was when the step began*.
3. **Merge.** When all have finished, put their changes into the state together.
4. **Repeat** until no node is waiting to run.

```python title="steps.py"
from typing import TypedDict

from langgraph.graph import START, StateGraph


class State(TypedDict, total=False):
    price: int
    tax: int
    label: str


def add_tax(state: State):
    return {"tax": state["price"] // 5}


def make_label(state: State):
    return {"label": f"tax seen: {state.get('tax')}"}     # same step as add_tax


builder = StateGraph(State)
builder.add_node(add_tax)
builder.add_node(make_label)
builder.add_edge(START, "add_tax")
builder.add_edge(START, "make_label")
print(builder.compile().invoke({"price": 100})["label"])   # tax seen: None
```

`make_label` does not see the tax, however fast `add_tax` is. Both run in the same step. To see the tax, it must run in a *later* step: `add_edge("add_tax", "make_label")`.

Three results of this rule matter in real systems:

- **The next step waits for the slowest node.** Five fast nodes and one slow node take as long as the slow one.
- **A step succeeds or fails as a whole.** If one of two parallel nodes raises an error, the run stops, and the other's changes are not merged into the state. (A checkpointer can keep them for the next try. See page 2.) But what the other node *did* has still happened: an email it sent stays sent.
- **A node can run again.** A retry, or continuing after a crash, starts the node *from its first line*. So put one side effect in each node, and give it a key, as `pay` has.

---

## State: what the nodes share

*In this section*: what to put in the state, how to limit what callers see, and which types to use.

A node returns a **partial update**: only the keys it wants to change. LangGraph keeps the others.

```python
def good(state):
    return {"result": "paid"}          # changes one key

def bad(state):
    state["result"] = "paid"           # changes the shared object behind LangGraph's back
    return state
```

Never change `state` in place. The change may seem to work in a small test. But it skips the merge rules, and it is not reliably saved. Returning the whole state also causes trouble: with an "append" rule, every item would be added a second time.

### Limit what goes in and out

By default, callers can pass any key of the state and get them all back. Give the graph an input and an output schema, and the working data stays private:

```python title="schemas.py"
from typing import TypedDict

from langgraph.graph import START, StateGraph


class Request(TypedDict):
    text: str


class Response(TypedDict):
    answer: str


class State(Request, Response, total=False):
    is_admin: bool                            # working data: not for callers


def reply(state: State):
    return {"answer": f"admin={state.get('is_admin', False)}"}


builder = StateGraph(State, input_schema=Request, output_schema=Response)
builder.add_node(reply)
builder.add_edge(START, "reply")
graph = builder.compile()

print(graph.invoke({"text": "hi", "is_admin": True}))    # {'answer': 'admin=False'}
```

The caller tried to set `is_admin`, and it was dropped. This is tidy, but it is not your security check. Check permissions where you handle the request.

### What belongs in the state

| Data | Where to put it |
|---|---|
| Something a later node needs | State |
| A decision you want to see later when you investigate | State, as a short value |
| Large files or long documents | Storage outside. Keep an ID or address in the state |
| The user's ID, limits, database connections | [Runtime context](#runtime-context-settings-for-one-run) |
| Passwords and API keys | Never in the state. It is saved, streamed and traced |
| Something you can calculate from other keys | Nowhere. Calculate it in the node |

With a checkpointer, the state is saved after each step. So a 5 MB document in the state is not one copy. It can become many.

### TypedDict, dataclass or Pydantic?

Use **`TypedDict`** by default. It is simple and fast, and it does not check values: a node can put a string in an `int` key, and nothing complains.

A **Pydantic** model as the state does check, but less than people expect. It checks the values *going into* a node. A wrong value written by the *last* node is never checked, and comes out of `invoke` as it is. Check important values in ordinary code, at the point where you use them.

---

## Reducers: how updates are merged

*In this section*: the rule for combining an old value with a new one, and the most common LangGraph error.

Each state key has a **reducer**: a function that takes the old value and the update, and returns the new value. The default is "replace". You choose another with `Annotated`:

```python title="reducers.py"
import operator
from typing import Annotated, TypedDict

from langgraph.errors import InvalidUpdateError
from langgraph.graph import START, StateGraph
from langgraph.types import Overwrite


def merge(old: dict, new: dict) -> dict:
    return {**(old or {}), **new}


class State(TypedDict, total=False):
    status: str                                   # default: replace
    log: Annotated[list[str], operator.add]       # append
    scores: Annotated[dict[str, int], merge]      # your own rule


def fraud(state: State):
    return {"log": ["fraud done"], "scores": {"fraud": 2}}


def credit(state: State):
    return {"log": ["credit done"], "scores": {"credit": 7}}


def two_at_once(first, second):
    builder = StateGraph(State)
    builder.add_node("first", first)
    builder.add_node("second", second)
    builder.add_edge(START, "first")
    builder.add_edge(START, "second")
    return builder.compile()


print(two_at_once(fraud, credit).invoke({"log": ["start"]}))

try:
    two_at_once(lambda s: {"status": "a"}, lambda s: {"status": "b"}).invoke({})
except InvalidUpdateError as error:
    print(str(error).splitlines()[0])

clear = two_at_once(lambda s: {"log": Overwrite([])}, lambda s: {"status": "ok"})
print(clear.invoke({"log": ["old", "older"]}))    # log is empty again
```

The second print shows the error everyone meets once:

```text
At key 'status': Can receive only one value per step. Use an Annotated key to handle multiple values.
```

Two nodes wrote the same key in the same step, and "replace" cannot choose a winner. **Do not add a reducer just to make the error go away.** Ask what the right answer is:

| What you want | What to do |
|---|---|
| Keep both values | A list with `operator.add`, or a dict with your own merge |
| One of them wins by a rule, such as "the worst result" | A reducer with that rule |
| The nodes mean different things | Use two different keys |
| They should not run at the same time | Add an edge between them |

**Rules for your own reducer**

- It must return a new value. Do not change `old`.
- The order must not matter. Don't rely on which parallel node is merged first.
- It is called for the *input* too. If you call the graph again on a saved conversation, new input is added to the old list, not put in its place.

**Emptying a list**: returning `{"log": []}` appends nothing, so nothing changes. Use `Overwrite([])` to replace the value and skip the reducer. Only one `Overwrite` for each key is allowed in one step.

**For chat messages**, use the ready-made `add_messages`. It appends, but a message with an ID that is already in the list *replaces* the old one, and `RemoveMessage(id=...)` deletes one. `MessagesState` is a ready-made state with one key, `messages`, that uses it.

---

## Choosing the next node

*In this section*: two ways to branch, and how to choose between them.

**Conditional edge**: a routing function reads the state and returns a name. You saw it in the first graph.

**`Command`**: the node itself returns both its changes and the next node.

```python title="route_request.py"
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Command
from pydantic import BaseModel

from models import FAST, chat_model


class Route(BaseModel):
    """Which team should answer this supplier email."""
    team: Literal["payments", "orders", "person"]


class State(TypedDict, total=False):
    email: str
    team: str
    answer: str


def route(state: State) -> Command[Literal["payments", "orders", "person"]]:
    model = chat_model(FAST).with_structured_output(Route, method="json_schema")
    team = model.invoke(
        "Choose a team. Use 'person' if you are not sure.\n"
        f"<email>\n{state['email']}\n</email>"
    ).team
    return Command(update={"team": team}, goto=team)


def payments(state: State):
    return {"answer": "Payment status sent."}


def orders(state: State):
    return {"answer": "Order details sent."}


def person(state: State):
    return {"answer": "Passed to a colleague."}


builder = StateGraph(State)
builder.add_node(route)
builder.add_edge(START, "route")
for node in (payments, orders, person):
    builder.add_node(node)
    builder.add_edge(node.__name__, END)
graph = builder.compile()

if __name__ == "__main__":
    print(graph.invoke({"email": "When will you pay invoice 88?"}))
```

This is also the first LLM pattern, **routing**: a cheap model sorts the request, and each kind goes to its own node. Note that `person` is a real option. Without it, the model must guess.

| Use | When |
|---|---|
| A conditional edge | The state already holds what you need to decide. Best for tests: the routing function is plain Python |
| `Command` | The node that does the work also knows the next step, or must update and move together |

> **Careful:** `Command(goto=...)` *adds* a next node. It does not cancel a normal edge. If `route` also had `add_edge("route", "orders")`, both targets would run. Use one method per node.

> **Careful:** if a routing function without a return type returns a name that does not exist, the run does not fail. LangGraph logs a warning and that path simply ends. Type the return value, and test each route.

---

## Loops with an exit

*In this section*: how to repeat a step until the result is good enough, and how to be sure it stops.

A loop is an edge that points back. The pattern below is **draft and review**: one call writes, another checks, and the draft goes back until it passes.

```mermaid
flowchart LR
    S(["START"]) --> W["write"]
    W --> V["review"]
    V -->|"approved"| E(["END"])
    V -->|"try again"| W
    V -->|"3 attempts used"| H["ask_person"]
    H --> E
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| write | The model writes a draft, using feedback from the last review if there is any |
| review | A second call checks the draft against clear rules |
| approved / try again | The two normal results of a review |
| 3 attempts used | The limit we set. The loop always stops here |
| ask_person | What happens when the model cannot pass its own review |

```python title="draft_review.py"
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel

from models import chat_model

MAX_ATTEMPTS = 3


class Review(BaseModel):
    approved: bool
    feedback: str


class State(TypedDict, total=False):
    problem: str
    draft: str
    review: Review
    attempts: int
    needs_person: bool


def write(state: State):
    prompt = f"Write a short, polite email to a supplier about: {state['problem']}"
    if "review" in state:
        prompt += f"\n\nLast draft:\n{state['draft']}\n\nFix this:\n{state['review'].feedback}"
    return {"draft": chat_model().invoke(prompt).text, "attempts": state.get("attempts", 0) + 1}


def review(state: State):
    model = chat_model().with_structured_output(Review, method="json_schema")
    return {"review": model.invoke(
        "Approve only if the email names the order number and does not promise a payment date.\n"
        f"<email>\n{state['draft']}\n</email>"
    )}


def ask_person(state: State):
    return {"needs_person": True}


def after_review(state: State) -> Literal["write", "ask_person", "__end__"]:
    if state["review"].approved:
        return END
    return "write" if state["attempts"] < MAX_ATTEMPTS else "ask_person"


builder = StateGraph(State)
for node in (write, review, ask_person):
    builder.add_node(node)
builder.add_edge(START, "write")
builder.add_edge("write", "review")
builder.add_conditional_edges("review", after_review)
builder.add_edge("ask_person", END)
graph = builder.compile()

if __name__ == "__main__":
    final = graph.invoke({"problem": "PO-7 was billed twice"}, {"recursion_limit": 20})
    print(final["attempts"], final["review"].approved, final.get("needs_person", False))
```

There are two limits here, and you need both:

- **`MAX_ATTEMPTS` is your business rule.** When it is reached, the graph does something sensible.
- **`recursion_limit` is the safety net.** It counts *steps*, not loops: each round here uses two. When it is reached, the run raises `GraphRecursionError`, and `invoke` returns no result.

> **Careful:** the default `recursion_limit` is now about **10,000** steps. Many tutorials still say 25. A loop with a bug can make thousands of paid model calls before it stops. Set the limit yourself on each run, as above. It goes at the top level of the config, not under `configurable`.

**Does the review help?** Only if the reviewer has clear rules to check. "Is this good?" gives a random answer and doubles your cost. If code can check the rule, use code. For more on this pattern, see [self-critique](../../ai-glossary.md#self-critique-self-refine-reflection) in the glossary.

---

## Parallel branches and joins

*In this section*: how to run different checks at the same time, and how to wait for all of them. The trap is paths of different lengths.

To split, add several edges from one node. To join, point them at the same node. That works when all the paths have the same number of steps. When they don't, the join runs too early, and then again:

```python title="joins.py"
import operator
from typing import Annotated, TypedDict

from langgraph.graph import START, StateGraph


class State(TypedDict, total=False):
    done: Annotated[list[str], operator.add]


def build(kind):
    def step(name):
        return lambda state: {"done": [name]}

    def decide(state: State):
        print(f"{kind}: decide sees {sorted(state['done'])}")

    builder = StateGraph(State)
    for name in ("bank", "history", "history_score"):
        builder.add_node(name, step(name))
    builder.add_node("decide", decide, defer=(kind == "defer"))
    builder.add_edge(START, "bank")
    builder.add_edge(START, "history")
    builder.add_edge("history", "history_score")
    if kind == "list":
        builder.add_edge(["bank", "history_score"], "decide")
    else:
        builder.add_edge("bank", "decide")
        builder.add_edge("history_score", "decide")
    return builder.compile()


for kind in ("plain", "list", "defer"):
    build(kind).invoke({})
```

```text
plain: decide sees ['bank', 'history']
plain: decide sees ['bank', 'history', 'history_score']
list: decide sees ['bank', 'history', 'history_score']
defer: decide sees ['bank', 'history', 'history_score']
```

With plain edges, `decide` ran twice, and the first time it had only part of the facts. If `decide` paid an invoice, that would be a real problem.

| Join | How it works | Use it when | Trap |
|---|---|---|---|
| Plain edges | Runs after *any* of them | All paths have equal length, always | Runs early, or twice |
| `add_edge(["a", "b"], "join")` | Waits for *every* node in the list | You know that all of them will run | If a branch is skipped, the join **never runs**, and there is no error |
| `defer=True` | Waits until nothing else is left to run | Some branches are optional, or the number changes | Also waits for unrelated work |

When unsure, use `defer=True`. It handles skipped branches.

---

## One worker per item, with Send

*In this section*: how to run the same node once for each item in a list, when you don't know the length in advance. This is also called map-reduce.

A routing function can return a list of `Send(node, data)` objects. Each one starts a separate copy of the node with its own data.

```python title="batch.py"
import operator
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Send

from invoices import Invoice, check
from models import FAST, chat_model


class State(TypedDict, total=False):
    documents: dict[str, str]                       # invoice ID -> text
    rows: Annotated[list[dict], operator.add]
    summary: str


class OneInvoice(TypedDict):
    invoice_id: str
    text: str


def split(state: State) -> list[Send] | str:
    jobs = [Send("read_one", {"invoice_id": i, "text": t}) for i, t in state["documents"].items()]
    return jobs or "summarise"                      # an empty list would end the run silently


def read_one(job: OneInvoice):
    try:
        model = chat_model(FAST).with_structured_output(Invoice, method="json_schema")
        invoice = model.invoke(f"Extract the invoice facts:\n<invoice>\n{job['text']}\n</invoice>")
        result = check(invoice)
    except Exception as error:                      # one bad document must not stop the batch
        result = f"failed: {type(error).__name__}"
    return {"rows": [{"invoice_id": job["invoice_id"], "result": result}]}


def summarise(state: State):
    rows = state.get("rows", [])
    failed = sum(row["result"].startswith("failed") for row in rows)
    return {"summary": f"{len(rows)} read, {failed} failed"}


builder = StateGraph(State)
builder.add_node(read_one)
builder.add_node(summarise)
builder.add_conditional_edges(START, split, ["read_one", "summarise"])
builder.add_edge("read_one", "summarise")
builder.add_edge("summarise", END)
graph = builder.compile()

if __name__ == "__main__":
    documents = {f"INV-{n}": "Nordic Paper, PO-7, 900.00" for n in range(5)}
    final = graph.invoke({"documents": documents}, {"max_concurrency": 2})
    print(final["summary"])
    print(final["rows"][0])
    print(graph.invoke({"documents": {}})["summary"])
```

Five things to copy:

- **The worker gets only what you send.** `read_one` cannot see `documents`. Put everything it needs in the `Send`.
- **`rows` needs a reducer**, because many workers write it in one step.
- **Each row carries its ID**, so you never depend on the order.
- **Handle the empty list.** If you return `[]`, nothing runs next and the run ends with no summary and no error.
- **Set `max_concurrency`.** Without it, 500 items can mean hundreds of model calls at once, and [rate limit](../../ai-glossary.md#rate-limits-rpm-itpm-otpm-tpm) errors.

`except Exception` is right here because the error is recorded and counted. Log the full error too. For thousands of items that can wait an hour, use a [batch API](../../ai-glossary.md#batch-api) or a queue. One graph run is the wrong size for that.

---

## An agent loop by hand

*In this section*: the agent loop as a graph of two nodes. Build it once, then use `create_agent` in real work.

```python title="agent_by_hand.py"
from langchain.messages import HumanMessage, SystemMessage
from langchain.tools import tool
from langgraph.graph import START, MessagesState, StateGraph
from langgraph.prebuilt import ToolNode, tools_condition

from invoices import ORDERS
from models import chat_model


@tool
def get_order(order_number: str) -> str:
    """Look up one of our purchase orders, like PO-7."""
    order = ORDERS.get(order_number)
    return str(order) if order else f"No order {order_number}. Ask the user to check the number."


tools = [get_order]
RULES = SystemMessage("You answer questions about purchase orders. Amounts are in cents.")


def call_model(state: MessagesState):
    model = chat_model().bind_tools(tools)
    return {"messages": [model.invoke([RULES, *state["messages"]])]}


builder = StateGraph(MessagesState)
builder.add_node(call_model)
builder.add_node("tools", ToolNode(tools))
builder.add_edge(START, "call_model")
builder.add_conditional_edges("call_model", tools_condition)    # to "tools", or to END
builder.add_edge("tools", "call_model")
agent = builder.compile()

if __name__ == "__main__":
    final = agent.invoke(
        {"messages": [HumanMessage("Who is PO-7 with?")]}, {"recursion_limit": 12}
    )
    print([message.type for message in final["messages"]])
    print(final["messages"][-1].text)
```

- **`tools_condition`** looks at the last message. If it asks for tools, it returns `"tools"`. If not, it ends the run. The tool node must therefore be named `"tools"`.
- **`ToolNode`** runs every tool the model asked for, in parallel, and returns one `ToolMessage` for each.
- **Return the whole `AIMessage`**, not just its text. The next request needs the tool calls inside it.
- **Read `.text`, not `.content`.** `.content` can be a string or a list, depending on the reply.

> **Careful:** by default, `ToolNode` handles only *bad arguments* and *unknown tool names*. It sends those back to the model as an error message. If your tool itself raises an error, the **whole run fails**. Either return a helpful text for expected problems, as `get_order` does, or pass `ToolNode(tools, handle_tool_errors=your_function)`. Avoid `handle_tool_errors=True`, because it shows the model the raw error text, which may contain private details.

**Which should I use?** Use [`create_agent`](../01-langchain/02-agents-and-middleware.md) for this shape. It adds approval, limits, summaries and structured answers. Write the loop yourself only when you need a shape it cannot give you, such as a fixed check between every tool call and the next model call.

---

## Runtime context: settings for one run

*In this section*: how to give nodes a user ID, a limit or a database connection without putting it in the state.

```python title="context.py"
from dataclasses import dataclass
from typing import TypedDict

from langgraph.graph import START, StateGraph
from langgraph.runtime import Runtime


@dataclass(frozen=True)
class Context:
    company_id: str
    approval_limit: int = 100_000


class State(TypedDict, total=False):
    total_cents: int
    result: str


def decide(state: State, runtime: Runtime[Context]):
    over = state["total_cents"] > runtime.context.approval_limit
    return {"result": f"{runtime.context.company_id}: {'ask a manager' if over else 'pay'}"}


builder = StateGraph(State, context_schema=Context)
builder.add_node(decide)
builder.add_edge(START, "decide")
graph = builder.compile()

print(graph.invoke({"total_cents": 60_000}, context=Context("acme")))
print(graph.invoke({"total_cents": 60_000}, context=Context("acme", approval_limit=50_000)))
```

| | State | Context |
|---|---|---|
| Can nodes change it? | Yes | No. Treat it as read-only |
| Is it saved by a checkpointer? | Yes | No. Pass it again on each call |
| Good for | The work and its results | Who is asking, limits, connections |

Take the company ID from your login system, never from the user's text or from the model. If you forget `context=`, then `runtime.context` is `None`, and the node fails with an `AttributeError`.

---

## When a node fails: retries, fallbacks and time limits

*In this section*: three settings on `add_node`, with defaults that surprise people.

```python title="failures.py"
import asyncio
from typing import Literal, TypedDict

from langgraph.errors import NodeError, NodeTimeoutError
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, RetryPolicy

calls = []


class State(TypedDict, total=False):
    rate: float
    source: str


async def fetch_rate(state: State):
    calls.append("try")
    if len(calls) == 1:
        raise ConnectionError("network")          # retried
    await asyncio.sleep(5)                        # too slow: stopped by the time limit


def use_saved_rate(state: State, error: NodeError) -> Command[Literal["report"]]:
    return Command(update={"rate": 1.1, "source": f"saved ({type(error.error).__name__})"}, goto="report")


def report(state: State):
    print(state["rate"], state["source"], "tries:", len(calls))


builder = StateGraph(State)
builder.add_node(
    fetch_rate,
    timeout=0.2,                                  # seconds, for each try
    retry_policy=RetryPolicy(
        max_attempts=3, initial_interval=0.1, retry_on=(ConnectionError, NodeTimeoutError)
    ),
    error_handler=use_saved_rate,                 # only after the last try
)
builder.add_node(report)
builder.add_edge(START, "fetch_rate")
builder.add_edge("fetch_rate", "report")
builder.add_edge("report", END)

asyncio.run(builder.compile().ainvoke({}))        # 1.1 saved (NodeTimeoutError) tries: 3
```

### Retries

There are no retries unless you set `retry_policy`. `max_attempts=3` means three tries in total. If you leave out `retry_on`, the default is a poor fit for many projects:

| Error | Retried by default? | Is that what you want? |
|---|---|---|
| `ConnectionError`, `NodeTimeoutError` | Yes | Usually |
| `TimeoutError` | **No** | Often not. Many libraries raise it for a slow network |
| `ValueError`, `TypeError`, `KeyError` | No | Yes, these are bugs |
| HTTP 5xx from `httpx` or `requests` | Yes | Yes |
| The Anthropic SDK's "400 bad request" | **Yes** | No. The same request will fail again |

So **write `retry_on` yourself**, with the errors you know are temporary.

**Do not multiply retries.** The model client already retries (`max_retries=2` means three tries). Put three node tries around it, and one failing call can become nine. For model calls, let the client retry. Use node retries for your own services.

**A retry runs the whole node again.** If a node sends an email and then calls a slow service, a retry sends a second email. Split it into two nodes, and use a key for the side effect.

### Time limits

**`timeout` works only on async nodes.** Put it on a normal `def` node, and LangGraph raises a `ValueError`. Python cannot safely stop a running normal function. For those, set a time limit on the thing you call, such as the `timeout=60` in `models.py`. To limit progress instead of total time, use `TimeoutPolicy(idle_timeout=30)`.

### Fallbacks

- The `error: NodeError` type hint is **required**. LangGraph uses it to pass in the failure: `error.node` and `error.error`.
- After the handler, the node's normal edges are **not** followed. If you return only a dictionary, that path ends there. To continue, return `Command(goto=...)`.
- Record that a fallback was used, as `source` does here. A hidden fallback is a wrong answer nobody notices.

To give every node the same settings, call `builder.set_node_defaults(retry_policy=..., error_handler=...)`. Values on a node win over the defaults, and subgraphs do not inherit them.

---

## Caching a node

*In this section*: how to skip a node when it already ran with the same input.

```python title="cached.py"
from typing import TypedDict

from langgraph.cache.memory import InMemoryCache
from langgraph.graph import START, StateGraph
from langgraph.types import CachePolicy

lookups = []


class SupplierOnly(TypedDict):
    supplier: str


class State(SupplierOnly, total=False):
    invoice_id: str
    rating: str


def rate_supplier(state: SupplierOnly):
    lookups.append(state["supplier"])             # slow or paid work
    return {"rating": "good"}


builder = StateGraph(State)
builder.add_node(rate_supplier, input_schema=SupplierOnly, cache_policy=CachePolicy(ttl=3600))
builder.add_edge(START, "rate_supplier")
graph = builder.compile(cache=InMemoryCache())    # without this, nothing is cached

for invoice_id in ("INV-1", "INV-2"):
    graph.invoke({"supplier": "Nordic Paper", "invoice_id": invoice_id})
print(len(lookups))                               # 1
```

- **You need both parts**: `cache_policy` on the node and `cache=` in `compile()`. If you forget the second, there is no error and no caching.
- **The key is the node's whole input.** Without `input_schema`, `invoice_id` would be part of the key, and nothing would ever match. You can also pass `CachePolicy(key_func=...)`.
- **`ttl` is in seconds.** Without it, an entry never expires.
- **Never cache a node with a side effect.** On a match, the node does not run at all, so the payment would not happen.
- **Never cache one customer's data under a key without that customer's ID.** Context is not part of the default key.

---

## Subgraphs

*In this section*: how to use one graph inside another. Keep it for parts that you really reuse, or that another team owns.

```python title="subgraph.py"
from typing import TypedDict

from langgraph.graph import START, StateGraph


class CheckState(TypedDict, total=False):
    iban: str
    valid: bool


def check_iban(state: CheckState):
    return {"valid": state["iban"].startswith("FI")}


checker = StateGraph(CheckState)
checker.add_node(check_iban)
checker.add_edge(START, "check_iban")
bank_check = checker.compile()


class State(TypedDict, total=False):
    supplier_iban: str
    bank_ok: bool


def check_bank(state: State):
    answer = bank_check.invoke({"iban": state["supplier_iban"]})     # translate in
    return {"bank_ok": answer["valid"]}                              # translate out


parent = StateGraph(State)
parent.add_node(check_bank)
parent.add_edge(START, "check_bank")
print(parent.compile().invoke({"supplier_iban": "FI21 1234"}))
```

There are two ways to connect them:

- **Call it inside a node**, as above. The two states can be completely different. Choose this by default, because the border is clear.
- **Add it as a node**: `parent.add_node("bank", bank_check)`. The two then share every key that has the same name. It is shorter, but be careful with lists that use `operator.add`: the subgraph returns the whole list, and the parent adds it to its own copy again.

Saving and pausing inside subgraphs is on [page 2](./02-persistence-and-interrupts.md). Several agents working together are on [page 3](./03-multi-agent-and-production.md).

---

## Seeing the graph, and watching it run

*In this section*: draw a graph to check its shape, and stream it to see each step.

```python title="watch.py"
from typing import TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import START, StateGraph

from models import FAST, chat_model


class State(TypedDict, total=False):
    question: str
    answer: str


def answer(state: State):
    get_stream_writer()({"progress": "asking the model"})
    return {"answer": chat_model(FAST).invoke(state["question"]).text}


builder = StateGraph(State)
builder.add_node(answer)
builder.add_edge(START, "answer")
graph = builder.compile()

print(graph.get_graph().draw_mermaid())           # paste into any Mermaid viewer

for part in graph.stream(
    {"question": "What is a purchase order?"},
    stream_mode=["updates", "messages", "custom"],
    version="v2",
):
    if part["type"] == "messages":
        chunk, about = part["data"]
        print(chunk.text, end="|")                # words, as the model writes them
    else:
        print("\n", part["type"], part["data"])
```

Compare the drawing with the picture in your head. A missing line usually means that a routing function has no return type.

| `stream_mode` | You get | Use it for |
|---|---|---|
| `updates` | What each node changed | Progress, and finding bugs |
| `values` | The full state after each step | Small states, and learning |
| `messages` | Pieces of model text, with details of the node | Showing words to a user |
| `custom` | Whatever you write with the stream writer | "Reading page 3 of 9" |
| `tasks` | Start and finish of each node, with errors | Detailed debugging |

Pass **`version="v2"`**. Every part is then a dictionary with `type`, `ns` (which subgraph it came from) and `data`. Without it, the shape changes with the number of modes you ask for, and most old examples show that older form.

`updates` and `values` contain your working data. Never send them directly to a browser. Choose the fields you want to show.

---

## The Functional API

*In this section*: the same engine, written as a normal function. Read it so that you can recognise it.

```python title="functional.py"
from langgraph.func import entrypoint, task

from invoices import Invoice, check


@task
def check_one(invoice: Invoice) -> str:
    return check(invoice)


@entrypoint()
def check_all(invoices: list[Invoice]) -> dict:
    running = [check_one(invoice) for invoice in invoices]      # these start in parallel
    results = [job.result() for job in running]                 # wait for them
    return {"ok": results.count("ok"), "not_ok": len(results) - results.count("ok")}


print(check_all.invoke([
    Invoice(supplier="Nordic Paper", order_number="PO-7", total_cents=90_000),
    Invoice(supplier="Unknown Ltd", order_number=None, total_cents=5_000),
]))
```

`@entrypoint` marks the workflow, and `@task` marks a step whose result can be saved. You use normal `if` and `for`, with no state, edges or reducers.

**It is nicer when** you have existing, mostly straight-line code and want to add saving and pausing with few changes. **The graph is better when** there are many branches, when you want a drawing, or when several people work on it. The LangGraph documentation recommends the graph style for new projects, and so does this page.

---

## Translating old tutorials

*In this section*: names you will meet in older articles, and what to write today.

| Old code | Now | What happens if you keep it |
|---|---|---|
| `from langgraph.prebuilt import create_react_agent` | `from langchain.agents import create_agent` | Works, with a warning. `prompt=` is now `system_prompt=` |
| `MessageGraph()` | `StateGraph(MessagesState)` | Deprecated |
| `ToolExecutor`, `ToolInvocation` | `ToolNode` | Import error |
| `from langgraph.constants import Send` | `from langgraph.types import Send` | Works, with a warning |
| `StateGraph(State, config_schema=...)` and `config["configurable"]["user_id"]` | `context_schema=...` and `runtime.context.user_id` | Works, with a warning |
| `StateGraph(State, input=..., output=...)` | `input_schema=...`, `output_schema=...` | Works, with a warning |
| `add_node(..., retry=...)` | `add_node(..., retry_policy=...)` | Works, with a warning |
| `builder.set_entry_point("a")` | `builder.add_edge(START, "a")` | Still fine |
| `for chunk in graph.stream(x)` | Add `version="v2"` | Still works, in the older form |
| "The recursion limit is 25" | About 10,000. Set your own | A buggy loop runs far longer than you expect |

Run your tests with `python -W default::DeprecationWarning` to see old names before an upgrade removes them.

---

## Common mistakes

*In this section*: a list to check your graph against before a review.

| Mistake | What happens | Do this instead |
|---|---|---|
| A graph for three steps in a row | More code, no benefit | A plain function |
| Changing `state` in place | Changes skip the merge rules | Return only the changed keys |
| Returning the full state from a node | Lists are doubled | Return a partial update |
| Adding a reducer only to silence `InvalidUpdateError` | Wrong data, and no error | Decide what the merged value should mean |
| Plain edges into a join after paths of different length | The join runs twice | `defer=True`, or a list edge |
| A list edge when a branch can be skipped | The join never runs | `defer=True` |
| `Command(goto=...)` plus a normal edge | Both targets run | One method per node |
| A loop with no business limit | High cost, then an exception | Count attempts, and set `recursion_limit` |
| `Send` with an empty list | The run ends without a result | Return the next node's name |
| Two side effects in one node | A retry repeats the first | One side effect per node, with a key |
| Relying on the default `retry_on` | Bad requests are repeated | List the temporary errors |
| Secrets or large files in the state | They are saved and traced | Context, or an ID |

---

## Interview questions

*In this section*: questions about graphs and state, with short model answers.

**Q1.** A colleague wants to use LangGraph for a service that extracts fields from a document, validates them and returns JSON. What do you say?

<details><summary>Answer</summary>

I would write a function. There are three steps in a fixed order, it finishes in seconds, and if it fails the caller can try again. A graph adds state, edges and a dependency, and gives nothing back. I'd change my mind if a person had to approve the result, if there were loops or many branches, or if repeating finished steps was expensive. If I keep the steps as separate functions, they can become nodes later with few changes.
</details>

**Q2.** Two parallel nodes write the same key, and you get `InvalidUpdateError`. How do you fix it?

<details><summary>Answer</summary>

Both nodes ran in the same step, and the default rule, replace, accepts only one value. I first ask what the right result is. If we need both, I use a list or dictionary with a reducer. If one should win, I write that rule, for example "the strictest decision". If they are different facts, I use two keys. If they should not run together, I add an edge. I would not add `operator.add` just to stop the error, because then a later node gets data it doesn't expect.
</details>

**Q3.** An approval email was sent twice, though the graph shows one email node. What could have happened?

<details><summary>Answer</summary>

There are three likely causes. The node may have been retried, or run again after a crash, and it always restarts from the first line. Or it sits after a join where the paths have different lengths, so it ran once for each arrival. Or it uses `Command(goto=...)` together with a normal edge. I'd look at the stream of tasks to see which. I would fix the join, keep one side effect in the node, and send with a key, so that a repeat does nothing.
</details>

**Q4.** How do you stop a draft-and-review loop from running forever?

<details><summary>Answer</summary>

I use two limits. The first is a counter in the state. After, say, three attempts, the routing function sends the work to a person, so the user still gets a useful result. The second is `recursion_limit` on every run, because the default is about 10,000 steps, which is far too many for paid calls. I also check that the loop helps. If the third draft is no better than the first in our tests, I remove the loop.
</details>

**Q5.** You need to process a list of invoices in parallel, and one is corrupt. How do you design it?

<details><summary>Answer</summary>

A routing function returns one `Send` for each invoice, with only the data the worker needs. Each worker catches its own error and returns a row with the ID and either a result or a failure. A reducer collects the rows, and a last node counts them. I set `max_concurrency` to respect rate limits, and I handle the empty list. If a worker raised the error instead, the whole run would stop, and without a checkpointer I'd lose the other results. For thousands of invoices I'd use a queue, with one run for each invoice.
</details>

**Q6.** A node calls a model and has `retry_policy=RetryPolicy()`. What would you ask about in a review?

<details><summary>Answer</summary>

First, whether retries are multiplied: the client already retries, so three times three can be nine calls. Second, what is retried: the default list also repeats bad requests, which never succeed, and does not repeat Python's `TimeoutError`. I'd ask for a clear `retry_on`. Third, what else the node does, because all of it runs again. Finally, what happens after the last try: is there an `error_handler`, and does it say where to go next?
</details>

---

## Navigation

**Previous:** [LangChain staff project](../01-langchain/04-staff-project.md)

**Next:** [LangGraph 2: persistence and interrupts](./02-persistence-and-interrupts.md)

**Related:** [LangGraph 3: multi-agent and production](./03-multi-agent-and-production.md) · [LangGraph staff project](./04-staff-project.md) · [LangChain 1: building blocks](../01-langchain/01-building-blocks.md) · [LangChain 2: agents and middleware](../01-langchain/02-agents-and-middleware.md) · [Frameworks and tools: start here](../index.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: the official pages behind this one. When they disagree with an older article, trust these.

- [LangGraph: Graph API overview](https://docs.langchain.com/oss/python/langgraph/graph-api)
- [LangGraph: sequences, branches and loops](https://docs.langchain.com/oss/python/langgraph/graph-api-control-flow)
- [LangGraph: Send and Command](https://docs.langchain.com/oss/python/langgraph/graph-api-send-command)
- [LangGraph: fault tolerance](https://docs.langchain.com/oss/python/langgraph/fault-tolerance)
- [LangGraph: streaming](https://docs.langchain.com/oss/python/langgraph/streaming)
- [LangGraph v1 migration guide](https://docs.langchain.com/oss/python/migrate/langgraph-v1)
- [Anthropic: Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), for the routing and review patterns without a framework

**Practice**

- Add a `duplicate` result to `invoice_graph.py`: if the invoice ID was already paid, end without paying. Which node should decide?
- In `joins.py`, make the `history` branch optional with a conditional edge. Predict what each kind of join does, then run it.
- Write `draft_review.py` as a plain function with a `for` loop. Compare the two, and say what would make you choose the graph.
