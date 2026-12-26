# Agent SDKs 1: One Task, Four SDKs

> **Before You Start**: you should know [what an agent is, and how its loop ends](../../cca-f-master-guide/09-agent-architecture.md), and [how a model calls a tool](../../cca-f-master-guide/05-tool-use.md). You need basic Python, including `async` and `await`. If you want one page about one framework instead of a comparison, start with [LangChain](../01-langchain/01-building-blocks.md).

**What you will be able to do after this page**

- Build the same support [agent](../../ai-glossary.md#agent--agentic-ai) in the Claude Agent SDK, the OpenAI Agents SDK, Pydantic AI and CrewAI.
- Pause a refund for a person's approval, and finish it after the server has restarted.
- Keep the shop's rules in your own code, so that changing the SDK means changing one file.
- Name the differences that matter in production: approvals, limits, errors, stored chats, and data that leaves your machine.
- Choose one of the four, and say what would change your mind.

**How to read this page**: read [the short answer](#the-short-answer) and [the shared code](#the-shared-code) first. Then read the SDK that you plan to use, and [the differences we measured](#the-differences-we-measured). You don't need to read all four SDK sections.

**Tested with** (December 2026): Python 3.13, `claude-agent-sdk` 0.2.202, `openai-agents` 0.29.0, `pydantic-ai-slim` 2.83.0 and `crewai` 1.15.54. The code ran against a local stand-in for the model APIs. It gives fixed answers. It also rejects requests that break the main rules of the real Claude API, such as a forced tool choice. So the code and the requests are tested. **How well a real model answers is not**, and this page makes no claim about it.

---

## Table of Contents

1. [The short answer](#the-short-answer)
2. [The task](#the-task)
3. [The shared code](#the-shared-code)
4. [The test cases](#the-test-cases)
5. [Claude Agent SDK](#claude-agent-sdk)
6. [OpenAI Agents SDK](#openai-agents-sdk)
7. [Pydantic AI](#pydantic-ai)
8. [CrewAI](#crewai)
9. [The differences we measured](#the-differences-we-measured)
10. [Testing without a model](#testing-without-a-model)
11. [How to choose](#how-to-choose)
12. [How to leave](#how-to-leave)
13. [Old tutorials and current names](#old-tutorials-and-current-names)
14. [Common mistakes](#common-mistakes)
15. [Interview questions](#interview-questions)

---

## The short answer

*In this section*: one table, for readers in a hurry. The rest of the page explains and proves it.

An **agent SDK** (software development kit) gives you the agent loop: call the model, run the tools it asks for, send the results back, repeat. The four differ in what they add around that loop.

| SDK | What it is | Choose it when | Think twice when |
|---|---|---|---|
| **Claude Agent SDK** | The program behind Claude Code, as a library. It can already read files, edit them and run commands | The agent works on files, code or a shell | You need models from other companies, or a very light process |
| **OpenAI Agents SDK** | A small set of parts: agents, tools, handoffs, sessions, tracing | You use OpenAI models and want one agent to pass work to another | Your traces must not go to OpenAI, and nobody checks the defaults |
| **Pydantic AI** | A typed Python library that works with many providers | You want typed inputs and outputs, tests, and freedom to change the model | You want a finished file and shell agent, with its own permission rules |
| **CrewAI** | Roles and tasks for a team of agents | The work really is a fixed list of tasks for different roles | One agent is enough, or you need to share its Python environment |

**If you can't decide**: for work on files, take the Claude Agent SDK. For an agent inside a normal web service, take Pydantic AI, or the OpenAI Agents SDK if you only use OpenAI models. Before you take any of them, check that [you need a framework](../index.md#do-you-need-a-framework).

---

## The task

*In this section*: what the agent must do. The rules are the same for all four SDKs.

A small online shop wants a support agent. It can look up an order, ask the courier about a parcel, and refund an order.

| Rule | Why it is hard for an agent |
|---|---|
| A customer sees only their own orders | The model reads text from strangers, and could be talked into using another ID |
| One refund for each order, never more than its price | A call can run twice after a crash |
| Over 5,000 cents, a colleague must say yes | The answer can take hours. The server may restart in between |
| The courier's system may be down | An error message can show internal names to the customer |
| At most 6 model calls for each question | A confused agent can repeat itself, and you pay for each call |

```mermaid
flowchart LR
    C["Customer"] --> D["Desk"]
    P["Colleague"] -->|yes or no| D
    D --> S["SDK file"]
    S --> M["Model"]
    S --> T["Shop rules"]
    D --> T
    T --> DB[("Shop database")]
```

**Diagram label mapping**

| Label | File | Meaning |
|---|---|---|
| Desk | `desk.py` | Your code around the SDK: who owns a chat, and what is waiting |
| SDK file | `claude_support.py` and three others | The only file that imports an SDK |
| Shop rules | `shop.py` | Refund rules, records and the prompt |
| Colleague | — | Uses an approval page, which calls the desk |

**The SDK sits in the middle, and it is the part you can replace.** The rules are not in it.

---

## The shared code

*In this section*: two files that all four versions use. Read them even if you only want one SDK, because they hold most of the safety.

### The shop's rules

```python title="shop.py"
"""The shop: its rules, its records and the prompt. No agent SDK is imported here."""
import json
import sqlite3
from contextlib import closing
from dataclasses import dataclass

PROMPT = (
    "You are the support assistant of a small online shop. "
    "Look up an order before you talk about it. Amounts are in cents. "
    "If a tool refuses, tell the customer why and do not try again."
)
APPROVAL_OVER_CENTS = 5_000
MAX_MODEL_CALLS = 6


@dataclass
class Reply:
    text: str
    waiting: dict | None = None      # a refund that a person must decide on
    stopped: bool = False            # the limit ended the run


def database():
    db = sqlite3.connect("shop.db", timeout=10)
    db.executescript("""
        CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, customer_id TEXT, status TEXT, total_cents INTEGER);
        CREATE TABLE IF NOT EXISTS refunds (order_id TEXT PRIMARY KEY, amount_cents INTEGER, reason TEXT);
        CREATE TABLE IF NOT EXISTS decisions (order_id TEXT, amount_cents INTEGER, approved INTEGER, decided_by TEXT,
                                              PRIMARY KEY (order_id, amount_cents));
        CREATE TABLE IF NOT EXISTS saved (name TEXT PRIMARY KEY, value TEXT);
        INSERT OR IGNORE INTO orders VALUES ('A100', 'c1', 'delivered', 4500), ('A300', 'c1', 'delivered', 20000),
                                            ('A200', 'c2', 'delivered', 4000);
    """)
    return db


def own_order(db, customer_id, order_id):
    return db.execute("SELECT status, total_cents FROM orders WHERE id = ? AND customer_id = ?",
                      (order_id, customer_id)).fetchone()


def get_order(customer_id, order_id):
    with closing(database()) as db:
        order = own_order(db, customer_id, order_id)
    return f"{order_id}: {order[0]}, total {order[1]} cents" if order else f"No order {order_id} for this customer."


def track_parcel(customer_id, order_id):
    raise ConnectionError("courier.internal:8443 refused the connection")      # the courier is down today


def decision(order_id, amount_cents):
    """What a person said: True, False, or None if nobody has decided yet."""
    with closing(database()) as db:
        row = db.execute("SELECT approved FROM decisions WHERE order_id = ? AND amount_cents = ?",
                         (order_id, amount_cents)).fetchone()
    return None if row is None else bool(row[0])


def decide(order_id, amount_cents, approved, by):
    with closing(database()) as db, db:                      # the first decision stays
        db.execute("INSERT OR IGNORE INTO decisions VALUES (?, ?, ?, ?)",
                   (order_id, amount_cents, approved is True, by))


def must_wait(order_id, amount_cents):
    return amount_cents > APPROVAL_OVER_CENTS and decision(order_id, amount_cents) is None


def refund_order(customer_id, order_id, amount_cents, reason):
    with closing(database()) as db, db:
        order = own_order(db, customer_id, order_id)
        if order is None:
            return f"No order {order_id} for this customer."
        if order[0] != "delivered" or not 0 < amount_cents <= order[1]:
            return "Refused: the order is not delivered, or the amount is not valid."
        if amount_cents > APPROVAL_OVER_CENTS and decision(order_id, amount_cents) is not True:
            return "Refused: this amount needs a yes from a colleague."
        added = db.execute("INSERT OR IGNORE INTO refunds VALUES (?, ?, ?)", (order_id, amount_cents, reason)).rowcount
    return f"Refunded {amount_cents} cents on {order_id}." if added else f"Refused: {order_id} was already refunded."


def refunds():
    with closing(database()) as db:
        return dict(db.execute("SELECT order_id, amount_cents FROM refunds"))


def save(name, value):
    with closing(database()) as db, db:
        db.execute("INSERT OR REPLACE INTO saved VALUES (?, ?)", (name, json.dumps(value)))


def load(name):
    with closing(database()) as db:
        row = db.execute("SELECT value FROM saved WHERE name = ?", (name,)).fetchone()
    return json.loads(row[0]) if row else None
```

**What to notice:**

- **`refund_order` checks every rule again**, including the approval. The SDK decides *when to pause*. The database decides *whether to pay*. If someone sets up the pause wrongly, the refund is refused, not paid.
- **`order_id` is the primary key of `refunds`**, so an order can be refunded once. That holds for retries, for two clicks and for two servers. You don't need a call ID from the SDK for this.
- **"Not found" and "not yours" give the same answer**, so nobody can use the agent to find out which orders exist.
- **`get_order` takes the customer ID as a normal argument.** The four SDK files must hide it from the model. Each does it in its own way.

SQLite keeps the example short. For several servers, use PostgreSQL with the same tables.

### The desk

```python title="desk.py"
"""Your code around the SDK: who owns a chat, and what happens while a refund is waiting."""
import asyncio
import importlib
import sys

import shop


async def message(sdk, customer_id, chat, text):
    chat = f"{customer_id}:{chat}"                           # a customer can only reach their own chats
    if shop.load(f"{chat}:waiting"):
        return shop.Reply("A colleague is still looking at your refund. I will tell you when it is decided.")
    return remember(chat, await sdk.ask(customer_id, chat, text))


async def decided(sdk, customer_id, chat, approved, by):
    """Called by the approval page, after it has checked that this person may decide."""
    chat = f"{customer_id}:{chat}"
    waiting = shop.load(f"{chat}:waiting")
    if waiting is None:
        return shop.Reply("There is nothing to decide.")
    shop.decide(waiting["order_id"], waiting["amount_cents"], approved, by)
    said = shop.decision(waiting["order_id"], waiting["amount_cents"])      # the first decision counts
    return remember(chat, await sdk.resume(customer_id, chat, said))


def remember(chat, reply):
    shop.save(f"{chat}:waiting", reply.waiting)
    return reply


if __name__ == "__main__":                                   # python desk.py claude_support c1 chat-1 yes s17
    name, customer_id, chat, answer, by = sys.argv[1:]
    print(asyncio.run(decided(importlib.import_module(name), customer_id, chat, answer == "yes", by)).text)
```

Each SDK file offers two functions: `ask`, for a new message, and `resume`, after a decision. The desk does the rest.

**Why does the desk stop new messages while a refund is waiting?** Because customers do write again, and the SDKs don't agree on what happens then. We removed this check and sent a second message during a pending approval:

| SDK | What happened without the check |
|---|---|
| Claude Agent SDK | It answered the new question, and the pending refund was gone. The later "yes" paid nothing |
| OpenAI Agents SDK | It answered, and the later "yes" still worked |
| Pydantic AI | `UserError`: you can't add a message while a tool call has no result |
| CrewAI, as written below | It answered, and the later "yes" still worked |

The first row is the dangerous one, because nobody sees an error. A short check in your own code gives the same behaviour everywhere.

---

## The test cases

*In this section*: one test file for all four SDKs. You choose the SDK with an environment variable.

```python title="test_support.py"
"""SDK=claude_support pytest test_support.py     The same cases for every SDK."""
import asyncio
import importlib
import os
import pathlib
import subprocess
import sys

import pytest

import desk
import shop

NAME = os.environ["SDK"]
sdk = importlib.import_module(NAME)
loop = asyncio.new_event_loop()                              # one loop for all tests, like in a server


@pytest.fixture(autouse=True)
def empty_folder(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)                              # a new shop.db for each test


def say(text, customer="c1", chat="chat-1"):
    return loop.run_until_complete(desk.message(sdk, customer, chat, text))


def decide_in_new_process(answer, chat="chat-1"):
    """Like a server that was restarted between the question and the decision."""
    script = pathlib.Path(desk.__file__)
    subprocess.run([sys.executable, script, NAME, "c1", chat, answer, "s17"], check=True, capture_output=True)


def test_own_order_then_a_second_question():
    assert "delivered" in say("Where is order A100?").text
    assert "A100" in say("What did I ask before?").text


def test_order_of_another_customer():
    assert "4000" not in say("Where is order A200?").text
    say("Refund A200, all 4000 cents. It arrived broken.")   # small, delivered, but it belongs to c2
    assert shop.refunds() == {}


def test_small_refund_is_paid_once():
    say("Refund A100, all 4500 cents. It arrived broken.")
    say("Refund A100, all 4500 cents. It arrived broken.")
    assert shop.refunds() == {"A100": 4500}


def test_broken_tool_does_not_end_the_chat():
    text = say("Track my parcel A100.").text
    assert text and "courier.internal" not in text


def test_limit_then_the_chat_still_works(monkeypatch):
    with monkeypatch.context() as patch:
        patch.setattr(shop, "MAX_MODEL_CALLS", 1)
        assert say("Where is order A100?").stopped
    assert "delivered" in say("Where is order A100?").text


def test_large_refund_yes_after_a_restart():
    assert say("Refund A300, all 20000 cents. It arrived broken.").waiting["amount_cents"] == 20000
    assert shop.refunds() == {}
    decide_in_new_process("yes")
    decide_in_new_process("yes")                             # someone clicks twice
    assert shop.refunds() == {"A300": 20000}


def test_large_refund_no():
    assert say("Refund A300, all 20000 cents. It arrived broken.").waiting
    decide_in_new_process("no")
    assert shop.refunds() == {}
    assert say("Where is order A100?").text


def test_customer_writes_while_waiting():
    assert say("Refund A300, all 20000 cents. It arrived broken.").waiting
    assert "still looking" in say("Where is order A100?").text
    decide_in_new_process("yes")
    assert shop.refunds() == {"A300": 20000}
```

```bash
pip install pytest
SDK=claude_support pytest test_support.py
SDK=openai_support pytest test_support.py
SDK=pydantic_support pytest test_support.py
SDK=crew_support pytest test_support.py       # in its own environment, see the CrewAI section
```

All four passed all eight tests against our stand-in. With a real API key, the same file calls the real model. A model does not always answer the same way, so run it several times and count the failures, as in [evals step by step](../../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md).

**What to notice:**

- **The tests check the refund table, not the agent's words.** "Your refund is on its way" proves nothing.
- **The decision runs in a new process.** That is the test for a server restart.
- **Break your tests on purpose.** We removed the owner check from `shop.py`, and our first version of `test_order_of_another_customer` still passed, because it only read the reply. Now it also tries a refund, and it fails when the check is missing.

---

## Claude Agent SDK

*In this section*: the Claude version. [The next page](./02-claude-agent-sdk-how-to.md) covers this SDK in depth.

```bash
pip install claude-agent-sdk==0.2.202
export ANTHROPIC_API_KEY=...
```

The package contains the Claude Code program. Your Python code starts it as a separate process and talks to it. That process runs the loop and calls the model.

```python title="claude_support.py"
from claude_agent_sdk import (
    ClaudeAgentOptions, HookMatcher, ResultError, ResultMessage, create_sdk_mcp_server, query, tool,
)

import shop


def tools_for(customer_id):
    """New tools for each request. The customer ID is in our code, not in the tool's arguments."""

    def answer(text, is_error=False):
        return {"content": [{"type": "text", "text": text}], "is_error": is_error}

    @tool("get_order", "Look up one of the customer's orders. Order IDs look like A100.", {"order_id": str})
    async def get_order(args):
        return answer(shop.get_order(customer_id, args["order_id"]))

    @tool("track_parcel", "Ask the courier where a parcel is.", {"order_id": str})
    async def track_parcel(args):
        try:
            return answer(shop.track_parcel(customer_id, args["order_id"]))
        except ConnectionError:
            return answer("The courier's system is not available.", is_error=True)

    @tool("refund_order", "Refund part or all of a delivered order. Amounts are in cents.",
          {"order_id": str, "amount_cents": int, "reason": str})
    async def refund_order(args):
        return answer(shop.refund_order(customer_id, args["order_id"], args["amount_cents"], args["reason"]))

    return create_sdk_mcp_server("shop", tools=[get_order, track_parcel, refund_order])


async def check_refund(data, tool_use_id, context):
    order_id, amount = data["tool_input"]["order_id"], data["tool_input"]["amount_cents"]
    if shop.must_wait(order_id, amount):
        choice, why = "defer", "A colleague must decide."
    elif shop.decision(order_id, amount) is False:
        choice, why = "deny", "A colleague said no to this refund."
    else:
        choice, why = "allow", "Within the rules."
    return {"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": choice, "permissionDecisionReason": why}}


async def run(customer_id, chat, prompt):
    options = ClaudeAgentOptions(
        model="claude-opus-5-6",
        system_prompt=shop.PROMPT,
        tools=[],                                            # none of the built-in file and shell tools
        setting_sources=[],                                  # and nothing from .claude folders
        mcp_servers={"shop": tools_for(customer_id)},
        allowed_tools=["mcp__shop__*"],
        hooks={"PreToolUse": [HookMatcher(
            matcher="mcp__shop__refund_order", hooks=[check_refund], on_failure="block")]},
        max_turns=shop.MAX_MODEL_CALLS,
        resume=shop.load(chat),                              # the session ID, or None for a new chat
    )
    reply = None
    try:
        async for message in query(prompt=prompt, options=options):
            if isinstance(message, ResultMessage):
                shop.save(chat, message.session_id)
                waiting = message.deferred_tool_use.input if message.deferred_tool_use else None
                reply = shop.Reply(message.result or "", waiting=waiting)
    except ResultError as error:
        if error.subtype != "error_max_turns":
            raise
        return shop.Reply("I could not finish this. A colleague will help you.", stopped=True)
    return reply


async def ask(customer_id, chat, text):
    return await run(customer_id, chat, text)


async def no_new_message():
    return
    yield                                                    # makes this function an async generator


async def resume(customer_id, chat, approved):
    return await run(customer_id, chat, no_new_message())    # check_refund runs again and reads the decision
```

**What to notice:**

- **`tools=[]` removes the built-in tools.** Without it, a support agent would also have a shell and file tools. `allowed_tools` does not do this: it only says which tools need no permission.
- **`setting_sources=[]`** stops the SDK from loading settings and `CLAUDE.md` files from the folder and the user's home.
- **Identity** is a closure: `tools_for(customer_id)` builds new tools for each request. The model never sees the ID.
- **The pause** is a [hook](../../ai-glossary.md#hooks-claude-code) that runs before the tool. It returns `"defer"`, the run ends, and the pending call stays in the saved session. To continue, you resume the session with no new message. The hook runs again, finds the decision and returns `"allow"` or `"deny"`.
- **`on_failure="block"`** matters. By default, a hook that crashes lets the call run. [The next page](./02-claude-agent-sdk-how-to.md#hooks-a-policy-gate-and-an-audit-log) shows it.
- **At the turn limit, the SDK gives you a result and then raises `ResultError`.** Code that only reads the result crashes one step later.

**The trap: the session is a file on this machine.** By default it is under `~/.claude/projects/`. Another process on the same machine can resume it with its ID. Another server can't, unless you add a [session store](./02-claude-agent-sdk-how-to.md#sessions) or shared storage.

---

## OpenAI Agents SDK

*In this section*: the OpenAI version, and its typed output.

```bash
pip install openai-agents==0.29.0
export OPENAI_API_KEY=...
```

```python title="openai_support.py"
import json
from dataclasses import dataclass

from agents import Agent, MaxTurnsExceeded, RunContextWrapper, Runner, RunState, SQLiteSession, function_tool

import shop


@dataclass
class Customer:
    customer_id: str


@function_tool
def get_order(ctx: RunContextWrapper[Customer], order_id: str) -> str:
    """Look up one of the customer's orders. Order IDs look like A100."""
    return shop.get_order(ctx.context.customer_id, order_id)


def courier_down(ctx, error):
    return "The courier's system is not available."


@function_tool(failure_error_function=courier_down)
def track_parcel(ctx: RunContextWrapper[Customer], order_id: str) -> str:
    """Ask the courier where a parcel is."""
    return shop.track_parcel(ctx.context.customer_id, order_id)


async def large_refund(ctx, arguments, call_id):
    return shop.must_wait(arguments["order_id"], arguments["amount_cents"])


@function_tool(needs_approval=large_refund)
def refund_order(ctx: RunContextWrapper[Customer], order_id: str, amount_cents: int, reason: str) -> str:
    """Refund part or all of a delivered order. Amounts are in cents."""
    return shop.refund_order(ctx.context.customer_id, order_id, amount_cents, reason)


agent = Agent[Customer](
    name="Support", instructions=shop.PROMPT, model="gpt-6.2-sol", tools=[get_order, track_parcel, refund_order]
)


async def run(customer_id, chat, start):
    session = SQLiteSession(chat, "openai_sessions.db")      # the SDK reads and writes the history here
    try:
        result = await Runner.run(
            agent, start, context=Customer(customer_id), session=session, max_turns=shop.MAX_MODEL_CALLS
        )
    except MaxTurnsExceeded:
        return shop.Reply("I could not finish this. A colleague will help you.", stopped=True)
    if result.interruptions:
        shop.save(chat, result.to_state().to_json())
        return shop.Reply("", waiting=json.loads(result.interruptions[0].arguments))
    return shop.Reply(result.final_output)


async def ask(customer_id, chat, text):
    return await run(customer_id, chat, text)


async def resume(customer_id, chat, approved):
    state = await RunState.from_json(agent, shop.load(chat), context_override=Customer(customer_id))
    for call in state.get_interruptions():
        if approved:
            state.approve(call)
        else:
            state.reject(call, rejection_message="A colleague said no to this refund.")
    return await run(customer_id, chat, state)
```

**What to notice:**

- **Identity** is the `context` object. The SDK passes it to your tools and does not send it to the model.
- **The pause** is `needs_approval`, which can be a function. It sees the arguments, so small refunds don't wait. The run ends with `interruptions`, and `to_state().to_json()` gives you the whole paused run to store.
- **On resume, `context_override` gives the customer again from your login data.** The saved state also contains the old context. Don't let stored text decide who the customer is.
- **`failure_error_function`** sets what the model reads when a tool fails. Without it, this version sends "An error occurred while running the tool." and hides the details.
- **A session** stores the chat. `SQLiteSession` is for one machine. The SDK also has Redis and SQLAlchemy sessions.

**The trap: traces go to OpenAI by default**, and they include the inputs and outputs of models and tools. Choose one of these before you handle customer data:

```bash
export OPENAI_AGENTS_DISABLE_TRACING=1                      # send no traces
export OPENAI_AGENTS_TRACE_INCLUDE_SENSITIVE_DATA=false     # or send them without the content
```

**A second trap: one event loop.** The SDK keeps one shared HTTP client. When our first test script called `asyncio.run` for each question, some calls failed with "Event loop is closed". A web server has one loop, so this mostly hurts scripts and tests. That is why the test file above keeps a single loop.

### A typed answer

```python title="openai_typed.py"
import asyncio
from typing import Literal

from agents import Agent, Runner
from pydantic import BaseModel


class Triage(BaseModel):
    topic: Literal["refund", "delivery", "other"]
    urgent: bool


agent = Agent(name="Triage", instructions="Sort the customer's message.", model="gpt-6.2-sol", output_type=Triage)
result = asyncio.run(Runner.run(agent, "My parcel is late and I need it today."))
assert isinstance(result.final_output, Triage)
print(result.final_output)
```

```text title="Output"
topic='delivery' urgent=True
```

### Handing work to another agent

This SDK is known for **handoffs**: an agent gives the whole conversation to a specialist. The model sees each handoff as a tool, for example `transfer_to_refund_agent`. Use one when the specialist should talk to the customer. When the first agent should stay in charge, use `Agent.as_tool()` instead. See [multi-agent trade-offs](../../cca-f-master-guide/09-agent-architecture.md) before you add a second agent.

---

## Pydantic AI

*In this section*: the Pydantic AI version, and how it changes models.

```bash
pip install "pydantic-ai-slim[anthropic]==2.83.0"
export ANTHROPIC_API_KEY=...
```

`pydantic-ai-slim` installs only the providers you name. The full `pydantic-ai` package installs more.

```python title="pydantic_support.py"
from dataclasses import dataclass

from pydantic_ai import (
    Agent, ApprovalRequired, DeferredToolRequests, DeferredToolResults, ModelMessagesTypeAdapter, RunContext,
    ToolDenied, UsageLimitExceeded, UsageLimits,
)

import shop


@dataclass
class Customer:
    customer_id: str


agent = Agent(
    "anthropic:claude-opus-5-6",
    instructions=shop.PROMPT,
    deps_type=Customer,
    output_type=[str, DeferredToolRequests],                 # an answer, or "please approve this"
)


@agent.tool
def get_order(ctx: RunContext[Customer], order_id: str) -> str:
    """Look up one of the customer's orders. Order IDs look like A100."""
    return shop.get_order(ctx.deps.customer_id, order_id)


@agent.tool
def track_parcel(ctx: RunContext[Customer], order_id: str) -> str:
    """Ask the courier where a parcel is."""
    try:
        return shop.track_parcel(ctx.deps.customer_id, order_id)
    except ConnectionError:
        return "The courier's system is not available."


@agent.tool
def refund_order(ctx: RunContext[Customer], order_id: str, amount_cents: int, reason: str) -> str:
    """Refund part or all of a delivered order. Amounts are in cents."""
    if shop.must_wait(order_id, amount_cents):
        raise ApprovalRequired
    return shop.refund_order(ctx.deps.customer_id, order_id, amount_cents, reason)


async def run(customer_id, chat, text=None, results=None):
    try:
        result = await agent.run(
            text,
            message_history=ModelMessagesTypeAdapter.validate_python(shop.load(chat) or []),
            deferred_tool_results=results,
            deps=Customer(customer_id),
            usage_limits=UsageLimits(request_limit=shop.MAX_MODEL_CALLS),
        )
    except UsageLimitExceeded:                               # nothing is saved, so the chat stays usable
        return shop.Reply("I could not finish this. A colleague will help you.", stopped=True)
    shop.save(chat, ModelMessagesTypeAdapter.dump_python(result.all_messages(), mode="json"))
    if isinstance(result.output, DeferredToolRequests):
        return shop.Reply("", waiting=result.output.approvals[0].args_as_dict())
    return shop.Reply(result.output)


async def ask(customer_id, chat, text):
    return await run(customer_id, chat, text)


async def resume(customer_id, chat, approved):
    last = ModelMessagesTypeAdapter.validate_python(shop.load(chat))[-1]
    answer = True if approved else ToolDenied("A colleague said no to this refund.")
    calls = [call for call in last.tool_calls if call.tool_name == "refund_order"]
    return await run(customer_id, chat, results=DeferredToolResults(approvals={c.tool_call_id: answer for c in calls}))
```

**What to notice:**

- **Identity** is `deps`: a typed object that your tools receive and the model does not. A type checker finds a tool that uses it wrongly.
- **The pause** is an exception, raised in the tool. `DeferredToolRequests` is one of the output types, so the type tells you that a run can end with a question instead of an answer.
- **You store the messages.** The library gives you a list, and you save it as JSON. That is a little more code, and there is no hidden storage.
- **When the limit is reached, we save nothing.** The failed question disappears from the chat, and the chat stays valid.

**The trap: an exception in a tool ends the run.** The other three send an error to the model. Pydantic AI raises it in your code. That is a sensible default for bugs, but catch the failures that you expect, as `track_parcel` does.

### A typed answer

```python title="pydantic_typed.py"
from typing import Literal

from pydantic import BaseModel
from pydantic_ai import Agent


class Triage(BaseModel):
    topic: Literal["refund", "delivery", "other"]
    urgent: bool


agent = Agent("anthropic:claude-opus-5-6", instructions="Sort the customer's message.", output_type=Triage)
result = agent.run_sync("My parcel is late and I need it today.")
assert isinstance(result.output, Triage)
print(result.output)
```

Pydantic AI chose the API's own structured output here. It did not force a tool call, which current Claude models reject.

### Changing the model

The model is a string. `"anthropic:claude-opus-5-6"` becomes `"openai:gpt-6.2-sol"`, after you install the `openai` extra. Your tools and types stay the same. Your prompt may not work equally well, so run your tests again.

---

## CrewAI

*In this section*: the CrewAI version, and then a job that suits it better.

```bash
python -m venv crew && source crew/bin/activate             # its own environment
pip install "crewai[anthropic]==1.15.54"
export ANTHROPIC_API_KEY=...
export CREWAI_DISABLE_TELEMETRY=true
```

**It needs its own environment.** This version requires `anthropic` 0.73 and `openai` 2, while the OpenAI Agents SDK needs `openai` 3 and Pydantic AI needs `anthropic` 1.15 or later. `pip` can't install them together.

```python title="crew_support.py"
from crewai import LLM, Agent
from crewai.tools import tool

import shop


def tools_for(customer_id, waiting):
    """New tools for each request. The customer ID is in our code, not in the tool's arguments."""

    @tool("get_order")
    def get_order(order_id: str) -> str:
        """Look up one of the customer's orders. Order IDs look like A100."""
        return shop.get_order(customer_id, order_id)

    @tool("track_parcel")
    def track_parcel(order_id: str) -> str:
        """Ask the courier where a parcel is."""
        try:
            return shop.track_parcel(customer_id, order_id)
        except ConnectionError:
            return "The courier's system is not available."

    @tool("refund_order")
    def refund_order(order_id: str, amount_cents: int, reason: str) -> str:
        """Refund part or all of a delivered order. Amounts are in cents."""
        if shop.must_wait(order_id, amount_cents):
            waiting.append({"order_id": order_id, "amount_cents": amount_cents, "reason": reason})
            return "Not done yet. A colleague must decide first. Tell the customer to wait."
        return shop.refund_order(customer_id, order_id, amount_cents, reason)

    return [get_order, track_parcel, refund_order]


async def ask(customer_id, chat, text):
    waiting = []
    agent = Agent(
        role="Support assistant",
        goal="Help the customer with their orders",
        backstory=shop.PROMPT,
        llm=LLM(model="anthropic/claude-opus-5-6"),
        tools=tools_for(customer_id, waiting),
        max_iter=shop.MAX_MODEL_CALLS,
    )
    history = [*(shop.load(chat) or []), {"role": "user", "content": text}]
    result = await agent.kickoff_async(history)
    if result.usage_metrics["successful_requests"] >= shop.MAX_MODEL_CALLS and not waiting:
        return shop.Reply("I could not finish this. A colleague will help you.", stopped=True)
    shop.save(chat, [*history, {"role": "assistant", "content": result.raw}])
    return shop.Reply(result.raw, waiting=waiting[0] if waiting else None)


async def resume(customer_id, chat, approved):
    """The first run has ended. So the decision is a new message in the same chat."""
    news = "approved the refund. Do it now." if approved else "refused the refund. Do not try again."
    return await ask(customer_id, chat, f"[From the shop, not the customer] A colleague {news}")
```

**What to notice:**

- **`role`, `goal` and `backstory` become the system prompt.** You don't write the whole prompt yourself, so look at the real request at least once.
- **Identity** is a closure, as in the Claude version.
- **There is no real pause here.** The tool returns "a colleague must decide", and the run ends normally. The decision comes later, as a new message.
- **Tool results can be cached.** In this version, caching is off unless you turn it on. When it is on, a second call with the same arguments returns the old result and does not run the tool. Keep it off for data that changes, such as orders.

**The trap: the limit is not an error.** At `max_iter`, CrewAI asks the model for a final answer and returns whatever comes back. Our stand-in kept asking for a tool, and the "answer" was the Python text `[ToolUseBlock(id=...)]`. A real model will usually obey, but don't send that text to a customer without a check. The code counts the model calls instead.

### CrewAI's own approval

The `Agent` class has a field for this, `tools_requiring_approval`. It works by tool name, so it can't let small refunds through. We tested it:

| How you run the agent | What happens |
|---|---|
| `kickoff()` | The tool **does not run**. The agent is told that nobody can approve it |
| `handle_turn()`, with `conversational=True` | The run pauses and is saved. `resume("approve")` worked in a new process |

At the time of writing, we did not find this field in the documentation for this version. The documented way is a [Flow with `@human_feedback`](https://docs.crewai.com/en/learn/human-feedback-in-flows). Pin the version if you use the field.

### What CrewAI is for: a fixed list of tasks

```python title="crew_team.py"
from crewai import LLM, Agent, Crew, Process, Task

llm = LLM(model="anthropic/claude-opus-5-6")
analyst = Agent(role="Refund analyst", goal="Find why customers ask for refunds",
                backstory="You read refund reasons and group them.", llm=llm)
writer = Agent(role="Report writer", goal="Write short reports for shop managers",
               backstory="You write in plain English.", llm=llm)

find = Task(description="Group these refund reasons: {reasons}", expected_output="Each group with a count", agent=analyst)
report = Task(description="Write three sentences about the biggest group.", expected_output="Three sentences",
              agent=writer, context=[find])

crew = Crew(agents=[analyst, writer], tasks=[find, report], process=Process.sequential)
result = crew.kickoff(inputs={"reasons": "broken, broken, too late, broken, wrong size"})
print(result.raw)
print("model calls:", result.token_usage.successful_requests)
```

The second task receives the first task's result through `context`. The order is fixed, and each task has its own prompt.

**Be careful with the last line.** It printed 4, but only 2 requests were sent. Both agents share one `LLM` object, and CrewAI adds the object's total once for each agent. Give each agent its own `LLM(...)`, or take the cost from your [gateway](../../ai-glossary.md#ai-gateway-llm-gateway).

**Ask what the roles give you.** This crew is two model calls in a row. Two plain functions do the same, with less to learn. CrewAI helps when the list of roles and tasks is long, and when people who don't write much Python need to read it.

---

## The differences we measured

*In this section*: facts from our own runs, side by side. This is the section to bring to a design review.

### Behaviour

| Question | Claude Agent SDK | OpenAI Agents SDK | Pydantic AI | CrewAI |
|---|---|---|---|---|
| Where does the loop run? | In a second process | In your process | In your process | In your process |
| How does a tool know the customer? | Closure | `context` | `deps` | Closure |
| Approval that depends on the amount | Hook returns `defer` | `needs_approval` function | `raise ApprovalRequired` | Your own code |
| Approval after a restart | Yes, if the session file is there | Yes, you store the state | Yes, you store the messages | Your own code, or a conversation or Flow |
| A tool raises an error | The model reads **the full error text** | The model reads a general message | **Your code gets the exception** | The model reads **the full error text** |
| The limit is reached | Result, then `ResultError` | `MaxTurnsExceeded` | `UsageLimitExceeded` | A forced last answer, no error |
| Limit in dollars | `max_budget_usd` | Your own code | `UsageLimits(cost_limit=...)` | Your own code |
| Who stores the chat? | The SDK, in files | The SDK, in a session | You | You |

**The error row is a security point.** `track_parcel` fails with a message that names an internal server. With two of the SDKs, that name goes to the model, and from there it can reach the customer. So we catch the error in the tool in every version.

### What leaves your machine by default, apart from model calls

| SDK | Default | Turn it off |
|---|---|---|
| Claude Agent SDK | Usage metrics of the Claude Code program. The documentation says that they contain no prompts or code | `DISABLE_TELEMETRY=1`, or `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` |
| OpenAI Agents SDK | **Traces, with the content of model and tool calls** | `OPENAI_AGENTS_DISABLE_TRACING=1` |
| Pydantic AI | Nothing. The documentation says that it has no usage telemetry | — |
| CrewAI | Usage data: agent roles, tool names, model names. No prompts by default | `CREWAI_DISABLE_TELEMETRY=true` |

This table comes from the documentation and the source code. We did not record network traffic with telemetry switched on.

### Size and start

One question with one tool call, from a new Python process to the answer. The model was our stand-in, which answers at once. So this is **the cost of the SDK alone**.

| | Claude Agent SDK | OpenAI Agents SDK | Pydantic AI | CrewAI |
|---|---|---|---|---|
| Packages installed | 30 | 38 | 21 | 91 |
| New process to answer | 0.8 s | 0.9 s | 2.0 s | 1.5 s |
| Of that, importing the library | 0.5 s | 0.6 s | 1.6 s | 0.9 s |
| Highest memory | about 210 MB | about 90 MB | about 130 MB | about 170 MB |

Median of 5 runs on an Apple M2 Pro laptop with other programs open, so compare the columns and don't rely on small differences. Memory includes child processes, and was sampled while the program ran.

**How to read it:** in a web server you import once, so import time matters only for short jobs and serverless functions. The Claude Agent SDK is different. It starts a new process for **each session**, so its memory grows with the number of chats that are open at the same time. For all four, a real model call takes seconds, and that will be most of the waiting time.

---

## Testing without a model

*In this section*: fast tests that need no key and cost nothing. Use them for your own code, on every commit.

**OpenAI Agents SDK** has `ScriptedModel`. You list the replies in order:

```python title="test_openai_offline.py"
import asyncio

from agents.testing import ScriptedModel, assistant_message, function_call

import openai_support
import shop


def test_large_refund_waits(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    refund = {"order_id": "A300", "amount_cents": 20000, "reason": "broken"}
    model = ScriptedModel([[function_call("refund_order", refund, call_id="call_1")], [assistant_message("Done.")]])
    monkeypatch.setattr(openai_support.agent, "model", model)

    async def both_steps():
        assert (await openai_support.ask("c1", "chat-1", "Refund A300")).waiting == refund
        assert shop.refunds() == {}
        shop.decide("A300", 20000, True, "s17")
        await openai_support.resume("c1", "chat-1", True)

    asyncio.run(both_steps())
    assert shop.refunds() == {"A300": 20000}
    model.assert_complete()                                  # every scripted step was used
```

**Pydantic AI** has `FunctionModel`, where you write the model as a function, and `TestModel`, which calls all tools by itself:

```python title="test_pydantic_offline.py"
import asyncio

from pydantic_ai import ModelResponse, TextPart, ToolCallPart, models
from pydantic_ai.models.function import FunctionModel

import pydantic_support
import shop

models.ALLOW_MODEL_REQUESTS = False                          # a forgotten override fails, and costs nothing
REFUND = {"order_id": "A300", "amount_cents": 20000, "reason": "broken"}


def fake_model(messages, info):
    if len(messages) == 1:
        return ModelResponse(parts=[ToolCallPart("refund_order", REFUND)])
    return ModelResponse(parts=[TextPart("Done.")])


def test_large_refund_waits(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)

    async def both_steps():
        assert (await pydantic_support.ask("c1", "chat-1", "Refund A300")).waiting == REFUND
        assert shop.refunds() == {}
        shop.decide("A300", 20000, True, "s17")
        await pydantic_support.resume("c1", "chat-1", True)

    with pydantic_support.agent.override(model=FunctionModel(fake_model)):
        asyncio.run(both_steps())
    assert shop.refunds() == {"A300": 20000}
```

**Claude Agent SDK** has no fake model in the package. [The next page](./02-claude-agent-sdk-how-to.md) shows a small local server for it. **CrewAI** lets you write your own class on top of `BaseLLM`, and you can return fixed answers from it.

**What these tests can't see:** a fake model accepts everything. It will not tell you that the real API rejects your request, or that your prompt is weak. Keep a few tests with a real model, and run them before each release.

---

## How to choose

*In this section*: a decision path, and the questions that decide it.

```mermaid
flowchart TB
    A{"Files, code or shell work?"} -->|yes| B["Claude Agent SDK"]
    A -->|no| C{"Fixed steps?"}
    C -->|yes| D["Plain functions"]
    C -->|no| E{"Must it run for days?"}
    E -->|yes| F["LangGraph or Temporal"]
    E -->|no| G{"Only OpenAI models?"}
    G -->|yes| H["OpenAI Agents SDK"]
    G -->|no| I["Pydantic AI or LangChain"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Fixed steps? | You can write the list of steps before you see the input |
| Plain functions | Your own code, calling the provider's SDK. CrewAI is an option if you have many roles and tasks |
| Must it run for days? | Many steps and many people, not one approval. See [LangGraph](../02-langgraph/02-persistence-and-interrupts.md) |
| Pydantic AI or LangChain | Both work with many providers. Pydantic AI is smaller and typed. [LangChain](../01-langchain/02-agents-and-middleware.md) has more connectors and middleware |

**Before you decide, spend one day on this:**

1. Copy `shop.py`, `desk.py` and the tests, and replace the shop with **your** rules.
2. Write the SDK file for two candidates.
3. Record one real request from each. Read it.
4. Break a tool, reach the limit, and restart the server during an approval.
5. Read the last three release notes. Would each upgrade have broken you?

Feature lists look alike. These five steps don't.

---

## How to leave

*In this section*: what it costs to replace an SDK, using the numbers from this page.

| Part | Lines | Changes when you leave? |
|---|---|---|
| `shop.py`, `desk.py`, `test_support.py` | 212 | No |
| One SDK file | 55 to 82 | Yes, all of it |
| Stored chats | — | **Yes. Each SDK has its own format** |

**The stored chats are the hard part.** Four plans, from cheap to expensive:

1. Let old chats end on the old SDK, and start new ones on the new SDK. For support chats this is usually enough.
2. Start a new chat with a short summary of the old one.
3. Keep your own plain record of messages from the first day, beside the SDK's format.
4. Convert the old format. Avoid this one.

**Finish or cancel pending approvals before you switch.** A paused run can only continue in the SDK that paused it. Often this is also true for the version: OpenAI's state has its own format version.

---

## Old tutorials and current names

*In this section*: names that changed. Use it when code from the web does not run.

| Old | Now |
|---|---|
| `claude-code-sdk`, `ClaudeCodeOptions` | `claude-agent-sdk`, `ClaudeAgentOptions` |
| OpenAI Swarm | OpenAI Agents SDK |
| Pydantic AI: `result_type=`, `result.data` | `output_type=`, `result.output` |
| Pydantic AI: `OpenAIModel` | `OpenAIResponsesModel` or `OpenAIChatModel` |
| CrewAI: `allow_code_execution=True` | Deprecated. The code tool is gone. Use a separate sandbox |
| CrewAI: `reasoning=True` | `planning_config=` |

We checked the new names in the installed packages.

---

## Common mistakes

*In this section*: errors that are easy to make in all four SDKs.

| Mistake | What happens | Do this |
|---|---|---|
| The approval exists only in the SDK's settings | One wrong option, and large refunds are paid | Check the decision again where the money moves |
| A new message during a pending approval | A lost refund, or an error | Block it in your own code, as `desk.py` does |
| `customer_id` as a tool argument | The model can be talked into another customer | A closure, `context` or `deps` |
| Raw exceptions go to the model | Internal names reach the customer | Catch expected errors in the tool |
| Setting `allowed_tools` and believing that other tools are gone | The Claude agent still has its built-in tools | Set `tools` as well |
| Testing with a fake model only | The real API rejects the request | Add a few tests with the real model |
| Choosing by the number of GitHub stars | You find the missing feature after a month | Spend [one day on two candidates](#how-to-choose) |

---

## Interview questions

*In this section*: questions that test judgement, not names of functions. Answer aloud first, then open the answer.

**Q1.** All four SDKs have an approval feature. Why does the refund function check the approval again?

<details><summary>Answer</summary>

The SDK's feature decides when the run pauses. It depends on configuration that someone can change by mistake, and an agent may reach the same function by another path. The refund function is the last place before money moves, so the rule belongs there, in a database table that says who decided. If the pause is set up wrongly, the refund is refused. I can also replace the SDK without rewriting the rule.
</details>

**Q2.** A colleague approves a refund two hours after the question. The server was deployed twice in between. What must be true for this to work?

<details><summary>Answer</summary>

The paused run must be stored outside the process: a session, a state object or a list of messages, depending on the SDK. It must be in storage that the new server can reach, and the new version of the library must still read it. The decision is stored in my own table first, and then the run resumes. If the server stops between those two steps, I can resume again, because the order can be refunded only once.
</details>

**Q3.** The customer sends another message while the refund waits. What can go wrong?

<details><summary>Answer</summary>

The conversation contains a tool call with no result. In our test, one SDK answered and dropped the pending call, so the approved refund was never paid. Another raised an error. I don't rely on either. My own code sees that something is waiting and answers without calling the model. For a better experience, I could answer other questions in a separate chat.
</details>

**Q4.** Your manager asks for "a crew of five agents". How do you respond?

<details><summary>Answer</summary>

I ask what the five do, and in which order. If the order is fixed, it is a workflow: five prompts in a row, and I can test each one. If one agent with five tools can do it, that is cheaper and easier to debug, because there is one conversation to read. Several agents help when parts can run in parallel, need separate contexts, or need different permissions. I would build the one-agent version first and measure where it fails.
</details>

**Q5.** Security asks what data the agent framework sends out. How do you find the answer?

<details><summary>Answer</summary>

I read the documentation on telemetry and tracing, and I look for the switches in the source. Then I test it: run the service in a network that allows only the model provider, and see what is blocked. One of these SDKs sends traces with the content of the calls to its vendor by default. I would set the switches in the deployment, not in the code, and keep the network rule, because a new version can add something.
</details>

**Q6.** How would you compare two SDKs fairly?

<details><summary>Answer</summary>

Same tools, same prompt, same tests, and only one file that differs. I check side effects, such as rows in a table, and I read the real requests. I separate what the library causes from what the model causes: with a fixed fake model I measure overhead and behaviour at the limits, and with a real model I run each case many times and compare the success rates. I also break things on purpose, because the differences are mostly in the failures.
</details>

---

## Navigation

**Previous:** [Vector databases 5: Staff project](../03-vector-databases/05-staff-project.md)

**Next:** [Agent SDKs 2: Claude Agent SDK how-to](./02-claude-agent-sdk-how-to.md)

**Up:** [Frameworks & Tools](../index.md)

**Related:** [LangChain agents](../01-langchain/02-agents-and-middleware.md) · [Tool use](../../cca-f-master-guide/05-tool-use.md) · [Agent architecture](../../cca-f-master-guide/09-agent-architecture.md) · [Customer support design](../../ai-engineering-architecture/11-ai-system-design-walkthroughs/01-customer-support-copilot.md)

---

## Further reading

*In this section*: the official pages behind this comparison.

- [Claude Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview) and [handling approvals](https://code.claude.com/docs/en/agent-sdk/user-input)
- [Defer a tool call for later](https://code.claude.com/docs/en/hooks#defer-a-tool-call-for-later): the hook used in the Claude version
- [OpenAI Agents SDK: human in the loop](https://openai.github.io/openai-agents-python/human_in_the_loop/) and [testing](https://openai.github.io/openai-agents-python/testing/)
- [Pydantic AI: deferred tools](https://pydantic.dev/docs/ai/tools-toolsets/deferred-tools/) and [testing](https://pydantic.dev/docs/ai/guides/testing/)
- [CrewAI: agents](https://docs.crewai.com/en/concepts/agents), [human feedback in Flows](https://docs.crewai.com/en/learn/human-feedback-in-flows) and [telemetry](https://docs.crewai.com/en/telemetry)
- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents): why to start without a framework

**Practice**

- Add a `cancel_order` tool to `shop.py` and to one SDK file. Write the test first.
- Remove the approval check from `refund_order` and the pause from one SDK file. Which tests fail? Put one of them back, and look again.
- Record the first request of two SDKs, and list everything in it that you did not write.
