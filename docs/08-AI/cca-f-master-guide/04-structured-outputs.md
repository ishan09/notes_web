# 04 — Structured Outputs

> **Domain mapping:** Domain 4 — *Prompt Engineering & Structured Output* — **20%**. The blueprint explicitly
> names **[JSON](../ai-glossary.md#json-javascript-object-notation) (JavaScript Object Notation) schema enforcement**, **data extraction patterns**, and **validation retry loops**.
> Expect at least one question that hinges on *structured output vs tool call*.

---

## 4.1 Fundamentals

*In this section*: the gap between model text and the typed object your code needs, the three levels of "structured", and Claude's two features for it.

### 4.1.1 The problem structured output solves

An [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) emits text. Your system needs a typed object. Everything between those two facts is a source of
production incidents:

```
"Sure! Here's the extracted data:\n\n```json\n{\"total\": 1240.50}\n```\n\nLet me know if you need anything else!"
```

Naive parsing must strip prose, strip fences, handle trailing commas, handle a missing field, handle a number
returned as a string, handle a hallucinated extra field, and handle a truncated response. Every one of those is
a distinct failure mode that will occur at scale.

**Structured output moves the guarantee from your parser into the decoder.** The model is constrained at
generation time so it *cannot* emit tokens that violate the schema. (This describes Claude 5.5 and earlier. On later
models, such as Opus 5.6 and Sonnet 5.6, a response can instead end with `stop_reason:
"schema_enforcement_failed"` and no valid output — see §4.3.1.)

*How that works (constrained decoding):* the API compiles your JSON Schema into a grammar. At every generation
step, before a token is sampled, tokens that would break the grammar are masked out. If the schema says the next
thing must be `"currency": ` followed by one of `"USD" | "EUR"`, the tokens for `Sure!` or `"usd dollars"` are
simply not available to pick. The model still chooses *which* valid token to emit — which is why the shape is
guaranteed but the content is not.

### 4.1.2 Three levels of "structured"

| Level | Mechanism | Guarantee | Failure mode |
|---|---|---|---|
| **1. Prompted JSON** | "Respond with JSON matching…" | None | Prose wrapper, fences, drift, invalid JSON |
| **2. Validated JSON** | Prompted + JSON Schema validation + retry | Eventually valid, or you fail loudly | Wasted calls; latency spikes; retry loops |
| **3. Constrained decoding** | `output_config.format` / `strict: true` | **Structurally guaranteed** when the response finishes normally | Semantic errors (valid shape, wrong values); truncation; refusal; on models later than Claude 5.5, `schema_enforcement_failed` |

**Always aim for level 3 where supported, and keep level-2 validation anyway.** Level 3 guarantees *shape*, not
*truth*. A schema cannot tell you the extracted invoice total is wrong.

### 4.1.3 **[Claude-specific]** The two features

Structured outputs are not a separate [API](../ai-glossary.md#api-application-programming-interface) (Application Programming Interface). They are two parameters on the Messages API:

```python
# (a) JSON outputs — constrain the RESPONSE
response = client.messages.create(
    model="claude-opus-5-5",
    max_tokens=4096,
    output_config={"format": {"type": "json_schema", "schema": INVOICE_SCHEMA}},
    messages=[{"role": "user", "content": "Extract the invoice fields from <doc>…</doc>"}],
)

# (b) Strict tool use — constrain TOOL ARGUMENTS
tools = [{
    "name": "create_ticket",
    "description": "Create a support ticket. Call after the user confirms the summary.",
    "strict": True,                      # ← top-level on the tool, NOT on tool_choice
    "input_schema": {
        "type": "object",
        "properties": {
            "title":    {"type": "string", "description": "≤80 chars, imperative mood"},
            "severity": {"type": "string", "enum": ["P1", "P2", "P3", "P4"]},
            "component":{"type": "string", "enum": ["billing", "auth", "search", "other"]},
        },
        "required": ["title", "severity", "component"],
        "additionalProperties": False,   # ← required for strict
    },
}]
```

**Two facts that are exam-grade traps:**

1. `strict: true` goes on the **tool definition**, alongside `name`/`description`/`input_schema` — **not** on
   `tool_choice`.
2. The **recommended** client-side path is `client.messages.parse()`, which validates the response against your
   schema automatically. The older top-level API parameter `output_format` is **deprecated** (it now needs a beta
   header or returns 400); the canonical API-level parameter is **`output_config.format`**. Confusingly, the
   Python SDK's `parse()` helper still takes a Pydantic model through an argument named `output_format` — the
   SDK converts it to `output_config.format` on the wire.

```python
from pydantic import BaseModel

class Invoice(BaseModel):
    invoice_number: str
    total_cents: int
    currency: str
    line_items: list[str]

response = client.messages.parse(
    model="claude-opus-5-5", max_tokens=4096,
    output_format=Invoice,                     # SDK helper argument; sent as output_config.format
    messages=[...],
)
invoice: Invoice = response.parsed_output      # already validated Pydantic object
```

**Model support (at the time of writing):** Anthropic lists structured outputs as available on all current
models (the Fable 5, Opus, Sonnet and Haiku families). One exception to know: organisations that use
customer-managed encryption keys (CMEK) cannot use structured outputs with the Fable / Mythos models.

**Hidden costs to know.** Using structured outputs adds a short system prompt that explains the format (a few
extra input tokens), and changing `output_config.format` between requests invalidates the prompt cache for that
conversation.

---

## 4.2 Schema design

*In this section*: which JSON Schema features Claude supports, how to design an extraction schema, and how to change it without breaking callers.

### 4.2.1 **[Claude-specific]** JSON Schema subset — what is and is not supported

**Supported**

- Types: `object`, `array`, `string`, `integer`, `number`, `boolean`, `null`
- `enum`, `const` (simple values only), `anyOf`, `allOf`, `$ref` / `$defs`, `default`
- String formats: `date-time`, `time`, `date`, `duration`, `email`, `hostname`, `uri`, `ipv4`, `ipv6`, `uuid`
- `pattern` with **simple** regular expressions (anchors, `*` `+` `?`, small `{n,m}`, `[]`, `\d` `\w` `\s`, groups);
  backreferences, lookahead/lookbehind and `\b` are not supported
- Array `minItems` of 0 or 1 only
- `additionalProperties: false` — **required on every object**

**Not supported** (sent raw to the API, these return a 400 unless noted)

- **Recursive schemas** (a tree of arbitrary depth)
- `oneOf` (use `anyOf`) and `not`
- **Numeric constraints**: `minimum`, `maximum`, `multipleOf`
- **String length constraints**: `minLength`, `maxLength` (accepted by the API but **not enforced**)
- **Array constraints** beyond `minItems` 0/1 (no `maxItems`, no larger `minItems`)
- External `$ref` URLs
- `additionalProperties` set to anything other than `false`

There are also **complexity limits** per request, summed across all strict tools and output schemas. On **Claude 5.5
and earlier**: at most 20 strict tools, 24 optional (non-`required`) parameters, and 16 parameters that use
union types (`anyOf` or a type array such as `["string", "null"]`). Bigger schemas fail with
`400 Schema is too complex for compilation`. Making fields `required` (with `null` allowed) keeps you under the
optional-parameter limit, but every nullable type array counts as a union — so nullable-everything schemas hit
the 16-union limit quickly. On **later models** the only explicit limit is 256 strict tools; the internal limit on
compiled size still applies to every model.

The Python and TypeScript SDKs quietly help: they **strip unsupported constraints** from the schema sent to the
API and **validate them client-side** instead. This is convenient and dangerous — it means `maximum: 100` in
your Pydantic model is a *client-side* check, so the model can still generate 500 and you will get a validation
error rather than a constrained generation. **Design your prompt to state numeric bounds explicitly**, because
the schema will not enforce them.

**Working around no-recursion:** flatten to a bounded depth, or return a flat node list with parent IDs and
rebuild the tree in code:

```json
{"nodes": [
  {"id": "n1", "parent_id": null, "label": "root"},
  {"id": "n2", "parent_id": "n1", "label": "child"}
]}
```

**Working around limited `pattern` support:** use an `enum` when the value space is closed, a `format` when one
exists (`uuid`, `date`, `email`), a simple `pattern` such as `^ORD-\d{5}$` for short IDs, and a deterministic
post-validator for anything more complex (complex regexes can be rejected with a 400).

**Two output quirks the docs call out:**

- **Property order:** on Claude 5.5 and earlier, output follows your schema's order. An optional property can be
  skipped, and the model cannot go back to it, so its value is lost even when the input had one. Make everything
  `required` (with `null` allowed), or list optional properties last. On later models, read values by key: an
  optional property can appear anywhere.
- **Enum capitalisation is not guaranteed** on Claude 5.5 and earlier (later models match exactly): with `"enum": ["Conversation topic 1", ...]` the model may return
  `"Conversation Topic 1"`. Prefer lowercase, single-word enum values (`"shipping_delay"`), and compare
  case-insensitively.

### 4.2.2 Design principles

| Principle | Why | Example |
|---|---|---|
| **Enums over free strings** | Removes an entire hallucination class; makes evaluation exact | `"severity": {"enum": ["P1","P2","P3","P4"]}` |
| **Explicit nulls over omission** | `required` + nullable is unambiguous; optional fields hide "the model forgot" | `{"type": ["string","null"]}` and put it in `required` |
| **Flat over deep** | Deep nesting increases error rate and token cost | 2 levels is usually plenty |
| **Integers for money** | Floats introduce representation error | `total_cents: integer` |
| **Model uncertainty explicitly** | Lets you route low-confidence output to review | `confidence: number`, `needs_review: boolean` |
| **Carry provenance** | Makes the output auditable and testable | `source_span: {page, start, end}` |
| **Describe every property** | Descriptions are prompt surface the model actually reads | `"description": "ISO-4217 code, uppercase"` |

**The "explicit null" point is worth dwelling on.** With optional fields you cannot distinguish "the document
has no PO number" from "the model failed to extract it". With `required` + nullable you can — and you can then
measure the two separately in evaluation.

### 4.2.3 A production-grade extraction schema

```json
{
  "type": "object",
  "additionalProperties": false,
  "required": ["invoice_number", "issue_date", "total_cents", "currency",
               "line_items", "extraction_confidence", "unresolved_fields"],
  "properties": {
    "invoice_number": {"type": ["string", "null"],
      "description": "Exactly as printed. null if not present."},
    "issue_date": {"type": ["string", "null"], "format": "date",
      "description": "ISO 8601 date. null if absent or illegible."},
    "total_cents": {"type": ["integer", "null"],
      "description": "Grand total in minor units. 1240.50 USD -> 124050. Never negative."},
    "currency": {"type": ["string", "null"],
      "enum": ["USD", "EUR", "GBP", "JPY", null],
      "description": "ISO-4217. null if not determinable."},
    "line_items": {
      "type": "array",
      "items": {
        "type": "object",
        "additionalProperties": false,
        "required": ["description", "quantity", "unit_price_cents"],
        "properties": {
          "description": {"type": "string"},
          "quantity": {"type": "integer"},
          "unit_price_cents": {"type": "integer"}
        }
      }
    },
    "extraction_confidence": {"type": "number",
      "description": "0.0-1.0. Below 0.7 means a human should verify."},
    "unresolved_fields": {"type": "array", "items": {"type": "string"},
      "description": "Names of fields that could not be determined from the document."}
  }
}
```

`unresolved_fields` and `extraction_confidence` are what make this **operable**: they turn a black-box
extraction into something you can route, alert on, and measure. Note the "never negative" and "0.0–1.0"
constraints live in *descriptions* because numeric constraints are not enforced by the schema — you must also
check them in code.

### 4.2.4 Backward compatibility

Schemas are contracts with downstream consumers. Same rules as any API:

| Change | Compatible? | Notes |
|---|---|---|
| Add an optional field | ✅ | Safe |
| Add a **required** field | ❌ | Breaks old consumers; needs a version bump |
| Add an enum value | ⚠️ | Breaks consumers that exhaustively switch |
| Remove or rename a field | ❌ | Breaking |
| Narrow a type (`string` → `enum`) | ❌ | Breaking |
| Widen a type (`string` → `string\|null`) | ⚠️ | Breaks consumers that assumed non-null |

**[Claude-specific] cost note:** a new schema incurs a **one-time compilation cost** on first use, then the
compiled grammar is cached for 24 hours from last use. If you generate schemas dynamically per request, you pay
that latency every time — a real and non-obvious performance bug. Keep schemas static and versioned. (On
Claude 5.5 and earlier, changing only `description` text does not invalidate the compiled grammar; changing the
structure does. On later models **any** change recompiles, including a `description`, and sending many different
schemas can return a 429 `schema_compilation_rate_limit_exceeded`.)

---

## 4.3 Reliability and the validation retry loop **[Officially named in D4]**

*In this section*: what can still go wrong when the shape is guaranteed, and how to retry, repair or escalate.

### 4.3.1 What can still go wrong at level 3

Constrained decoding guarantees the shape of a response that finishes normally. These can still go wrong:

| Failure | Cause | Detection |
|---|---|---|
| **Truncation** | `stop_reason == "max_tokens"` — output cut mid-object | Check `stop_reason` **before** parsing |
| **Refusal** | `stop_reason == "refusal"` — output may not match the schema at all | Check `stop_reason`; read `stop_details` |
| **Schema never matched** (models later than Claude 5.5) | `stop_reason == "schema_enforcement_failed"` — HTTP 200, billed, content empty or cut short | Discard it, run none of its tool calls, retry once, then check the prompt against the schema or send it to a person |
| **Semantically wrong values** | Valid types, wrong content (total ≠ sum of line items) | Business-rule validation in code |
| **Empty / degenerate** | All nulls because the document was unreadable | Confidence + `unresolved_fields` checks |
| **Constraint violations the schema can't express** | `maximum`, complex regexes, cross-field rules | Client-side validation |
| **Enum casing drift** | `"Shipping Delay"` returned for enum value `"Shipping delay"` | Case-insensitive comparison; lowercase enum values |

> **The rule:** *check `stop_reason` before you parse.* This is the same rule as §2.4.2, and it is the most
> common defect in structured-output code.

### 4.3.2 The validation retry loop, done correctly

```mermaid
flowchart TD
    A["Call Claude with the schema"] --> B{"stop_reason?"}
    B -- "max_tokens or refusal" --> STOP["Raise a specific error<br/>(not a validation retry)"]
    B -- "end_turn" --> C{"Schema valid?"}
    C -- no --> R["Repair: add the failed output<br/>and the exact error to the messages"]
    C -- yes --> D{"Business rules pass?<br/>totals, dates, currency"}
    D -- no --> R
    D -- yes --> OK["Return the typed object"]
    R --> N{"Attempts left?"}
    N -- yes --> A
    N -- no --> F["Fail loudly:<br/>escalate, never return a guess"]
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| stop_reason? | Structural check before parsing: was the output cut off or refused? | [§4.3.1](#431-what-can-still-go-wrong-at-level-3), [ch. 2 §2.4.2](./02-claude-api-fundamentals.md#242-the-stop_reason-values) |
| Schema valid? | JSON parses and matches the schema (belt and braces with constrained decoding) | [§4.2](#42-schema-design) |
| Business rules pass? | Truth the schema cannot express: totals reconcile, dates plausible | Design point 5 below |
| Repair | Send the specific error back with the failed attempt in history (also: re-ask, escalate model) | [§4.3.3](#433-repair-vs-re-ask-vs-escalate) |
| Attempts left? | Bounded retries, usually 2–3 | Design point 1 below |
| Fail loudly | Raise and route to a person or a fallback; never return a partial object | [§4.3.4](#434-fallback-behaviour) |

The code below implements exactly this loop.

```python
from jsonschema import validate, ValidationError

MAX_ATTEMPTS = 3

def extract(document: str) -> Invoice:
    messages = [{"role": "user", "content": build_prompt(document)}]

    for attempt in range(MAX_ATTEMPTS):
        r = client.messages.create(
            model=MODEL, max_tokens=8000,
            output_config={"format": {"type": "json_schema", "schema": INVOICE_SCHEMA}},
            messages=messages,
        )

        # 1. Structural gates BEFORE parsing
        if r.stop_reason == "max_tokens":
            raise TruncatedOutput("increase max_tokens / split the document")
        if r.stop_reason == "refusal":
            raise Refused(r.stop_details)
        if r.stop_reason != "end_turn":            # e.g. schema_enforcement_failed: nothing to repair
            raise NoValidOutput(r.stop_reason)

        raw = "".join(b.text for b in r.content if b.type == "text")

        # 2. Schema validation (belt and braces even with constrained decoding)
        try:
            obj = json.loads(raw)
            validate(obj, INVOICE_SCHEMA)
        except (json.JSONDecodeError, ValidationError) as e:
            messages += [
                {"role": "assistant", "content": r.content},
                {"role": "user", "content":
                    f"That output failed validation: {e}. "
                    f"Return only a corrected JSON object matching the schema."},
            ]
            continue

        # 3. Business rules the schema cannot express
        errors = business_rules(obj)     # totals reconcile, dates plausible, currency valid
        if errors:
            messages += [
                {"role": "assistant", "content": r.content},
                {"role": "user", "content":
                    "The output was well-formed but violated these rules: "
                    + "; ".join(errors) + ". Re-extract, correcting only these fields."},
            ]
            continue

        return Invoice(**obj)

    # 4. Terminal: fail LOUDLY, do not return a guess
    raise ExtractionFailed(document_id, attempts=MAX_ATTEMPTS)
```

**Seven design points in that loop, each of which is a plausible exam distinction:**

1. **Bounded attempts.** An unbounded repair loop is a cost and latency incident waiting to happen.
2. **Structural checks before parsing.** Truncation and refusal are not validation errors.
3. **Feed the *specific* error back.** "Invalid JSON" fixes far less than "`total_cents` must be an integer;
   you returned the string `'1,240.50'`".
4. **Keep the failed attempt in the history.** The model needs to see what it produced to correct it.
5. **Business rules are separate from schema rules.** The schema owns shape; code owns truth.
6. **Fail loudly at the end.** Never return a partially-repaired object as if it were valid.
7. **Instrument it.** Retry rate is a leading indicator of prompt/schema/document-quality drift.

### 4.3.3 Repair vs re-ask vs escalate

| Strategy | Cost | When |
|---|---|---|
| **Repair** (send the error, ask for a fix) | 1 extra call, cheap input | Small, local errors — a wrong type, a missing field |
| **Re-ask** (fresh call, no failed context) | 1 extra call | The failure looks like a bad sample; the context may be poisoning the retry |
| **Escalate model tier** | 1 call at higher cost | The failure is capability-related (complex document) |
| **Escalate to human** | High latency, high accuracy | Low confidence, high stakes, repeated failure |
| **Decompose** | N calls | The document is too large or has too many fields for one pass |

**Heuristic:** repair once, then re-ask once at a higher tier, then escalate to a human. Three model attempts is
almost always the right ceiling — beyond that, the failure is systematic and more calls will not fix it.

### 4.3.4 Fallback behaviour

Decide, per field, what "no answer" means:

- **Hard-required for downstream** → fail the record; route to a review queue.
- **Nice-to-have** → emit `null` and record it in `unresolved_fields`.
- **Derivable** → compute it deterministically (total from line items) rather than asking again.

A dead letter queue for failed extractions, with the original document and the failure reason, is the difference
between a pipeline you can operate and one you cannot.

---

## 4.4 Structured output vs tool calls **[High-probability exam topic]**

*In this section*: when to use structured output and when to use a tool call, and the old pattern to avoid.

These look similar — both produce a JSON object conforming to a schema. They are architecturally different.

| | **Structured output** (`output_config.format`) | **Tool call** (`tools` + `strict`) |
|---|---|---|
| Constrains | The model's **final response** | The **arguments** to a function |
| Semantics | "Return data in this shape" | "I want to invoke this capability" |
| Who decides it happens | You, always | The model, per turn (unless forced) |
| Number per turn | One response | Zero, one, or many (parallel) |
| Continues the loop | No — it shapes the final answer | Yes — you execute and return `tool_result` |
| Model's mental frame | "Format my answer" | "Take an action" |
| Natural fit | Extraction, classification, transformation | Retrieval, side effects, computation |

#### In plain words: output_config.format vs strict: true

Both give you **schema-valid JSON** when the response finishes normally, but at **two different points** in a response:

- **`output_config.format`** shapes **what the model tells you** — its final answer. You find the JSON in the
  `text` block (or `.parsed_output` with `client.messages.parse()`).
- **`strict: true`** on a tool shapes **what the model asks your tool to do** — the arguments of that tool call.
  You find the JSON in `tool_use.input`.

Both use **constrained decoding**: while the model writes, any token that would break the schema is blocked. So
it is enforcement, not a "please return JSON" request in the prompt.

```python
# 1) The final answer must match a schema
response = client.messages.create(
    model="claude-opus-5-5", max_tokens=2000,
    output_config={"format": {"type": "json_schema", "schema": {
        "type": "object",
        "properties": {"sentiment": {"type": "string", "enum": ["pos", "neg", "neutral"]},
                       "summary": {"type": "string"}},
        "required": ["sentiment", "summary"], "additionalProperties": False}}},
    messages=[{"role": "user", "content": review_text}],
)
# response.content[0].text → '{"sentiment": "neg", "summary": "..."}'

# 2) The tool's arguments must match the tool's schema
tools = [{
    "name": "issue_refund",
    "description": "Refund an order.",
    "strict": True,                          # top-level on the tool, not on tool_choice
    "input_schema": {
        "type": "object",
        "properties": {"order_id": {"type": "string"}, "amount": {"type": "number"}},
        "required": ["order_id", "amount"], "additionalProperties": False,
    },
}]
# tool_use.input is guaranteed to look like {"order_id": "...", "amount": 42.5}
```

| Question | Use |
|---|---|
| "My code parses the model's answer" | `output_config.format` |
| "A bad argument would break a real action (refund, DB write, API call)" | `strict: true` on that tool |
| "The agent calls tools, then must hand back a structured result" | **Both** (see [§4.4.3](#443-combining-them)) |

> **One-liner to remember:** `format` = the shape of the **answer**; `strict` = the shape of the **action**.

### 4.4.1 Decision rule

```
Is the JSON the ANSWER, or a REQUEST for you to do something?

  ANSWER  ───────────────▶ structured output
  REQUEST ───────────────▶ tool call

Does the model need to choose whether to produce it at all?

  Always produce it ─────▶ structured output
  Model decides ─────────▶ tool call

Do you need several in one turn?

  One ───────────────────▶ structured output
  Many (parallel) ───────▶ tool calls
```

### 4.4.2 The legacy anti-pattern

Before structured outputs existed, the standard trick was to define a fake tool (`record_answer`) with the
desired schema and force `tool_choice: {"type": "tool", "name": "record_answer"}` — a "tool" nobody executes,
used purely to get schema enforcement.

**That is now an anti-pattern.** Use `output_config.format`. If you see it in a codebase or an exam option, it
signals code written before structured outputs shipped. On older models it still *works*, but it muddles the
semantics (the model thinks it is taking an action), it consumes a tool slot, and it interacts badly with real
tool use. **On the newest models it no longer works at all:** Opus 5.5, Sonnet 5.5 and Fable 5.1 / 5.2 reject
forced `tool_choice` (`{"type": "any"}` or `{"type": "tool", ...}`) with a 400.

**Before → after:**

```python
# BEFORE (legacy): fake tool + forced tool_choice — 400 on the newest models
r = client.messages.create(
    model=MODEL, max_tokens=1024,
    tools=[{"name": "record_label", "input_schema": LABEL_SCHEMA}],
    tool_choice={"type": "tool", "name": "record_label"},
    messages=[{"role": "user", "content": ticket_text}],
)
label = next(b.input for b in r.content if b.type == "tool_use")

# AFTER: say what you mean — "the answer has this shape"
r = client.messages.create(
    model=MODEL, max_tokens=1024,
    output_config={"format": {"type": "json_schema", "schema": LABEL_SCHEMA}},
    messages=[{"role": "user", "content": ticket_text}],
)
label = json.loads(next(b.text for b in r.content if b.type == "text"))
```

### 4.4.3 Combining them

The common production shape is: **tools to gather, structured output to answer.**

```python
# Phase 1 — agentic gathering, tools, no output_config
while r.stop_reason == "tool_use":
    ...

# Phase 2 — one final call with the gathered context, structured
final = client.messages.create(
    model=MODEL, max_tokens=4096,
    output_config={"format": {"type": "json_schema", "schema": ANSWER_SCHEMA}},
    messages=messages + [{"role": "user", "content":
        "Using only the tool results above, produce the final answer object."}],
)
```

**You may also put both in one request.** The API allows `tools` (even `strict` ones) and `output_config.format`
together: the grammar applies only to Claude's final text answer, not to `tool_use` blocks or thinking, so each
response is *either* tool calls *or* the schema-shaped JSON. Your loop must then check `stop_reason` and block
types before parsing.

**Single-request example — strict tools along the way, a schema-shaped final answer:**

```
user: "Investigate order 1042 and give me a case summary"
  → tool_use  lookup_order {"order_id": "1042"}      ← strict: valid arguments
  → tool_use  get_shipping {"tracking": "ZX9..."}    ← strict: valid arguments
  → final text {"status": "lost", "refund_due": true, "next_step": "..."}  ← output_config.format
```

```python
messages = [{"role": "user", "content": "Investigate order 1042 and give me a case summary"}]
while True:
    r = client.messages.create(
        model="claude-opus-5-5", max_tokens=4096,
        tools=STRICT_TOOLS,                                   # each tool has "strict": True
        output_config={"format": {"type": "json_schema", "schema": CASE_SUMMARY_SCHEMA}},
        messages=messages,
    )
    if r.stop_reason == "tool_use":                           # an action, not the answer yet
        messages.append({"role": "assistant", "content": r.content})
        messages.append({"role": "user", "content": run_tools(r.content)})   # tool_result blocks
        continue
    if r.stop_reason != "end_turn":                           # max_tokens, refusal, …: no valid JSON
        raise RuntimeError(f"Unfinished response: {r.stop_reason}")
    summary = json.loads(next(b.text for b in r.content if b.type == "text"))
    break
```

Check `stop_reason` **before** parsing: the schema guarantee only covers a response that finished normally — a
`max_tokens` cut-off, a `refusal` or a `schema_enforcement_failed` can still leave you without valid JSON.

Why split into two phases anyway? It gives you a clean place to enforce grounding checks (reject an answer whose
IDs never appeared in a tool result), lets you run the formatting step on a cheaper model, and keeps the gathering
loop free of a schema it does not need. Use the single-request form when latency matters more than that
separation.

**Known incompatibilities to memorise:**

- `output_config.format` + **citations** → 400.
- `output_config.format` + message **prefilling** → not supported (prefill is removed on current models anyway).
- **Programmatic tool calling** (tools called from inside code execution) is not compatible with `strict: true`,
  `disable_parallel_tool_use`, forced `tool_choice` or MCP tools.
- Structured outputs **do** work with: Batches API, streaming, token counting, extended thinking, and strict tool
  use in the same request.

---

## 4.5 Production considerations

*In this section*: versioning schemas, monitoring output quality, and handling errors in production.

### 4.5.1 Schema versioning

```
schemas/
  invoice/
    v1.json          # deprecated 2026-03-01, still served
    v2.json          # current
    v3-draft.json
  CHANGELOG.md
```

- Emit the schema version **inside** the payload (`"schema_version": "2"`) so a stored record is
  self-describing.
- Keep N-1 supported through a deprecation window.
- Store the raw model output alongside the parsed object for a retention period — when you change the schema,
  that raw text is the only way to re-parse history.

### 4.5.2 Observability

Metrics that actually predict incidents:

| Metric | Alert when | Signals |
|---|---|---|
| Schema-violation rate | > baseline × 2 | Prompt regression, model change, input drift |
| Retry rate / retries per success | rising | Document quality change, schema too strict |
| Truncation rate (`max_tokens`) | > 0.1% | `max_tokens` too low, or outputs growing |
| Refusal rate | any sustained rise | Prompt or content-mix change |
| Null rate **per field** | field-level spike | Upstream format change (this is the early-warning signal) |
| Confidence distribution | mass shifting down | Input distribution shift |
| Human-override rate | rising | The model is wrong in ways validation cannot see |

Per-field null rate is the underrated one: when a vendor changes their invoice template, `po_number` goes 100%
null overnight while every other metric looks normal.

### 4.5.3 Error handling and compatibility

- **Never** silently coerce. `"1,240.50"` → `124050` in a `try/except` hides a systematic extraction bug.
- **Never** return partial data as complete. Use an explicit `partial: true` flag or fail.
- **Do** keep the failed raw output in the dead letter record — it is your debugging evidence.
- **Do** validate on the consumer side too. Producer-side validation can be bypassed by a bad deploy.

---

## Key takeaways

*In this section*: the chapter's main points in a few lines. Use it to check you remember the chapter, or to revise before the exam.

- Three levels: prompted → validated → constrained. Use constrained decoding (`output_config.format` /
  `strict: true`) **and** keep validation.
- `strict: true` lives on the **tool definition**, requires `additionalProperties: false` and `required`.
- `output_format` is deprecated; `output_config.format` is canonical; `messages.parse()` is the recommended
  client path.
- The supported JSON Schema subset excludes **recursion, numeric constraints and string-length constraints**,
  and supports only **simple** `pattern` regexes — enforce the rest in code and state them in property
  descriptions.
- Check `stop_reason` **before** parsing. Truncation, refusal and `schema_enforcement_failed` cannot be repaired
  by feeding back a validation error.
- Validation retry loops must be **bounded**, must feed back the **specific** error, and must **fail loudly**.
- Structured output = the answer. Tool call = a request to act. The forced-fake-tool trick is legacy.

## Things to memorise

*In this section*: facts, names and numbers worth knowing by heart for the exam.

- The unsupported JSON Schema keywords.
- `strict: true` position; `additionalProperties: false` requirement.
- Citations + `output_config.format` = 400.
- New schemas cost a one-time compile, cached 24h — do not generate schemas per request.
- Retry ladder: repair → re-ask (higher tier) → human. Cap at ~3 model attempts.

## Common mistakes

*In this section*: the mistakes people make most often on this topic, in the exam and in real systems, with the fix for each.

- Putting `strict` on `tool_choice`.
- Assuming `minimum`/`maximum`/`maxLength` are enforced (raw `minimum`/`maximum` returns a 400,
  `maxLength` is accepted but ignored, and SDK helpers strip them and check client-side).
- Parsing before checking `stop_reason`.
- Unbounded repair loops.
- Returning a repaired-but-wrong object instead of failing.
- Using a fake forced tool for schema enforcement in new code.
- Generating schemas dynamically per request (kills the 24h schema cache).

---

## Scenario questions

*In this section*: exam-style scenarios on this chapter. Try to answer each one before you read the explanation.

**Q1.** An extraction service uses `output_config.format` with a schema containing
`"total_cents": {"type": "integer", "minimum": 0}`. In production, negative totals appear. The schema is valid
JSON Schema. Explain.

<details><summary>Answer</summary>

`minimum` is **not in the supported subset**. Sent raw, it makes the API return a 400. This request succeeded, so an
[SDK](../ai-glossary.md#sdk-software-development-kit) (Software Development Kit) helper must have removed it from the schema first. It is *not* enforced by constrained decoding, so the model can
generate a negative integer. If your code validates with the raw schema you would see a validation error; if it
trusts the API guarantee, the negative value flows straight through.

Correct approach: (1) state the constraint in the property **description** so it becomes prompt surface
("Grand total in minor units; never negative — if the document shows a credit, set `is_credit_note: true` and
report the absolute value"); (2) enforce it in a **business-rule validator** in code; (3) if a negative total is
semantically meaningful, model it explicitly rather than forbidding it. General lesson: know which parts of your
schema are guarantees and which are documentation.
</details>

**Q2.** A team defines a tool `emit_classification` with a strict schema and forces
`tool_choice: {"type":"tool","name":"emit_classification"}`. Nothing executes the tool; the handler just reads
the arguments. Is this correct?

<details><summary>Answer</summary>

It *works* but it is the **legacy pattern**. Use `output_config.format`, which expresses exactly this intent —
"the response must have this shape" — without pretending an action is being taken.

Why it matters beyond style:
- Forced `tool_choice` is **rejected with a 400 on the newest models** (Opus 5.5, Sonnet 5.5, Fable 5.1 / 5.2)
  and is incompatible with programmatic tool calling, so the pattern blocks model upgrades and features you
  later want.
- If you later add real tools, the model now has a phantom action competing for selection.
- The response semantics are wrong: `stop_reason` is `tool_use`, so any generic loop treats a *final answer* as
  a request to act.

Keep the fake-tool pattern only when running against a model or platform where structured outputs are
unavailable.
</details>

**Q3.** A document pipeline retries on validation failure with no cap. One malformed 400-page scan causes a
$4,000 spike overnight. Beyond adding a cap, what else is wrong, and what is the right design?

<details><summary>Answer</summary>

The unbounded loop is the proximate cause; the deeper defects are:

1. **No cost budget per record.** Enforce a per-document token/dollar ceiling; abort when exceeded.
2. **No failure classification.** A 400-page scan is a *capability/size* failure, not a formatting failure —
   repairing the same prompt cannot succeed. Classify the error and pick a strategy: truncation → split;
   refusal → escalate; validation → repair once.
3. **No input pre-checks.** Page count, file size and [OCR](../ai-glossary.md#ocr-optical-character-recognition) (Optical Character Recognition) confidence should gate entry. A 400-page scan should
   have been chunked before the first call.
4. **No dead letter queue.** After N attempts the record should land in [DLQ](../ai-glossary.md#dlq-dead-letter-queue) (Dead-Letter Queue) with the raw output, not loop.
5. **No alerting on retry rate.** A retry-rate alert would have paged in minutes, not the next morning.

Right design: pre-validate → chunk by page range → bounded 3-attempt ladder (repair → re-ask at higher tier →
DLQ) → per-record budget → DLQ + alert. Costs become bounded and predictable per document.
</details>

**Q4.** A field `customer_tier` is defined as `{"type": "string"}`. Downstream code switches on
`"free" | "pro" | "enterprise"`. Occasionally the model returns `"Pro"` or `"enterprise plan"`. Two proposals:
(a) lowercase and fuzzy-match downstream, (b) change the schema to an enum. Which, and why?

<details><summary>Answer</summary>

**(b), decisively.** An `enum` is enforced by constrained decoding — the model *cannot* emit
`"enterprise plan"`, so the failure class is eliminated at the source rather than papered over. (One documented
caveat: on Claude 5.5 and earlier, capitalisation of enum values is not guaranteed, so `"Pro"` for `"pro"` can still occur — compare
case-insensitively, which is a safe exact mapping, unlike fuzzy matching.) It also improves accuracy: the enum is
visible to the model and narrows the decision.

(a) is actively harmful: fuzzy matching will eventually map an out-of-vocabulary value onto the wrong tier
silently, converting a loud parse failure into a quiet billing error. It also hides the drift signal — if the
model starts producing `"trial"`, you want to know, not to have it coerced to `"free"`.

Add: an explicit `null` option (or a `"unknown"` member) plus `required`, so "cannot determine" is
representable; and a per-field null-rate metric so a new tier appearing in production is visible.
</details>

**Q5.** A support agent must (1) look up an order, (2) check inventory, (3) return a structured decision object.
Sketch the API shape.

<details><summary>Answer</summary>

Two phases.

**Phase 1 — gathering (tools, no `output_config`).** Declare `get_order` and `check_inventory` with strict
schemas and enums. Loop on `stop_reason == "tool_use"`, executing tools and returning all `tool_result` blocks
in one user message, failures included with `is_error: true`. Handle `max_tokens` and `pause_turn`. Bound the
loop with a max-iteration count.

**Phase 2 — answering (structured output, no tools).** One final call carrying the accumulated history plus
"Using only the tool results above, produce the decision object", with
`output_config={"format": {...DecisionSchema...}}`.

Why split: the API *does* allow tools and `output_config.format` in one request (each response is then either
tool calls or the final JSON), so a single-phase loop is a valid alternative. The split is preferred here because
it gives a natural place to (a) enforce grounding — reject a decision whose `order_id` never appeared in a
tool result — and (b) drop to a cheaper model for the formatting step. Include `evidence[]` referencing which
tool result supports each conclusion, plus `confidence`, and route low confidence to a human.
</details>

**Q6.** After a model upgrade, schema-violation rate stays at 0% but human-override rate doubles. What
happened, and what does it teach you about structured outputs?

<details><summary>Answer</summary>

Constrained decoding guarantees **shape, not truth**. The new model is producing perfectly valid objects with
worse content — different judgement boundaries, different extraction choices. Schema validation cannot detect
this, which is exactly why it is a poor proxy for quality.

What to do:
1. Treat the human-override rate as the real quality signal and alert on it.
2. Diff old vs new model outputs on a **golden set** with semantic assertions (field-level accuracy, [F1](../ai-glossary.md#f1-score) per
   field), not shape assertions — this is what the model-change eval gate exists for (§11.7, §18.3).
3. Investigate whether the prompt is over-prescriptive for the new model (a common migration issue) and re-tune
   `effort`.
4. Roll back by config while you fix it.

The lesson: **structured outputs eliminate a failure class; they do not measure quality.** Every structured
pipeline still needs semantic evaluation.
</details>

## Further reading

*In this section*: links to go deeper, grouped by source. Start with the official docs; the rest add other views and real-world experience.

- [Tool use overview (Claude docs)](https://docs.claude.com/en/docs/agents-and-tools/tool-use/overview) (official docs)
- [Prompt engineering overview (Claude docs)](https://docs.claude.com/en/docs/build-with-claude/prompt-engineering/overview) (official docs)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Structured outputs (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/structured-outputs) — guaranteeing JSON that matches a schema, for responses and tool inputs

**OpenAI — useful to compare approaches**

- [Structured model outputs (OpenAI docs)](https://developers.openai.com/api/docs/guides/structured-outputs) — strict JSON-schema outputs and how they differ from plain JSON mode
- [Introducing Structured Outputs in the API](https://openai.com/index/introducing-structured-outputs-in-the-api/) — how constrained decoding guarantees schema-valid output, and its first-request cost

**Independent practitioners, papers and standards**

- [Eugene Yan — Patterns for building LLM-based systems & products](https://eugeneyan.com/writing/llm-patterns/) — evals, RAG (retrieval-augmented generation), fine-tuning, caching, guardrails, defensive UX and feedback in one catalogue
