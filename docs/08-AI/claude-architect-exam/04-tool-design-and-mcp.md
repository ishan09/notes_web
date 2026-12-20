# Tool Design & MCP Integration (Domain 4 — 18%)

> **Before you start**: Do you know what happens when Claude misuses a tool? This domain is about designing tools so Claude uses them correctly every time — and connecting them via [MCP](../ai-glossary.md#mcp-model-context-protocol) (Model Context Protocol) for standardized integration.

---

## What Are Tools?

*In this section*: what a tool is and why Claude needs them.

Tools extend what Claude can do beyond generating text. A tool is a function that Claude can call, with a defined schema for inputs and outputs.

**Analogy**: Tools are like the APIs you give to a junior developer. If the [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface) docs are vague, they'll use the API wrong. If they're precise, they'll use it correctly every time. Claude is that junior developer at massive scale.

---

## Tool Description Best Practices

*In this section*: writing tool descriptions Claude uses correctly.

The single most important factor in tool use quality is **the description**. A poor description causes:
- Hallucinated arguments (Claude guesses values)
- Wrong tool selection (Claude picks similar but wrong tool)
- Incorrect parameter types
- Unexpected side effects (Claude didn't know the tool deletes data)

### The Anatomy of a Good Tool Description

```python
{
    "name": "search_customer_records",
    "description": """
    Search for customer records by email address or customer ID.

    Use this tool when you need to look up a specific customer's account information,
    order history, or contact details.

    IMPORTANT: This tool returns at most 1 result. If you need multiple customers,
    call this tool multiple times. Never use this to browse all customers — use
    list_customers instead.

    Returns: Customer object with fields: id, email, name, plan, created_at, orders[].
    Returns null if no customer found.
    """,
    "input_schema": {
        "type": "object",
        "properties": {
            "email": {
                "type": "string",
                "description": "Customer email address. Must be exact match, not partial."
            },
            "customer_id": {
                "type": "string",
                "description": "Customer ID in format CUST-XXXXX. Use this if you have it — faster than email lookup. Provide exactly one of email or customer_id."
            }
        }
    }
}
```

Note: the "one of email or customer_id" rule lives in the description and is checked in your tool code, not in a top-level `oneOf`. The Claude API rejects `oneOf`/`anyOf`/`allOf` at the top level of `input_schema`, so express such rules in words and validate them when the call arrives (returning a clear error if both or neither are given).

### How tool use works — one round trip

Claude never runs your code. It *asks* you to run a tool, you run it, and you send the result back:

```mermaid
sequenceDiagram
    participant App as Your app
    participant API as Claude API
    App->>API: messages + tools list
    API-->>App: stop_reason tool_use, tool_use block with id and input
    App->>App: run search_customer_records
    App->>API: previous turns + tool_result with same id
    API-->>App: final answer, stop_reason end_turn
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Your app | Your code that calls the API and runs tools |
| Claude API | The model |
| tools list | Tool names, descriptions and input schemas sent with the request |
| stop_reason tool_use | Claude stops and asks for a tool, with an id and the input |
| tool_result with same id | Your app sends the tool's output back, matched by id |
| end_turn | Claude has finished and returns the final answer |

The tool call Claude returns looks like this:

```json
{
  "stop_reason": "tool_use",
  "content": [
    {"type": "text", "text": "Let me look that customer up."},
    {"type": "tool_use", "id": "toolu_01A...", "name": "search_customer_records",
     "input": {"email": "jane@acme.com"}}
  ]
}
```

and your reply, as the next **user** message:

```json
{
  "role": "user",
  "content": [
    {"type": "tool_result", "tool_use_id": "toolu_01A...",
     "content": "{\"id\": \"CUST-10422\", \"name\": \"Jane Doe\", \"plan\": \"enterprise\"}"}
  ]
}
```

Everything Claude knows about *when* and *how* to call the tool comes from the `name`, `description` and `input_schema` — which is why the description is the single biggest lever.

### Key description elements:
1. **What it does** (1 sentence)
2. **When to use it** (vs similar tools)
3. **When NOT to use it** (prevents misuse)
4. **Side effects** (does it mutate data?)
5. **Return shape** (what does the response look like?)
6. **Constraints** (limits, formats, gotchas)

### ❌ vs ✅ Tool Descriptions

❌ Vague:
```
"name": "send_email",
"description": "Sends an email"
```

✅ Precise:
```
"name": "send_email",
"description": """
Send an email to a single recipient.

WARNING: This action is irreversible. Only call this tool after explicit user
confirmation. Do not call this tool to test if it works.

Rate limit: 10 emails per minute per organization.
The email will appear as sent from noreply@company.com.
Returns: {"message_id": "...", "sent_at": "ISO 8601 timestamp"}
"""
```

---

## Structured Error Responses

*In this section*: tool errors Claude can recover from.

When tools fail, the error response quality determines whether Claude can self-correct.

### ❌ Bad error (Claude can't recover):
```json
{"error": "failed"}
```

### ✅ Good error (Claude can self-correct):
```json
{
  "success": false,
  "error_type": "validation_error",
  "error_message": "customer_id format invalid. Expected CUST-XXXXX, got 'cust123'.",
  "suggestion": "Try reformatting the customer_id as CUST-followed by 5 digits.",
  "retry_safe": true
}
```

**Key fields:**
- `error_type`: Machine-readable category
- `error_message`: Human-readable explanation Claude can act on
- `suggestion`: What to try next
- `retry_safe`: Boolean — is it safe to retry with adjusted parameters?

### How the error reaches Claude

In the API, a failed tool call is still answered with a `tool_result`, marked `is_error: true`. Claude reads the message and usually fixes the call on its next turn — no separate "correction" API is needed:

```python
tool_results.append({
    "type": "tool_result",
    "tool_use_id": block.id,
    "is_error": True,
    "content": json.dumps({
        "error_type": "validation_error",
        "error_message": "customer_id format invalid. Expected CUST-XXXXX, got 'cust123'.",
        "suggestion": "Use CUST- followed by 5 digits, e.g. CUST-00123.",
        "retry_safe": True,
    }),
})
```

Never drop a failed call silently: every `tool_use` must get a matching `tool_result`, or the next request is rejected.

### Validation-Retry Loop Pattern

```python
def execute_with_validation(tool_call, max_retries=3):
    for attempt in range(max_retries):
        result = execute_tool(tool_call)

        if result.get("success"):
            return result

        if not result.get("retry_safe"):
            # Unrecoverable error — surface to user
            raise ToolError(result["error_message"])

        if attempt < max_retries - 1:
            # Feed structured error back to Claude for correction
            tool_call = claude.correct_tool_call(
                original_call=tool_call,
                error=result
            )

    raise MaxRetriesExceeded("Tool failed after 3 attempts")
```

(`claude.correct_tool_call` is a placeholder for "send the error back as an `is_error` tool result and let Claude issue a new call", as shown above.)

---

## Model Context Protocol (MCP) Architecture

*In this section*: what MCP is and its client–server architecture.

### What is MCP?

MCP (Model Context Protocol) is an open standard, introduced by Anthropic in November 2024, for connecting AI applications to tools, data sources, and services. It standardizes the interface between Claude and external systems. It is now supported by many vendors' clients (including OpenAI's), which is the point: one server works with any MCP-capable app.

**Analogy**: MCP is to AI apps what USB is to peripherals. Before USB, every printer needed its own port and driver; before MCP, every AI app needed its own integration for GitHub, Postgres, Slack... With N apps and M systems that is N×M custom integrations; with a shared protocol it is N clients + M servers.

**Without MCP**: Each tool integration is custom-built, hard to share, hard to maintain.
**With MCP**: Tools follow a standard protocol — build once, use anywhere.

### The Client-Server Architecture

```
Claude (MCP Client)
      ↕  MCP Protocol
MCP Server
      ↕
External Service (Database, API, File System)
```

- **MCP Client** (Claude): Discovers and calls tools
- **MCP Server**: Hosts tools, resources, and prompts
- **Transport**: [stdio](../ai-glossary.md#stdio-standard-inputoutput) (local) or Streamable HTTP (remote; it replaced the older HTTP+[SSE](../ai-glossary.md#sse-server-sent-events) transport)

More precisely, the spec has three roles. The **host** is the application the user runs (Claude Code, Claude Desktop, your own agent). Inside it, one **client** per server keeps a connection open. The **server** exposes capabilities. The model itself never talks MCP: the host lists the server's tools to Claude as ordinary tool definitions, and when Claude returns a `tool_use`, the host's client sends the call to the server. Messages are [JSON-RPC](../ai-glossary.md#json-rpc-json-remote-procedure-call) (JSON Remote Procedure Call) 2.0, e.g. `{"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": "search_docs", "arguments": {"query": "refund policy"}}}`.

In Claude Code you add a server with one command, for example `claude mcp add --transport http my-api https://mcp.example.com/mcp` (remote) or `claude mcp add my-db -- node ./db-server.js` (local stdio); a project-level `.mcp.json` shares the configuration with the team. Its tools then appear as `mcp__<server>__<tool>`.

---

## MCP Core Primitives

*In this section*: tools, resources and prompts, and who decides to use each.

The three primitives differ in **who decides to use them**: tools are *model-controlled* (Claude chooses to call them), resources are *application-controlled* (the host app decides what data to attach to the context, e.g. a file the user picked), and prompts are *user-controlled* (the user picks a template, often shown as a slash command).

### 1. Tools
Functions Claude can call. Same as standard tool use, but exposed via MCP protocol.

```python
# MCP server exposes a tool
@server.call_tool()
async def handle_call_tool(name: str, arguments: dict):
    if name == "query_database":
        result = await db.execute(arguments["sql"])
        return [TextContent(type="text", text=json.dumps(result))]
```

### 2. Resources
Read-only data sources Claude can access (files, database records, API responses).

```python
# MCP server exposes a resource
@server.list_resources()
async def handle_list_resources():
    return [
        Resource(
            uri="file:///data/config.json",
            name="Application Configuration",
            description="Current production configuration",
            mimeType="application/json"
        )
    ]
```

### 3. Prompts
Reusable prompt templates that Claude can discover and use.

```python
@server.list_prompts()
async def handle_list_prompts():
    return [
        Prompt(
            name="code-review",
            description="Standard code review prompt for this codebase",
            arguments=[
                PromptArgument(name="language", description="Programming language", required=True)
            ]
        )
    ]
```

---

## MCP Transport Layers

*In this section*: how clients and servers connect: local stdio or remote HTTP.

| Transport | Use Case | Pros | Cons |
|---|---|---|---|
| stdio | Local development, [CLI](../ai-glossary.md#cli-command-line-interface) (Command-Line Interface) tools | Simple, no network | Single client |
| Streamable HTTP (formerly HTTP + SSE) | Remote/cloud services | Multi-client, scalable | More complex setup |
| WebSocket | Real-time bidirectional | Low latency | Complex lifecycle |

**Production choice**: Streamable HTTP for multi-tenant cloud deployments; stdio for local developer tools.

**Update on transports (check the current spec)**: the MCP specification defines two standard transports. **stdio** — the host starts the server as a child process and they exchange JSON-RPC messages over stdin/stdout. **Streamable HTTP** — the server is a web endpoint that receives JSON-RPC as HTTP POSTs and may stream responses back using SSE (Server-Sent Events); it replaced the older separate "HTTP+SSE" transport in the 2025-03-26 spec revision, which clients still support for backwards compatibility. WebSocket is **not** a standard MCP transport (only a possible custom one). For remote servers the spec's authorisation model is [OAuth](../ai-glossary.md#oauth-open-authorization) (Open Authorization) 2.1. So the modern answer is: stdio for local tools, Streamable HTTP for remote/multi-client servers.

---

## MCP Design Patterns

*In this section*: four ways to put MCP in front of existing systems.

### 1. Adapter Pattern
Wrap an existing API with MCP interface — no changes to underlying service.

```
Claude → MCP Server (Adapter) → Legacy REST API
```
Use when: You want to expose an existing service to Claude without modifying it.

### 2. Sidecar Pattern
Deploy MCP server alongside each service instance.

```
Service Instance A + MCP Sidecar A
Service Instance B + MCP Sidecar B
```
Use when: Different service instances have different data/capabilities.

### 3. Facade Pattern
One MCP server aggregates multiple underlying services.

```
Claude → MCP Facade Server → [DB, File System, External API, Cache]
```
Use when: Simplifying Claude's view — it talks to one endpoint, facade handles routing.

### 4. Orchestrator Pattern
MCP server itself orchestrates calls to multiple services.

```
Claude → MCP Orchestrator → [calls Service A, B, C in sequence] → Combined result
```
Use when: Complex multi-service workflows that Claude shouldn't need to understand.

---

## MCP Server Development

*In this section*: a minimal MCP server in Python.

### Minimal Python MCP server:

The low-level example below is close to the official SDK's `Server` API, but the import line is not right (`Server` lives in `mcp.server`, and `Tool`/`TextContent` in `mcp.types`). Most people now start with the SDK's higher-level **FastMCP** API, which builds the schema from type hints and the description from the docstring:

```python
# pip install "mcp[cli]"
from mcp.server.fastmcp import FastMCP

mcp = FastMCP("company-docs")

@mcp.tool()
def search_docs(query: str, limit: int = 5) -> list[dict]:
    """Search company documentation. Returns up to `limit` documents with title, url and snippet.
    Use for questions about internal policies; not for customer data."""
    return search_index(query)[:limit]          # your search implementation

@mcp.resource("config://app")
def app_config() -> str:
    """Current production configuration (read-only)."""
    return open("/data/config.json").read()

if __name__ == "__main__":
    mcp.run()        # stdio by default; mcp.run(transport="streamable-http") for remote
```

Lower-level equivalent (for reference):

```python
from mcp import Server, Tool
from mcp.server.stdio import stdio_server
import asyncio

server = Server("my-tools")

@server.list_tools()
async def handle_list_tools():
    return [
        Tool(
            name="search_docs",
            description="Search company documentation. Returns top 5 relevant documents.",
            inputSchema={
                "type": "object",
                "properties": {
                    "query": {"type": "string", "description": "Search query"}
                },
                "required": ["query"]
            }
        )
    ]

@server.call_tool()
async def handle_call_tool(name: str, arguments: dict):
    if name == "search_docs":
        results = await search_index(arguments["query"])
        return [{"type": "text", "text": json.dumps(results)}]

async def main():
    async with stdio_server() as (read_stream, write_stream):
        await server.run(read_stream, write_stream, server.create_initialization_options())

asyncio.run(main())
```

---

## MCP Security Implications

*In this section*: the security responsibilities that come with an MCP server.

MCP servers have direct access to systems Claude operates on. This creates security responsibilities:

**Authentication**: MCP servers should validate who's calling them.
```python
# Validate request origin
if not verify_anthropic_signature(request.headers, request.body):
    return {"error": "Unauthorized"}
```

Treat the snippet as pseudo-code: there is no Anthropic request signature to verify — the caller is the *host application* (or the API's MCP connector) acting for a user. A local stdio server is protected by running as the user's own process. A remote (Streamable HTTP) server should require OAuth 2.1 access tokens as the MCP spec describes (or at minimum a bearer token over HTTPS), check the token's scopes on every call, and decide per user what data it may return.

**Other MCP-specific risks** to know for the exam:
- **Prompt injection through tool results**: text returned by a server (a web page, a ticket body) can contain instructions. Treat tool output as untrusted data.
- **Tool poisoning / rug pulls**: a third-party server's tool *descriptions* go straight into Claude's context, and can change after you approved the server. Install servers only from sources you trust, pin versions, and review what they expose.
- **Over-broad tokens**: a server that holds an admin database credential turns any successful injection into an admin action. Least privilege applies to the server's own credentials too.

**Scope limitation**: Each MCP server should only expose what it needs to.
```
❌ One MCP server with full DB access
✅ Separate MCP servers: read-only queries | write operations (with confirmation)
```

**Audit logging**: Log every tool call with actor, timestamp, and arguments.

**Principle of least privilege**: MCP server gets minimum permissions needed.

---

## 🧠 Decision Framework

*In this section*: how to choose between the options in this domain.

### When to use MCP vs direct API tools

| Situation | Use |
|---|---|
| Sharing tools across multiple Claude deployments | MCP |
| Quick one-off integration | Direct tool definition |
| Third-party tools you didn't build | MCP (standardized) |
| Team of engineers building on top | MCP (discoverable) |
| Single internal tool | Direct tool in code |
| Production multi-tenant system | MCP with auth |

### When MCP is overkill

❌ Don't use MCP when:
- You have one tool, one deployment
- You're prototyping or in early development
- The overhead of running a server isn't justified
- The tool is extremely simple (e.g., current date/time)

✅ Use MCP when:
- Multiple Claude apps use the same tools
- You want tools to be discoverable without code changes
- You need a standardized security boundary
- You're building a platform others will build on

---

## 🔍 Failure Modes & Debugging

*In this section*: what goes wrong in this domain and how to find the cause.

| Failure | Root Cause | Fix |
|---|---|---|
| Claude calls wrong tool | Similar tool names/descriptions | Make names distinct, clarify "when to use" |
| Claude hallucinates arguments | Vague parameter descriptions | Add explicit types, formats, examples |
| Claude ignores tool errors | Error response is opaque | Return structured errors with `suggestion` field |
| MCP server not discovered | Server not in config | Verify MCP server config and transport |
| MCP call times out | Tool runs too long | Add timeout + return partial results |
| Tool called on sensitive data | No scope guard in description | Add explicit "never use this for X" in description |
| Retry loop | Tool errors not `retry_safe` flagged | Return `retry_safe: false` for unrecoverable errors |

---

## ⚖️ Trade-offs

*In this section*: the main trade-offs in this domain, side by side.

| Choice | Setup Cost | Maintainability | Reusability | Security |
|---|---|---|---|---|
| Direct tool definitions | Low | Medium | Low (per-deployment) | App-level |
| MCP local (stdio) | Medium | High | Medium (same machine) | Process isolation |
| MCP remote (HTTP) | High | High | High (any client) | Network + auth |
| MCP Facade | High | Highest | Highest | Centralized |

---

## 📊 Evaluation & Metrics

*In this section*: what to measure to know this part of the system works.

| Metric | Target |
|---|---|
| Tool call success rate | >95% |
| Tool argument validation pass rate | >98% |
| Self-correction success rate (after error) | >80% |
| Avg tool calls per task | Minimize (fewer = better reasoning) |
| MCP server uptime | >99.9% for production |

---

## 🔗 Cross-domain Connections

*In this section*: how this domain links to the others.

- **→ Agentic Architecture**: Tools are how agents act in the world — quality here determines agent reliability
- **→ Prompt Engineering**: Tool descriptions are prompts — all prompt engineering rules apply
- **→ Context Management**: Tool results consume context window — design responses to be concise
- **→ Claude Code**: Claude Code uses tools (bash, git, file system) internally — same principles

---

## Quick Check

*In this section*: questions to answer from memory before you move on.

1. What's the most common cause of tool misuse? (Vague tool descriptions)
2. What 3 primitives does MCP expose? (Tools — model-controlled, Resources — application-controlled, Prompts — user-controlled)
3. When is MCP overkill? (Single tool, single deployment, prototyping)
4. What should a structured error response always include? (error_type, message, suggestion, retry_safe)
5. Which MCP pattern aggregates multiple services into one endpoint? (Facade)

---

## Interview / Exam Questions

*In this section*: exam-style questions with answers.

**Q: Claude keeps calling `delete_record` when it should be calling `archive_record`. What's the fix?**
A: Improve tool descriptions. `delete_record` should say "Permanently deletes data — irreversible. Only call after explicit user confirmation." `archive_record` should say "Soft-deletes by marking inactive. Data recoverable. Use this instead of delete for most cases."

**Q: You're building a platform where 20 different Claude apps need access to the same company knowledge base. What's the best architecture?**
A: Build an MCP server exposing the knowledge base as a Resource and search as a Tool. Each Claude app connects to this MCP server. Changes to the knowledge base are reflected everywhere immediately, and you maintain one security boundary.

**Q: Your agent's tool calls are failing 30% of the time due to validation errors. How do you reduce this?**
A: Implement structured error responses with specific `suggestion` fields. Feed errors back to Claude so it can self-correct. Add a validation-retry loop (max 3 retries). Additionally, improve the tool's parameter descriptions to include format examples.

---

## ⚡ Cheat Sheet

*In this section*: this page on one screen, for last-minute revision.

```
TOOL DESCRIPTIONS must include:
  1. What it does (1 sentence)
  2. When to use vs similar tools
  3. When NOT to use
  4. Side effects (mutations, irreversibility)
  5. Return shape
  6. Constraints (rate limits, formats)

STRUCTURED ERRORS:
  {success, error_type, error_message, suggestion, retry_safe}

MCP PRIMITIVES: Tools + Resources + Prompts
MCP TRANSPORTS: stdio (local) | Streamable HTTP (remote; replaced HTTP+SSE)
MCP ROLES: host app → one client per server → server (JSON-RPC 2.0)

MCP PATTERNS:
  Adapter  → wrap existing API
  Sidecar  → deploy alongside service
  Facade   → aggregate multiple services
  Orchestrator → MCP handles workflow

MCP vs DIRECT:
  MCP: multi-app, standardized, discoverable
  Direct: single-app, fast, simple

KEY METRICS:
  - Tool call success > 95%
  - Self-correction > 80%
```

---

## Related Topics

*In this section*: what to read before and after this page.

- **Previous**: `03-prompt-engineering.md`
- **Next**: `05-context-management.md`
- **Related**: `01-agentic-architecture.md` (tools in agent loops)
- **Decision guide**: `07-decision-frameworks.md`

## Further reading

*In this section*: links to go deeper, starting with the official docs.

- [Tool use overview (Claude docs)](https://docs.claude.com/en/docs/agents-and-tools/tool-use/overview) (official docs)
- [Writing effective tools for agents (Anthropic)](https://www.anthropic.com/engineering/writing-tools-for-agents) (article)
- [Model Context Protocol](https://modelcontextprotocol.io/) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Introducing advanced tool use](https://www.anthropic.com/research/advanced-tool-use) — tool search, programmatic tool calling and tool-use examples for large tool libraries
- [Code execution with MCP](https://www.anthropic.com/research/code-execution-with-mcp) — why loading every tool definition up front wastes context, and calling MCP tools from code instead
- [What is the Model Context Protocol?](https://modelcontextprotocol.io/docs/getting-started/intro) — official introduction to hosts, clients and servers
- [MCP specification](https://modelcontextprotocol.io/specification/2025-06-18) — the protocol itself: tools, resources, prompts, transports and authorisation

**OpenAI — useful to compare approaches**

- [Function calling (OpenAI docs)](https://developers.openai.com/api/docs/guides/function-calling) — defining tools, strict mode and parallel calls
- [MCP servers (OpenAI docs)](https://developers.openai.com/api/docs/guides/tools-connectors-mcp) — the same protocol used from another vendor — shows MCP is portable
