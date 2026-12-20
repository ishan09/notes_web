# Design 5: Internal AI gateway

> **Before You Start**: this design follows the nine-step plan in [the framework](./index.md#the-framework-a-45-minute-plan) and uses the [back-of-envelope maths](./index.md#back-of-envelope-maths-for-llm-systems) from the overview page. [What separates a staff answer](./index.md#what-separates-a-staff-answer) lists what interviewers listen for.
>
> **New to the vocabulary?** Terms such as [RAG](../../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), [QPS](../../ai-glossary.md#qps--rps-queries--requests-per-second) (Queries Per Second), [p95](../../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile latency) and [SLO](../../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective) are in the [AI glossary](../../ai-glossary.md).

> **Prompt.** "We are a 40,000-person company. About 150 internal apps call LLMs directly, through several
> providers and with their own API keys. Nobody knows the total spend, sensitive data goes who knows where, and an
> outage at one provider breaks things. Design the platform that fixes this."

### Step 1 — Restate the product

- **Users:** the **teams building AI apps** (the gateway's customers), plus security, finance and the platform
  team itself.
- **Task:** one **[AI gateway](../../ai-glossary.md#ai-gateway-llm-gateway)** that every model call goes through. It
  provides:
  - authentication and per-app keys;
  - quotas and rate limits;
  - routing and failover across providers;
  - scanning for sensitive data;
  - logging and audit;
  - cost attribution to each team.

  The product logic stays in the apps.
- **What is different from Designs 1–4:** this is **platform infrastructure**.
  - It is on the critical path of every AI feature in the company, so its availability, added latency and
    compatibility matter more than any AI technique.
  - Success means teams **choose** to use it.
- **Risk if wrong:**
  - The gateway goes down and takes every AI app with it.
  - It adds latency or blocks features teams need, so they bypass it ("shadow AI").
  - Its logs become the company's biggest store of sensitive prompts.

### Step 2 — Requirements and non-goals

| Type | Requirement |
|---|---|
| Functional | Per-app keys; access to approved models at Anthropic (direct and through a cloud provider), other vendors and self-hosted open models; streaming; quotas; routing and failover; data scanning; logs; cost dashboards per team |
| Compatibility | Provider-native features must keep working: streaming, tool use, prompt caching, structured output, batches, extended thinking |
| Availability | 99.95% for the gateway; better than any single provider for apps that allow failover |
| Latency | < 20 ms added at p95 before the first token, excluding optional content scanning |
| Data | Each app has a data classification; restricted data may only go to approved providers and regions; prompt bodies logged only where policy allows |
| Cost | Every dollar attributed to a team and app; totals reconcile with provider invoices within 1% |
| **Non-goals (v1)** | Building apps for teams, a prompt-management product, fine-tuning service, agent framework |

### Step 3 — Numbers

```text
150 apps → 60M requests / month ≈ 23 requests/s on average; ~115/s at peak (5×)
Average request: 4K input tokens, 500 output tokens; streamed responses last ~8 s
Concurrent open streams at peak ≈ 115/s × 8 s ≈ 900
Tokens per month: 240B input, 30B output
```

| Line | Monthly |
|---|---|
| Model spend at Sonnet-class prices ($2 in, $10 out per million tokens) | ≈ $480K input + $300K output ≈ **$780K** |
| Gateway compute (stateless instances in 3 zones, streaming is input/output-bound) | ≈ $5–15K |
| Logs: metadata for every request plus bodies for some apps (~20 KB per request if all bodies kept) | up to ≈ 1.2 TB / month |

**Reading the numbers.**
- **The gateway is cheap compared with what flows through it.** Saving 2% of spend, through caching help,
  routing easy traffic to smaller models or catching runaway jobs, pays for the whole platform.
- **Throughput is modest; concurrency and latency are the hard parts.** 115 requests per second is small, but
  ~900 long-lived streams and a 20 ms budget rule out heavy work on the hot path.
- **Logs are a data problem.** Full bodies for every request means a terabyte a month of the most sensitive
  text in the company. Log metadata always; log bodies by policy.

### Step 4 — Architecture

```mermaid
flowchart LR
    APP["Internal apps with app keys"] --> GW["Gateway: stateless, multi-zone"]
    GW --> AUTH["Auth: app key to team, app, data class"]
    AUTH --> POL["Policy: allowed models, regions, quotas"]
    POL --> DLP["Data scan: log, redact or block"]
    DLP --> RT["Router: model alias, priority, failover"]
    RT --> P1["Anthropic API"]
    RT --> P2["Cloud provider endpoint"]
    RT --> P3["Self-hosted open models"]
    GW -.->|"async"| LOG[("Usage and audit log")]
    LOG --> COST["Cost attribution: showback, chargeback"]
    VAULT[("Secrets manager: real provider keys")] --> RT
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| App keys | Each app and environment gets its own gateway key ("virtual key"); real provider keys never leave the gateway |
| Stateless, multi-zone | No local state, so any instance can serve any request; instances run in at least three availability zones |
| Auth | Maps the key to team, app, cost centre and the app's data classification (public, internal, confidential, restricted) |
| Policy | Which models and regions this app may use; token and spend quotas; priority class |
| Data scan | [PII](../../ai-glossary.md#pii-personally-identifiable-information) and secrets detection ([DLP](../../ai-glossary.md#dlp-data-loss-prevention)); the mode is set per app ([PII how-to](../04-ai-governance-and-control-plane.md#pii-handling--engineers-how-to)) |
| Router | Resolves a model alias to a provider deployment, applies priority and fails over when a provider is unhealthy ([topology patterns](../01-model-topology-and-inference-economics.md#topology-patterns--routing-cascades-fallback)) |
| Cloud provider endpoint | The same model served through a cloud platform, for example Claude on Amazon Bedrock or Google Vertex AI |
| async | Logging is sent off the request path, so a slow log pipeline never slows or breaks a model call |
| Usage and audit log | Who called what, when, with which model, tokens (including cache reads and writes), cost, latency and policy decisions ([audit logging](../04-ai-governance-and-control-plane.md#audit-logging-and-observability)) |
| Showback, chargeback | Showback: each team sees its costs. Chargeback: the costs are billed to the team's budget ([glossary](../../ai-glossary.md#showback--chargeback)) |
| Secrets manager | Stores and rotates real provider keys |

**Key decisions, each with its why:**

1. **Pass provider-native APIs through. Do not force one "universal" API.** A single API across providers
   reduces everything to the features they all share. Teams then lose prompt caching controls, extended thinking,
   provider-specific structured output and batches, and they bypass the gateway to get them back.
   - The gateway works at the edges: auth, policy, routing, logging. It forwards the request body largely
     unchanged.
   - An optional unified SDK can serve simple use cases.
2. **Virtual keys per app; real keys only in the gateway.** This one decision buys attribution, revocation (turn
   off one app without rotating a provider key) and the ability to block direct provider access later.
3. **Quotas in tokens and dollars, with priority classes.**
   - Each app gets a tokens-per-minute limit (a token bucket) and a monthly spend budget with alerts at 50%, 80%
     and 100%.
   - Interactive traffic has priority over batch traffic. When provider capacity is tight, batch work is queued
     or sent to the Batch API.
   - Provider rate limits are a shared pool that the gateway divides between apps.
4. **Model aliases, versioned, with failover only to an equivalent model.**
   - Apps call an alias such as `chat-default@2026-10`. The platform maps it to a model and provider.
   - Changing what an alias points to is a release: it is announced, tested against each app's evals, and the
     old version is kept for a while.
   - Failover goes to **the same model at another provider or region** (for example the Anthropic API → the same
     Claude model on a cloud platform). It does not go to a weaker model unless the app opted in, because a silent
     quality drop is a hidden incident.
5. **Data rules enforced by routing, not by documents.**
   - An app's data classification decides which providers, regions and retention settings it may use.
   - Restricted data only goes to providers under contracts with the agreed data-retention terms, in-region.
   - The router refuses anything else ([data residency page](../07-data-rights-residency-and-agent-autonomy.md)).
6. **Content scanning is per-app and has explicit modes.**
   - The modes are **log only**, **redact** and **block**.
   - Scanning inputs is straightforward. Scanning **streamed** outputs needs a small rolling buffer, which costs
     latency, so it is enabled only where policy requires it.
   - Start every app in log-only mode, measure false positives, then enforce. A scanner that blocks legitimate
     requests drives teams away.
7. **Log metadata always, bodies by policy.**
   - Metadata for every request: who, model, tokens, cost, latency, policy decisions.
   - Prompt and response bodies only where the app's classification and purpose allow, encrypted, with short
     retention and logged access. The log store is a sensitive system in its own right.
8. **Cost from the response's usage fields, priced by a versioned price table.**
   - Count input, output, cache-write and cache-read tokens separately. Cached tokens are priced very differently,
     so ignoring them makes the numbers wrong.
   - Reconcile with provider invoices monthly.
   - Start with showback; move to chargeback once teams trust the numbers.
9. **Do not break the apps' own caching.** The gateway must not add anything that changes on each request (a
   request ID, a timestamp) to the start of the prompt, or it destroys provider prompt caching for every app
   ([caching page](../10-caching-for-llm-systems.md)). Response caching is opt-in per app, keyed by app and
   tenant, never global.
10. **Fail open or fail closed: decide per control.**
    - If the quota service is unreachable, allow traffic for a few minutes using local counters (fail open).
    - If the scanner for a restricted-data app fails, block (fail closed).
    - Write the choice down for each control.

**Build vs buy.** Open-source and commercial gateways exist (for example [LiteLLM](https://github.com/BerriAI/litellm),
[Envoy AI Gateway](https://aigateway.envoyproxy.io/) and gateway features in API-management and cloud products).
They cover keys, routing, logging and basic quotas. The company-specific parts are usually built or extended:
- data-classification rules;
- the cost model and reconciliation;
- identity integration;
- alias governance.

Use [the build-vs-buy framework](../03-ai-platforms-low-code-build-vs-buy.md#build-vs-buy--decision-framework).

### Step 5 — Eval and test plan

The gateway is infrastructure, so most of the "evals" are **tests and service-level objectives
([SLOs](../../ai-glossary.md#slo--sla-service-level-objective--agreement))**:

| What | How | Gate |
|---|---|---|
| Feature compatibility | A test suite per provider: streaming, tool use, prompt caching (check cache-read tokens appear), structured output, batches, extended thinking | Must pass on every gateway release |
| Added latency | Synthetic load at 2× peak; time to first token with and without the gateway | < 20 ms added at p95 |
| Failover | Chaos drills: make one provider return errors or time out | Traffic moves within seconds for opted-in apps; no requests lost |
| Quotas | Tests that limits apply per app and priorities hold under contention | Exact for hard limits; within a few % for distributed counters |
| Data scanner | Labelled set of prompts with and without PII and secrets | Precision and recall per entity type; false-positive rate low enough to enforce |
| Cost attribution | Monthly reconciliation with provider invoices | Within 1% |

**Online:**
- Availability and added latency.
- Error rates per provider.
- Rate-limit rejections (HTTP 429) per app.
- Cache-read share per app.
- Scanner detections and blocks.
- Spend per team against budget.
- **Share of company AI traffic that goes through the gateway**, the adoption metric.

### Step 6 — Rollout

1. **New apps first**, then migrate existing apps. Most only change a base URL and a key, because the API is
   passed through.
2. **Observe before enforcing:** log-only scanning, soft quotas that alert but do not block, cost showback.
3. **Enforce** hard quotas and scanning modes per app, with each team's agreement.
4. **Close the side doors last:** once the gateway is the easy path, block direct network access to provider APIs
   from company networks and rotate the old keys.

### Step 7 — Failure modes and controls

| Failure | Example | Control |
|---|---|---|
| Gateway outage breaks every AI app | A bad config push | Stateless instances in multiple zones, gradual config rollout with automatic rollback, a documented emergency bypass |
| Gateway slows every call | Synchronous logging or heavy scanning on the hot path | Async logging, streaming passthrough without buffering, latency SLO and alerts |
| One team starves the others | A batch backfill uses the shared provider limit | Per-app token buckets, priority classes, batch traffic to the Batch API |
| Silent model change | An alias is repointed and an app's output format changes | Versioned aliases, change notices, per-app eval runs before repointing |
| Scanner false positives | A medical app blocked for mentioning diagnoses | Per-app modes and allowlists, log-only first, measured false-positive rate |
| Logs leak sensitive data | Engineers search prompt bodies for debugging | Bodies off by default, encryption, short retention, access approval and audit |
| Wrong cost numbers | Cache-read tokens billed at full input price | Versioned price table covering every token type, monthly invoice reconciliation |
| Shadow AI | A team keeps calling a provider directly | Make the gateway easier than the alternative; network egress blocks; key scanning in code repositories |

### Step 8 — What breaks at 10×

At **600M requests / month, ~1,150 requests/s at peak, ~9K concurrent streams, ~$7.8M/month of spend**:

- **Quota checks become the hot spot.** A central counter checked on every request does not scale. Use local token
  buckets per instance that sync with a shared store every second. They are slightly approximate, which is fine
  for most limits.
- **Provider capacity.** Reserve throughput with providers, spread load across providers and regions for capacity
  (not just failover), and push all non-urgent work to batch.
- **Regional gateways** for data residency and latency: one deployment per region, sharing configuration from a
  central control plane.
- **Logging volume** (~12 TB/month if bodies were kept): sample bodies, use a columnar store for metadata, and
  apply strict retention.
- **Self-hosting starts to pay** for the highest-volume simple tasks (classification, extraction), where an open
  model on reserved GPUs can beat per-token prices
  ([hosted vs self-hosted](../01-model-topology-and-inference-economics.md#hosted-api-vs-self-hosted-open-weight-models)).

### Step 9 — Trade-off summary

| Decision | Chosen | Gave up | Would change if… |
|---|---|---|---|
| API shape | Native passthrough, optional unified SDK | Easy provider switching for every app | Most apps use only basic chat → offer the unified API as the default |
| Failover | Same model, other provider or region | Extra availability from swapping to any model | An app opts in to a weaker fallback for availability |
| Scanning | Per-app modes, outputs only where required | Uniform protection | A data incident shows a gap → widen mandatory scanning |
| Logging | Metadata always, bodies by policy | Easy debugging from full logs | Regulation requires full records for a domain → bodies on for those apps, with strict access |
| Quotas | Approximate distributed counters | Exact limits | Hard financial caps needed → exact counting for those budgets only |
| Build vs buy | Open-source core, company-specific policy and cost layers | Fully owned code, or a fully managed product | A product covers classification and cost needs → buy more of it |

### Follow-up questions an interviewer may ask

**Q1. Why not give teams one unified API so they can switch providers freely?**

<details><summary>Answer</summary>

Switching providers is rarely just an API change. Prompts, evals and output formats are tuned to a model, so a
switch needs re-testing anyway. Meanwhile, a unified API hides each provider's newest and most valuable features,
such as prompt-caching controls, extended thinking and structured-output options. Teams that need those
features bypass the gateway.

Passthrough keeps the gateway useful for everyone. An optional unified SDK still serves teams that only need
basic chat.
</details>

**Q2. The main provider has an outage. Walk through what happens.**

<details><summary>Answer</summary>

1. Health checks and error rates trip the **circuit breaker** for that provider
   ([glossary](../../ai-glossary.md#circuit-breaker)).
2. For apps that opted in, the router sends their alias to **the same model** at the backup provider or
   region. This works only if capacity was reserved there in advance.
3. Apps without a backup get fast errors instead of hanging, so they can show their own fallback.
4. Batch traffic is paused to leave capacity for interactive users.
5. Once the provider recovers, the breaker lets test traffic through, then shifts traffic back gradually.

Afterwards, review which apps had no backup, and whether reserved backup capacity was enough.
</details>

**Q3. Finance asks why the AI bill doubled this quarter. How does the platform answer?**

<details><summary>Answer</summary>

From the usage log, break the spend down by team, app, model and token type, and compare with last quarter:

- **New apps or more users:** expected growth; check cost per user is stable.
- **More tokens per request:** someone added a long context or a big retrieval step.
- **Cache-read share fell:** a prompt change broke prompt caching; the fix is usually small.
- **A move to a pricier model:** check that it was intended and that quality improved.
- **A runaway job:** a loop or backfill; tighten that app's quota.

The gateway exists so that this question takes an hour, not a month.
</details>
---

## Worked example: the gateway's policy core

**What.** The decisions the gateway makes on every request, before and after the model call, as about 60 lines of Python:

- **admit:** the virtual key, the model alias, the budget, the data rules and healthy routes;
- **record:** the cost from the response's usage fields, priced by a versioned price table, and logged as metadata only.

**Why.** Step 4's decisions 2–5 and 8 ("virtual keys", "quotas in dollars with priority classes", "failover only to an equivalent model", "data rules enforced by routing", "cost from usage fields") sound like policy. In code they are a dozen `if` statements, and the order of those checks *is* the design.

```mermaid
flowchart TD
    R["Request: virtual key + model alias"] --> K{"Known key?"}
    K -->|no| E401["401"]
    K -->|yes| A{"Known alias?"}
    A -->|no| E404["404"]
    A -->|yes| B{"Budget left, or critical app?"}
    B -->|no| E429["429"]
    B -->|yes| RT{"First route that is healthy and allowed for this app's data"}
    RT -->|none| E503["503"]
    RT -->|found| CALL["Call provider, stream back"]
    CALL --> REC["Record: cost from usage, metadata log, budget update"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Virtual key | A key the gateway issues per app (`vk-support-bot`); real provider keys never leave the gateway |
| Model alias | A versioned name such as `chat-default@2026-10` that maps to an ordered list of equivalent routes |
| Budget left, or critical app | Daily dollar budget per app. Critical apps keep running when over budget, but raise an alert |
| Healthy and allowed for this app's data | Each route has a region; an app with EU-only data can only use EU routes, even during an outage |
| 503 | Better to fail than to send restricted data to a region it may not go to |
| Record | Cost computed from `usage` with the price table version live at the time; prompt bodies are not logged by default |

```python
from dataclasses import dataclass, field
from decimal import Decimal

# Versioned price table (USD per million tokens, illustrative). Costs are always computed
# with the version that was live when the request ran, so old reports never change.
PRICES = {"2026-12": {
    "claude-sonnet-5-5": {"in": Decimal("2"), "out": Decimal("10"), "cache_read": Decimal("0.10"), "cache_write": Decimal("2.50")},
    "claude-haiku-5-5":  {"in": Decimal("0.10"), "out": Decimal("0.50"), "cache_read": Decimal("0.01"), "cache_write": Decimal("0.125")},
}}

# Aliases: what apps ask for. Each target is (provider route, model); failover only to an EQUIVALENT model.
ALIASES = {"chat-default@2026-10": [("anthropic-api", "claude-sonnet-5-5"), ("cloud-eu", "claude-sonnet-5-5")],
           "chat-fast@2026-10":    [("anthropic-api", "claude-haiku-5-5"), ("cloud-eu", "claude-haiku-5-5")]}
ROUTE_REGION = {"anthropic-api": "us", "cloud-eu": "eu"}

@dataclass
class App:
    team: str
    data_class: str                 # "internal" or "restricted"
    allowed_regions: set
    daily_budget_usd: Decimal
    priority: str = "standard"      # "critical" apps may exceed their budget, with an alert
    spent_today: Decimal = field(default=Decimal("0"))

APPS = {"vk-support-bot": App("support", "internal", {"us", "eu"}, Decimal("500"), "critical"),
        "vk-hr-assistant": App("people", "restricted", {"eu"}, Decimal("50")),
        "vk-hackathon-42": App("sandbox", "internal", {"us", "eu"}, Decimal("5"))}

class Refused(Exception): pass

def admit(virtual_key: str, alias: str, healthy: set) -> tuple[App, str, str]:
    app = APPS.get(virtual_key)
    if app is None: raise Refused("401 unknown key")
    if alias not in ALIASES: raise Refused(f"404 unknown model alias {alias}")
    if app.spent_today >= app.daily_budget_usd and app.priority != "critical":
        raise Refused(f"429 daily budget ${app.daily_budget_usd} used")
    for route, model in ALIASES[alias]:                     # in preference order
        if ROUTE_REGION[route] not in app.allowed_regions: continue   # data rules enforced by routing
        if route in healthy: return app, route, model
    raise Refused("503 no healthy route allowed for this app's data")

def record(app: App, key: str, route: str, model: str, usage: dict, price_version="2026-12") -> dict:
    p = PRICES[price_version][model]
    cost = (usage["input_tokens"] * p["in"] + usage["output_tokens"] * p["out"]
            + usage.get("cache_read_input_tokens", 0) * p["cache_read"]
            + usage.get("cache_creation_input_tokens", 0) * p["cache_write"]) / Decimal(1_000_000)
    app.spent_today += cost
    alert = app.priority == "critical" and app.spent_today > app.daily_budget_usd
    # Metadata only. Prompt bodies are logged only where the app's policy allows it.
    return {"team": app.team, "key": key, "route": route, "model": model, "price_version": price_version,
            "cost_usd": str(cost.quantize(Decimal("0.000001"))), "over_budget_alert": alert, **usage}
```

**Seven requests through it:**

```python
from decimal import Decimal
from gateway import APPS, Refused, admit, record

usage = {"input_tokens": 1_200, "output_tokens": 400, "cache_read_input_tokens": 3_000}
def call(key, alias, healthy={"anthropic-api", "cloud-eu"}):
    try:
        app, route, model = admit(key, alias, healthy)
        r = record(app, key, route, model, usage)
        return f"{route:13} {model:18} ${r['cost_usd']}  alert={r['over_budget_alert']}"
    except Refused as e:
        return f"refused: {e}"

print("1 support, normal:          ", call("vk-support-bot", "chat-default@2026-10"))
print("2 support, US route down:   ", call("vk-support-bot", "chat-default@2026-10", healthy={"cloud-eu"}))
print("3 HR (EU-only data):        ", call("vk-hr-assistant", "chat-default@2026-10"))
print("4 HR, EU route down:        ", call("vk-hr-assistant", "chat-default@2026-10", healthy={"anthropic-api"}))
print("5 unknown key:              ", call("vk-stolen", "chat-default@2026-10"))
APPS["vk-hackathon-42"].spent_today = Decimal("5.01")
print("6 hackathon over budget:    ", call("vk-hackathon-42", "chat-fast@2026-10"))
APPS["vk-support-bot"].spent_today = Decimal("500")
print("7 critical app over budget: ", call("vk-support-bot", "chat-default@2026-10"))
```

Output:

```text
1 support, normal:           anthropic-api claude-sonnet-5-5  $0.006700  alert=False
2 support, US route down:    cloud-eu      claude-sonnet-5-5  $0.006700  alert=False
3 HR (EU-only data):         cloud-eu      claude-sonnet-5-5  $0.006700  alert=False
4 HR, EU route down:         refused: 503 no healthy route allowed for this app's data
5 unknown key:               refused: 401 unknown key
6 hackathon over budget:     refused: 429 daily budget $5 used
7 critical app over budget:  anthropic-api claude-sonnet-5-5  $0.006700  alert=True
```

**How to read it.**

- **Requests 1–2:** when the US route is down, the support bot fails over to the **same model** on another route. It never silently drops to a cheaper model, which would change quality without anyone noticing.
- **Requests 3–4:** the HR assistant's data may only go to the EU. When the EU route is down, the gateway returns a 503 instead of using the healthy US route. **Data rules beat availability.**
- **Request 6:** the hackathon key hits its $5 daily budget and gets a 429.
- **Request 7:** the support bot is over budget too, but it is marked critical. It keeps working, and the record carries an alert for its owners and finance.
- **Cost:** 1,200 new input tokens × $2 + 400 output × $10 + 3,000 cache reads × $0.10, per million, = $0.0067. In Anthropic's `usage` fields, `input_tokens` does **not** include cached tokens, so the three counts are added, not overlapped.

**What the sketch leaves out.**

- Budgets are kept in memory. A real gateway runs many instances, so spend lives in a shared store (Redis counters, for example), and checks are approximate under high concurrency.
- The budget check happens before the call, but the cost is only known after it. One request can overshoot. Cap `max_tokens` per app, or reserve an estimate up front and settle it afterwards.
- Health comes from a circuit breaker per route: error rate and latency over the last minute.

**Alternatives.** You do not have to build this. Open-source gateways such as [LiteLLM](https://docs.litellm.ai/docs/proxy/virtual_keys) and [Envoy AI Gateway](https://github.com/envoyproxy/ai-gateway) provide virtual keys, budgets and routing. Cloud platforms offer cross-region routing for their hosted models. Build when you need tight integration with your identity, data-classification and finance systems. Either way, the decisions in the code above are the ones you must configure.

---

## Variants an interviewer may switch to

**"Teams want to call self-hosted open-weight models through the gateway too."**

<details><summary>Answer</summary>

- Add them as routes behind aliases, like any provider. The gateway does not care where the model runs.
- **Pricing changes shape:** self-hosted models cost GPU-hours, not tokens. Turn GPU cost into an internal price per million tokens at expected utilisation, so showback stays comparable ([capacity planning](../15-inference-capacity-planning.md)).
- Self-hosted capacity is fixed, so quotas matter more: priority classes decide who gets served when the GPUs are full.
</details>

**"Security wants every prompt scanned for secrets and personal data."**

<details><summary>Answer</summary>

- Scanning adds latency (tens to hundreds of milliseconds) and false positives. Make it a per-app mode: **log only**, **redact**, or **block** (Step 4 decision 6), and start with log only.
- Scan with fast pattern matching first (API keys, card numbers), and run slower model-based detectors only for apps whose data class needs them.
- Measure false positives per app. A scanner that blocks real work pushes teams to bypass the gateway, which is worse than no scanner.
</details>

**"The gateway is now in the path of 1,500 apps. How do you avoid it becoming the single point of failure?"**

<details><summary>Answer</summary>

- Stateless instances in several zones and regions, behind a load balancer; budgets and health in a replicated store.
- **Fail open** for non-security controls (if the budget store is down, allow and reconcile later) and **fail closed** for security controls (if the data-class lookup fails, refuse) — decided per control, in writing.
- A client SDK with retries and a regional fallback endpoint, and a break-glass path for the few critical apps, tested in game days.
</details>

---

## Common mistakes

| Mistake | Why it hurts | Do this instead |
|---|---|---|
| Forcing one "universal" API over all providers | Teams lose caching, structured output and tool features, then bypass the gateway | Pass provider-native APIs through; add a common API only where it helps |
| Failing over to a cheaper model | Quality drops silently during an outage, and evals never saw that model | Fail over only to an equivalent model on another route |
| Failing over across regions regardless of data | An outage becomes a data-residency breach | Routes filtered by the app's data class before health |
| Logging every prompt body by default | The gateway becomes the company's largest store of sensitive data | Metadata always; bodies by policy, with retention limits |
| Estimating cost from character counts | Reports drift from invoices and lose finance's trust | Cost from the response's `usage` fields and a versioned price table; reconcile monthly |
| Adding a per-request header or timestamp into the prompt | Breaks every app's prompt cache, which can triple their cost | The gateway must never change the prompt prefix |
| Enforcing hard quotas on day one | Teams see the platform as a blocker | Showback and soft quotas first, then enforcement agreed with each team |

---

## Self-check

**1. The EU route is down and an app with EU-only data makes a request. What should happen, and why?**

<details><summary>Answer</summary>

It should fail (503), even though a US route is healthy. Data rules are a legal and contractual commitment; availability is not. The app can show a degraded experience; a residency breach cannot be undone.
</details>

**2. Why does the cost record carry a `price_version`?**

<details><summary>Answer</summary>

Prices change. If old requests were re-priced with today's table, last quarter's numbers would change after they were reported to finance. Each record is priced with the table live when it ran, and the version is stored so it can be audited.
</details>

**3. Uber's GenAI Gateway exposes one OpenAI-compatible interface. This design passes provider-native APIs through. When is each right?**

<details><summary>Answer</summary>

A single compatible API makes switching providers easy and suits teams that use common features (chat, embeddings). Passing native APIs through keeps provider-specific features such as prompt caching controls, structured output and batches. Many companies do both: a common API for simple use, native pass-through for teams that need the full feature set.
</details>

---

## Further reading

### Real-world write-ups

- [Uber: Navigating the LLM landscape, Uber's innovation with GenAI Gateway](https://www.uber.com/blog/genai-gateway/) — a Go service in front of third-party vendors and in-house models, with one interface, personal-data redaction, auth, metrics, audit logs and budgets per team
- [Chip Huyen: Building a generative AI platform](https://huyenchip.com/2024/07/25/genai-platform.html) — where the gateway sits among context, guardrails, caching and observability

### How-to guides

- [LiteLLM: virtual keys](https://docs.litellm.ai/docs/proxy/virtual_keys) and [cost tracking](https://docs.litellm.ai/docs/proxy/cost_tracking) — an open-source gateway's version of keys, budgets and spend reports
- [Claude docs: rate limits](https://platform.claude.com/docs/en/api/rate-limits) — the limits the gateway's quotas must fit inside, and how cached tokens count
- [Claude docs: prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching) — what the gateway must not break
- [Amazon Bedrock: cross-region inference](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html) — one cloud platform's built-in routing across regions, and what it means for data location

### Practice

- [Envoy AI Gateway](https://github.com/envoyproxy/ai-gateway) and [LiteLLM](https://github.com/BerriAI/litellm) — run one locally, put two models behind an alias, and test failover
- Exercise: move `spent_today` into a shared store with an atomic increment, and add a test where two requests race past the budget

**Related:** [Governance and control plane](../04-ai-governance-and-control-plane.md) · [Data rights and residency](../07-data-rights-residency-and-agent-autonomy.md) · [Caching](../10-caching-for-llm-systems.md) · [Inference capacity planning](../15-inference-capacity-planning.md)

---

**Previous:** [Design 4: Document-extraction pipeline](./04-document-extraction-pipeline.md) · **Next:** [Design 6: Voice assistant for a contact centre](./06-voice-assistant-contact-centre.md)

**All designs:** [AI system design walkthroughs](./index.md#the-six-designs)
