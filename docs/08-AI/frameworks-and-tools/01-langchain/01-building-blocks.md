# LangChain 1: Building Blocks

> **Before You Start**: this page teaches the parts of LangChain that you use in every project: models, messages, prompts, structured output and tools. You need basic Python. It helps to know:
> - [what a Claude API request and response look like](../../cca-f-master-guide/02-claude-api-fundamentals.md)
> - [what tool calling is](../../cca-f-master-guide/05-tool-use.md)
> - [whether you need a framework at all](../index.md)

**What you will be able to do after this page**

- Explain what each LangChain package does, and how LangChain, LangGraph and Deep Agents fit together.
- Decide when LangChain helps, and when the provider's own [SDK](../../ai-glossary.md#sdk-software-development-kit) (Software Development Kit) is the better choice.
- Call a model, read its answer safely, and stream, batch or run calls at the same time.
- Get [structured output](../../ai-glossary.md#structured-output) that your code can trust, and handle the cases where it fails.
- Define tools, and write the tool loop by hand once, so that agents hold no mystery.
- Spot out-of-date tutorials and translate them to the current API.

**How to read this page**: read it in order the first time, and type in the examples. Later, use it as a how-to list. If you have time for only two sections, read [structured output](#structured-output-answers-your-code-can-use) and [tools](#tools-letting-the-model-ask-for-work).

**Tested with** (December 2026): Python 3.13, `langchain` 1.7.1, `langchain-core` 1.9.6, `langchain-anthropic` 1.9.2 and `langgraph` 1.3.5. The titled examples were run against a local stand-in for the Claude API that rejects the bad requests described on this page. They were not run against a live model, so your answers will be worded differently.

---

## Table of Contents

1. [What LangChain is](#what-langchain-is)
2. [When to use it, and when not](#when-to-use-it-and-when-not)
3. [Set up](#set-up)
4. [Your first call, and how to read the answer](#your-first-call-and-how-to-read-the-answer)
5. [Messages: the conversation is a list](#messages-the-conversation-is-a-list)
6. [Model settings, and changing provider](#model-settings-and-changing-provider)
7. [Streaming, batches and async](#streaming-batches-and-async)
8. [Prompt templates and chains](#prompt-templates-and-chains)
9. [Structured output: answers your code can use](#structured-output-answers-your-code-can-use)
10. [Tools: letting the model ask for work](#tools-letting-the-model-ask-for-work)
11. [When the model is newer than the package](#when-the-model-is-newer-than-the-package)
12. [Translating old tutorials](#translating-old-tutorials)
13. [Common mistakes](#common-mistakes)
14. [Interview questions](#interview-questions)

---

## What LangChain is

*In this section*: the packages behind the name, and how they fit together. Read it if "LangChain", "LangGraph" and "LangSmith" sound like the same thing.

**LangChain** is an open-source framework for building applications on top of an [LLM](../../ai-glossary.md#llm-large-language-model) (Large Language Model). It gives you two things:

- **One interface to many models.** Claude, GPT, Gemini and local models all accept the same messages and return the same type of answer.
- **A ready-made agent loop.** The model picks a tool, your code runs it, the model sees the result, and so on until it is done.

```mermaid
flowchart TB
    APP["Your application"] --> DA["Deep Agents"]
    APP --> LC["langchain"]
    DA --> LC
    LC --> LG["langgraph"]
    LC --> CORE["langchain-core"]
    LG --> CORE
    PROV["langchain-anthropic<br/>langchain-openai · …"] --> CORE
    LC -.->|"loads the one you name"| PROV
    PROV --> API["Model provider's API"]
    LC -.->|"traces, if switched on"| LS["LangSmith"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Your application | Your code. It can use any layer directly |
| Deep Agents | A ready-made agent with planning, files and sub-agents, for long open-ended tasks |
| langchain | The agent loop (`create_agent`), middleware, and `init_chat_model` |
| langgraph | The engine under the agent loop: state, saving, pausing and resuming |
| langchain-core | The shared types: messages, tools, prompts, the `\|` operator |
| langchain-anthropic, langchain-openai | One package for each provider. It turns shared types into that provider's requests |
| Model provider's API | The service that runs the model |
| LangSmith | A separate hosted product for tracing and evaluation. Optional |

You will also meet **`langchain-classic`**. It holds the older chains, retrievers and agents that were moved out of `langchain` at version 1.0. Install it only to keep old code running.

**Which layer do I start with?**

| You want | Start with |
|---|---|
| A few model calls in a fixed order | The provider's SDK, or `langchain` models without an agent |
| An assistant that chooses between tools | `create_agent` in `langchain` ([page 2](./02-agents-and-middleware.md)) |
| Your own control flow, with branches, loops and long pauses | `langgraph` |
| A long research or coding task with planning and files | Deep Agents |

You can move down a layer later. An agent made with `create_agent` *is* a LangGraph graph, so nothing is thrown away.

---

## When to use it, and when not

*In this section*: an honest comparison with the plain SDK. Read it before you add the dependency.

| Use LangChain when | Use the provider's SDK when |
|---|---|
| You need several providers, or want to be able to switch | You use one provider and expect to stay |
| You are building an agent, and want approval, retries, limits and saved conversations ready-made | You make one or two calls in a fixed order |
| Several teams should build agents the same way | You need a provider's newest feature on the day it ships |
| You want its connectors for documents, databases and search | You want the fewest dependencies and the shortest stack traces |

**What it costs you:**
- **A layer between you and the API.** When something fails, you need to know what was really sent. [Page 3](./03-rag-testing-and-production.md) shows how to check it.
- **A delay for new models and features.** The provider package has to catch up. This page has [a real example](#when-the-model-is-newer-than-the-package).
- **Fast change.** Many tutorials online are for versions before 1.0 and no longer work.

**A useful test:** if you delete the framework and your code gets shorter, you didn't need it.

---

## Set up

*In this section*: install the packages, set a key, and create the one file that every later example imports.

```bash
python -m venv .venv && source .venv/bin/activate
pip install "langchain==1.7.1" "langchain-anthropic==1.9.2"
export ANTHROPIC_API_KEY="..."     # use your secret store in production, never the code
```

Pin exact versions. A small upgrade can change what is sent to the model.

Now put model choice in **one file**. When you change model, you change one line, not thirty.

```python title="models.py"
from langchain.chat_models import init_chat_model

MAIN = "anthropic:claude-opus-5-5"
FAST = "anthropic:claude-haiku-5-5"


def chat_model(name=MAIN, **settings):
    """One place to choose the model, its limits and its retries."""
    options = {"max_tokens": 16_000, "timeout": 60, "max_retries": 2} | settings
    return init_chat_model(name, **options)
```

- The name is `provider:model`. The part before the colon picks the package.
- `max_tokens` is the most the model may write in one answer, thinking included. Set it yourself, because the default depends on the model and the package version.
- `timeout` is in seconds. `max_retries` covers short network errors and rate limits.

---

## Your first call, and how to read the answer

*In this section*: one call, and the four fields to read on the result. It includes the most common beginner bug: reading `.content` instead of `.text`.

```python title="first_call.py"
from models import chat_model

model = chat_model()
answer = model.invoke("In one sentence, what is a refund policy?")

print(answer.text)                                          # the words
print(answer.usage_metadata["output_tokens"])               # what you pay for
print(answer.response_metadata["stop_reason"])              # why it stopped, in the provider's words
print(answer.response_metadata["normalized_finish_reason"]) # the same, in LangChain's words
print(type(answer.content).__name__)                        # list or str: it depends on the reply!
```

`invoke` returns an **`AIMessage`**. These are the fields that matter:

| Field | What it holds | Use it for |
|---|---|---|
| `.text` | All text parts, joined into one string | Showing or storing the answer |
| `.content` | The provider's raw parts. A string, or a list | Sending the message back. Rarely for reading |
| `.content_blocks` | The same parts in LangChain's common format | Code that must work with several providers |
| `.tool_calls` | Tools the model wants to run | [Tools](#tools-letting-the-model-ask-for-work) |
| `.usage_metadata` | Input, output and cached tokens | Cost |
| `.response_metadata` | Model name, stop reason and other details | Checks and debugging |

### Why `.content` surprises people

Current Claude models [think before they answer](../../ai-glossary.md#extended-thinking--adaptive-thinking), so an answer often has two parts:

```
[{"type": "thinking", "thinking": "", "signature": "..."},
 {"type": "text", "text": "A refund policy says when ..."}]
```

For a simple question, the model may skip the thinking. Then LangChain gives you a plain string instead. So code such as `answer.content.upper()` works for one question and crashes on the next. **Read `.text`. Keep the whole message** when you continue the conversation, because the thinking part must go back unchanged.

### Check why it stopped

A call can succeed and still not give you a full answer.

| `stop_reason` from Claude | Meaning | What to do |
|---|---|---|
| `end_turn` | Finished normally | Use the answer |
| `tool_use` | It wants a tool | Run the tool, then call again |
| `max_tokens` | It was cut off | Raise the limit, or ask for less. Never save the half answer |
| `refusal` | It declined | Tell the user, or send it to a person |

```python title="checked_call.py"
from models import chat_model


def ask(question):
    answer = chat_model().invoke(question)
    reason = answer.response_metadata["stop_reason"]
    if reason != "end_turn":
        raise RuntimeError(f"No complete answer: {reason}")
    return answer.text


if __name__ == "__main__":
    try:
        print(ask("Summarise our refund policy."))
    except RuntimeError as error:
        print(error)
```

A refusal is **not** an exception. Without this check, you would show the user an empty answer.

---

## Messages: the conversation is a list

*In this section*: the four message types, how to continue a conversation, and how to send an image. The model remembers nothing between calls, so this list is its whole memory.

| Type | Who is speaking | Dictionary form |
|---|---|---|
| `SystemMessage` | You, the developer: the role and the rules | `{"role": "system", "content": ...}` |
| `HumanMessage` | The user | `{"role": "user", "content": ...}` |
| `AIMessage` | The model | `{"role": "assistant", "content": ...}` |
| `ToolMessage` | Your code, giving a tool's result | `{"role": "tool", ...}` |

```python title="conversation.py"
from langchain.messages import HumanMessage, SystemMessage

from models import chat_model

model = chat_model()
messages = [
    SystemMessage("You answer questions for a small online shop. Be brief."),
    HumanMessage("Do you ship to Norway?"),
]

first = model.invoke(messages)
messages.append(first)                                   # the whole AIMessage, not first.text
messages.append(HumanMessage("And how long does it take?"))

second = model.invoke(messages)
print(second.text)
print(len(messages), "messages sent on the second call")
```

The second question only makes sense because the first question and answer were sent again. This also means that long conversations cost more with every turn. [Page 2](./02-agents-and-middleware.md) shows how to save conversations and keep them short.

### How to send an image

A message can hold several parts. Put the image before the question.

```python title="read_receipt.py"
import base64

from langchain.messages import HumanMessage

from models import chat_model


def read_receipt(image: bytes, mime_type="image/png"):
    message = HumanMessage([
        {"type": "image", "base64": base64.b64encode(image).decode(), "mime_type": mime_type},
        {"type": "text", "text": "What is the total on this receipt? Say 'unreadable' if you are not sure."},
    ])
    return chat_model().invoke([message]).text


if __name__ == "__main__":
    print(read_receipt(b"put real image bytes here"))   # e.g. Path("receipt.png").read_bytes()
```

This is LangChain's common format. The provider package turns it into the form that the provider expects.

---

## Model settings, and changing provider

*In this section*: which settings to use, one that current Claude models refuse, and what really changes when you switch provider.

| Setting | What it does | Advice |
|---|---|---|
| `max_tokens` | Limit on one answer, thinking included | Always set it |
| `timeout`, `max_retries` | How long to wait, how often to try again | Total wait can be `timeout × (max_retries + 1)` |
| `effort` | How hard Claude works: `low`, `medium`, `high`, `xhigh`, `max` | `low` for simple jobs. Test before you raise it |
| `temperature` | Randomness, on models that accept it | **Leave it out for current Claude models** |

### `temperature` fails, and LangChain does not warn you

Almost every old tutorial writes `temperature=0`. Current Claude models reject it. LangChain passes it on without a warning, so you only find out from the API:

```python title="temperature_fails.py"
from models import chat_model

try:
    chat_model(temperature=0).invoke("Hello")
except Exception as error:
    print(type(error).__name__, "->", str(error)[:60])

print(chat_model(effort="low").invoke("Hello").text)    # this is the control to use instead
```

`temperature=0` never guaranteed identical answers anyway. For steady output, use a clear prompt, [structured output](#structured-output-answers-your-code-can-use), and [evals](../../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md).

### How to switch provider

```bash
pip install langchain-openai
```

```python
model = chat_model("openai:<model name>")     # nothing else in your code changes
```

If the package is missing, you get a clear `ImportError` with its name.

**The code is portable. The behaviour is not.** After a switch, these need testing again: prompts, tool descriptions, settings, price, speed, and what the model refuses. Run your [evals](../../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) before you switch for real.

---

## Streaming, batches and async

*In this section*: three ways to run a call. Use streaming when a person is waiting, a batch when you have a list, and async inside a web server.

### How to stream words as they arrive

```python title="stream_answer.py"
from models import chat_model

whole = None
for part in chat_model().stream("Explain our delivery times."):
    print(part.text, end="", flush=True)
    whole = part if whole is None else whole + part      # parts can be added together

print()
assert whole.response_metadata["stop_reason"] == "end_turn"
print("output tokens:", whole.usage_metadata["output_tokens"])
```

Some parts have empty text, because the model is thinking or a part is starting. That is normal. Always look at the stop reason at the end: a stream can stop half-way through a sentence.

### How to run many inputs at once

```python title="batch_reviews.py"
from models import FAST, chat_model

reviews = ["Arrived broken.", "Great shoes!", "Where is my parcel?"]
prompts = [f"Answer with one word, positive or negative: {r}" for r in reviews]

results = chat_model(FAST).batch(
    prompts,
    config={"max_concurrency": 2},      # protects your rate limit
    return_exceptions=True,             # one failure must not lose the others
)

for review, result in zip(reviews, results):
    print(review, "->", "FAILED" if isinstance(result, Exception) else result.text)
```

Results come back in the same order as the inputs. Two warnings:

- Without `return_exceptions=True`, one bad input raises an error and you lose all the finished work.
- `.batch()` sends normal requests side by side, at the normal price. It is **not** the provider's [Batch API](../../ai-glossary.md#batch-api), which is slower and cheaper.

### How to call the model from async code

Every method has an async twin: `ainvoke`, `astream`, `abatch`. Use them in a web server, so one slow answer does not block other users.

```python title="async_calls.py"
import asyncio

from models import chat_model


async def main():
    model = chat_model()
    title, summary = await asyncio.gather(
        model.ainvoke("Write a title for: our spring sale starts Monday"),
        model.ainvoke("Summarise: our spring sale starts Monday"),
    )
    print(title.text, "|", summary.text)


asyncio.run(main())
```

---

## Prompt templates and chains

*In this section*: reusable prompts, joining steps with `|`, and why you should often write a normal function instead.

A **prompt template** is a list of messages with gaps to fill in:

```python title="reply_chain.py"
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate

from models import chat_model

prompt = ChatPromptTemplate.from_messages([
    ("system", "You write short, kind replies for an online shop. Reply in {language}."),
    ("human", "<customer_email>\n{email}\n</customer_email>"),
])

chain = prompt | chat_model() | StrOutputParser()

if __name__ == "__main__":
    print(chain.invoke({"language": "English", "email": "My mug arrived broken."}))
```

The `|` joins steps, as in a Unix shell: the output of one is the input of the next. LangChain calls this **LCEL** (LangChain Expression Language), and any step is a **Runnable**. The joined chain also has `stream`, `batch` and `ainvoke`, without extra work.

**Two details that catch people:**
- Curly brackets mean a gap. To show real JSON inside a template, double them: `{{"status": "ok"}}`.
- Fill gaps with **data**, and keep the rules in the system message. The tags around the email help the model tell data from instructions, but they are not a security wall. See [prompt injection](../../cca-f-master-guide/13-security.md#132-prompt-injection).

### How to run steps side by side

```python title="parallel_chain.py"
from langchain_core.output_parsers import StrOutputParser
from langchain_core.prompts import ChatPromptTemplate
from langchain_core.runnables import RunnableParallel

from models import FAST, chat_model


def step(instruction):
    return ChatPromptTemplate.from_template(instruction + "\n\n{text}") | chat_model(FAST) | StrOutputParser()


both = RunnableParallel(
    summary=step("Summarise in one sentence:"),
    mood=step("Name the customer's mood in one word:"),
)

result = both.invoke({"text": "I have waited three weeks for my parcel."})
print(sorted(result))      # ['mood', 'summary']
```

### When a plain function is better

A chain is good for a straight line. As soon as you need an `if`, a loop or error handling, write Python:

```python title="plain_function.py"
from models import chat_model


def reply(email, language="English"):
    if len(email) > 20_000:
        raise ValueError("Email is too long")
    answer = chat_model().invoke([
        {"role": "system", "content": f"You write short, kind replies for an online shop. Reply in {language}."},
        {"role": "user", "content": f"<customer_email>\n{email}\n</customer_email>"},
    ])
    return answer.text


print(reply("My mug arrived broken."))
```

It is easier to read, test and debug, and it needs no new words. **Default to this.** Use a chain when you want streaming or batching across several steps for free.

---

## Structured output: answers your code can use

*In this section*: how to get a checked Python object instead of text, which method to choose, and what to do when it fails.

Describe the answer as a Pydantic class. Field descriptions are part of the prompt, so write them for the model.

```python title="triage.py"
from typing import Literal

from pydantic import BaseModel, Field

from models import chat_model


class Ticket(BaseModel):
    """A customer message, sorted for the support team."""
    category: Literal["delivery", "refund", "product", "other"]
    urgent: bool = Field(description="True only if the customer cannot wait until tomorrow")
    order_id: str | None = Field(description="Like A100. Null if the customer gives none")
    summary: str = Field(description="One sentence, for a colleague")


sorter = chat_model().with_structured_output(Ticket, method="json_schema")

if __name__ == "__main__":
    ticket = sorter.invoke("Order A100 arrived broken and I need it for a wedding tonight!")
    print(ticket.category, ticket.urgent, ticket.order_id)
```

`order_id` may be null on purpose. If a field is required and the message has no answer, the model has to invent one.

### Always pass `method="json_schema"` for Claude

| Method | How it works | With current Claude models |
|---|---|---|
| `"json_schema"` | The provider makes the answer follow the schema | **Use this** |
| `"function_calling"` (the default) | Pretends the schema is a tool, and forces the model to call it | Claude Opus 5.5 rejects forced calls. LangChain then only *asks* for the call, and raises an error if it does not come |

The default stays for the sake of older code. You get a warning, which is easy to miss in a log.

### What the schema guarantees, and what it doesn't

- **Shape, yes:** the fields, their types and the allowed values in a `Literal`.
- **Number limits, not by the model:** for `Field(ge=1, le=5)`, the limits are sent only as a hint in the description. Pydantic checks them afterwards and can still fail.
- **Truth, no:** `order_id="A100"` can be valid and wrong. Check it against your database.

### How to handle a failure

With `include_raw=True` you get the error as a value, together with the raw message:

```python title="triage_safely.py"
from typing import Literal

from pydantic import BaseModel, Field

from models import chat_model


class Rating(BaseModel):
    """How happy a customer sounds."""
    score: int = Field(ge=1, le=5, description="1 is angry, 5 is delighted")
    language: Literal["en", "de", "other"]


rater = chat_model().with_structured_output(Rating, method="json_schema", include_raw=True)


def rate(text, attempts=2):
    for _ in range(attempts):
        result = rater.invoke(text)
        if result["parsed"] is not None:
            return result["parsed"]
        print("Not usable:", type(result["parsing_error"]).__name__)
        if result["raw"].response_metadata["stop_reason"] == "refusal":
            break                               # asking again will not help
    return None                                 # the caller sends it to a person


if __name__ == "__main__":
    print(rate("Best shop ever!"))
```

Without `include_raw`, bad output raises `OutputParserException` and a refusal raises `ModelRefusalError`. Both are in `langchain_core.exceptions`. Limit the attempts, and always have an answer for "still not usable". For more patterns, see [validation and retry](../../cca-f-master-guide/04-structured-outputs.md#43-reliability-and-the-validation-retry-loop-officially-named-in-d4).

---

## Tools: letting the model ask for work

*In this section*: how to define a tool, what the model really sees, and the loop that every agent runs. Write it by hand once. After that, let `create_agent` do it.

A **tool** is a Python function that the model may ask for. The model never runs it. It sends a name and arguments, and **your code** decides whether to run it.

```python title="tools_basics.py"
from typing import Literal

from langchain.tools import tool

STOCK = {"mug": 12, "lamp": 0}


@tool
def check_stock(product: Literal["mug", "lamp"]) -> str:
    """Get how many of a product are in stock now. Use it before you promise a delivery."""
    return f"{product}: {STOCK[product]} in stock"


if __name__ == "__main__":
    print(check_stock.name)
    print(check_stock.description)
    print(check_stock.args)
    print(check_stock.invoke({"product": "mug"}))     # test it like any function
```

The model sees only three things: the **name**, the **docstring** and the **argument types**. It does not see your code. So:

| Do | Why |
|---|---|
| Say what it does **and when to use it** | The docstring is how the model chooses |
| Use `Literal`, `int` and clear names | Fewer wrong arguments |
| Return short, readable text | You pay for each word on every later turn |
| Return "No order A999" for a normal miss | The model can correct itself or ask the user |
| Check permissions inside the tool | The arguments come from a model that may have read hostile text |

For arguments that need more explanation, use `@tool(parse_docstring=True)` with an `Args:` section, or pass a Pydantic class as `args_schema`. More on good tools: [tool design](../../cca-f-master-guide/05-tool-use.md).

### The tool loop, by hand

```python title="tool_loop.py"
from langchain.messages import HumanMessage, SystemMessage, ToolMessage

from models import chat_model
from tools_basics import check_stock

TOOLS = {check_stock.name: check_stock}


def run_tool(call):
    """Always give a result back, even for a failure. The model needs one answer for each call."""
    try:
        return TOOLS[call["name"]].invoke(call)        # passing the call returns a ToolMessage
    except Exception as error:                         # unknown tool, bad arguments, or a crash
        return ToolMessage(f"Error: {type(error).__name__}", tool_call_id=call["id"], status="error")


def answer(question, max_steps=5):
    model = chat_model().bind_tools(list(TOOLS.values()))
    messages = [SystemMessage("You help customers of a small shop."), HumanMessage(question)]
    for _ in range(max_steps):
        reply = model.invoke(messages)
        messages.append(reply)                         # 1. keep the whole message
        if not reply.tool_calls:
            return reply.text                          # 2. no tool wanted: finished
        messages += [run_tool(call) for call in reply.tool_calls]    # 3. one result for each call
    raise RuntimeError("Too many steps")               # 4. never loop for ever


if __name__ == "__main__":
    print(answer("Can I get a mug and a lamp?"))
```

The four numbered lines are where most hand-written loops go wrong:

1. **Appending only the text** loses the tool request, and the API rejects the next call.
2. **Assuming there is always a tool call** crashes on a normal answer.
3. **Skipping one result.** The model can ask for several tools at once, and each needs an answer, even if it failed.
4. **No limit.** A confused model can repeat the same call until you notice the bill.

That is all an agent is. `create_agent` runs this same loop, and adds saved conversations, approval, retries and limits. Continue on [page 2](./02-agents-and-middleware.md).

---

## When the model is newer than the package

*In this section*: what breaks when a model comes out before your LangChain package knows it. Read it before you change a model name.

The provider package keeps a list of what each model can do. For a name it doesn't know, it guesses. We tried `claude-opus-5-6` with `langchain-anthropic` 1.9.2, which does not know that name yet, and looked at the requests it builds:

| What the package does | For `claude-opus-5-5` (known) | For `claude-opus-5-6` (unknown) | Result |
|---|---|---|---|
| Default `max_tokens` | 128,000 | **4,096** | Long answers are cut off |
| `with_structured_output(X)` | Asks for a tool call | **Forces** a tool call | The API returns a 400 error |
| `create_agent(..., response_format=X)` | Uses the provider's schema feature | **Forces** a tool call | The API returns a 400 error |

There is no "unknown model" warning. **The safe pattern** is to be explicit, so that nothing depends on the guess:

```python title="new_model.py"
from langchain.agents import create_agent
from langchain.agents.structured_output import ProviderStrategy
from pydantic import BaseModel

from models import chat_model


class City(BaseModel):
    """A city."""
    name: str


new = chat_model("anthropic:claude-opus-5-6", max_tokens=16_000)            # 1. set the limit
print(new.with_structured_output(City, method="json_schema").invoke("Capital of France?"))    # 2. name the method

agent = create_agent(new, tools=[], response_format=ProviderStrategy(City))    # 3. name the strategy
result = agent.invoke({"messages": [{"role": "user", "content": "Capital of France?"}]})
print(result["structured_response"])
```

**Before you change a model name:**
1. Upgrade the provider package, and search its release notes for the new name.
2. Look at the request that is really sent. [Page 3](./03-rag-testing-and-production.md) has a test for this.
3. Run your evals on both models, and compare cost as well as quality.

---

## Translating old tutorials

*In this section*: a table from old names to current ones. Use it when an example fails with `ImportError`.

Version 1.0 removed most of the old `langchain` package. If you see a name on the left, the article is out of date.

| Old tutorial | Now |
|---|---|
| `from langchain.llms import OpenAI`, `ChatOpenAI(...)` in every file | `init_chat_model("provider:model")` |
| `llm("text")`, `.predict()`, `.run()` | `.invoke()` |
| `LLMChain(llm=..., prompt=...)` | `prompt \| model`, or a plain function |
| `initialize_agent`, `AgentExecutor` | `from langchain.agents import create_agent` |
| `langgraph.prebuilt.create_react_agent` | `create_agent`. The argument `prompt` is now `system_prompt` |
| `ConversationBufferMemory` | A checkpointer and a `thread_id` ([page 2](./02-agents-and-middleware.md)) |
| `RetrievalQA`, `ConversationalRetrievalChain` | Your own retrieval step or tool ([page 3](./03-rag-testing-and-production.md)) |
| `from langchain.text_splitter import ...` | `from langchain_text_splitters import ...` |
| `from langchain.schema import HumanMessage` | `from langchain.messages import HumanMessage` |
| `PydanticOutputParser` with format instructions in the prompt | `with_structured_output(..., method="json_schema")` |
| `temperature=0` everywhere | Leave it out for current Claude models |

If you must keep old code alive, install `langchain-classic` and change `from langchain.chains` to `from langchain_classic.chains`. Treat it as a bridge, not a home.

---

## Common mistakes

*In this section*: the errors we see most, with the fix. Use it as a review checklist.

| Mistake | What happens | Fix |
|---|---|---|
| Reading `.content` as a string | Crashes whenever the model returns several parts | Read `.text` |
| Saving only `.text` in the history | Lost thinking and tool requests, then a 400 error | Append the whole message |
| Ignoring the stop reason | Half answers and refusals are shown as real ones | Check it on every call |
| Leaving the default structured output method | Works with one model, fails with another | `method="json_schema"` |
| Making every field required | The model invents values | Allow null, and say when to use it |
| Trusting number limits in the schema | A later validation error, or a bad value | Validate, and plan for failure |
| Letting a tool crash the loop | The user sees an error page | Return the error as a `ToolMessage` |
| Naming the model in many files | A model change becomes a big, risky edit | One `models.py` |
| A chain with ten steps and lambdas | Nobody can debug it | A plain function |

---

## Interview questions

*In this section*: questions about LangChain's basics, with short model answers.

**Q1.** Your team makes one Claude call to sort incoming emails. A colleague wants to add LangChain. What do you say?

<details><summary>Answer</summary>

I would not add it for that. The provider's SDK already gives structured output, retries and types, with fewer dependencies and earlier access to new features. I would think again if we needed several providers, or if the feature became an agent that needs approval, saved conversations and limits. Until then, I'd keep the call behind one small function, so adding a framework later stays cheap.
</details>

**Q2.** What is the difference between LangChain, LangGraph and LangSmith?

<details><summary>Answer</summary>

LangChain is the framework: common types for models, messages and tools, plus a ready-made agent loop. LangGraph is the engine below it, which keeps state and can save, pause and resume a run. You use it directly when you need your own control flow. LangSmith is a separate hosted product for traces and evaluation. An agent built with LangChain's `create_agent` is a LangGraph graph, so you can start high and go lower later.
</details>

**Q3.** Structured output worked in testing. After changing only the model name, you get 400 errors. What do you suspect?

<details><summary>Answer</summary>

I suspect the integration package. LangChain's default method forces a tool call, and newer Claude models reject forced calls. The package has a list of models that need different treatment, and a name it does not know gets the old behaviour. I would look at the real request for a forced `tool_choice`, then set `method="json_schema"`, set `max_tokens` myself, and upgrade the package. I'd also add a test on the request, so the next model change is caught before release.
</details>

**Q4.** A hand-written tool loop fails with "tool_use without tool_result". What are the likely causes?

<details><summary>Answer</summary>

The model asked for a tool and the next request did not answer every request. Usually, one tool raised an exception and no message was added, or the model asked for two tools and the code handled only the first. I return one `ToolMessage` for each call with the matching ID, including for failures, with a short error the model can act on. I also check that the full `AIMessage` was added to the history, not just its text.
</details>

**Q5.** Your structured output always matches the schema. Can you write it to the database?

<details><summary>Answer</summary>

Not without checks. A schema guarantees shape, not truth. An order ID can have the right form and not exist, or belong to another customer. I check references against the database, check business rules in code, allow null so the model need not guess, and send unclear cases to a person. Then I measure accuracy on labelled examples, because a valid but wrong value raises no error.
</details>

---

## Navigation

**Previous:** [Frameworks and tools: start here](../index.md)

**Next:** [LangChain 2: agents and middleware](./02-agents-and-middleware.md)

**Related:** [LangChain 3: RAG, testing and production](./03-rag-testing-and-production.md) · [LangChain staff project](./04-staff-project.md) · [Structured outputs](../../cca-f-master-guide/04-structured-outputs.md) · [Tool use](../../cca-f-master-guide/05-tool-use.md) · [Prompting techniques catalogue](../../ai-engineering-architecture/20-prompting-techniques-catalogue.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: the official pages behind this one. When they disagree with an older article, trust these.

- [LangChain: models](https://docs.langchain.com/oss/python/langchain/models)
- [LangChain: messages and content blocks](https://docs.langchain.com/oss/python/langchain/messages)
- [LangChain: tools](https://docs.langchain.com/oss/python/langchain/tools)
- [LangChain: structured output](https://docs.langchain.com/oss/python/langchain/structured-output)
- [LangChain v1 migration guide](https://docs.langchain.com/oss/python/migrate/langchain-v1)
- [Runtimes, frameworks and harnesses: LangChain, LangGraph and Deep Agents compared](https://docs.langchain.com/oss/python/concepts/products)
- [Anthropic: Building effective agents](https://www.anthropic.com/engineering/building-effective-agents), on starting without a framework

**Practice**

- Write `tool_loop.py` from memory, then add a second tool that always fails. Check that the model still gives a useful answer.
- Take an old LangChain tutorial and translate it with the table above.
- Rewrite `reply_chain.py` with the plain Anthropic SDK. Compare the length, and decide which you would keep.
