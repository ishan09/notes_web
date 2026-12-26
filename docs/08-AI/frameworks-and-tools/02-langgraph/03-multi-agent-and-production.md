# LangGraph 3: Multi-Agent, Testing and Production

> **Before You Start**: this is the third LangGraph page. It assumes you can build a graph, save its state and pause it for a person. If not, read these first:
> - [LangGraph 1: graphs and state](./01-graphs-and-state.md), for nodes, edges, reducers and `Send`
> - [LangGraph 2: persistence and interrupts](./02-persistence-and-interrupts.md), for checkpoints, `interrupt` and crash recovery
> - [LangChain 2: agents and middleware](../01-langchain/02-agents-and-middleware.md), for `create_agent`, tools and middleware

**What you will be able to do after this page**

- Decide whether you need more than one agent, using numbers.
- Put one graph inside another, and choose what it remembers.
- Build a router, a supervisor, a handoff, parallel workers and a review loop.
- Test nodes, routes, pauses and old saved state, without a real model.
- Serve a graph that waits days for a person, and let only the right person answer.
- Change a graph while old threads are still paused inside it.

**How to read this page**: there are three parts. **A** is about several agents, **B** about tests, and **C** about production. If you have one graph and no plan for more agents, start at [testing](#one-graph-to-test). Named files such as `router.py` go in the same folder as `models.py` and `invoices.py` from page 1. The tests and the server also need `pip install pytest fastapi httpx2 langgraph-checkpoint-sqlite`.

**Tested with**: Python 3.13, `langgraph` 1.3.5, `langgraph-checkpoint` 4.4.1, `langchain` 1.7.1 and `langchain-anthropic` 1.9.2, in December 2026. The named examples ran against a local stand-in for the Claude API that replays fixed answers and rejects the bad requests described here, not against a live model. The code paths are checked, but real answers will read differently.

---

## Table of Contents

**Part A: Several agents**

1. [Do you need more than one agent?](#do-you-need-more-than-one-agent)
2. [Subgraphs: a graph inside a graph](#subgraphs-a-graph-inside-a-graph)
3. [Router: classify, then send to a specialist](#router-classify-then-send-to-a-specialist)
4. [Supervisor: agents as tools](#supervisor-agents-as-tools)
5. [Handoff: another agent takes over](#handoff-another-agent-takes-over)
6. [Parallel workers and a synthesiser](#parallel-workers-and-a-synthesiser)
7. [Evaluator loop: write, check, repeat](#evaluator-loop-write-check-repeat)
8. [What to pass between agents](#what-to-pass-between-agents)
9. [Limits and permissions](#limits-and-permissions)

**Part B: Testing**

10. [One graph to test](#one-graph-to-test)
11. [Testing nodes, routes and pauses](#testing-nodes-routes-and-pauses)
12. [Old saved state, new code](#old-saved-state-new-code)

**Part C: Production**

13. [Project structure and dependencies](#project-structure-and-dependencies)
14. [Async and concurrency](#async-and-concurrency)
15. [Serving a graph that can pause](#serving-a-graph-that-can-pause)
16. [Streaming from subgraphs](#streaming-from-subgraphs)
17. [Agent Server or your own](#agent-server-or-your-own)
18. [Watching it run](#watching-it-run)
19. [Changing a graph safely](#changing-a-graph-safely)
20. [Keeping the checkpoint tables small](#keeping-the-checkpoint-tables-small)
21. [Go-live checklist](#go-live-checklist)
22. [Common mistakes](#common-mistakes)
23. [Interview questions](#interview-questions)

---

## Do you need more than one agent?

*In this section*: what a second agent costs, and the few good reasons to pay for it.

An [agent](../../ai-glossary.md#agent--agentic-ai) is a model that chooses its own next step. Every extra agent needs its own instructions, and every message between agents is another model call.

Take a question that needs two lookups. Assume $4 per million input tokens and $20 per million output tokens, no caching, and small, realistic prompts:

| | One agent, all tools | Supervisor and two specialists |
| --- | --- | --- |
| Model calls | 3 | 7 (3 + 2 + 2) |
| Input tokens | 12,450 | 15,850 |
| Output tokens | 450 | 1,150 |
| Cost per question | $0.059 | $0.086, about 1.5 times as much |
| Calls the user waits for, one after another | 3 | 7 |

The prompts are 3,000 tokens for the single agent, 1,500 for the supervisor and 1,800 for each specialist. Put your own numbers in. If one agent must carry 40 tools and long results, several small contexts may be cheaper.

| What you see | Try first | Add an agent when |
| --- | --- | --- |
| The steps are always the same | A plain graph with one model call in a node | Never. No agent is needed |
| One agent picks the wrong tool | Better tool names, fewer tools | It still fails on your test set with a clear, short tool list |
| The [context window](../../ai-glossary.md#context-window) fills with search results | Shorter tool results | The work is large and only its conclusion matters |
| Some work must never touch payments | Remove the tool for those users | Two jobs need different permissions in one conversation |
| The user waits too long | Run plain nodes in parallel | The parallel parts each need several steps of their own |

Start with one agent, measure it, and split it when a number tells you to. The [agent architecture chapter](../../cca-f-master-guide/09-agent-architecture.md) covers the theory.

```mermaid
flowchart TB
    subgraph R["Router"]
        R1["Classify"] --> R2["One specialist"]
    end
    subgraph S["Supervisor"]
        S1["Main agent"] --> S2["Specialist as a tool"]
        S2 --> S1
    end
    subgraph H["Handoff"]
        H1["Agent A"] --> H2["Agent B talks to the user"]
    end
    subgraph P["Parallel workers"]
        P1["Split"] --> P2["Workers"]
        P2 --> P3["Synthesiser"]
    end
    subgraph E["Evaluator loop"]
        E1["Write"] --> E2["Check"]
        E2 --> E1
    end
```

**Diagram label mapping**

| Label | Who decides the next step | Choose it when |
| --- | --- | --- |
| Router | One classification, then code | Each request belongs to one clear area |
| Supervisor | The main agent, again and again | One request may need several specialists |
| Handoff | The agent that is talking now | The user has a long conversation with one specialist at a time |
| Parallel workers | Code, or one planning call | The parts do not depend on each other |
| Evaluator loop | A check, with a fixed maximum | You can say clearly what "good" means |

---

## Subgraphs: a graph inside a graph

*In this section*: the two ways to nest a graph, and the setting that decides what it remembers.

A subgraph is a compiled graph used as a step of another graph. An agent from `create_agent` is a compiled graph too, so everything here applies to agents.

### How to nest a graph

| | Same state keys | Different state keys |
| --- | --- | --- |
| How | `add_node("name", subgraph)` | A node function that calls `subgraph.invoke(...)` |
| Input | Every key both states share | Exactly what you pass |
| Output | Shared keys are merged with the parent's reducers | Exactly what you return |
| Good for | Splitting a big graph into files | Agents, and anything with private working state |

Prefer the function. It takes two more lines, and it shows what goes in and what comes out.

### How to choose what a subgraph remembers

The `checkpointer` argument of the subgraph's `compile()` decides:

| Setting | Remembers between calls | Survives a crash part-way | Use it for |
| --- | --- | --- | --- |
| `None` (default) | No, each call starts fresh | Yes, using the parent's [checkpointer](../../ai-glossary.md#checkpointer) | Almost everything |
| `True` | Yes, within the same thread | Yes | A specialist that needs its own long conversation |
| `False` | No | No, it starts again from its first node | Short work that is safe to repeat |

```python title="subgraphs.py"
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph


class Inner(TypedDict, total=False):
    count: int


class Outer(TypedDict, total=False):
    request: str
    total: int


def add_one(state: Inner):
    return {"count": state.get("count", 0) + 1}


def outer_graph(memory):
    inner = StateGraph(Inner).add_node("add_one", add_one).add_edge(START, "add_one")
    counter = inner.compile(checkpointer=memory)

    def call_counter(state: Outer):
        return {"total": counter.invoke({})["count"]}     # different keys, so translate here

    outer = StateGraph(Outer).add_node("call_counter", call_counter).add_edge(START, "call_counter")
    return outer.compile(checkpointer=InMemorySaver())


for memory in (None, True, False):
    graph = outer_graph(memory)
    config = {"configurable": {"thread_id": "t1"}}
    print(memory, [graph.invoke({"request": "go"}, config)["total"] for _ in range(3)])
```

```text title="Output"
None [1, 1, 1]
True [1, 2, 3]
False [1, 1, 1]
```

Three rules follow:

- **Give a real checkpointer only to the outermost graph.** The inner ones inherit it.
- **Do not run a `checkpointer=True` subgraph twice at the same time** in one thread. Both runs would write to the same place. A model can ask for two tool calls at once, so this happens easily.
- **Do not put work that must not repeat inside a `False` subgraph.** After a pause inside it, the whole subgraph runs again.

---

## Router: classify, then send to a specialist

*In this section*: the cheapest multi-agent pattern. One small model call picks the specialist, and code does the rest.

```python title="router.py"
from typing import Literal

from langchain.agents import create_agent
from langgraph.graph import END, START, MessagesState, StateGraph
from pydantic import BaseModel, Field

from invoices import ORDERS
from models import FAST, chat_model


class Route(BaseModel):
    """Which team should handle the supplier's message."""
    team: Literal["orders", "payments", "unclear"] = Field(
        description="orders: what was ordered. payments: when money arrives. unclear: anything else")


class State(MessagesState, total=False):
    team: str


def find_order(order_number: str) -> str:
    """Look up a purchase order by its number, like PO-7."""
    return str(ORDERS.get(order_number, "No such order"))


def payment_terms() -> str:
    """Return our payment terms."""
    return "We pay 30 days after an invoice is approved."


def classify(state: State):
    router = chat_model(FAST, max_tokens=1_000).with_structured_output(Route, method="json_schema")
    question = state["messages"][-1].text
    return {"team": router.invoke(f"Choose a team for this message:\n<message>{question}</message>").team}


def specialist(tool, prompt):
    agent = create_agent(chat_model(), [tool], system_prompt=prompt)

    def run(state: State):
        result = agent.invoke({"messages": state["messages"]})
        return {"messages": result["messages"][-1:]}      # only the answer, not the tool calls

    return run


def ask_person(state: State):
    return {"messages": [{"role": "assistant", "content": "I am passing this to a colleague."}]}


def pick(state: State) -> Literal["orders", "payments", "unclear"]:
    return state["team"]


def build():
    graph = StateGraph(State)
    graph.add_node("classify", classify)
    graph.add_node("orders", specialist(find_order, "You answer questions about purchase orders."))
    graph.add_node("payments", specialist(payment_terms, "You answer questions about payment dates."))
    graph.add_node("unclear", ask_person)
    graph.add_edge(START, "classify")
    graph.add_conditional_edges("classify", pick)
    for team in ("orders", "payments", "unclear"):
        graph.add_edge(team, END)
    return graph


if __name__ == "__main__":
    result = build().compile().invoke({"messages": [{"role": "user", "content": "What was in PO-7?"}]})
    print(result["team"], "->", result["messages"][-1].text)
```

Three details matter:

- **There is an "unclear" route.** Without it, the model must guess, and a wrong guess looks like a confident answer.
- **The classifier uses a small model.** Measure it on real messages before you trust it.
- **Each specialist has only its own tool.** The orders agent cannot touch payments, whatever a message says.

If a drop-down in your form can choose the route, drop the model call.

---

## Supervisor: agents as tools

*In this section*: a main agent that calls specialists as tools, and a pause that travels up from a specialist to the user.

LangChain's [migration guide](https://docs.langchain.com/oss/python/migrate/langgraph-supervisor) says the older `langgraph-supervisor` package is no longer actively maintained. It recommends the version below: an ordinary agent whose tools call other agents.

```python title="desk.py"
from dataclasses import dataclass

from langchain.agents import create_agent
from langchain.agents.middleware import before_model
from langchain.tools import ToolRuntime, tool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.types import Command, interrupt

from invoices import ORDERS, PAYMENTS, pay
from models import chat_model


@dataclass
class Desk:
    """Set by our server on every run. The model never sees or fills it."""
    user_id: str
    can_pay: bool = False
    calls_left: int = 12          # shared by all agents in this run


@before_model
def shared_budget(state, runtime):
    if runtime.context.calls_left <= 0:
        raise RuntimeError("This run has used all its model calls")
    runtime.context.calls_left -= 1


@tool
def find_order(order_number: str) -> str:
    """Look up a purchase order by its number, like PO-7."""
    return str(ORDERS.get(order_number, "No such order"))


@tool
def pay_order(order_number: str, runtime: ToolRuntime[Desk]) -> str:
    """Pay a purchase order in full. A person is asked first."""
    if not runtime.context.can_pay:
        return "Refused: this user may not make payments."
    if order_number not in ORDERS:
        return "No such order."
    amount = ORDERS[order_number]["total_cents"]          # from our records, not from the model
    answer = interrupt({"action": "pay", "order_number": order_number, "amount_cents": amount})
    if answer != "approve":
        return "The approver said no. Do not try again."
    return "Paid." if pay(order_number, amount) else "It was already paid."


def make_agent(tools, prompt, **settings):
    return create_agent(chat_model(), tools, system_prompt=prompt, context_schema=Desk,
                        middleware=[shared_budget], **settings)


orders_agent = make_agent([find_order], "You look up purchase orders. Reply with the facts only.")
payments_agent = make_agent([pay_order], "You make payments. Reply with what happened.")


def ask(agent, request: str) -> str:
    result = agent.invoke({"messages": [{"role": "user", "content": request}]})
    return result["messages"][-1].text


@tool
def ask_orders(request: str) -> str:
    """Ask the orders specialist. It knows only what you write, so include the order number."""
    return ask(orders_agent, request)


@tool
def ask_payments(request: str) -> str:
    """Ask the payments specialist to pay. Include the order number."""
    return ask(payments_agent, request)


desk = make_agent([ask_orders, ask_payments], "You help the finance team. Use the specialists.",
                  checkpointer=InMemorySaver())

if __name__ == "__main__":
    config = {"configurable": {"thread_id": "user-1:chat-1"}}
    question = {"messages": [{"role": "user", "content": "Check PO-7, then pay it."}]}
    paused = desk.invoke(question, config, context=Desk("user-1", can_pay=True), version="v2")
    print("waiting:", paused.interrupts[0].value)
    done = desk.invoke(Command(resume="approve"), config,
                       context=Desk("user-1", can_pay=True), version="v2")
    print(done.value["messages"][-1].text, PAYMENTS)
```

```text title="Output"
waiting: {'action': 'pay', 'order_number': 'PO-7', 'amount_cents': 120000}
PO-7 is paid. {'PO-7': 120000}
```

What happened in the pause:

1. `interrupt` ran two levels down, inside the payments agent. The pause still reached the outer `invoke`.
2. On resume, **`ask_payments` ran again from its first line**, and so did `pay_order`. The payments agent did not start over: its finished model call came from the checkpoint.
3. So any code before `agent.invoke` in a wrapper tool can run twice. Keep it free of side effects.

The context also reached the inner agents without being passed by hand. But it is not saved in the checkpoint, so you must supply it again on resume. The check then uses today's permissions, not last week's.

---

## Handoff: another agent takes over

*In this section*: moving the user from one agent to another, and the message error that breaks most first attempts.

In a handoff, the second agent talks to the user directly, and stays in charge on the next turn. A tool does this by returning a `Command` for the *parent* graph.

```python title="handoff.py"
from langchain.agents import create_agent
from langchain.tools import ToolRuntime, tool
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, MessagesState, StateGraph
from langgraph.types import Command

from models import chat_model


class State(MessagesState, total=False):
    active: str        # who talks to the user now
    brief: str         # what the last agent wants the next one to know


@tool
def hand_to_billing(brief: str, runtime: ToolRuntime) -> Command | str:
    """Move the user to billing. In the brief, say what the user needs and what you already checked."""
    if len(runtime.state["messages"][-1].tool_calls) > 1:
        return "Not moved. Call this tool alone, after your other tools have finished."
    return Command(graph=Command.PARENT, goto="billing", update={"active": "billing", "brief": brief})


@tool
def opening_hours() -> str:
    """Return the opening hours of the finance desk."""
    return "Monday to Friday, 9:00 to 17:00."


front_agent = create_agent(chat_model(), [hand_to_billing, opening_hours],
                           system_prompt="You are the front desk. Move payment questions to billing.")
billing_agent = create_agent(chat_model(), [], system_prompt="You are the billing desk.")


def front(state: State):
    return {"messages": front_agent.invoke({"messages": state["messages"]})["messages"][-1:]}


def billing(state: State):
    note = {"role": "user", "content": f"<note_from_front_desk>{state['brief']}</note_from_front_desk>"}
    return {"messages": billing_agent.invoke({"messages": [note, *state["messages"]]})["messages"][-1:]}


def who_is_active(state: State) -> str:
    return state.get("active", "front")


graph = StateGraph(State)
graph.add_node("front", front, destinations=("billing", END))     # only for drawing the graph
graph.add_node("billing", billing)
graph.add_conditional_edges(START, who_is_active, ["front", "billing"])
app = graph.compile(checkpointer=InMemorySaver())

if __name__ == "__main__":
    config = {"configurable": {"thread_id": "user-1:chat-2"}}
    for text in ("Where is my money, and when are you open?", "And invoice INV-9?"):
        result = app.invoke({"messages": [{"role": "user", "content": text}]}, config)
    print(result["active"], "| brief:", result["brief"])
    print([(m.type, m.text) for m in result["messages"]])
```

The second question goes straight to billing, because `active` is saved in the thread. To let billing hand the user back, give it a matching tool, and count the moves in state so that two agents cannot pass a user back and forth for ever.

### The trap: a tool call without its result

Many examples copy the last model message and a `ToolMessage` into the parent's history. That works until the model asks for two tools in one message. Then you copy two calls and only one result, and the API rejects every later request in that thread.

```python title="pairs.py"
from anthropic import BadRequestError
from langchain.messages import AIMessage, HumanMessage, ToolMessage

from models import chat_model


def unanswered(messages) -> set[str]:
    """Tool calls that have no result. This must be empty before you save a history."""
    asked = {call["id"] for m in messages if isinstance(m, AIMessage) for call in m.tool_calls}
    return asked - {m.tool_call_id for m in messages if isinstance(m, ToolMessage)}


copied = [
    HumanMessage("Where is my money, and when are you open?"),
    AIMessage("", tool_calls=[{"name": "hand_to_billing", "args": {}, "id": "a"},
                              {"name": "opening_hours", "args": {}, "id": "b"}]),
    ToolMessage("Moved to billing", tool_call_id="a"),
]

if __name__ == "__main__":
    print("no result for:", unanswered(copied))
    try:
        chat_model().invoke(copied)
    except BadRequestError as error:
        print("rejected:", error.status_code)
```

`handoff.py` avoids this in two ways. The parent's history holds only what the user and the agents *said*, so there are no tool calls in it to leave unanswered. And the handoff tool refuses to run beside another tool, because that tool's result would be lost with the first agent's private history, even though its work was done.

---

## Parallel workers and a synthesiser

*In this section*: several independent checks at once, one failed check that does not ruin the rest, and one final answer.

```python title="parallel.py"
import operator
from typing import Annotated, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.types import Send
from pydantic import BaseModel, Field

from models import FAST, chat_model

CHECKS = {
    "dates": "Is there a due date, and is it after the invoice date?",
    "totals": "Do the lines add up to the total?",
    "bank": "Does the invoice ask us to use new bank details?",
}


class Finding(BaseModel):
    """The result of one check."""
    ok: bool
    note: str = Field(description="One short sentence")


class State(TypedDict, total=False):
    text: str
    findings: Annotated[list[dict], operator.add]     # workers finish together, so add, do not replace
    summary: str


def split(state: State):
    return [Send("check", {"name": name, "text": state["text"]}) for name in CHECKS]


def check(job: dict):
    model = chat_model(FAST, max_tokens=1_000).with_structured_output(Finding, method="json_schema")
    prompt = f"{CHECKS[job['name']]}\n<invoice>{job['text']}</invoice>"
    try:
        finding = model.invoke(prompt).model_dump()
    except Exception as error:                        # one failed check must not lose the others
        finding = {"ok": False, "note": f"Check did not run: {type(error).__name__}"}
    return {"findings": [{"check": job["name"], **finding}]}


def summarise(state: State):
    findings = sorted(state["findings"], key=lambda f: f["check"])
    answer = chat_model().invoke(f"Summarise these checks for an approver in two sentences:\n{findings}")
    return {"summary": answer.text}


graph = StateGraph(State)
graph.add_node("check", check)
graph.add_node("summarise", summarise)
graph.add_conditional_edges(START, split, ["check"])
graph.add_edge("check", "summarise")
graph.add_edge("summarise", END)
app = graph.compile()

if __name__ == "__main__":
    result = app.invoke({"text": "INV-9, Nordic Paper, 800.00, due 30 June"}, {"max_concurrency": 2})
    print(sorted(f["check"] for f in result["findings"]), result["summary"])
```

- **Each worker gets a small job, not the whole state.** `Send` passes exactly the dictionary you give it.
- **A failure becomes a finding.** An error that leaves a worker stops the whole run. Here the approver sees "check did not run", which is very different from "check passed".
- **If a model writes the list of jobs, cap it in code**, for example `jobs[:5]`. Otherwise one odd plan can start 80 workers.
- **Decide in code**, with `all(f["ok"] for f in findings)`. Use the model only for the wording, since a summary can hide a failed check.

---

## Evaluator loop: write, check, repeat

*In this section*: a loop that improves a draft, and always ends.

```python title="evaluator.py"
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from pydantic import BaseModel, Field

from models import chat_model

MAX_ROUNDS = 3


class Verdict(BaseModel):
    """A review of a draft email."""
    good: bool = Field(description="True only if it is polite and says what the supplier must do")
    advice: str = Field(description="What to change. Empty if it is good")


class State(TypedDict, total=False):
    task: str
    must_mention: str
    draft: str
    advice: str
    rounds: int


def write(state: State):
    prompt = f"Write a short email.\nTask: {state['task']}"
    if state.get("advice"):
        prompt += f"\nYour last draft: {state['draft']}\nFix this: {state['advice']}"
    return {"draft": chat_model().invoke(prompt).text, "rounds": state.get("rounds", 0) + 1}


def review(state: State):
    if state["must_mention"] not in state["draft"]:       # free and exact, so it goes first
        return {"advice": f"Mention {state['must_mention']}."}
    judge = chat_model().with_structured_output(Verdict, method="json_schema")
    verdict = judge.invoke(f"Review this email:\n<email>{state['draft']}</email>")
    return {"advice": "" if verdict.good else verdict.advice or "Make it clearer."}


def after_review(state: State) -> Literal["write", "ask_person", "__end__"]:
    if not state["advice"]:
        return END
    return "write" if state["rounds"] < MAX_ROUNDS else "ask_person"


def ask_person(state: State):
    return {"advice": f"Needs a person: {state['advice']}"}


graph = StateGraph(State)
graph.add_node("write", write)
graph.add_node("review", review)
graph.add_node("ask_person", ask_person)
graph.add_edge(START, "write")
graph.add_edge("write", "review")
graph.add_conditional_edges("review", after_review)
graph.add_edge("ask_person", END)
app = graph.compile()

if __name__ == "__main__":
    result = app.invoke({"task": "Ask for a corrected invoice for PO-7", "must_mention": "PO-7"})
    print(result["rounds"], "rounds:", result["draft"])
```

Check with code first, and ask a model only what code cannot decide. When the rounds run out, do not return the last draft as if it had passed. If most drafts pass on round one, remove the loop.

---

## What to pass between agents

*In this section*: why the whole history is the wrong thing to send, and what to send instead.

| Pass | Why |
| --- | --- |
| The task, in one or two sentences | The other agent cannot see the conversation |
| Exact IDs and values, copied by code when possible | A model that retypes `PO-7781` will sometimes get it wrong |
| What was already checked, and the result | Saves the same lookup twice |
| **Not** the full history | It costs tokens on every call, and carries text you do not trust from one agent to the next |
| **Not** the user's identity or rights | Those belong in the context, set by your server |

On the way back, return the conclusion, not the search results that led to it.

A message from another agent is not a trusted instruction. If the first agent read a supplier's email, its brief may contain that supplier's words. This is [prompt injection](../../ai-glossary.md#prompt-injection) at one remove, so the receiving agent's tools must do their own permission checks.

---

## Limits and permissions

*In this section*: how to stop a group of agents from running too long, and how to keep each one to its own job.

### How to limit the whole run

| Limit | What it counts | What to know |
| --- | --- | --- |
| `recursion_limit` in the config | Steps of **one** graph | The default is about 10,000, so it does not protect your bill. Every subgraph call gets a fresh count |
| `ModelCallLimitMiddleware` | Model calls of **one** agent | Three agents with a limit of 10 can make 30 calls |
| A shared counter in the context | Model calls of **all** agents in one run | `shared_budget` in `desk.py` does this |
| `max_concurrency` in the config | Work done at the same time | Limits speed, not the total |
| A time limit in your worker | Minutes | Stops a run that is slow, not only one that is long |

We ran three subgraphs of six steps each with `recursion_limit=7`. All 18 steps ran without an error, because no single graph passed the limit.

The shared counter lives in the context, so it starts again after every resume. It is also a plain number: parallel agents in different threads may go one or two calls over. If you need an exact limit for each customer, count in your database.

### How to give each agent its own permissions

1. **Split by tools.** `orders_agent` cannot pay, because it has no tool that pays. This is the strongest rule you have.
2. **Check the user inside the tool.** `can_pay` comes from the server. A supervisor must not be able to raise it.
3. **Give each tool its own credentials.** The lookup tool gets a read-only database user.
4. **Put the approval next to the action**, as `pay_order` does. An approval in the supervisor is skipped when someone calls the specialist another way.

Read [agent security](../../cca-f-master-guide/13-security.md#135-agent-security) for the wider list of threats.

---

## One graph to test

*In this section*: a small graph with a pause, whose outside parts can be swapped. The rest of the page uses it.

The model and the bank come in through the **context**, so a test can replace them.

```python title="invoice_flow.py"
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal, TypedDict

from langgraph.graph import END, START, StateGraph
from langgraph.runtime import Runtime
from langgraph.types import interrupt

from invoices import Invoice, check, pay
from models import chat_model


def read_with_model(text: str) -> Invoice:
    reader = chat_model().with_structured_output(Invoice, method="json_schema")
    return reader.invoke(f"Extract the facts:\n<invoice>{text}</invoice>")


@dataclass(frozen=True)
class Deps:
    """Everything outside the graph. Tests pass their own."""
    read: Callable[[str], Invoice] = read_with_model
    pay: Callable[[str, int], bool] = pay


class State(TypedDict, total=False):
    invoice_id: str
    text: str
    invoice: dict                 # plain data is the easiest to load again next year
    verdict: str
    decision: dict
    result: str


def read(state: State, runtime: Runtime[Deps]):
    return {"invoice": runtime.context.read(state["text"]).model_dump()}


def check_order(state: State):
    return {"verdict": check(Invoice(**state["invoice"]))}


def ask_person(state: State):
    question = {"invoice_id": state["invoice_id"], "amount_cents": state["invoice"]["total_cents"]}
    return {"decision": interrupt(question)}


def pay_invoice(state: State, runtime: Runtime[Deps]):
    new = runtime.context.pay(state["invoice_id"], state["invoice"]["total_cents"])
    return {"result": "paid" if new else "already paid"}


def reject(state: State):
    return {"result": "rejected"}


def after_check(state: State) -> Literal["pay_invoice", "ask_person", "reject"]:
    return {"ok": "pay_invoice", "needs_approval": "ask_person", "mismatch": "reject"}[state["verdict"]]


def after_person(state: State) -> Literal["pay_invoice", "reject"]:
    return "pay_invoice" if state["decision"].get("approved") is True else "reject"


def build() -> StateGraph:
    graph = StateGraph(State, context_schema=Deps)
    for node in (read, check_order, ask_person, pay_invoice, reject):
        graph.add_node(node.__name__, node)
    graph.add_edge(START, "read")
    graph.add_edge("read", "check_order")
    graph.add_conditional_edges("check_order", after_check)
    graph.add_conditional_edges("ask_person", after_person)
    graph.add_edge("pay_invoice", END)
    graph.add_edge("reject", END)
    return graph
```

`build()` returns the graph *before* `compile()`, so each test and each server can add its own checkpointer.

---

## Testing nodes, routes and pauses

*In this section*: five kinds of test, from fastest to widest. None needs a key or a network.

```python title="test_flow.py"
from typing import get_args, get_type_hints

import pytest
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.runtime import Runtime
from langgraph.types import Command

import invoice_flow as flow
from invoices import Invoice

THREAD = {"configurable": {"thread_id": "t1"}}


def fake_deps(total_cents, order_number="PO-7"):
    """A reader with a fixed answer, and a bank that remembers its payments."""
    paid = {}
    invoice = Invoice(supplier="Nordic Paper", order_number=order_number, total_cents=total_cents)

    def pay_once(key, amount):
        return key not in paid and paid.setdefault(key, amount) == amount

    return flow.Deps(read=lambda text: invoice, pay=pay_once), paid


def start(total_cents, **settings):
    graph = flow.build().compile(checkpointer=InMemorySaver())
    deps, paid = fake_deps(total_cents, **settings)
    first = graph.invoke({"invoice_id": "INV-9", "text": "..."}, THREAD, context=deps, version="v2")
    return graph, deps, paid, first


# 1. A node is a function. Call it.
def test_node_alone():
    deps, _ = fake_deps(80_000)
    update = flow.read({"text": "..."}, Runtime(context=deps))
    assert update["invoice"]["total_cents"] == 80_000


# 2. So is a route.
@pytest.mark.parametrize("decision, target", [
    ({"approved": True}, "pay_invoice"),
    ({"approved": False}, "reject"),
    ({"approved": "yes"}, "reject"),       # anything unexpected must not pay
    ({}, "reject"),
])
def test_only_a_clear_yes_pays(decision, target):
    assert flow.after_person({"decision": decision}) == target


# 3. The whole graph, once for each way through it.
def test_small_invoice_is_paid():
    _, _, paid, first = start(80_000)
    assert first.value["result"] == "paid" and paid == {"INV-9": 80_000}


def test_unknown_order_is_rejected():
    _, _, paid, first = start(80_000, order_number="PO-404")
    assert first.value["result"] == "rejected" and paid == {}


@pytest.mark.parametrize("approved, result, payments", [(True, "paid", 1), (False, "rejected", 0)])
def test_large_invoice_waits_for_a_person(approved, result, payments):
    graph, deps, paid, first = start(110_000)
    assert first.interrupts[0].value["amount_cents"] == 110_000
    assert paid == {}                                       # nothing happens before the answer
    done = graph.invoke(Command(resume={"approved": approved}), THREAD, context=deps, version="v2")
    assert done.value["result"] == result and len(paid) == payments


# 4. Part of the graph: start after one node, stop after another.
def test_from_check_to_payment():
    graph = flow.build().compile(checkpointer=InMemorySaver())
    deps, paid = fake_deps(0)
    invoice = {"supplier": "Nordic Paper", "order_number": "PO-7", "total_cents": 50_000}
    graph.update_state(THREAD, {"invoice_id": "INV-9", "invoice": invoice}, as_node="read")
    result = graph.invoke(None, THREAD, context=deps, interrupt_after=["check_order"])
    assert result["verdict"] == "ok" and paid == {}
    assert graph.get_state(THREAD).next == ("pay_invoice",)


# 5. The shape. A failure here means: look at the change, then update the test.
def test_shape():
    edges = {(e.source, e.target) for e in flow.build().compile().get_graph().edges}
    assert edges == {
        ("__start__", "read"), ("read", "check_order"),
        ("check_order", "pay_invoice"), ("check_order", "ask_person"), ("check_order", "reject"),
        ("ask_person", "pay_invoice"), ("ask_person", "reject"),
        ("pay_invoice", "__end__"), ("reject", "__end__"),
    }


def test_every_verdict_has_a_route():
    for verdict in get_args(get_type_hints(flow.check)["return"]):
        assert flow.after_check({"verdict": verdict}) in flow.build().nodes
```

Notes on each kind:

- **Partial runs** use `update_state(..., as_node="read")`, which means "act as if `read` just returned this". `None` as input means "continue".
- **Every route needs a test of its own.** `test_every_verdict_has_a_route` catches the common bug: someone adds a fourth verdict in `invoices.py`, and the route function fails on it in production.
- **Use a new checkpointer in every test**, so that tests cannot see each other's threads.
- **For agents inside a graph**, pass a scripted model. [LangChain 3](../01-langchain/03-rag-testing-and-production.md) shows how, and also how to check the request that is really sent.
- **These tests do not measure quality.** Whether the model reads invoices well is a question for [evals](../../ai-engineering-architecture/09-evals-tools-landscape.md).

---

## Old saved state, new code

*In this section*: the bug that no ordinary test finds, and that gives no error.

LangGraph does not remember which version of your code started a thread. A thread that paused last week continues with the code you deployed today. So what happens if you rename a node while someone is still waiting in it?

```python title="rename.py"
from typing import TypedDict

from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import START, StateGraph
from langgraph.types import Command, interrupt


class State(TypedDict, total=False):
    decision: str


def ask(state: State):
    return {"decision": interrupt("Pay it?")}


def version(*names, saver):
    """Build a graph that enters its first node. Any other names are kept for old threads."""
    graph = StateGraph(State)
    for name in names:
        graph.add_node(name, ask)
    return graph.add_edge(START, names[0]).compile(checkpointer=saver)


def pause_then_resume(*new_names):
    saver, thread = InMemorySaver(), {"configurable": {"thread_id": "t1"}}
    version("ask_person", saver=saver).invoke({}, thread)
    return version(*new_names, saver=saver).invoke(Command(resume="yes"), thread)


if __name__ == "__main__":
    print("renamed:", pause_then_resume("ask_approver"))
    print("old name kept:", pause_then_resume("ask_approver", "ask_person"))
```

```text title="Output"
renamed: {}
old name kept: {'decision': 'yes'}
```

The first result is the dangerous one. You may expect an error, but with version 1.3.5 the run ended normally and the approval was lost. Nothing was paid, and nobody was told. Two tests protect you:

```python title="test_old_threads.py"
import invoice_flow as flow
from rename import pause_then_resume

# Every node name that was ever released. Remove one only when no thread is waiting there.
RELEASED_NODES = {"read", "check_order", "ask_person", "pay_invoice", "reject"}


def test_released_nodes_still_exist():
    assert RELEASED_NODES <= set(flow.build().nodes)


def test_keeping_the_old_name_keeps_the_answer():
    assert pause_then_resume("ask_approver", "ask_person") == {"decision": "yes"}


def test_old_state_without_the_newest_key():
    old = {"invoice_id": "INV-1", "invoice": {"total_cents": 5}, "decision": {}}   # saved by version 1
    assert flow.after_person(old) == "reject"
```

Also keep a few saved threads from each release, with private data removed, and resume them in your test run. [Changing a graph safely](#changing-a-graph-safely) has the rules for each kind of change.

---

## Project structure and dependencies

*In this section*: where things go, and how the outside world gets in.

```text
invoice-service/
  app/
    domain/invoices.py     plain rules, no AI and no LangGraph
    graph/state.py         the state, reviewed like a database schema
    graph/nodes.py         one function per step
    graph/build.py         build(): nodes and edges only
    agents/                one file per agent: prompt, tools, limits
    deps.py                live versions of Deps
    server.py              HTTP: start, status, decide
    worker.py              takes jobs from the queue, runs the graph
  tests/
    saved_threads/         old states from each release
  langgraph.json           only if you use the Agent Server
```

| Put it in | Examples | Saved in the checkpoint? |
| --- | --- | --- |
| **State** | Invoice facts, verdict, decision | Yes, so keep it small and plain |
| **Context** | Database client, user ID, permissions, feature flags | No, so pass it on every run and every resume |
| **Config** | `thread_id`, `recursion_limit`, `max_concurrency`, tags | No |

Never put a client, a key or a permission in the state. Clients cannot be saved, keys must not be, and a saved permission is out of date the day it changes.

---

## Async and concurrency

*In this section*: running many model calls at once without overloading anything.

Use async when one process serves many runs. Use `ainvoke` or `astream`, `async def` nodes, and an async checkpointer such as `AsyncPostgresSaver`. The whole path must be async: one blocking call in an async node stops every run in that process.

```python
async def work(job):
    number = await asyncio.to_thread(old_client, job["id"])     # a library with no async version
    return {"done": [number]}

result = await graph.ainvoke({"ids": ids}, {"max_concurrency": 3})
```

We sent ten jobs with `Send`. Without the setting, all ten ran at once. With it, never more than three did. Both times the results came back in the order of the `Send` list.

`max_concurrency` protects one run. It does nothing about 200 runs at the same time. For that, limit the number of workers, and put one shared rate limit in front of the model.

---

## Serving a graph that can pause

*In this section*: an HTTP service where a run may wait for days.

A run that waits for a person cannot live inside one request. Split it into three:

| Request | Answer | Who may call it |
| --- | --- | --- |
| `POST /runs` | `202 Accepted` and an ID, at once | Any signed-in user |
| `GET /runs/{id}` | The status, and the open question if there is one | The owner, or an approver |
| `POST /runs/{id}/decision` | `202`, or `409` if someone was faster | An approver who is not the owner |

```python title="server.py"
import logging
import sqlite3
from dataclasses import dataclass
from uuid import uuid4

from fastapi import BackgroundTasks, Depends, FastAPI, Header, HTTPException
from langgraph.checkpoint.sqlite import SqliteSaver
from langgraph.types import Command
from pydantic import BaseModel, Field

from invoice_flow import Deps, build

log = logging.getLogger("runs")


@dataclass(frozen=True)
class User:
    id: str
    approver: bool = False


USERS = {"token-ana": User("ana"), "token-ben": User("ben"),           # stands in for your real sign-in
         "token-cho": User("cho", approver=True), "token-dev": User("dev", approver=True)}


def signed_in(authorization: str = Header("")) -> User:
    user = USERS.get(authorization.removeprefix("Bearer "))
    if user is None:
        raise HTTPException(401)
    return user


class NewRun(BaseModel):
    text: str = Field(min_length=1, max_length=20_000)


class Decision(BaseModel):
    question_id: str              # which question this person saw
    approved: bool


def create_app(path: str, deps: Deps) -> FastAPI:
    app = FastAPI()
    graph = build().compile(checkpointer=SqliteSaver(sqlite3.connect(path, check_same_thread=False)))

    def db(sql, *values):
        connection = sqlite3.connect(path)
        try:
            with connection:                       # commits, or rolls back on an error
                cursor = connection.execute(sql, values)
                return cursor.fetchall(), cursor.rowcount
        finally:
            connection.close()

    db("CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, owner TEXT, status TEXT)")

    def thread(run_id):
        return {"configurable": {"thread_id": run_id}}

    def work(run_id, order):
        """The worker's job. In production a queue calls this, in another process."""
        try:
            graph.invoke(order, thread(run_id), context=deps)
            status = "waiting" if graph.get_state(thread(run_id)).interrupts else "done"
        except Exception:
            log.exception("run %s failed", run_id)
            status = "failed"
        db("UPDATE runs SET status = ? WHERE id = ?", status, run_id)

    def load(run_id, user):
        rows, _ = db("SELECT owner, status FROM runs WHERE id = ?", run_id)
        if not rows or not (user.approver or rows[0][0] == user.id):
            raise HTTPException(404)               # the same answer for "missing" and "not yours"
        return rows[0]

    @app.post("/runs", status_code=202)
    def start(body: NewRun, jobs: BackgroundTasks, user: User = Depends(signed_in)):
        run_id = str(uuid4())                      # made here, never taken from the caller
        db("INSERT INTO runs VALUES (?, ?, 'queued')", run_id, user.id)
        jobs.add_task(work, run_id, {"invoice_id": run_id, "text": body.text})
        return {"id": run_id}

    @app.get("/runs/{run_id}")
    def status(run_id: str, user: User = Depends(signed_in)):
        _, state = load(run_id, user)
        saved = graph.get_state(thread(run_id))
        question = saved.interrupts[0] if state == "waiting" else None
        return {"status": state, "result": saved.values.get("result"),
                "question": question and {"id": question.id, "asks": question.value}}

    @app.post("/runs/{run_id}/decision", status_code=202)
    def decide(run_id: str, body: Decision, jobs: BackgroundTasks, user: User = Depends(signed_in)):
        owner, _ = load(run_id, user)
        if not user.approver or owner == user.id:
            raise HTTPException(403, "You may not approve this")
        open_ids = [i.id for i in graph.get_state(thread(run_id)).interrupts]
        if body.question_id not in open_ids:
            raise HTTPException(409, "That question is no longer open")
        _, claimed = db("UPDATE runs SET status = 'queued' WHERE id = ? AND status = 'waiting'", run_id)
        if not claimed:
            raise HTTPException(409, "Someone has already answered")
        answer = {"approved": body.approved, "by": user.id}
        jobs.add_task(work, run_id, Command(resume={body.question_id: answer}))
        return {"status": "queued"}

    return app
```

```python title="test_server.py"
import pytest
from fastapi.testclient import TestClient

from invoice_flow import Deps
from invoices import Invoice
from server import create_app


def as_user(name):
    return {"Authorization": f"Bearer token-{name}"}


@pytest.fixture
def service(tmp_path):
    paid = []
    invoice = Invoice(supplier="Nordic Paper", order_number="PO-7", total_cents=110_000)
    deps = Deps(read=lambda text: invoice, pay=lambda key, amount: paid.append(amount) or True)
    path = str(tmp_path / "runs.db")
    client = TestClient(create_app(path, deps))
    run_id = client.post("/runs", json={"text": "..."}, headers=as_user("ana")).json()["id"]
    return client, f"/runs/{run_id}", paid, lambda: TestClient(create_app(path, deps))


def test_pause_restart_approve(service):
    client, url, paid, restart = service
    seen = client.get(url, headers=as_user("cho")).json()
    assert seen["status"] == "waiting" and seen["question"]["asks"]["amount_cents"] == 110_000

    client = restart()                                     # a new process, days later
    yes = {"question_id": seen["question"]["id"], "approved": True}
    assert client.post(url + "/decision", json=yes, headers=as_user("cho")).status_code == 202
    assert client.get(url, headers=as_user("ana")).json()["result"] == "paid"
    assert client.post(url + "/decision", json=yes, headers=as_user("dev")).status_code == 409
    assert paid == [110_000]


def test_who_may_do_what(service):
    client, url, paid, _ = service
    question = client.get(url, headers=as_user("ana")).json()["question"]
    yes = {"question_id": question["id"], "approved": True}
    assert client.get(url).status_code == 401
    assert client.get(url, headers=as_user("ben")).status_code == 404
    assert client.post(url + "/decision", json=yes, headers=as_user("ana")).status_code == 403
    old = {"question_id": "an-older-question", "approved": True}
    assert client.post(url + "/decision", json=old, headers=as_user("cho")).status_code == 409
    assert paid == []
```

Why it is built this way:

- **The run ID is not a password.** The `runs` table says who owns it, and every request checks.
- **The approver answers one specific question.** `Command(resume={id: answer})` ties the answer to the question they saw. A plain `Command(resume=answer)` would answer whatever is open now.
- **The payment key here is the run ID.** It stops a repeated job from paying twice, but not a person who submits the same invoice twice. In production, build the key from the supplier and the supplier's own invoice number.
- **Only one answer wins.** The `UPDATE … WHERE status = 'waiting'` lets one request through, even if two arrive together.
- **The graph does not check who approved.** It receives `by` for the record. The HTTP layer did the check, so nothing else may call `resume`.

### From this example to a real worker

`BackgroundTasks` runs inside the web process, so a restart loses jobs that were queued. Replace it like this:

1. **Write the status and the job in one database transaction**, so that you never have one without the other. A jobs table in Postgres is enough to start.
2. **Let a separate worker process** take the job, run `work`, and then mark it finished.
3. **Expect every job to arrive twice.** If the thread already has a checkpoint and no open question, continue with `graph.invoke(None, …)` instead of sending the input again. Payments still need an [idempotency](../../ai-glossary.md#idempotency) key, which `pay` has.
4. **Allow one worker per thread at a time**, with a lock that expires.
5. **Look for stuck runs**: "queued" for ten minutes, or "waiting" for longer than your deadline.

The [production runbook](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md#durable-agent-workers) has the full worker, with locks and retries.

---

## Streaming from subgraphs

*In this section*: showing the specialist's words as they are written, and hiding the rest.

By default you see only the outer graph's events. With `subgraphs=True` you also get those from inside, and each part has an `ns` (namespace) that says where it came from.

```python title="stream.py"
from router import build

graph = build().compile()
question = {"messages": [{"role": "user", "content": "What was in PO-7?"}]}

for part in graph.stream(question, stream_mode=["updates", "messages"], subgraphs=True, version="v2"):
    where = part["ns"][0].split(":")[0] if part["ns"] else "outer graph"
    if part["type"] == "updates":
        print(f"[{where}] finished {list(part['data'])}")
    elif where != "outer graph" and part["data"][0].type == "AIMessageChunk" and part["data"][0].text:
        print(f"[{where}] writes {part['data'][0].text!r}")
```

An `ns` looks like `("orders:8f3c…",)`: the node name, then an ID for this call. It is empty for the outer graph. Three rules for real users:

- **List what to show, not what to hide.** The classifier's JSON and the tool results also arrive as messages. The `if` above lets only the specialists' text through.
- **Do not send `ns` or node names to the browser** as they are. Translate them into your own words, such as "Looking up your order".
- **A stream is not a record.** The user may close the page. Run the graph in a worker, and let the page read the status again when it returns. [LangChain 3](../01-langchain/03-rag-testing-and-production.md) shows how to send the events over HTTP.

---

## Agent Server or your own

*In this section*: what LangChain's server gives you, what it requires, and when your own is enough.

The open-source `langgraph` library has an MIT licence and runs anywhere. The **Agent Server** is a separate product that puts an HTTP API, a job queue and storage around your graph. You describe your project in one file:

```json title="langgraph.json"
{
  "dependencies": ["."],
  "graphs": { "invoices": "./app/graph/server_graph.py:graph" },
  "env": ".env"
}
```

```bash
pip install "langgraph-cli[inmem]"
langgraph dev
```

`langgraph dev` starts a local server for development. We ran a graph with a pause on `langgraph-cli` 0.5.2, without a LangSmith key. The local server had no sign-in at all, so do not open it to a network.

| Option | You run | What you need |
| --- | --- | --- |
| Your own service, as above | Everything | Nothing from LangChain |
| [Cloud](https://docs.langchain.com/langsmith/deploy-to-cloud-overview) | Nothing | A LangSmith Plus plan or higher |
| [Standalone server](https://docs.langchain.com/langsmith/deploy-standalone-server) | Containers, Postgres, Redis | A licence key, and network access to check it unless you have the offline mode |
| [With control plane](https://docs.langchain.com/langsmith/deploy-with-control-plane) | All of it, on Kubernetes | The Enterprise plan |

Plans and prices change, so check the [pricing page](https://www.langchain.com/pricing) before you decide. Some practical points:

- **Export a graph compiled without a checkpointer.** The server adds its own.
- **The `langgraph-api` package is not MIT.** Its licence is Elastic License 2.0. Ask whoever approves licences in your company.
- **Add your own sign-in and thread ownership.** Self-hosted servers have [no sign-in by default](https://docs.langchain.com/langsmith/auth).
- **The caller of the server's API can set the context.** In our test, a request with `"context": {"user": "mallory"}` was accepted. So never read permissions from it there. Take them from the signed-in user, and give the graph its database clients when you build it, because JSON cannot carry them.

**Choose your own service** if you already run a queue and Postgres, and have one or two graphs. **Look at the Agent Server** if you would otherwise build scheduled runs, thread search and a developer screen yourself.

---

## Watching it run

*In this section*: what to record, so that you can answer "what is it doing?" at night.

Give every run a name, tags and metadata. Nested steps inherit the tags and metadata:

```python
config = {
    "configurable": {"thread_id": run_id},
    "run_name": "invoice",
    "tags": ["graph:v7"],
    "metadata": {"run_id": run_id, "graph_version": "7"},     # no names, no invoice text
}
```

| Watch | It tells you |
| --- | --- |
| Number of runs by status, and the age of the oldest one waiting | Approvals that nobody sees |
| Model calls and cost per finished run, for each agent | A loop, or a supervisor that asks twice |
| Runs per route, and handoffs per conversation | A confused classifier, or two agents passing a user back and forth |
| Resumes that end without a result | The lost-approval bug from [old saved state](#old-saved-state-new-code) |
| Checkpoint size per thread | State that grows without a limit |

Count these in your own metrics, not only in traces, because traces are often sampled. For tracing tools and for keeping private data out of them, see [LangChain 3](../01-langchain/03-rag-testing-and-production.md) and [telemetry in the runbook](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md#telemetry-from-the-app-to-an-alert).

---

## Changing a graph safely

*In this section*: which changes are safe while threads are paused, and how to make the others.

| Change | Safe for paused threads? | How to do it |
| --- | --- | --- |
| Add a node, or change edges | Yes. Edges are not saved | Check that old threads still make sense on the new path |
| Add a state key | Yes, if nodes use `state.get("key")` | Give it a default |
| Rename or remove a node | **No.** The answer can be lost silently | Add the new node, keep the old one until nobody waits there, then remove it |
| Rename or remove a state key | **No** | Add the new key, write both, move readers, then remove the old one |
| Change the type of a key | **No** | Use a new key |
| Change the `interrupt` question | The old question is still on people's screens | Accept both kinds of answer for a while |
| Change the order of two `interrupt` calls in one node | **No.** Answers are matched by position | One `interrupt` per node |
| Change a prompt or model | It runs, but the thread now mixes two behaviours | Run evals, then release to a few users first |

Some changes are too big for this. Then run two versions: save `graph_version` in your `runs` table, send new runs to the new graph, and let old runs finish on the old one. Set a date when the old graph goes away.

LangChain's [backward compatibility guide](https://docs.langchain.com/oss/python/langgraph/backward-compatibility) says that a missing node makes the run fail. In our test it ended quietly, so do not wait for an error.

---

## Keeping the checkpoint tables small

*In this section*: why these tables grow, and three ways to slow them down.

LangGraph saves a checkpoint after every step. A graph with two nodes saved four for one run, and nothing deletes them for you.

1. **Keep the state small.** Store a file ID, not the file.
2. **Save less often where you can.** `durability="exit"` saves only when the run ends or pauses. The same test graph then saved one checkpoint, but a crash loses the work of that run.
3. **Delete on a schedule:**

```python
saver.prune(finished_thread_ids, strategy="keep_latest")   # keep the last state, drop the history
saver.delete_thread(thread_id)                             # remove everything, for example on user request
```

`prune` works on the Postgres saver. In our versions the SQLite and in-memory savers do not have it. After `keep_latest` you can still continue a thread, but you can no longer go back to an earlier step. Do not prune a thread while someone replays it from an old checkpoint. And if a law says how long you must keep payment decisions, keep them in your own table. Checkpoints are working memory, not an audit log.

---

## Go-live checklist

*In this section*: a list to copy into your release ticket.

**Agents**
- [ ] Someone wrote down why one agent was not enough, with a number.
- [ ] Each agent has only the tools it needs, and tools check the user themselves.
- [ ] One budget covers all agents in a run, and every loop has a maximum.
- [ ] No tool call can enter a saved history without its result.

**Tests**
- [ ] Every route has a test, including the unexpected answer.
- [ ] Approve, reject, answer twice and answer late are all tested.
- [ ] A saved thread from the last release can still be resumed.

**Service**
- [ ] Starting a run returns at once, and the work happens in a separate worker.
- [ ] Killing the worker in the middle of a run loses nothing and pays nothing twice.
- [ ] Owners see only their runs, and nobody approves their own.
- [ ] `max_concurrency`, `recursion_limit` and a time limit are set.

**Operations**
- [ ] An alert fires when a run waits or stays queued for too long.
- [ ] Old checkpoints are deleted on a schedule, and important decisions are stored elsewhere.

---

## Common mistakes

*In this section*: errors that are easy to make and slow to find.

| Mistake | What happens | Do this instead |
| --- | --- | --- |
| Sending the full history to each agent | Cost grows with every agent | A short brief and exact IDs |
| Copying tool calls into the parent's history | `400` on every later turn | Keep only what was said |
| Giving each inner agent its own checkpointer object | State ends up in places the outer graph cannot see | One checkpointer, on the outer graph |
| Running a paused graph inside an HTTP request | Timeouts and lost work | `202`, a worker and a status page |
| Using the thread ID as the permission | Anyone who has the link can approve | Check the owner and the role on each request |
| Renaming a node | Paused answers vanish without an error | Keep the old name until it is empty |

---

## Interview questions

*In this section*: six questions, with short answers to compare with your own.

**Q1.** A colleague proposes a supervisor with four specialist agents. What do you ask first?

<details><summary>Answer</summary>

What fails with one agent today, and how we measured it. A supervisor adds model calls and waiting time, so I want a reason such as too much context, different permissions or parallel work. If the steps are always the same, a plain graph is enough. Otherwise I would add one specialist, compare quality, cost and time on the same test set, and continue only if it wins.
</details>

**Q2.** When would you use a handoff instead of agents as tools?

<details><summary>Answer</summary>

When the specialist should talk to the user for several turns. With agents as tools, the main agent writes every answer, which is good when one request needs several specialists. With a handoff, control is saved in state, so the next message goes straight to the specialist. I must then decide what crosses over: a short brief, no tool calls, and a limit on how often control can move.
</details>

**Q3.** After a handoff, every request in one conversation fails with a 400 error. What is the likely cause?

<details><summary>Answer</summary>

A tool call in the saved history without its result. Often the model asked for two tools in one message, one of them the handoff, and the code copied only one result. Retrying cannot help, because the bad history is sent each time. I would repair the thread, let only visible messages enter the shared history, and add a test with two tool calls in one message.
</details>

**Q4.** How do you serve a graph that waits two days for an approval?

<details><summary>Answer</summary>

The start request saves the owner, queues a job and returns 202 with an ID. A worker runs the graph until it pauses, and the state is in a database, so no process stays alive. The approver answers a specific question ID. The server checks their role and that they are not the owner, moves the status from waiting to queued in one atomic update, and queues the resume. The payment uses an idempotency key, because a job may arrive twice.
</details>

**Q5.** You must rename a node, and 300 threads are paused in it. What do you do?

<details><summary>Answer</summary>

I add the new name and keep the old one pointing to the same function. New runs use the new name, and paused threads finish through the old one. I remove it when nobody waits there. I would not trust an error to warn me, since a resume into a missing node can simply end. A test that lists all released names prevents an accident.
</details>

**Q6.** Your bill doubled, but the number of runs did not. The graph has a `recursion_limit` of 50. Where do you look?

<details><summary>Answer</summary>

At model calls per run, for each agent. The recursion limit counts steps in one graph, and each subgraph call starts a new count. I would look for a supervisor that asks the same specialist again, a review loop that always uses its last round, or a growing history. Then I would add one budget for the whole run and an alert on cost per finished run.
</details>

---

## Navigation

**Previous:** [LangGraph 2: persistence and interrupts](./02-persistence-and-interrupts.md) · **Next:** [LangGraph 4: staff-level project](./04-staff-project.md)

**Related:** [Frameworks and tools](../index.md) · [LangChain 3: testing and production](../01-langchain/03-rag-testing-and-production.md) · [Agent architecture](../../cca-f-master-guide/09-agent-architecture.md) · [Production runbook](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: official pages behind this one.

- [LangChain: multi-agent patterns](https://docs.langchain.com/oss/python/langchain/multi-agent), [subagents](https://docs.langchain.com/oss/python/langchain/multi-agent/subagents) and [handoffs](https://docs.langchain.com/oss/python/langchain/multi-agent/handoffs)
- [LangGraph: subgraphs](https://docs.langchain.com/oss/python/langgraph/use-subgraphs)
- [LangGraph: testing](https://docs.langchain.com/oss/python/langgraph/test)
- [LangGraph: application structure](https://docs.langchain.com/oss/python/langgraph/application-structure)
- [LangSmith: ways to deploy](https://docs.langchain.com/langsmith/deploy-overview) and [the `langgraph` command](https://docs.langchain.com/langsmith/cli)

**Practice**

- Build the router's task with one agent that has both tools. Compare model calls, cost and answers on ten questions.
- Add a tool to `handoff.py` that lets billing hand the user back, with a maximum of three moves. Test the fourth.
- Rename `ask_person` in `invoice_flow.py`. See which test fails first, then make the change safely.
