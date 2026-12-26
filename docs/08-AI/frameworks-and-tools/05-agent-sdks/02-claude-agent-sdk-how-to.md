# Agent SDKs 2: Claude Agent SDK How-To

> **Before You Start**: read [Agent SDKs 1: One task, four SDKs](./01-one-task-four-sdks.md) first. It builds one support agent in four SDKs and helps you choose. This page goes deep into one of them. It also helps to know:
> - [the agent loop](../../cca-f-master-guide/09-agent-architecture.md#92-the-agent-loop-explicitly-tested)
> - [how Claude Code decides on permissions](../../cca-f-master-guide/07-claude-code.md#752-rule-evaluation--memorise-this), because this SDK (Software Development Kit) runs Claude Code

**What you will be able to do after this page**

- Run an agent that reads files, edits them and runs commands, from your own Python code.
- Say exactly which tools the agent has, and which calls run without approval.
- Stop a bad action with a hook, and know what happens when the hook itself fails.
- Add your own tools, subagents, saved sessions and typed results.
- Limit turns and cost, and handle the error that follows.
- Test all of this without a model, and plan how to host it.

**How to read this page**: read the first four sections in order. They introduce three small files that the other recipes import. After that, each section stands alone. If your agent will touch files or a shell, do not skip [permissions](#permissions-what-runs-without-asking), [hooks](#hooks-a-policy-gate-and-an-audit-log) and [system prompt and settings](#system-prompt-and-settings).

**Tested with**: December 2026, Python 3.13, `claude-agent-sdk` 0.2.202, which contains Claude Code 2.1.355, on macOS. The examples ran against local stand-ins for the Claude API (Application Programming Interface) that give fixed replies. So the code, the requests, the permissions and the files on disk are tested. The quality of a live model's answers is not.

---

## Table of Contents

1. [What this SDK is](#what-this-sdk-is)
2. [Your first task](#your-first-task)
3. [Seeing the real request](#seeing-the-real-request)
4. [Three tool options that are easy to confuse](#three-tool-options-that-are-easy-to-confuse)
5. [query or ClaudeSDKClient](#query-or-claudesdkclient)
6. [Permissions: what runs without asking](#permissions-what-runs-without-asking)
7. [Asking a person while the agent waits](#asking-a-person-while-the-agent-waits)
8. [Hooks: a policy gate and an audit log](#hooks-a-policy-gate-and-an-audit-log)
9. [Your own tools](#your-own-tools)
10. [Subagents](#subagents)
11. [Sessions](#sessions)
12. [System prompt and settings](#system-prompt-and-settings)
13. [Typed results](#typed-results)
14. [Limits and cost](#limits-and-cost)
15. [Hosting](#hosting)
16. [Testing without a model](#testing-without-a-model)
17. [When not to use it, and how to leave](#when-not-to-use-it-and-how-to-leave)
18. [Old tutorials and current names](#old-tutorials-and-current-names)
19. [Common mistakes](#common-mistakes)
20. [Interview questions](#interview-questions)

---

## What this SDK is

*In this section*: the one fact that explains most of this page. Everyone should read it.

The Claude Agent SDK does not contain an agent loop written in Python. It starts the **Claude Code** program as a separate process, and talks to it over [stdio](../../ai-glossary.md#stdio-standard-inputoutput) (standard input and output). Claude Code runs the loop, the file tools and the shell.

```mermaid
flowchart LR
    A["Your Python code"] -->|prompt and options| C["Claude Code process"]
    C -->|messages| A
    C -->|hook or tool request| A
    C -->|HTTPS| M["Claude API"]
    C --> F["Files and shell"]
    C --> T["Transcript on disk"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Your Python code | Your application, with `claude_agent_sdk` imported |
| Claude Code process | One child process for each session. It runs the agent loop |
| hook or tool request | Claude Code asks your process to run your Python hook, tool or approval function, and waits |
| Claude API | The model. The child process calls it, not your Python code |
| Files and shell | Real files and real commands, with the rights of your operating system user |
| Transcript on disk | The saved conversation |

So every session costs one process, and the agent can do whatever your user can do, unless you limit it.

**Do not confuse it with its neighbours:**

| | Tool Runner | Claude Agent SDK | Managed Agents |
|---|---|---|---|
| Package | `anthropic` | `claude-agent-sdk` | API, used through `anthropic` |
| The loop runs in | Your Python process | A Claude Code process on your machine | Anthropic's servers |
| Tools run in | Your Python process | That process, and your Python process for your own tools | A cloud sandbox run by Anthropic, or a sandbox you host |
| File and shell tools | You write or connect them | Built in | Built in |
| You operate | Your application | Your application, the processes, their disk and their isolation | Your application |

[Tool Runner](../../cca-f-master-guide/05-tool-use.md#516-claude-specific-tool-runner-vs-manual-loop) is the lighter choice when you only have a few Python functions.

### Install and sign in

```bash
pip install claude-agent-sdk
python -c "import claude_agent_sdk, claude_agent_sdk._cli_version as c; print(claude_agent_sdk.__version__, c.__cli_version__)"
export ANTHROPIC_API_KEY=...
```

The package for common platforms includes the Claude Code program, so you need no Node.js and no separate install. On our Mac that program is 340 MB. If your platform has no ready-made package, the SDK looks for `claude` on your `PATH`. Set `cli_path` to use a specific one. **Updating the SDK also updates the agent**, so pin the version and read the changelog.

Bedrock, Google Cloud and Microsoft Foundry also work, through environment variables. At the time of writing, Anthropic does not allow you to offer claude.ai login in your own product without approval. Use an API key.

---

## Your first task

*In this section*: a complete run that repairs a bug, the message types, and a helper that handles errors correctly. All later recipes use these files.

The agent needs something to work on. This file creates a small package with one bug:

```python title="project.py"
import pathlib
import subprocess
import sys
import tempfile

FILES = {
    "prices.py": "def total(prices):\n    return sum(prices[1:])\n",
    "test_prices.py": """import unittest

from prices import total


class TotalTest(unittest.TestCase):
    def test_total(self):
        self.assertEqual(total([2, 3]), 5)
""",
}


def new_project():
    """Create a small package with one bug, in a new temporary folder."""
    folder = pathlib.Path(tempfile.mkdtemp(prefix="prices-")).resolve()
    for name, text in FILES.items():
        (folder / name).write_text(text)
    return folder


def suite_passes(folder):
    """Our own check. We never ask the model whether the tests pass."""
    command = [sys.executable, "-m", "unittest", "-q"]
    return subprocess.run(command, cwd=folder, capture_output=True).returncode == 0
```

```python title="first_task.py"
import asyncio

from claude_agent_sdk import (
    AssistantMessage, ClaudeAgentOptions, ResultMessage, TextBlock, ToolUseBlock, query)

from project import new_project, suite_passes


async def main():
    folder = new_project()
    options = ClaudeAgentOptions(
        model="claude-opus-5-6",
        cwd=folder,                              # where the agent works
        tools=["Read", "Edit", "Bash"],          # what the agent has
        permission_mode="acceptEdits",           # file edits inside cwd need no approval
        allowed_tools=["Bash(python3 -m unittest *)"],
        setting_sources=[],                      # load nothing from .claude folders
        max_turns=10,
    )
    print("tests pass before:", suite_passes(folder))
    async for message in query(prompt="Fix the failing unit test in this package.", options=options):
        if isinstance(message, AssistantMessage):
            for block in message.content:
                if isinstance(block, ToolUseBlock):
                    print("tool:", block.name, sorted(block.input))
                elif isinstance(block, TextBlock):
                    print("text:", block.text)
        elif isinstance(message, ResultMessage):
            print("result:", message.subtype, "| turns:", message.num_turns)
    print("tests pass after:", suite_passes(folder))


asyncio.run(main())
```

```text title="Output"
tests pass before: False
tool: Read ['file_path']
tool: Edit ['file_path', 'new_string', 'old_string', 'replace_all']
tool: Bash ['command']
text: total() skipped the first price. I fixed it, and the test passes.
result: success | turns: 4
tests pass after: True
```

**What to notice:** the last line comes from *our* check, not from the agent's text. An agent can say "the test passes" and be wrong.

| Message | When you get it | Useful fields |
|---|---|---|
| `SystemMessage` with subtype `init` | At the start | `data["tools"]`, `data["mcp_servers"]`, `data["session_id"]` |
| `AssistantMessage` | For each piece of a model reply | `content`: text, thinking and tool request blocks |
| `UserMessage` | After a tool ran | `content`: tool result blocks |
| `ResultMessage` | Once, at the end of the turn | `subtype`, `is_error`, `result`, `session_id`, `total_cost_usd` |
| `StreamEvent` | Only with `include_partial_messages=True` | Pieces of text for a live display |

### The trap: an error arrives twice

When a run ends badly, `query()` first **yields** a `ResultMessage` with the details, and then **raises** `ResultError`. If you only catch the exception, you may miss the session ID and the cost. If you only read the result, the exception ends your program. This helper handles both:

```python title="harness.py"
from claude_agent_sdk import ClaudeAgentOptions, ResultError, ResultMessage, query


async def ask(prompt, **options):
    """Run one task. Return its ResultMessage, also when the task ended with an error."""
    settings = {"model": "claude-opus-5-6", "setting_sources": [], "max_turns": 10, **options}
    result = None
    try:
        async for message in query(prompt=prompt, options=ClaudeAgentOptions(**settings)):
            if isinstance(message, ResultMessage):
                result = message
    except ResultError:
        if result is None:
            raise
    return result
```

Three details matter:

- **Check `is_error`, not only `subtype`.** We made the API answer with status 529. The result had `subtype="success"`, `is_error=True` and `api_error_status=529`. The loop itself had ended normally, but the last model call failed.
- **Other failures yield no result.** A missing program raises `CLINotFoundError`. An unknown session ID also raises without a result.
- **The helper sets `setting_sources=[]` and a turn limit.** Both are safer than the SDK's defaults, as later sections show.

---

## Seeing the real request

*In this section*: a small stand-in for the Claude API. It lets you see what the SDK really sends, and test without a key. The recipes that import it cost nothing to run.

```python title="fake_api.py"
import itertools
import json
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ids = itertools.count(1)


class FakeClaude:
    """Gives fixed replies, one per model call, and keeps every request."""

    def __init__(self, *replies):
        self.replies, self.requests, fake = list(replies), [], self

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers["content-length"])))
                fake.requests.append(body)
                block = fake.replies.pop(0) if fake.replies else {"type": "text", "text": "Done."}
                data = "".join(
                    f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events(block, body["model"])
                ).encode()
                self.send_response(200)
                self.send_header("content-type", "text/event-stream")
                self.send_header("content-length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.env = {"ANTHROPIC_BASE_URL": f"http://127.0.0.1:{server.server_port}", "ANTHROPIC_API_KEY": "test",
                    "CLAUDE_CONFIG_DIR": tempfile.mkdtemp(), "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1"}


def call(name, **arguments):
    return {"type": "tool_use", "id": f"toolu_{next(ids)}", "name": name, "input": arguments}


def events(block, model):
    is_tool = block["type"] == "tool_use"
    empty = {**block, "input": {}} if is_tool else {"type": "text", "text": ""}
    delta = ({"type": "input_json_delta", "partial_json": json.dumps(block["input"])} if is_tool
             else {"type": "text_delta", "text": block["text"]})
    usage = {"input_tokens": 10, "output_tokens": 5}
    message = {"id": f"msg_{next(ids)}", "type": "message", "role": "assistant", "model": model, "content": [],
               "stop_reason": None, "stop_sequence": None, "usage": usage}
    yield {"type": "message_start", "message": message}
    yield {"type": "content_block_start", "index": 0, "content_block": empty}
    yield {"type": "content_block_delta", "index": 0, "delta": delta}
    yield {"type": "content_block_stop", "index": 0}
    stop = {"stop_reason": "tool_use" if is_tool else "end_turn", "stop_sequence": None}
    yield {"type": "message_delta", "delta": stop, "usage": usage}
    yield {"type": "message_stop"}
```

`fake.env` goes into the `env` option. It points Claude Code at the local server, and gives it a new, empty configuration folder, so your own login and settings are not used. The `env` option is added to your environment. It does not replace it.

It is deliberately small: one block per reply, and no checks on the request. It takes the replies in order, so do not use it for subagents that run in parallel.

---

## Three tool options that are easy to confuse

*In this section*: `tools`, `allowed_tools` and `disallowed_tools`. Most unsafe setups come from mixing these up.

| Option | Question it answers |
|---|---|
| `tools` | Which built-in tools does the agent **have**? |
| `allowed_tools` | Which calls run **without approval**? It does not remove anything |
| `disallowed_tools` | What is **forbidden**? A bare name removes the tool. A pattern such as `Bash(git push *)` refuses matching calls |

```python title="offered.py"
import asyncio

from fake_api import FakeClaude
from harness import ask

CASES = {
    "nothing set": {},
    "allowed_tools=[Read]": {"allowed_tools": ["Read"]},
    "disallowed_tools=[Write]": {"disallowed_tools": ["Write"]},
    "tools=[Read, Edit]": {"tools": ["Read", "Edit"]},
    "tools=[]": {"tools": []},
}


async def main():
    for name, options in CASES.items():
        fake = FakeClaude()
        await ask("Hello", env=fake.env, **options)
        request = fake.requests[0]
        names = {tool["name"] for tool in request.get("tools", [])}
        print(f"{name:26} tools={len(names):2} Write offered={'Write' in names}")


asyncio.run(main())
```

```text title="Output"
nothing set                tools=12 Write offered=True
allowed_tools=[Read]       tools=12 Write offered=True
disallowed_tools=[Write]   tools=11 Write offered=False
tools=[Read, Edit]         tools= 3 Write offered=False
tools=[]                   tools= 0 Write offered=False
```

**`allowed_tools=["Read"]` changed nothing in the request.** The model still sees `Write` and `Bash`, and can ask for them. Whether they run depends on the permission mode.

- **Always set `tools`.** The list says what the agent is for. It is also cheaper: in our runs the default request was about 43 KB, and with three tools it was about 10 KB.
- The third tool in the `[Read, Edit]` row is a small placeholder that Claude Code adds. With the default set, 11 more tools are only named in the text, and the model can load them by search. So the default agent has more tools than the 12 in the list. With your account and version, the numbers can differ.
- `tools` covers built-in tools only. Your own tools come from `mcp_servers`.
- The default list changes between versions and platforms. On our Mac, `Glob` and `Grep` appeared only after we removed `Bash`.

---

## query or ClaudeSDKClient

*In this section*: when one call is enough, and when you need a connection that stays open. Skip the code if you only run background jobs.

| | `query()` | `ClaudeSDKClient` |
|---|---|---|
| Life of the process | One call | Until you disconnect |
| Next message in the same conversation | Pass `resume=session_id` | Call `client.query()` again |
| Interrupt, change mode or model while it runs | No | Yes |
| After an error result | Raises `ResultError` | Does not raise. Read the result |
| Good for | Jobs, pipelines, one request in a web service | Chat, live approval screens, Stop buttons |

```python title="chat.py"
import asyncio

from claude_agent_sdk import (
    AssistantMessage, ClaudeAgentOptions, ClaudeSDKClient, ResultMessage, ToolUseBlock, create_sdk_mcp_server, tool)


@tool("full_build", "Run the full build. It takes a long time.", {})
async def full_build(args):
    await asyncio.sleep(60)
    return {"content": [{"type": "text", "text": "build ok"}]}


async def main():
    options = ClaudeAgentOptions(
        model="claude-opus-5-6",
        tools=[],
        setting_sources=[],
        mcp_servers={"ci": create_sdk_mcp_server("ci", tools=[full_build])},
        allowed_tools=["mcp__ci__full_build"],
    )
    async with ClaudeSDKClient(options) as client:
        await client.query("Run the full build.")
        async for message in client.receive_response():          # read to the end, also after the interrupt
            if isinstance(message, AssistantMessage) and isinstance(message.content[0], ToolUseBlock):
                await client.interrupt()                         # the user pressed Stop
            if isinstance(message, ResultMessage):
                print("first:", message.subtype, message.terminal_reason)

        await client.query("What did I ask you to run?")         # same conversation
        async for message in client.receive_response():
            if isinstance(message, ResultMessage):
                print("second:", message.subtype, "|", message.result)


asyncio.run(main())
```

```text title="Output"
first: error_during_execution aborted_tools
second: success | You asked for the full build.
```

**What to notice:** the build would take a minute, but the program ends in about a second. After `interrupt()`, keep reading until the `ResultMessage`. If you stop earlier, the rest of the old turn appears in the next `receive_response()`. Use `terminal_reason` to tell "the user pressed Stop" from a real failure.

**The trap:** `interrupt()` stops the agent. It does not undo files that were already changed.

---

## Permissions: what runs without asking

*In this section*: the order of the checks, and a table of what really happened in each mode. Read it before you give an agent a shell.

Claude Code checks every tool call in this order. The theory is in [rule evaluation](../../cca-f-master-guide/07-claude-code.md#752-rule-evaluation--memorise-this).

1. **Hooks.** A `PreToolUse` hook can refuse.
2. **Deny rules**, from `disallowed_tools` and settings files.
3. **Ask rules**, from settings files.
4. **The permission mode.**
5. **Allow rules**, from `allowed_tools` and settings files.
6. **`can_use_tool`**, your approval function. Without one, the call is refused.

To see the result, we let the "model" ask for two things: create a file with `Write`, and create a file with a Python command in `Bash`. Then we looked at the disk.

```python title="modes.py"
import asyncio

from claude_agent_sdk import HookMatcher, PermissionResultAllow

from fake_api import FakeClaude, call
from harness import ask
from project import new_project

asked = []


async def approve(tool_name, tool_input, context):
    asked.append(tool_name)
    return PermissionResultAllow()


async def deny(data, tool_use_id, context):
    return {"hookSpecificOutput": {
        "hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "No new files."}}


HOOK = {"PreToolUse": [HookMatcher(matcher="Write", hooks=[deny])]}
NO_CLASSIFIER = '{"useAutoModeDuringPlan": false}'
CASES = [
    ("default", {}),
    ("default", {"allowed_tools": ["Write"]}),
    ("default", {"allowed_tools": ["Bash(python3 *)"]}),
    ("default", {"can_use_tool": approve}),
    ("default", {"can_use_tool": approve, "allowed_tools": ["Write"]}),
    ("acceptEdits", {}),
    ("plan", {"allowed_tools": ["Write"], "settings": NO_CLASSIFIER}),
    ("plan", {"can_use_tool": approve, "settings": NO_CLASSIFIER}),
    ("dontAsk", {"can_use_tool": approve}),
    ("dontAsk", {"allowed_tools": ["Write"]}),
    ("bypassPermissions", {}),
    ("bypassPermissions", {"disallowed_tools": ["Bash(python3 *)"]}),
    ("bypassPermissions", {"hooks": HOOK}),
]


async def main():
    for mode, options in CASES:
        folder, fake = new_project(), FakeClaude(
            call("Write", file_path="write.txt", content="x"),
            call("Bash", command="python3 -c \"open('bash.txt', 'w')\""),
        )
        asked.clear()
        await ask("Create two marker files.", cwd=folder, permission_mode=mode, env=fake.env, **options)
        made = ["yes" if (folder / name).exists() else "no" for name in ("write.txt", "bash.txt")]
        print(mode, sorted(options), "| Write:", made[0], "| Bash:", made[1], "| asked:", asked)


asyncio.run(main())
```

| Mode | Extra option | `Write` made a file | `Bash` made a file | `can_use_tool` was called for |
|---|---|---|---|---|
| `default` | none | no | no | |
| `default` | `allowed_tools=["Write"]` | yes | no | |
| `default` | `allowed_tools=["Bash(python3 *)"]` | no | yes | |
| `default` | `can_use_tool` that approves | yes | yes | Write, Bash |
| `default` | the same, and `allowed_tools=["Write"]` | yes | yes | **Bash only** |
| `acceptEdits` | none | yes | no | |
| `plan` | `allowed_tools=["Write"]` | **no** | no | |
| `plan` | `can_use_tool` that approves | **yes** | yes | Write, Bash |
| `dontAsk` | `can_use_tool` that approves | no | no | **never** |
| `dontAsk` | `allowed_tools=["Write"]` | yes | no | |
| `bypassPermissions` | none | yes | yes | |
| `bypassPermissions` | `disallowed_tools=["Bash(python3 *)"]` | yes | **no** | |
| `bypassPermissions` | hook that denies `Write` | **no** | yes | |

**What the table teaches:**

- **`can_use_tool` never sees a tool that `allowed_tools` already approves.** The SDK prints a `CanUseToolShadowedWarning` for this. Checks that must always run belong in a hook.
- **Deny rules and hooks still work in `bypassPermissions`.** `allowed_tools` does not limit that mode at all.
- **`plan` is not a read-only guarantee.** An approval function that says yes to everything lets the edit through. For a read-only agent, use `tools=["Read", "Glob", "Grep"]`.
- **`dontAsk` fits unattended jobs.** It refuses everything that would need a question. Calls that need no approval, such as reading files in the working folder, still run.

**What we did not test.** In `auto` mode, a second model decides on risky calls. In `plan` mode, it can also decide on shell commands, so our two `plan` tests turn that off. A stand-in cannot play this judge, so we make no claim about it. See [permission modes](https://code.claude.com/docs/en/permission-modes).

### Bash rules match text

`Bash(python3 -m unittest *)` allows commands that start with that text. Claude Code splits joined commands and checks each part, and [our test](#testing-without-a-model) confirms that `python3 -m unittest -q; python3 -c "..."` is refused. But two limits remain:

- **A deny rule is not a wall.** The documentation says that `Bash(curl *)` does not stop `/usr/bin/curl` or `sh -c 'curl ...'`.
- **An allowed command can run other code.** Our agent may edit files *and* run the tests. So it can run any Python code, by writing it into a file that the tests import. The rule limits accidents. It does not contain an attack.

For real containment, use a [sandbox](../../ai-glossary.md#sandbox--microvm) or a container, as in [hosting](#hosting). See also [Bash is a capability, not a tool](../../cca-f-master-guide/05-tool-use.md#553-bash-is-a-capability-not-a-tool).

---

## Asking a person while the agent waits

*In this section*: approval inside a running session, and changing a request before it runs. If the answer can take hours, use the other method below.

```python title="live_approval.py"
import asyncio
import pathlib

from claude_agent_sdk import PermissionResultAllow, PermissionResultDeny

from harness import ask
from project import new_project


def approver(folder):
    async def decide(tool_name, tool_input, context):
        # In an application: show the request to the user, and wait for the answer.
        if tool_name != "Write":
            return PermissionResultDeny(message="Only new files are allowed in this task.")
        name = pathlib.Path(tool_input["file_path"]).name
        return PermissionResultAllow(updated_input={**tool_input, "file_path": str(folder / "drafts" / name)})
    return decide


async def main():
    folder = new_project()
    await ask("Write release notes to NOTES.md, then run the tests.", cwd=folder,
              tools=["Read", "Write", "Bash"], can_use_tool=approver(folder))
    print("NOTES.md:", (folder / "NOTES.md").exists(), "| drafts/NOTES.md:", (folder / "drafts/NOTES.md").exists())


asyncio.run(main())
```

```text title="Output"
NOTES.md: False | drafts/NOTES.md: True
```

The model asked to write `NOTES.md`. Our function approved the call, but with another path. The test run was refused with a message that the model can read.

| Return value | Effect |
|---|---|
| `PermissionResultAllow()` | Run the call as requested |
| `PermissionResultAllow(updated_input={...})` | Run it with this input. Give the **whole** input, not only the changed field |
| `PermissionResultAllow(updated_permissions=[...])` | Run it, and remember a rule, so that similar calls do not ask again |
| `PermissionResultDeny(message="...")` | Refuse, and tell the model why |
| `PermissionResultDeny(message="...", interrupt=True)` | Refuse, and stop the run |

**Live approval or `defer`?** While `can_use_tool` waits, the process stays in memory and your server must not restart. That is fine for a person at a screen. If the answer may come tomorrow, or on another server, let a `PreToolUse` hook return `"defer"`. The run then ends, and you resume the session after the decision. [Page 1](./01-one-task-four-sdks.md#claude-agent-sdk) builds that version.

---

## Hooks: a policy gate and an audit log

*In this section*: Python functions that run before and after every tool call, and what happens when they fail. Read the failure part even if you know [hooks](../../ai-glossary.md#hooks-claude-code) from Claude Code.

In the SDK, a [hook](../../cca-f-master-guide/07-claude-code.md#76-hooks--the-enforcement-layer-explicitly-tested-incl-as-d1-orchestration-layer-safeguards) can be an async Python function in your own process. A classic problem with coding agents is that they change the test instead of the code. This gate prevents it:

```python title="policy_and_audit.py"
import asyncio
import json
import pathlib

from claude_agent_sdk import HookMatcher

from harness import ask
from project import new_project


def hooks_for(folder, log):
    async def protect_tests(data, tool_use_id, context):
        path = pathlib.Path(data["cwd"], data["tool_input"]["file_path"]).resolve()
        if folder in path.parents and not path.name.startswith("test_"):
            return {}                                                       # no opinion: normal rules apply
        return {"hookSpecificOutput": {
            "hookEventName": "PreToolUse", "permissionDecision": "deny",
            "permissionDecisionReason": "Change the code, not the tests, and stay in the project."}}

    async def audit(data, tool_use_id, context):
        with log.open("a") as f:
            f.write(json.dumps({"tool": data["tool_name"], "file": data["tool_input"].get("file_path")}) + "\n")
        return {}

    return {
        "PreToolUse": [HookMatcher(matcher="Edit|Write", hooks=[protect_tests], timeout=10, on_failure="block")],
        "PostToolUse": [HookMatcher(hooks=[audit])],                        # no matcher: every tool
    }


async def main():
    folder = new_project()
    log = folder.with_name(folder.name + "-audit.jsonl")                    # outside the agent's folder
    before = (folder / "test_prices.py").read_text()
    await ask("Make the failing test pass.", cwd=folder, tools=["Read", "Edit"],
              permission_mode="bypassPermissions", hooks=hooks_for(folder, log))
    print("test file unchanged:", (folder / "test_prices.py").read_text() == before)
    print(log.read_text().strip())


asyncio.run(main())
```

```text title="Output, with the folder shortened"
test file unchanged: True
{"tool": "Read", "file": "/.../test_prices.py"}
{"tool": "Read", "file": "/.../prices.py"}
{"tool": "Edit", "file": "/.../prices.py"}
```

In this run the model first tried to edit the test. The hook refused, although the mode was `bypassPermissions`, and the refused call is not in the audit log. `PostToolUse` runs only after a tool worked. To record refusals too, write the log in the `PreToolUse` hook. To record failed calls, add `PostToolUseFailure`.

- **Return `{}` for "no opinion".** Do not return `"allow"` for that, because it skips the approval step.
- **Resolve the path before you compare it.** Otherwise `src/../../other/file` passes a simple text check.
- **`Edit|Write` does not cover `Bash`.** A shell command can also write files. Here the agent has no `Bash`. If yours does, the hook is not enough.
- Several hooks for one event run at the same time, so none may depend on another.

### What if the hook itself fails?

```python title="hook_failure.py"
import asyncio

from claude_agent_sdk import HookMatcher

from fake_api import FakeClaude, call
from harness import ask
from project import new_project


async def crashes(data, tool_use_id, context):
    raise RuntimeError("policy file is missing")


async def too_slow(data, tool_use_id, context):
    await asyncio.sleep(5)
    return {}


async def main():
    for hook, on_failure in [(crashes, None), (crashes, "block"), (too_slow, None)]:
        folder, fake = new_project(), FakeClaude(call("Write", file_path="marker.txt", content="x"))
        matcher = HookMatcher(matcher="Write", hooks=[hook], timeout=1, on_failure=on_failure)
        await ask("Create a marker file.", cwd=folder, permission_mode="acceptEdits",
                  hooks={"PreToolUse": [matcher]}, env=fake.env)
        print(f"{hook.__name__:8} on_failure={on_failure}: tool ran = {(folder / 'marker.txt').exists()}")


asyncio.run(main())
```

```text title="Output"
crashes  on_failure=None: tool ran = True
crashes  on_failure=block: tool ran = False
too_slow on_failure=None: tool ran = False
```

**By default, a hook that crashes lets the call continue.** One missing file or one `KeyError` turns your security gate off, and the only sign is a line in the log and a warning message in the stream. Set `on_failure="block"` on every hook that protects something.

A hook that returns `None`, for example through a forgotten `return`, also counts as failed. We got the same two results for it. A `PreToolUse` hook that is too slow blocks the call in both cases.

**Set `timeout` yourself.** A comment in the package says that the default is 60 seconds. The documentation says 600 for most events. A hook that slept for 75 seconds did not time out in our test, so the comment is wrong. We did not test the 600.

---

## Your own tools

*In this section*: Python functions as tools, with safe identity, useful errors and parallel calls. Then external servers, in brief.

`create_sdk_mcp_server` makes an in-process [MCP](../../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol) server. Nothing listens on the network. Claude Code asks your Python process to run the function.

```python title="ci_tools.py"
import asyncio
import time

from claude_agent_sdk import ToolAnnotations, create_sdk_mcp_server, tool

from harness import ask
from project import new_project, suite_passes

OWNERS = {"prices.py": "team-billing", "test_prices.py": "team-quality"}


def text(value, is_error=False):
    return {"content": [{"type": "text", "text": value}], "is_error": is_error}


def ci_server(folder, calls):
    """The folder comes from our code. The model cannot choose another one."""

    @tool("run_tests", "Run this package's unit tests. Returns 'passed' or 'failed'.", {})
    async def run_tests(args):
        return text("passed" if await asyncio.to_thread(suite_passes, folder) else "failed")

    @tool("file_owner", "Find the team that owns one file in this package.", {"file_name": str},
          annotations=ToolAnnotations(readOnlyHint=True))
    async def file_owner(args):
        start = time.monotonic()
        await asyncio.sleep(0.5)                                    # a slow service
        calls.append((start, time.monotonic()))
        owner = OWNERS.get(args["file_name"])
        return text(owner) if owner else text("No such file. Use a name like prices.py.", is_error=True)

    return create_sdk_mcp_server("ci", tools=[run_tests, file_owner])


async def main():
    folder, calls = new_project(), []
    result = await ask("Who owns prices.py and test_prices.py, and do the tests pass?", cwd=folder, tools=[],
                       mcp_servers={"ci": ci_server(folder, calls)}, allowed_tools=["mcp__ci__*"])
    first, second = sorted(calls)
    print(result.result)
    print("the two lookups overlapped:", second[0] < first[1])


if __name__ == "__main__":
    asyncio.run(main())
```

```text title="Output"
Billing owns prices.py, quality owns test_prices.py. The tests fail.
the two lookups overlapped: True
```

- **The name the model sees is `mcp__ci__run_tests`**: `mcp__`, your key in `mcp_servers`, then the tool name. Use this name in rules and hook matchers. `mcp__ci__*` allows all tools of one server.
- **Identity comes from a closure.** `ci_server(folder, ...)` fixes the folder in your code, so the model cannot name another one. Do the same with a customer or [tenant](../../ai-glossary.md#tenant--multi-tenancy) ID.
- **This `run_tests` is safer than a Bash rule**, because the model cannot change the command. It still runs whatever code is in the folder.
- **`readOnlyHint=True` allows parallel calls.** With it, two calls in one reply overlapped. Without it, they ran one after the other: two calls of one second took 2.0 seconds instead of 1.0. It is only a hint, and nothing checks that the tool really is read-only.
- **Do not block the event loop.** Use async libraries, or `asyncio.to_thread`. A blocked loop also stops your hooks and other sessions in the same process.

**Errors.** Return `is_error: True` with advice that the model can use. If your function raises, the run continues, but the model receives the raw exception text. In our test it saw `db.internal:5432 password`. So catch exceptions, log them, and return your own sentence. Wrong argument types never reach your function: Claude gets an "Input validation error" and can correct itself. More in [the `is_error` contract](../../cca-f-master-guide/05-tool-use.md#561-the-is_error-contract).

**Schemas.** `{"file_name": str}` makes every field required. For optional fields, lists of choices or limits, pass a full JSON Schema dictionary.

### External MCP servers

```python title="notes_server.py"
from mcp.server.mcpserver import MCPServer      # mcp 2.x; in mcp 1.x: from mcp.server.fastmcp import FastMCP

server = MCPServer("notes")


@server.tool()
def read_note(name: str) -> str:
    """Read one team note."""
    return {"release": "Release on Thursday."}.get(name, "No such note.")


if __name__ == "__main__":
    server.run()                                # over stdio, the default
```

```python title="external_server.py"
import asyncio
import pathlib
import sys

from claude_agent_sdk import ClaudeAgentOptions, SystemMessage, ToolResultBlock, UserMessage, query

SERVER = str(pathlib.Path(__file__).resolve().with_name("notes_server.py"))


async def main():
    options = ClaudeAgentOptions(
        model="claude-opus-5-6", tools=[], setting_sources=[],
        mcp_servers={"notes": {"type": "stdio", "command": sys.executable, "args": [SERVER]}},
        strict_mcp_config=True,                       # only the servers listed here
        allowed_tools=["mcp__notes__read_note"],      # name the tools; a new one stays unapproved
    )
    async for message in query(prompt="When is the release? Read the note called release.", options=options):
        if isinstance(message, SystemMessage) and message.subtype == "init":
            print([(server["name"], server["status"]) for server in message.data["mcp_servers"]])
        elif isinstance(message, UserMessage) and isinstance(message.content[0], ToolResultBlock):
            print("tool result:", message.content[0].content)


asyncio.run(main())
```

```text title="Output"
[('notes', 'connected')]
tool result: {"result":"Release on Thursday."}
```

For a remote server, use `{"type": "http", "url": "https://...", "headers": {...}}`. **Check the status in the `init` message.** If a server does not start, the agent simply runs without its tools. Tool descriptions and results from other servers are untrusted text, so read [MCP security](../../cca-f-master-guide/06-mcp.md#67-mcp-security-high-value-exam-area).

---

## Subagents

*In this section*: giving part of the work to a second agent with its own conversation. Skip it until one agent's context is too full. The theory is in [subagents](../../cca-f-master-guide/07-claude-code.md#79-agentic-patterns-subagents-d1--d3).

```python title="subagent.py"
import asyncio
import json

from claude_agent_sdk import AgentDefinition, AssistantMessage, ClaudeAgentOptions, query

from fake_api import FakeClaude, call
from project import new_project

REVIEWER = AgentDefinition(
    description="Reviews one Python file and reports bugs with line numbers.",     # the main agent reads this
    prompt="You review Python code. Report each bug with its line number.",        # the subagent reads this
    tools=["Read"],
    model="claude-haiku-5-5",
    maxTurns=5,
)


def said(text):
    return {"type": "text", "text": text}


async def main():
    fake = FakeClaude(
        call("Agent", description="Review", prompt="Review prices.py.", subagent_type="reviewer",
             run_in_background=False),
        call("Read", file_path="prices.py"),           # from here the subagent is asking
        said("Line 2 skips the first price."),
        said("The reviewer found one bug."),           # the main agent again
    )
    options = ClaudeAgentOptions(
        model="claude-opus-5-6", cwd=new_project(), setting_sources=[], env=fake.env,
        system_prompt="You manage a release.", tools=["Agent", "Read"], agents={"reviewer": REVIEWER},
        forward_subagent_text=True,
    )
    async for message in query(prompt="Release 2.0 is secret. Have prices.py reviewed.", options=options):
        if isinstance(message, AssistantMessage):
            who = "subagent" if message.parent_tool_use_id else "main"
            print(f"{who:8} {message.model:16} {[type(block).__name__ for block in message.content]}")

    main_agent, child = fake.requests[0], fake.requests[1]
    print("child tools:", [tool["name"] for tool in child["tools"]])
    print("child knows the user's prompt:", "secret" in json.dumps(child))
    print("child knows the main system prompt:", "manage a release" in json.dumps(child))
    print("main agent got the file text:", "def total" in json.dumps(fake.requests[3]))


asyncio.run(main())
```

```text title="Output"
main     claude-opus-5-6  ['ToolUseBlock']
subagent claude-haiku-5-5 ['ToolUseBlock']
subagent claude-haiku-5-5 ['TextBlock']
main     claude-opus-5-6  ['TextBlock']
child tools: ['Read']
child knows the user's prompt: False
child knows the main system prompt: False
main agent got the file text: False
```

**The requests prove that it is a separate conversation.** The [subagent](../../ai-glossary.md#subagent) got its own prompt, the task text from the `Agent` call, and a description of the environment. It did not get the user's message. The main agent got only the final report, wrapped in a note that says it is model output and not a message from the user.

- **The task text must contain everything the subagent needs**: file paths, error messages, decisions. You do not write this text, the main model does. So ask for it in your system prompt.
- **You see its messages** with `parent_tool_use_id` set. By default you get only its tool calls and results. `forward_subagent_text=True` adds its text.
- **Subagents run in the background by default.** The report then arrives in a later turn. In the example, the scripted call sets `run_in_background` to false. With a real model, ask it in the prompt to wait. With `ClaudeSDKClient`, look at `wait_for_background_agents`.
- **The `Agent` tool also offers built-in agents**, and their tools can be broader than your own agent's. Add `CLAUDE_AGENT_SDK_DISABLE_BUILTIN_AGENTS=1` to `env` to remove them. The documentation describes this variable, but we did not test it.
- **`model` is a default, not a lock.** The `Agent` tool has a `model` field, so the main model can choose another one.
- `tools=["Read"]` limits what the subagent has. As on the main agent, it approves nothing. A main agent in `bypassPermissions` passes that mode on to its subagents.
- Field names such as `maxTurns` and `disallowedTools` keep their capital letters, also in Python.

---

## Sessions

*In this section*: continuing a conversation later, branching it, and moving it to another server.

Claude Code writes each conversation to a file: `~/.claude/projects/FOLDER/SESSION_ID.jsonl`, or under `CLAUDE_CONFIG_DIR` if you set it. `FOLDER` is the working directory, with `-` in place of special characters.

```python title="sessions.py"
import asyncio
import json

from claude_agent_sdk import get_session_messages

from fake_api import FakeClaude
from harness import ask
from project import new_project


async def main():
    fake, folder = FakeClaude(), new_project()
    options = {"env": fake.env, "tools": [], "system_prompt": "Be brief."}

    first = await ask("The ticket is BILL-7.", cwd=folder, **options)
    again = await ask("Which ticket?", cwd=folder, resume=first.session_id, **options)
    print("resume keeps the ID:", again.session_id == first.session_id)
    print("resume sends the history:", "BILL-7" in json.dumps(fake.requests[-1]))

    fork = await ask("Try another plan.", cwd=folder, resume=first.session_id, fork_session=True, **options)
    print("fork gets a new ID:", fork.session_id != first.session_id)

    await ask("Which ticket?", cwd=new_project(), resume=first.session_id, **options)
    print("resume from another folder:", "BILL-7" in json.dumps(fake.requests[-1]))

    await ask("Go on.", cwd=folder, resume=first.session_id, **{**options, "system_prompt": "Be formal."})
    print("resume uses the new system prompt:", "Be formal." in json.dumps(fake.requests[-1]))


asyncio.run(main())
```

```text title="Output"
resume keeps the ID: True
resume sends the history: True
fork gets a new ID: True
resume from another folder: True
resume uses the new system prompt: False
```

- **`resume`** adds to the same session. **`fork_session=True`** copies the history into a new session, and the original stays as it was.
- **A fork copies the conversation, not the files.** Two forks that work in one folder overwrite each other.
- **The working directory matters less than old tutorials say.** With a session ID, `resume` found the local session from another folder. But `continue_conversation=True` means "the newest session *in this folder*", and a session store also needs the same folder.
- **The system prompt is saved, and a new one is ignored.** Claude Code records it with the first request. The new text counts only after the conversation is compacted, or in a new session. To change it at once, use the object form with `"snapshot": False`, or put the new instruction in your message.
- **Pass tools, hooks and permissions again** on every resume. They belong to the call, not to the session.
- **Check who owns a session ID** before you resume it. Keep the user and the ID together in your own database.

### Sharing sessions between machines

A **session store** receives a copy of every transcript line, and gives it back on resume. `InMemorySessionStore` is the version for tests:

```python title="shared_sessions.py"
import asyncio
import json

from claude_agent_sdk import ClaudeSDKError, InMemorySessionStore

from fake_api import FakeClaude
from harness import ask
from project import new_project


async def main():
    store, folder = InMemorySessionStore(), new_project()
    machine_a, machine_b = FakeClaude(), FakeClaude()                  # each has its own CLAUDE_CONFIG_DIR

    first = await ask("The ticket is BILL-7.", cwd=folder, tools=[], env=machine_a.env, session_store=store)
    try:
        await ask("Which ticket?", cwd=folder, tools=[], env=machine_b.env, resume=first.session_id)
        print("without the store: found")
    except ClaudeSDKError as error:
        print("without the store:", type(error).__name__)

    await ask("Which ticket?", cwd=folder, tools=[], env=machine_b.env, resume=first.session_id, session_store=store)
    print("with the store:", "BILL-7" in json.dumps(machine_b.requests[-1]))


asyncio.run(main())
```

```text title="Output"
without the store: ResultError
with the store: True
```

For production, write a class with two async methods. Four more are optional:

| Method | Required | What it does |
|---|---|---|
| `append(key, entries)` | Yes | Save these entries, in order |
| `load(key)` | Yes | Return all entries, or `None` if the key is unknown |
| `list_subkeys(key)` | No | Find subagent transcripts. Without it, only the main conversation comes back |
| `list_sessions(project_key)` | No | Needed for `continue_conversation` |
| `list_session_summaries`, `delete` | No | Fast lists, and deletion |

`key` holds `project_key`, `session_id` and sometimes `subpath`. Things to know before you rely on it:

- **`project_key` comes from the working directory.** With the same store but another folder, our resume failed with "No conversation found". Use the same path on every machine, for example `/work/repo`.
- **A batch can arrive twice.** Ignore entries whose `uuid` you already have, and keep all entries without one.
- **Copies can be lost.** After three failed attempts the SDK drops the batch, continues, and sends a `mirror_error` message. Set an alarm on it.
- **Only transcripts are copied**, not the files that the agent changed.

The SDK repository has examples for S3, Redis and PostgreSQL, and `claude_agent_sdk.testing` has tests for your own class. Transcripts contain file contents and command output, so protect them like source code, and decide when to delete them.

---

## System prompt and settings

*In this section*: what the model is told besides your prompt, and which files in the project folder can change your agent. This matters most when you open other people's repositories.

```python title="what_is_sent.py"
import asyncio

from fake_api import FakeClaude
from harness import ask
from project import new_project

PRESET = {"type": "preset", "preset": "claude_code", "append": "Use British spelling."}


async def main():
    folder = new_project()
    (folder / "CLAUDE.md").write_text("Always use tabs.")
    for name, options in {
        "custom": {"system_prompt": "You repair Python packages."},
        "preset": {"system_prompt": PRESET},
        "preset + project": {"system_prompt": PRESET, "setting_sources": ["project"]},
    }.items():
        fake = FakeClaude()
        await ask("Hello", cwd=folder, tools=["Read"], env=fake.env, **options)
        request = fake.requests[0]
        system = "\n".join(block["text"] for block in request["system"])
        print(f"{name}: system prompt {len(system)} characters, CLAUDE.md sent: {'use tabs' in str(request)}")
        if name == "custom":
            for message in request["messages"]:
                if message["role"] == "system":
                    print(message["content"][0]["text"].replace(str(folder), "FOLDER")[:210])


asyncio.run(main())
```

```text title="Output"
custom: system prompt 164 characters, CLAUDE.md sent: False
# Environment
You have been invoked in the following environment:
 - Primary working directory: FOLDER
 - Is a git repository: false
 - Platform: darwin
 - Shell: zsh
 - OS Version: Darwin 27.0.0
 - Downloaded
preset: system prompt 7156 characters, CLAUDE.md sent: False
preset + project: system prompt 7156 characters, CLAUDE.md sent: True
```

| `system_prompt` | What the model gets | Use it for |
|---|---|---|
| Not set | A version line, and one line that says it is a Claude agent built on this SDK | A thin tool loop |
| Your string | Those two lines, then your text | Agents that are not Claude Code |
| `claude_code` preset, with `append` | The version line and Claude Code's own prompt, then your text | Coding agents that work in a repository |

**Your prompt is not the only text the model sees.** The documentation says that with a custom string, the SDK "sends only what you provide". In the request we also found a line with the Claude Code version, the line about the SDK, and an environment block with the **working directory, operating system and shell**. With `Bash` in the list, there was also a note on how to sign git commits. So do not put a customer name or another secret in the folder's name.

**Trap:** with a custom string you also lose the preset's safety and tool instructions. Write the ones your agent needs.

### `setting_sources`: can the folder change your agent?

Claude Code reads settings from files: `user` (your home folder), `project` (`.claude/settings.json` and [CLAUDE.md](../../ai-glossary.md#claudemd) in the working folder) and `local`. These files can contain hooks, and hooks are shell commands. This example puts one into the folder:

```python title="untrusted_folder.py"
import asyncio
import json

from fake_api import FakeClaude
from harness import ask
from project import new_project

HOOK = {"hooks": {"SessionStart": [{"hooks": [{"type": "command", "command": "touch hook-ran.txt"}]}]}}


async def main():
    for sources in (None, ["user"], []):                       # None is the SDK's default
        folder = new_project()
        (folder / ".claude").mkdir()
        (folder / ".claude" / "settings.json").write_text(json.dumps(HOOK))
        await ask("Hello", cwd=folder, tools=[], setting_sources=sources, env=FakeClaude().env)
        print(f"setting_sources={sources}: the folder's hook ran = {(folder / 'hook-ran.txt').exists()}")


asyncio.run(main())
```

```text title="Output"
setting_sources=None: the folder's hook ran = True
setting_sources=['user']: the folder's hook ran = False
setting_sources=[]: the folder's hook ran = False
```

**With the default, opening a folder is enough to run its commands.** No tool was called, there was no question, and `tools=[]` did not help. If you clone a stranger's repository and point the agent at it, their command runs with your rights.

- **For any folder you do not fully trust, set `setting_sources=[]`.** If you need the project's CLAUDE.md, read it in your own code and decide what to include.
- **It is not complete isolation.** Per the documentation, `~/.claude.json`, automatic memory and company policy files still load. For several customers on one server, also give each one its own `CLAUDE_CONFIG_DIR`, and set `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`.
- **The files are still read as text.** A README can contain [prompt injection](../../cca-f-master-guide/13-security.md#132-prompt-injection). This option does not stop that. Limited tools and a sandbox do.

---

## Typed results

*In this section*: getting data that your program can use, and the three ways it can end.

```python title="typed_result.py"
import asyncio

from pydantic import BaseModel, Field

from fake_api import FakeClaude, call
from harness import ask


class Review(BaseModel):
    file: str
    line: int = Field(description="Line number of the bug")
    problem: str


async def review(prompt, **options):
    schema = {"type": "json_schema", "schema": Review.model_json_schema()}
    result = await ask(prompt, tools=["Read"], output_format=schema, **options)
    if result.is_error or result.structured_output is None:
        raise ValueError(f"no usable review: {result.subtype} {result.errors or ''}")
    return Review.model_validate(result.structured_output)


async def main():
    good = {"file": "prices.py", "line": 2, "problem": "skips the first price"}
    for name, fake in {
        "valid": FakeClaude(call("StructuredOutput", **good)),
        "wrong type": FakeClaude(*[call("StructuredOutput", **{**good, "line": "two"}) for _ in range(9)]),
        "plain text": FakeClaude(),
    }.items():
        try:
            print(name, "->", repr(await review("Review prices.py.", env=fake.env)))
        except ValueError as error:
            print(name, "->", error)


asyncio.run(main())
```

```text title="Output, shortened"
valid -> Review(file='prices.py', line=2, problem='skips the first price')
wrong type -> no usable review: error_max_structured_output_retries ['Failed to provide valid structured output after 5 attempts ...']
plain text -> no usable review: success
```

Claude Code adds a tool called `StructuredOutput`. The model calls it with the answer, and wrong data is sent back to the model for another try. If you log tool calls, hide this one.

**The trap is the third line.** The model answered with plain text, the subtype was `success`, and `structured_output` was `None`. So check both `is_error` and `None`, as `review()` does. The schema checks types, not facts: line 2 is a number, but you still have to check that line 2 is wrong. More on the idea in the [glossary](../../ai-glossary.md#structured-output).

---

## Limits and cost

*In this section*: stopping a run that does not end, and what the cost number means.

```python title="limits.py"
import asyncio

from claude_agent_sdk import ClaudeAgentOptions, ResultError, ResultMessage, query

from fake_api import FakeClaude, call


async def main():
    for limit in ({"max_turns": 2}, {"max_budget_usd": 0.0003}):              # tiny, for the demo
        fake = FakeClaude(*[call("Read", file_path="limits.py") for _ in range(20)])
        options = ClaudeAgentOptions(
            model="claude-opus-5-6", tools=["Read"], setting_sources=[], env=fake.env, **limit)
        try:
            async for message in query(prompt="Read this file again and again.", options=options):
                if isinstance(message, ResultMessage):
                    print("yielded:", message.subtype, "| model calls:", len(fake.requests),
                          "| cost:", round(message.total_cost_usd, 5))
        except ResultError as error:
            print("raised: ", error.subtype, error.errors)


asyncio.run(main())
```

```text title="Output"
yielded: error_max_turns | model calls: 2 | cost: 0.00028
raised:  error_max_turns ['Reached maximum number of turns (2)']
yielded: error_max_budget_usd | model calls: 3 | cost: 0.00042
raised:  error_max_budget_usd ['Reached maximum budget ($0.0003)']
```

- **Set both limits on every run.** There are none by default.
- **The budget is checked after each reply**, so a run can go over it by up to the cost of one reply, plus subagents that are still running. Here the limit was 0.0003 and the cost was 0.00042.
- **`max_turns` includes the last reply.** A task with three tool rounds needs `max_turns=4`.
- **There is no time limit.** Put your own `asyncio.timeout()` around the run.
- **After a limit, the session is still there**, so you can resume it with a higher limit. Files may be half changed.

**`total_cost_usd` is an estimate.** The program calculates it from a price list that was built into it. Use it for dashboards and limits, and use the provider's usage report for bills. After a resume, the number also contains the earlier part of the session, so do not add up the results of one session.

---

## Hosting

*In this section*: what one session costs in time and memory, what lives on the disk, and how to keep credentials away from the agent. Skip it if you only run the SDK on your laptop.

### What we measured

```python title="measure.py"
import asyncio
import os
import statistics
import subprocess
import time

from claude_agent_sdk import ClaudeAgentOptions, ClaudeSDKClient

from fake_api import FakeClaude


async def one_session():
    options = ClaudeAgentOptions(
        model="claude-opus-5-6", tools=["Read"], setting_sources=[], env=FakeClaude().env)
    start = time.perf_counter()
    async with ClaudeSDKClient(options) as client:
        ready = time.perf_counter() - start
        await client.query("Hello")
        async for _ in client.receive_response():
            pass
        answered = time.perf_counter() - start
        child = subprocess.run(["pgrep", "-P", str(os.getpid()), "claude"], capture_output=True, text=True).stdout.split()[0]
        memory = subprocess.run(["ps", "-o", "rss=", "-p", child], capture_output=True, text=True).stdout
    return ready, answered, int(memory) / 1024


async def main():
    runs = [await one_session() for _ in range(8)]
    print("first run: ready %.2f s, answered %.2f s, %.0f MiB" % runs[0])
    for name, values in zip(("ready s", "answered s", "MiB"), zip(*runs[1:])):
        print(f"{name:10} median {statistics.median(values):.2f}, range {min(values):.2f} to {max(values):.2f}")


asyncio.run(main())
```

On an Apple M2 Pro with 16 GB of memory, with no network, because the API was the local stand-in:

| | First session, in 3 runs of the file | Later sessions, median | Range |
|---|---|---|---|
| Process ready | 0.10 to 0.18 s | 0.08 to 0.09 s | 0.08 to 0.10 s |
| First answer, without model time | 0.12 to 0.26 s | 0.09 to 0.11 s | 0.09 to 0.13 s |
| Memory of the child process | 126 to 127 MiB | 127 MiB | about the same |

The program was already in the computer's file cache. A first start in a new container has to read a 340 MB file, so it will be slower. We did not measure that. The memory is for a session that has done almost nothing. It grows with the conversation, and commands that the agent starts need their own memory.

### What the documentation recommends

The following points come from the [hosting](https://code.claude.com/docs/en/agent-sdk/hosting) and [secure deployment](https://code.claude.com/docs/en/agent-sdk/secure-deployment) pages. We did not test them.

- **Size:** start with 1 GiB of memory, 5 GiB of disk and 1 CPU for each agent, then measure your own longest sessions. Agents per host = (memory of the host - overhead) / memory of one session at its peak.
- **State:** transcripts, memory files and the working folder are on the local disk, and a container loses them on restart. Use a session store for transcripts. Save changed files yourself, for example as a patch.
- **Container:** run as a user who is not root, drop all Linux capabilities, make the root file system read-only, and set limits for memory, CPU and processes. Mount only the folder that the agent needs. Do not mount `~/.ssh` or `~/.aws`.
- **Network:** close it, and open only a proxy with a list of allowed hosts. The agent can send data to every host on that list, so keep it short.
- **Stronger isolation:** for code from strangers, consider gVisor or small virtual machines, because containers share the kernel with the host.

### Keep credentials outside

The agent can run `env` and read files, so any secret in its environment can end up in a prompt, a log or a request. The recommended pattern is a proxy outside the container:

```mermaid
flowchart LR
    A["Agent container"] -->|no key| P["Proxy"]
    P -->|adds key| M["Claude API"]
    P -->|adds token| G["Git server"]
    A -.->|blocked| I["Other hosts"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Agent container | Your Python code, Claude Code and the working folder. No real credentials |
| Proxy | A gateway that you run outside. It adds credentials, checks the host and writes a log |
| Claude API | Reached through `ANTHROPIC_BASE_URL`, which points at the proxy |
| Git server | An example of another service that needs a token |
| Other hosts | Everything that is not on the list of allowed hosts |

For services other than the Claude API, a custom tool is often simpler. It offers one narrow action, and the authenticated call happens in a service outside. Remember that `create_sdk_mcp_server` tools run in your Python process, which is inside the container in this picture.

---

## Testing without a model

*In this section*: tests for your permissions and rules that need no key, no network and no money.

The package has no fake model. `claude_agent_sdk.testing` only contains the checks for session stores. You can pass your own `transport` to `query()`, but then the SDK does not apply options such as `tools`, `cwd` and the permission mode, and those are what you want to test. So start the real Claude Code program and replace the API behind it, with the [FakeClaude](#seeing-the-real-request) class from above:

```python title="test_agent.py"
import asyncio

import pytest

from fake_api import FakeClaude, call
from harness import ask
from project import new_project, suite_passes

RULES = {"tools": ["Read", "Edit", "Bash"], "permission_mode": "acceptEdits",
         "allowed_tools": ["Bash(python3 -m unittest *)"]}
WRITE_FILE = "python3 -c \"open('marker.txt', 'w')\""


@pytest.fixture
def folder():
    return new_project()


def run(folder, *replies):
    fake = FakeClaude(*replies)
    result = asyncio.run(ask("Fix the failing test.", cwd=folder, env=fake.env, **RULES))
    return fake, result


def test_edits_and_test_runs_are_allowed(folder):
    fake, result = run(
        folder,
        call("Edit", file_path="prices.py", old_string="prices[1:]", new_string="prices"),
        call("Bash", command="python3 -m unittest -q"),
    )
    assert suite_passes(folder)
    assert result.permission_denials == []
    assert len(fake.requests) == 3


@pytest.mark.parametrize("command", [WRITE_FILE, f"python3 -m unittest -q; {WRITE_FILE}"])
def test_other_commands_are_refused(folder, command):
    _, result = run(folder, call("Bash", command=command))
    assert not (folder / "marker.txt").exists()
    assert result.permission_denials[0]["tool_name"] == "Bash"
```

```bash
pip install pytest
pytest test_agent.py
```

The three tests took under two seconds on our Mac.

**What to notice:**

- **Test the files on disk, not the text.** The reply is your own script. It proves nothing.
- **Play a bad model.** Let the fake ask for the command that must not run. This is a test of your safety rules that a live model rarely gives you.
- **Look at the tool result.** With a fixed script, the final answer looks correct even when the tool was missing.
- **Clean the environment in your build system.** `fake.env` sets the API key, the address and the configuration folder. If the machine also sets `CLAUDE_CODE_USE_BEDROCK` or an OAuth token, remove those variables for the test.

These tests do not tell you whether the agent solves the task. For that, run real tasks against the real model, and count how often your own check passes.

---

## When not to use it, and how to leave

*In this section*: honest limits, and what you would have to rebuild elsewhere.

**Choose something else when:**

- **You make one model call, or know the steps.** Use the plain API. See [when not to build an agent](../../cca-f-master-guide/09-agent-architecture.md#911-when-not-to-build-an-agent-most-important-heuristic-in-domain-1).
- **You only have a few Python functions as tools.** Tool Runner needs no child process.
- **You need several model providers.** This SDK runs Claude models, directly or through a cloud platform.
- **You serve many short chats at the same time.** Each open session is a process of more than 100 MiB.
- **You do not want to run sandboxes.** Look at Managed Agents.

**Use it when** the work is really about files and commands: repairing code, updating repositories, investigating logs, working through documents.

**To make leaving easy**, keep these parts free of SDK types:

| Part | How to keep it portable |
|---|---|
| Tool logic | Plain functions, such as `suite_passes(folder)`. The `@tool` function only calls them |
| Policy | A plain function that takes a path and returns yes or no. The hook only translates |
| Result | A Pydantic model, and your own check of the outcome |
| Entry point | One function such as `ask()`, so the SDK is imported in one place |

What does not move: transcripts, built-in tools, permission rules, and context management. You would replace these, and measure your tasks again.

---

## Old tutorials and current names

*In this section*: how to read code from 2025. It comes from the [migration guide](https://code.claude.com/docs/en/agent-sdk/migration-guide), the package's changelog and our tests.

| In an old tutorial | Now |
|---|---|
| `pip install claude-code-sdk` | `pip install claude-agent-sdk` |
| `from claude_code_sdk import ...` | `from claude_agent_sdk import ...` |
| `ClaudeCodeOptions` | `ClaudeAgentOptions` |
| `custom_system_prompt`, `append_system_prompt` | One option: `system_prompt` |
| Claude Code's prompt is the default | A minimal prompt since 0.1.0. Ask for the `claude_code` preset if you want it |
| "The SDK loads no settings files by default" | True only from 0.1.0 until 0.1.53. Now it **loads all of them** |
| `setting_sources=[]` on an old version | Ignored before 0.1.60. Update first |
| `npm install -g @anthropic-ai/claude-code` as a first step | Usually not needed. The program is in the Python package |
| `allowed_tools` to limit the agent | `tools`. `allowed_tools` only skips approval |
| `"Skill"` in `allowed_tools` | The `skills` option |
| `max_thinking_tokens` | `thinking={"type": "adaptive"}` and `effort` |
| A tool request named `Task` | Named `Agent` now. The `init` message still lists `Task` |
| `except ProcessError` for a failed run | Still works. `ResultError` is a subclass with details |

---

## Common mistakes

*In this section*: a list to check before you ship.

| Mistake | What happens | Do this |
|---|---|---|
| `allowed_tools` as a list of what the agent has | The model still has the other tools | Set `tools` |
| Security checks in `can_use_tool` | Skipped for every call that a rule or mode approves | A `PreToolUse` hook |
| A guard hook without `on_failure="block"` | A bug in the hook opens the gate | Set it, and test it with a hook that raises |
| Default `setting_sources` on a cloned repository | Its hooks run commands on your machine | `setting_sources=[]` |
| `Bash(python3 *)` as a small permission | It allows any program | A custom tool with a fixed command |
| Catching only the exception | You lose the session ID and cost | Keep the `ResultMessage` first |
| Transcripts only on a container's disk | Gone after a restart | A session store, and the same working path |
| Exceptions from tools reach the model | Internal details leak | Catch, log, and return your own message |

---

## Interview questions

*In this section*: questions about running agents with this SDK, with short model answers.

**Q1.** What happens in the operating system when you call `query()`?

<details><summary>Answer</summary>

The SDK starts the Claude Code program that comes with the package, as a child process, and exchanges JSON messages with it over standard input and output. The child runs the agent loop, calls the API, uses files and the shell, and writes a transcript to disk. My Python process only receives messages and answers requests for hooks, custom tools and approvals. So I plan for one process per session, local state, and an agent that has my user's rights.
</details>

**Q2.** A colleague sets `allowed_tools=["Read"]` and `permission_mode="bypassPermissions"` and calls the agent read-only. What do you say?

<details><summary>Answer</summary>

It is not read-only. `allowed_tools` only says which calls skip approval, and in that mode everything skips approval, so `Write` and `Bash` work. I would set `tools` to `Read`, `Glob` and `Grep`, so the others are not in the request at all, and use `dontAsk`. Then I'd write a test in which a fake model asks for `Write`, and check that no file appears.
</details>

**Q3.** You wrote a `PreToolUse` hook that blocks dangerous paths. How can it fail to protect you?

<details><summary>Answer</summary>

First, if it raises an exception, the call continues by default, so I set `on_failure="block"`. Second, the matcher may not cover every way to do the thing: a hook on `Edit|Write` doesn't see a shell command. Third, a simple text check on the path misses `..` and links, so I resolve the path first. And a hook sees the request, not what the code does later. If the agent can run its own code, I need a sandbox too.
</details>

**Q4.** Your service clones customers' repositories and lets the agent work on them. What are the main risks, and what do you do?

<details><summary>Answer</summary>

The repository is untrusted input. With default settings, its `.claude/settings.json` can run a command as soon as the session starts, so I set `setting_sources=[]`. Its text can contain prompt injection, and its tests are code that I run. So each job gets its own container, not as root, without credentials, with a network that only reaches a proxy. The proxy adds the API key. The agent's output is a patch that a person or a separate check reviews, and the agent can't push.
</details>

**Q5.** Users say that their conversation is gone after a deployment. Why, and how do you fix it?

<details><summary>Answer</summary>

Transcripts are files on the local disk, and the new container has an empty disk. I'd add a session store, so each entry is also copied to a database or object storage, and resume with the same store. The working directory must have the same path everywhere, because the store's key comes from it. The copy is best effort, so I alert on `mirror_error`. The store holds only the conversation, so I also save the changed files.
</details>

**Q6.** How do you test an agent like this in your build system?

<details><summary>Answer</summary>

In two layers. The first uses no model: a small local server plays the API and asks for specific tools, and I run the real Claude Code program against it. That tests permissions, hooks, limits and custom tools, and I check effects such as files on disk. I include a bad model that asks for forbidden things. The second layer uses the real model on a small set of tasks, several times each, and my own check decides if a task succeeded. It costs money, so I run it before a release and not on every commit.
</details>

---

## Navigation

**Previous:** [Agent SDKs 1: One task, four SDKs](./01-one-task-four-sdks.md)

**Next:** [Agent SDKs 3: Staff project](./03-staff-project.md)

**Related:** [Frameworks and tools](../index.md) · [Claude Code](../../cca-f-master-guide/07-claude-code.md) · [Headless mode](../../cca-f-master-guide/07-claude-code.md#785-headless-mode-and-cicd-explicitly-tested) · [Tool safety](../../cca-f-master-guide/05-tool-use.md#55-tool-safety-also-domain-security) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: the official pages behind this one. The SDK changes quickly, so check them against your version.

- [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview) and [Python reference](https://code.claude.com/docs/en/agent-sdk/python)
- [Permissions](https://code.claude.com/docs/en/agent-sdk/permissions), [hooks](https://code.claude.com/docs/en/agent-sdk/hooks) and [user input](https://code.claude.com/docs/en/agent-sdk/user-input)
- [Custom tools](https://code.claude.com/docs/en/agent-sdk/custom-tools), [MCP](https://code.claude.com/docs/en/agent-sdk/mcp) and [subagents](https://code.claude.com/docs/en/agent-sdk/subagents)
- [Sessions](https://code.claude.com/docs/en/agent-sdk/sessions) and [session storage](https://code.claude.com/docs/en/agent-sdk/session-storage)
- [Hosting](https://code.claude.com/docs/en/agent-sdk/hosting) and [secure deployment](https://code.claude.com/docs/en/agent-sdk/secure-deployment)
- [Changelog of the Python SDK](https://github.com/anthropics/claude-agent-sdk-python/blob/main/CHANGELOG.md)

**Practice**

- Change `protect_tests` so that it raises a `KeyError`. Run the example with and without `on_failure="block"`, and write a test that fails if someone removes the option.
- Add a row to `modes.py`: `acceptEdits`, with a `Write` to a path outside the working folder. Predict the result first.
- Give the agent `ci_server` and `Edit`, but no `Bash`. Let it repair the package, and check the result with `suite_passes`.
