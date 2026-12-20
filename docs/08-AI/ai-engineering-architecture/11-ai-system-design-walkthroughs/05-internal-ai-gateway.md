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

**Previous:** [Design 4: Document-extraction pipeline](./04-document-extraction-pipeline.md) · **Next:** [Design 6: Voice assistant for a contact centre](./06-voice-assistant-contact-centre.md)

**All designs:** [AI system design walkthroughs](./index.md#the-six-designs)
