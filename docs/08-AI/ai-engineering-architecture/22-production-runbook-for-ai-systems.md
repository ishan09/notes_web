# Production Runbook for AI Systems

> **Before You Start**: this page builds and operates one service. It assumes you know the ideas behind it:
> - [LLMOps: release, evaluation and observability](./06-llmops-release-evaluation-and-observability.md) for release gates, canaries and what a trace holds
> - [Reliability and production](../cca-f-master-guide/12-reliability-and-production.md) for retries, fallbacks and guardrails
> - [Observability in system design](../../03-architecture/system-design/12-observability.md#5-sli--slo--sla) for SLIs, SLOs and error budgets
> - [Docker](../../06-devops/containers/01-docker-fundamentals.md), [Kubernetes](../../06-devops/orchestration/01-kubernetes-fundamentals.md) and [Terraform](../../06-devops/iac/01-terraform.md) basics

**What you will be able to do after this page**

- Deploy a streaming [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) service without cutting off answers or restarting healthy pods.
- Send metrics and traces through OpenTelemetry, and know the exact metric names your alerts need.
- Set service targets for availability, speed and answer quality, with alerts that can actually fire.
- Follow a written runbook for the five incidents AI systems have most often.
- Build an agent worker that survives being killed, and prove it with a test.
- Plan and rehearse recovery, including the deleted data that a restore brings back.

**How to read this page**: read the first section, then use the rest as a reference while you build. The code is meant to be copied and adapted. The configuration was checked with Prometheus 3.17.0, OpenTelemetry Collector 0.167.0 and PostgreSQL 16; check newer versions before you rely on it. All traffic, prices and sizes are invented for illustration.

---

## Table of Contents

1. [The service we will run](#the-service-we-will-run)
2. [Deploying it](#deploying-it)
3. [Telemetry: from the app to an alert](#telemetry-from-the-app-to-an-alert)
4. [Service targets and error budgets](#service-targets-and-error-budgets)
5. [Alert rules you can test](#alert-rules-you-can-test)
6. [Incident basics: the first ten minutes](#incident-basics-the-first-ten-minutes)
7. [Five incident runbooks](#five-incident-runbooks)
8. [Durable agent workers](#durable-agent-workers)
9. [Disaster recovery](#disaster-recovery)
10. [Go-live checklist](#go-live-checklist)
11. [Anti-patterns](#anti-patterns)
12. [Interview questions](#interview-questions)

---

## The service we will run

*In this section*: the example used on the whole page. Every metric, alert and runbook below refers to it.

**Assist** is a help assistant for a company's customers. It answers questions from help articles while the customer waits, and it runs longer jobs, such as "check my last three invoices and open a ticket", in the background.

```mermaid
flowchart LR
    C["Customer"] -->|streamed answer| API["assist-api"]
    API --> IDX["Retrieval index"]
    API --> GW["Model gateway"]
    GW --> P1["Primary model"]
    GW -.->|fallback| P2["Second model"]
    API -->|long job| DB[("Postgres<br/>jobs + steps")]
    DB --> W["assist-worker"]
    W --> GW
    W --> T["Ticket system"]
    SRC["Help articles"] --> SYNC["Index sync"] --> IDX
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| assist-api | Stateless web service that streams answers |
| Model gateway | One place for model choice, limits, fallback and cost records ([control plane](./04-ai-governance-and-control-plane.md)) |
| Second model | A model that has already passed the same evaluation |
| Postgres jobs + steps | The queue and the saved progress of each job |
| assist-worker | Runs background jobs, and can be killed at any time |
| Index sync | Copies new, changed and deleted articles into the index |

**What makes it different to operate** from an ordinary web service:

| Ordinary service | Assist |
|---|---|
| Requests take milliseconds | Answers stream for 5–60 seconds, and jobs take minutes |
| Failure shows up as an error code | A wrong answer returns HTTP 200 |
| Cost follows traffic | Cost can triple with no change in traffic |
| Dependencies are mostly yours | The most important dependency belongs to someone else |
| A deploy changes behaviour | A prompt, a model or a document can change it too |

---

## Deploying it

*In this section*: the settings that are different for a streaming AI service, and a manifest that shows them. Use it when you first deploy, or when answers are cut off during releases.

### Five settings people get wrong

1. **Readiness must not call the model provider.** If it does, a provider outage marks every pod as not ready, and your fallback answers and error pages disappear too. Check only what the pod itself needs, such as loaded configuration. Track provider health as a metric and handle it with a fallback.
2. **Give streams time to finish.** On shutdown, stop taking new requests and let open streams end. Set the grace period longer than your longest normal answer.
3. **Turn off response buffering and raise idle timeouts** on every proxy in the path. Buffering makes a streamed answer arrive in one block. Send a small keep-alive comment every 15 seconds, so that a quiet connection is not closed while the model works.
4. **Scale on requests in progress, not on CPU.** The service mostly waits for the model, so CPU stays low while pods are full. Scale workers on the age of the oldest waiting job.
5. **Scaling out does not raise the provider's rate limit.** More pods can turn a slow service into a wave of 429 errors. Limit total requests at the gateway ([rate limits](./15-inference-capacity-planning.md#hosted-api-capacity-rate-limits-and-reserved-throughput)).

### The manifest

```yaml title="assist-api.yaml"
apiVersion: apps/v1
kind: Deployment
metadata:
  name: assist-api
spec:
  replicas: 3
  selector:
    matchLabels: { app: assist-api }
  strategy:
    rollingUpdate: { maxUnavailable: 0, maxSurge: 1 }
  template:
    metadata:
      labels: { app: assist-api }
    spec:
      terminationGracePeriodSeconds: 120   # longest normal answer is 60 s
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        seccompProfile: { type: RuntimeDefault }
      containers:
        - name: api
          image: registry.example.com/assist-api:1.42.0   # better: pin the digest
          ports:
            - containerPort: 8080
          env:
            - name: RELEASE_MANIFEST        # prompt, model and index versions
              value: "assist-2026-12-01"
            - name: OTEL_EXPORTER_OTLP_ENDPOINT
              value: "http://otel-collector:4317"
            - name: GATEWAY_TOKEN
              valueFrom:
                secretKeyRef: { name: assist-gateway, key: token }
          readinessProbe:                   # this pod only, never the provider
            httpGet: { path: /ready, port: 8080 }
            periodSeconds: 5
          livenessProbe:                    # "is the process stuck?", nothing else
            httpGet: { path: /live, port: 8080 }
            periodSeconds: 10
            failureThreshold: 6
          lifecycle:
            preStop:                        # let load balancers notice first
              sleep: { seconds: 10 }
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 1Gi }
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities: { drop: [ALL] }
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: assist-api
spec:
  minAvailable: 2
  selector:
    matchLabels: { app: assist-api }
---
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: assist-api
spec:
  scaleTargetRef: { apiVersion: apps/v1, kind: Deployment, name: assist-api }
  minReplicas: 3
  maxReplicas: 12
  metrics:
    - type: Pods
      pods:
        metric: { name: assist_requests_active }
        target: { type: AverageValue, averageValue: "20" }
  behavior:
    scaleDown: { stabilizationWindowSeconds: 600 }
```

**What the manifest does not do for you:**
- `assist_requests_active` is a custom metric. The autoscaler can only see it through a metrics adapter for your monitoring system.
- After `preStop`, Kubernetes sends `SIGTERM`. The app must handle it by finishing open streams and refusing new ones. The grace period covers `preStop` as well, so 120 seconds leaves about 110 for streams.
- The target of 20 is a guess until you [load test](./15-inference-capacity-planning.md#load-testing-offline-vs-online-benchmarks) one pod with realistic streams.

### Release and rollback

The image is only one of the things you release. Prompt, model, index and tool versions travel together in a [release manifest](./06-llmops-release-evaluation-and-observability.md#version-everything--the-release-manifest), and `RELEASE_MANIFEST` says which one is live. Keep the active manifest in a configuration service if you want rollback in seconds; with a plain environment variable, as here, a rollback restarts the pods.

---

## Telemetry: from the app to an alert

*In this section*: the metrics Assist sends, the collector that receives them, and how names change on the way. Use it when an alert or dashboard shows no data.

### The metrics

| Metric sent by the app | Type | Labels | Name in Prometheus |
|---|---|---|---|
| `assist.requests` | Counter | `route`, `outcome` = `good` / `bad` | `assist_requests_total` |
| `assist.requests.active` | Up/down counter | — | `assist_requests_active` |
| `assist.first_token.duration` | Histogram, seconds | `route` | `assist_first_token_duration_seconds_bucket` |
| `assist.quality.checks` | Counter | `route`, `verdict` = `pass` / `fail` | `assist_quality_checks_total` |
| `assist.cost.usd` | Counter | `route`, `model` | `assist_cost_usd_total` |
| `assist.jobs.oldest_age` | Gauge, seconds | — | `assist_jobs_oldest_age_seconds` |
| `assist.index.age` | Gauge, seconds | — | `assist_index_age_seconds` |
| `gen_ai.client.inference.usage.input_tokens` | Counter | model, provider | `gen_ai_client_inference_usage_input_tokens_total` |
| `gen_ai.client.inference.usage.cache_read.input_tokens` | Counter | model, provider | `gen_ai_client_inference_usage_cache_read_input_tokens_total` |

**Names change on the way.** The collector's Prometheus exporter replaces dots with underscores and adds the unit and `_total`. An alert written with the wrong name never fires and never complains. Send one test metric and read the collector's `/metrics` page before you write a rule.

**The `gen_ai.*` names are still moving.** OpenTelemetry marks them as "Development", and in 2026 they moved to [their own repository](https://github.com/open-telemetry/semantic-conventions-genai). Many libraries still send older names. Pin your library version, and base service targets on your own `assist.*` metrics so an upgrade cannot silence an alert.

**Keep labels few.** Never use a user, conversation or trace ID as a metric label: each new value creates a new series ([cardinality](../../03-architecture/system-design/12-observability.md#cardinality-problem)). Those belong in traces.

### What counts as a good request

Write this down before you write any alert, because the numbers mean nothing without it.

| Result | Outcome |
|---|---|
| Complete answer, including one from the fallback model | good (count fallbacks separately too) |
| Error, timeout, or an answer cut off by a limit | **bad** |
| Safety refusal, or an honest "I don't know" | good (watch the rate as a trend) |
| Customer closed the page | not counted |
| Wrong answer | good here; the quality target catches it |

### The collector

```yaml title="collector.yaml"
receivers:
  otlp:
    protocols:
      grpc: { endpoint: 0.0.0.0:4317 }
      http: { endpoint: 0.0.0.0:4318 }

processors:
  memory_limiter: { check_interval: 1s, limit_percentage: 80, spike_limit_percentage: 20 }
  # Second line of defence: the app must already mask personal data.
  attributes/drop_content:
    actions:
      - { key: gen_ai.input.messages, action: delete }
      - { key: gen_ai.output.messages, action: delete }
      - { key: gen_ai.system_instructions, action: delete }
  tail_sampling:
    decision_wait: 90s            # longer than the slowest normal answer
    num_traces: 50000
    policies:
      - { name: errors, type: status_code, status_code: { status_codes: [ERROR] } }
      - { name: slow, type: latency, latency: { threshold_ms: 30000 } }
      - { name: baseline, type: probabilistic, probabilistic: { sampling_percentage: 10 } }

exporters:
  prometheus:
    endpoint: 0.0.0.0:8889
  otlp_http/traces:
    endpoint: ${env:TRACE_STORE_URL}
    sending_queue:
      batch: { flush_timeout: 5s, min_size: 1000 }

service:
  pipelines:
    metrics:
      receivers: [otlp]
      processors: [memory_limiter]
      exporters: [prometheus]
    traces:
      receivers: [otlp]
      processors: [memory_limiter, attributes/drop_content, tail_sampling]
      exporters: [otlp_http/traces]
```

**Why these choices:**
- **Tail sampling** decides after the trace has finished, so every error and slow request is kept along with 10% of the rest. If you run several collectors, all spans of one trace must reach the same one.
- **Content is dropped here.** Keep prompts and answers in a separate store with stricter access and a shorter life ([privacy in telemetry](../cca-f-master-guide/12-reliability-and-production.md#1274-privacy-in-telemetry)). The three keys cover only the standard names, so check what your library sends.
- **Older examples use a `batch` processor and an `otlphttp` exporter.** Version 0.167.0 warns that both are deprecated.

---

## Service targets and error budgets

*In this section*: targets for a service that can be up, fast and wrong at the same time. Read it before you copy alert thresholds from another service.

If error budgets are new to you, read [the short introduction](../../03-architecture/system-design/12-observability.md#error-budgets) first. **Burn rate** is how fast you use the budget: at 1 it lasts exactly the 30-day window, and at 10 it lasts three days.

| Target ([SLO](../ai-glossary.md#slo--sla-service-level-objective--agreement), Service Level Objective), over 30 days | Objective | When it is at risk |
|---|---|---|
| **Availability**: good requests ÷ all counted requests | 99.5% | Page |
| **Speed**: first token within 2.5 s | 95% | Ticket |
| **Quality**: sampled answers that pass the grounding check | 90% | Ticket, and stop releases |
| **Jobs**: oldest waiting job is under 10 minutes old | limit | Page |
| **Freshness**: index is under 60 minutes behind the articles | limit | Ticket |
| **Spend**: cost per hour against a planned limit | limit | Page |

The last three are plain limits, not budgets. They are easier to explain, and a simple threshold works.

### The trap: an alert that can never fire

The usual page threshold is a burn rate of 14.4 over one hour, which uses 2% of a 30-day budget. The [SRE Workbook](https://sre.google/workbook/alerting-on-slos/) recommends it **for a 99.9% target**. But burn rate has a ceiling: even if *every* request fails, it is only `1 ÷ (1 − target)`.

| Target | Budget | Highest possible burn rate | Failure rate at 14.4 |
|---|---|---|---|
| 99.9% | 0.1% | 1,000 | 1.44% |
| 99.5% | 0.5% | 200 | 7.2% |
| 95% | 5% | 20 | 72% |
| 90% | 10% | **10** | 144%, impossible |

Copy the standard rule onto a 90% quality target and you get an alert that stays silent while every answer is wrong. Lower targets need lower burn rates and longer windows.

### Quality needs its own rule

Quality is measured on a **sample**, so there are few data points. Assist checks about 200 answers a day. One hour holds about 8 checks, and two bad ones would look like a crisis.

- **Window: 24 hours, with at least 100 checks.** With fewer, the alert stays quiet, and a separate alert says the checks have stopped.
- **Threshold: more than 20% failing**, a burn rate of 2. With 100 checks and a true failure rate of 10%, random variation is about ±3 points, so 20% is unlikely to be chance.
- **Action: a ticket, and releases stop.** A day-old signal is no reason to wake someone. Harmful answers are different: any confirmed case is an incident, whatever the percentage.

The checker is a model too, and it can drift. Compare it with human labels every month ([LLM-as-judge](./06-llmops-release-evaluation-and-observability.md#llm-as-judge-with-rubrics)).

### When the budget is spent

Agree this before it happens, and have product sign it:
1. Stop changes to prompts, models, tools and code, except fixes and security work.
2. Move the next piece of work to the largest cause of failures.
3. Start releasing again when the 30-day result is back inside the target.

If the provider caused the failures, the budget is still spent, because customers saw them. The response is a better fallback.

---

## Alert rules you can test

*In this section*: a complete Prometheus rule file for Assist, and a test for it. Run the test in CI, because a broken alert looks exactly like a healthy system.

```yaml title="assist-rules.yaml"
groups:
  - name: assist-slo-inputs
    rules:
      - record: assist:bad_ratio:rate5m
        expr: sum(rate(assist_requests_total{outcome="bad"}[5m])) / sum(rate(assist_requests_total[5m]))
      - record: assist:bad_ratio:rate30m
        expr: sum(rate(assist_requests_total{outcome="bad"}[30m])) / sum(rate(assist_requests_total[30m]))
      - record: assist:bad_ratio:rate1h
        expr: sum(rate(assist_requests_total{outcome="bad"}[1h])) / sum(rate(assist_requests_total[1h]))
      - record: assist:bad_ratio:rate6h
        expr: sum(rate(assist_requests_total{outcome="bad"}[6h])) / sum(rate(assist_requests_total[6h]))
      - record: assist:bad_ratio:rate3d
        expr: sum(rate(assist_requests_total{outcome="bad"}[3d])) / sum(rate(assist_requests_total[3d]))

  - name: assist-alerts
    rules:
      # Availability target 99.5%, so the budget is 0.005.
      - alert: AssistAvailabilityFastBurn
        expr: |
          (assist:bad_ratio:rate1h > 14.4 * 0.005 and assist:bad_ratio:rate5m > 14.4 * 0.005)
          or
          (assist:bad_ratio:rate6h > 6 * 0.005 and assist:bad_ratio:rate30m > 6 * 0.005)
        labels: { severity: page }
        annotations:
          summary: "Customers are getting errors ({{ $value | humanizePercentage }} of requests)"
          runbook: "Runbook 1: provider outage"
      - alert: AssistAvailabilitySlowBurn
        expr: assist:bad_ratio:rate3d > 0.005 and assist:bad_ratio:rate6h > 0.005
        labels: { severity: ticket }
        annotations: { summary: "Error budget will not last the month" }

      # Speed target 95% within 2.5 s: burn rate 4 over 6 hours.
      - alert: AssistFirstTokenSlow
        expr: |
          1 - (
            sum(rate(assist_first_token_duration_seconds_bucket{le="2.5"}[6h]))
            / sum(rate(assist_first_token_duration_seconds_count[6h]))
          ) > 4 * 0.05
        for: 15m
        labels: { severity: ticket }
        annotations: { summary: "More than 20% of answers start too slowly" }

      # Quality target 90%: burn rate 2 over a day, and only with enough samples.
      - alert: AssistQualityDrop
        expr: |
          sum(increase(assist_quality_checks_total{verdict="fail"}[24h]))
            / sum(increase(assist_quality_checks_total[24h])) > 2 * 0.10
          and sum(increase(assist_quality_checks_total[24h])) >= 100
        labels: { severity: ticket }
        annotations:
          summary: "More than 20% of sampled answers fail the grounding check"
          runbook: "Runbook 3: quality drop"
      - alert: AssistQualityChecksStopped
        expr: (sum(increase(assist_quality_checks_total[24h])) or vector(0)) < 100
        for: 1h
        labels: { severity: ticket }
        annotations: { summary: "Too few quality checks to trust the quality number" }

      # Planned peak is $20 an hour.
      - alert: AssistSpendHigh
        expr: sum(increase(assist_cost_usd_total[1h])) > 3 * 20
        for: 5m
        labels: { severity: page }
        annotations:
          summary: "Spending ${{ $value | humanize }} an hour, plan is $20"
          runbook: "Runbook 2: cost spike"
      - alert: AssistJobsStuck
        expr: max(assist_jobs_oldest_age_seconds) > 600
        for: 5m
        labels: { severity: page }
        annotations: { summary: "Oldest job has waited over 10 minutes", runbook: "Runbook 4: stuck jobs" }
      - alert: AssistIndexStale
        expr: max(assist_index_age_seconds) > 3600
        for: 15m
        labels: { severity: ticket }
        annotations: { summary: "Search index is over an hour behind", runbook: "Runbook 5: stale index" }

      # No data is not good news.
      - alert: AssistTelemetryMissing
        expr: absent_over_time(assist_requests_total[10m])
        labels: { severity: page }
        annotations: { summary: "No request metrics for 10 minutes: every other alert is blind" }
```

The short window (5 minutes beside 1 hour) makes the alert stop soon after the problem does.

**Test it.** The first case is a real outage. The second is a small, steady error rate that must not wake anyone. The third shows why the quality rule needs a minimum sample.

```yaml title="assist-rules-test.yaml"
rule_files: [assist-rules.yaml]
evaluation_interval: 1m
tests:
  - name: 10% errors pages someone
    interval: 1m
    input_series:
      - { series: 'assist_requests_total{outcome="good"}', values: "0+90x120" }
      - { series: 'assist_requests_total{outcome="bad"}', values: "0+10x120" }
    promql_expr_test:
      - expr: count(ALERTS{alertname="AssistAvailabilityFastBurn", alertstate="firing"})
        eval_time: 90m
        exp_samples: [{ value: 1 }]

  - name: 0.4% errors is inside the budget
    interval: 1m
    input_series:
      - { series: 'assist_requests_total{outcome="good"}', values: "0+996x120" }
      - { series: 'assist_requests_total{outcome="bad"}', values: "0+4x120" }
    alert_rule_test:
      - { alertname: AssistAvailabilityFastBurn, eval_time: 90m, exp_alerts: [] }
      - { alertname: AssistAvailabilitySlowBurn, eval_time: 90m, exp_alerts: [] }

  - name: 30% failing on 48 checks is too little evidence
    interval: 1h
    input_series:
      - { series: 'assist_quality_checks_total{verdict="pass"}', values: "0+1.4x30" }
      - { series: 'assist_quality_checks_total{verdict="fail"}', values: "0+0.6x30" }
    alert_rule_test:
      - { alertname: AssistQualityDrop, eval_time: 26h, exp_alerts: [] }

  - name: 30% failing on 240 checks opens a ticket
    interval: 1h
    input_series:
      - { series: 'assist_quality_checks_total{verdict="pass"}', values: "0+7x30" }
      - { series: 'assist_quality_checks_total{verdict="fail"}', values: "0+3x30" }
    promql_expr_test:
      - expr: count(ALERTS{alertname="AssistQualityDrop", alertstate="firing"})
        eval_time: 26h
        exp_samples: [{ value: 1 }]
```

```bash
promtool check rules assist-rules.yaml
promtool test rules assist-rules-test.yaml
```

**Low traffic breaks burn-rate alerts.** At 10 requests an hour, one failure is a 10% error rate and would page. If nights are quiet, add a minimum request count, or send a test request every minute so there is always traffic to measure.

---

## Incident basics: the first ten minutes

*In this section*: what to do before you know the cause. Read it before your first on-call shift, not during it.

### How serious is it?

| Level | Meaning for Assist | Response |
|---|---|---|
| **SEV1** | People may be harmed, data is exposed, or a tool is taking wrong actions | Switch the feature off now. Incident lead, legal and privacy join. Updates every 30 minutes |
| **SEV2** | Most customers get errors, or many answers are wrong | Page on-call. Updates every hour |
| **SEV3** | One route is slow, or a fallback is in use | Working hours |

For AI systems, **impact decides the level, not uptime**. A service that is 100% available and gives dangerous advice is a SEV1.

### The first ten minutes

1. **Say it is an incident**, name one lead, and open one channel.
2. **Contain before you diagnose.** Pick a switch from the table below.
3. **Check what changed**: release manifest, model, prompt, index, tool, provider status, traffic.
4. **Keep the evidence.** Stop trace deletion for the affected period, and note the versions in use.
5. **Tell people** what they see, what to do instead, and when the next update comes. Leave out causes you have not confirmed.

### Switches to build before you need them

| Switch | Effect | Use when |
|---|---|---|
| `release.active` | Go back to the previous manifest | Something changed and quality or errors got worse |
| `gateway.route` | Send traffic to the second model | The primary provider is failing |
| `tools.write_enabled` | Jobs can read and propose, not act | A tool is doing the wrong thing |
| `topics.blocked` | Send some topics to a person | Answers on one subject are unsafe |
| `assist.enabled` | Show help articles and contact options only | You cannot contain it any other way |
| `spend.hourly_cap` | Reject or queue low-priority work | Cost is running away |

**Try each switch in production once a quarter.** A switch that nobody has used is a guess.

---

## Five incident runbooks

*In this section*: one runbook per common failure, all in the same shape. Copy them, then replace the names with yours.

### Runbook 1: provider outage or rate limits

| | |
|---|---|
| **Alert** | `AssistAvailabilityFastBurn` |
| **Customers see** | Errors, or answers that never start |
| **Check first** | Error types at the gateway: 429 (you are over a limit), 5xx or 529 (they have a problem), 401 or 403 (your credential) |
| **Contain** | **5xx or timeouts:** move to the second model. **429:** pause background jobs, then lower the request limit at the gateway. **401 or 403:** replace the credential; a fallback only hides the problem |
| **Do not** | Raise retry counts. Three attempts at two layers can turn one request into nine |
| **Confirm** | Bad ratio over 5 minutes is below 0.5%, and quality checks on the second model look normal |
| **Go back** | 10% of traffic first, then all of it after 30 healthy minutes |
| **Escalate** | Provider support, with request IDs, after 15 minutes |

A fallback needs its own preparation: a prompt tuned for that model, a passed evaluation, enough rate limit for full traffic, and data terms that allow it.

### Runbook 2: cost spike

| | |
|---|---|
| **Alert** | `AssistSpendHigh` |
| **Customers see** | Usually nothing |
| **Check first** | Split cost into **requests × tokens per request × price per token**, and see which one moved |
| **Requests up** | Look for one customer, a retry storm or abuse. Limit that customer |
| **Tokens per request up** | Look for longer history, more retrieved text, or an agent that loops. Roll back the manifest |
| **Price per token up** | The cached share fell, or traffic moved to a larger model. Compare cached input tokens with all input tokens |
| **Contain** | `spend.hourly_cap`, with background work first |
| **Confirm** | Spend per hour is back under plan, and answers still pass quality checks |
| **Escalate** | Product and finance if the cap will turn customers away |

A common cause is a small prompt edit near the top, such as adding today's date, which stops [prefix caching](./10-caching-for-llm-systems.md#level-1--provider-prompt-prefix-caching) from working.

### Runbook 3: quality drop with every light green

| | |
|---|---|
| **Alert** | `AssistQualityDrop`, or several similar complaints |
| **Customers see** | Confident wrong answers, with HTTP 200 |
| **Check first** | Read 20 failing answers. No chart replaces this |
| **Then ask** | **Right articles retrieved?** If not, it is the index or the search. **Right articles, wrong answer?** It is the prompt or the model. **Only one topic or language?** Slice before you roll back |
| **Contain** | Roll back the manifest if the start time matches a change. Otherwise block the affected topic |
| **Do not** | Patch the prompt live. That is an untested release during an incident |
| **Confirm** | Run the golden set and the failing answers against the version you rolled back to |
| **Escalate** | To SEV1 if any answer could cause harm |

If nothing on your side changed, check whether the model name is a floating alias, whether an article was edited, and whether the checker itself changed. Details: [diagnosing wrong answers](./06-llmops-release-evaluation-and-observability.md#diagnosing-wrong-answers).

### Runbook 4: stuck jobs

| | |
|---|---|
| **Alert** | `AssistJobsStuck` |
| **Customers see** | "We are working on it", for too long |
| **Check first** | Are workers running? Are jobs being claimed and then failing? Is one job blocking others? |
| **Workers down** | Restart them. Jobs continue from the last saved step |
| **Same job fails again and again** | It is a poison job. After the last attempt it moves to `dead`; check that this works |
| **All jobs fail at one step** | A tool or the provider is down. Pause that job type, and do not use up its attempts |
| **Too much work** | Add workers only if the provider limit and the ticket system can take it |
| **Confirm** | Oldest job age is falling, not only the queue length |
| **Escalate** | Owner of the failing tool |

Before you run `dead` jobs again, check which side effects already happened. The steps table shows it.

### Runbook 5: stale index

| | |
|---|---|
| **Alert** | `AssistIndexStale` |
| **Customers see** | Old prices or policies, or content that should be gone |
| **Check first** | Compare the newest change in the source with the newest change in the index, **for updates and deletes separately** |
| **Contain** | If deleted or restricted content is still served, block those document IDs at query time now. Treat it as a possible data incident |
| **Sync failed** | Fix it and run again from the last saved position, not from the start |
| **Sync is green but the index is old** | It may be reading an empty change list. Count documents on both sides |
| **Confirm** | A test article you add, edit and delete appears, changes and disappears on time |
| **Escalate** | Content owners; privacy if restricted content was shown |

### After the incident

Hold a blameless review within a week, and write down: the timeline, how it was noticed, what limited the damage, what made it worse, and actions with an owner and a date. For AI incidents, add three things:
- **the failing examples**, added to the permanent evaluation set
- **why the release gate let it through**
- **why monitoring did not see it first**, if a customer reported it

---

## Durable agent workers

*In this section*: how to make a multi-step job survive a crash, with code you can run. Use it for anything an agent does in the background.

**The problem.** A job has four steps: read invoices, ask the model, open a ticket, send a message. The worker is killed after opening the ticket. Start again from the beginning and the customer gets two tickets. Do nothing and they get no message.

**The idea** is called [durable execution](../ai-glossary.md#durable-execution): save the result of each step, and on restart reuse saved results and continue with the first missing one.

| Part | What it prevents |
|---|---|
| **Lease**: a worker holds a job for a limited time | A dead worker blocking a job for ever |
| **Checkpoint**: each step's result is saved | Paying for the same model call twice, or getting a different answer the second time |
| **Fencing token**: a number that grows with every claim | A slow worker coming back and overwriting newer work |
| **Idempotency key**: the same key on every retry of a step | The other system acting twice |
| **Attempt limit** | One bad job running all night |

```sql title="schema.sql"
CREATE TABLE jobs (
  id           bigserial PRIMARY KEY,
  payload      jsonb NOT NULL,
  status       text NOT NULL DEFAULT 'queued'
               CHECK (status IN ('queued', 'running', 'done', 'dead')),
  run_after    timestamptz NOT NULL DEFAULT now(),
  lease_until  timestamptz,
  attempts     int NOT NULL DEFAULT 0,   -- also the fencing token
  last_error   text
);
CREATE INDEX jobs_open ON jobs (run_after) WHERE status IN ('queued', 'running');

CREATE TABLE job_steps (
  job_id  bigint NOT NULL REFERENCES jobs (id),
  step    text NOT NULL,
  result  jsonb NOT NULL,
  PRIMARY KEY (job_id, step)
);
```

```python title="worker.py"
"""Durable job worker. Needs: pip install "psycopg[binary]" """
from psycopg.types.json import Jsonb

LEASE = "5 minutes"      # must be longer than the slowest step's timeout
MAX_ATTEMPTS = 5


class LeaseLost(Exception):
    """Another worker owns this job now. Stop, and write nothing."""


def claim(conn):
    """Take one job that is due, or whose worker died. Returns (id, token, payload)."""
    with conn.transaction():
        conn.execute(
            """UPDATE jobs SET status = 'dead', last_error = coalesce(last_error, 'worker died')
               WHERE status = 'running' AND lease_until < now() AND attempts >= %s""",
            (MAX_ATTEMPTS,))
        return conn.execute(
            f"""UPDATE jobs SET status = 'running', attempts = attempts + 1,
                                lease_until = now() + interval '{LEASE}'
                WHERE id = (SELECT id FROM jobs
                            WHERE (status = 'queued' AND run_after <= now())
                               OR (status = 'running' AND lease_until < now())
                            ORDER BY run_after LIMIT 1 FOR UPDATE SKIP LOCKED)
                RETURNING id, attempts, payload""").fetchone()


def renew(conn, job_id, token):
    """Extend the lease. Fails if someone else has claimed the job since."""
    row = conn.execute(
        f"""UPDATE jobs SET lease_until = now() + interval '{LEASE}'
            WHERE id = %s AND attempts = %s AND status = 'running' RETURNING id""",
        (job_id, token)).fetchone()
    if row is None:
        raise LeaseLost(job_id)


def step(conn, job_id, token, name, fn):
    """Run fn once per job, or return its saved result. fn receives the idempotency key."""
    saved = conn.execute("SELECT result FROM job_steps WHERE job_id = %s AND step = %s",
                         (job_id, name)).fetchone()
    if saved:
        return saved[0]
    renew(conn, job_id, token)
    result = fn(f"job-{job_id}-{name}")       # give every network call in fn a timeout
    with conn.transaction():
        renew(conn, job_id, token)            # still ours? same transaction as the save
        conn.execute("INSERT INTO job_steps VALUES (%s, %s, %s)", (job_id, name, Jsonb(result)))
    return result


def run_one(conn, handler):
    """Claim and run one job. conn must be in autocommit mode. False if there is no work."""
    job = claim(conn)
    if job is None:
        return False
    job_id, token, payload = job
    try:
        handler(payload, lambda name, fn: step(conn, job_id, token, name, fn))
        conn.execute("UPDATE jobs SET status = 'done' WHERE id = %s AND attempts = %s",
                     (job_id, token))
    except LeaseLost:
        pass
    except Exception as err:                  # retry later: 10 s, 20 s, 40 s, 80 s
        conn.execute(
            """UPDATE jobs SET last_error = %s, run_after = now() + %s * interval '1 second',
                               status = CASE WHEN attempts >= %s THEN 'dead' ELSE 'queued' END
               WHERE id = %s AND attempts = %s""",
            (str(err)[:500], 5 * 2 ** token, MAX_ATTEMPTS, job_id, token))
    return True
```

A handler reads like ordinary code:

```python
def invoice_job(payload, step):
    invoices = step("read", lambda key: read_invoices(payload["customer"]))
    summary = step("summarise", lambda key: ask_model(invoices))
    ticket = step("ticket", lambda key: open_ticket(summary, idempotency_key=key))
    step("message", lambda key: send_message(ticket, idempotency_key=key))
```

### Test it by killing it

This test runs the job in a separate process, kills it **after the ticket is opened but before that is saved**, and then lets a second worker finish. That gap is the worst moment for a crash.

```python title="test_worker.py"
"""Run against an EMPTY test database: DATABASE_URL=... python test_worker.py"""
import multiprocessing as mp, os, pathlib, signal
import psycopg
from worker import LeaseLost, claim, run_one, step

URL = os.environ["DATABASE_URL"]
connect = lambda: psycopg.connect(URL, autocommit=True)


def handler(crash):
    def run(payload, step):
        conn = connect()

        def ask_model(key):
            conn.execute("INSERT INTO model_calls DEFAULT VALUES")
            return "summary"

        def open_ticket(key):                       # a ticket system that honours the key
            conn.execute("INSERT INTO ticket_calls DEFAULT VALUES")
            conn.execute("INSERT INTO tickets VALUES (%s) ON CONFLICT DO NOTHING", (key,))
            if crash:
                os.kill(os.getpid(), signal.SIGKILL)
            return key

        step("summarise", ask_model)
        step("ticket", open_ticket)
    return run


def work(crash):
    run_one(connect(), handler(crash))


if __name__ == "__main__":
    db = connect()
    count = lambda table: db.execute(f"SELECT count(*) FROM {table}").fetchone()[0]
    db.execute(pathlib.Path("schema.sql").read_text())
    db.execute("""CREATE TABLE model_calls (id serial); CREATE TABLE ticket_calls (id serial);
                  CREATE TABLE tickets (key text PRIMARY KEY)""")

    db.execute("INSERT INTO jobs (payload) VALUES ('{}')")
    p = mp.get_context("spawn").Process(target=work, args=(True,))
    p.start(); p.join()
    assert p.exitcode == -signal.SIGKILL
    assert not run_one(db, handler(False)), "the lease still protects the job"

    db.execute("UPDATE jobs SET lease_until = now() - interval '1 second'")   # time passes
    assert run_one(db, handler(False))
    assert count("model_calls") == 1, "the model step was not repeated"
    assert count("ticket_calls") == 2, "the ticket step WAS repeated"
    assert count("tickets") == 1, "the key stopped a second ticket"

    # A slow worker that lost its lease must not save anything.
    db.execute("INSERT INTO jobs (payload) VALUES ('{}')")
    job_id, old_token, _ = claim(db)
    db.execute("UPDATE jobs SET lease_until = now() - interval '1 second' WHERE id = %s", (job_id,))
    claim(connect())
    try:
        step(db, job_id, old_token, "late", lambda key: "stale")
        raise SystemExit("a stale worker was allowed to write")
    except LeaseLost:
        pass

    # A job that always fails ends as dead, not as an endless loop.
    db.execute("DELETE FROM job_steps; DELETE FROM jobs; INSERT INTO jobs (payload) VALUES ('{}')")
    def broken(payload, step): raise RuntimeError("bad input")
    while run_one(db, broken):
        db.execute("UPDATE jobs SET run_after = now()")
    assert db.execute("SELECT status, attempts FROM jobs").fetchone() == ("dead", 5)
    print("ok")
```

**Read the middle assertions carefully.** The ticket step ran **twice**. A checkpoint cannot prevent that, because the crash came before the save. Only the ticket system's idempotency key kept it to one ticket. If the other system has no such key, search for an existing record first, and accept a small remaining risk or ask a person to confirm.

### Beyond the basics

- **Waiting for approval** is a state, not a sleeping worker. Save the proposal, add a `waiting` status without a lease, and set the job back to `queued` when someone decides. Give the approval an expiry.
- **Changing the code while jobs are running**: a renamed step looks new and runs again. Add steps, or store a version with each job.
- **Limits per job**: cap steps, tokens, cost and total time in the handler ([agent termination](../cca-f-master-guide/09-agent-architecture.md#99-agent-termination-explicitly-tested)).
- **When to move to a workflow engine**: long timers, many workflow types, or several teams. Temporal, AWS Step Functions and similar tools provide leases, retries and history. You still need idempotency keys.

---

## Disaster recovery

*In this section*: deciding how much you can lose, choosing between restoring and rebuilding the index, and rehearsing it. Use it before launch, and once every six months.

Two numbers drive every choice:
- **[RTO](../ai-glossary.md#rto--rpo-recovery-time--point-objective)** (Recovery Time Objective): how long you may be down.
- **[RPO](../ai-glossary.md#rto--rpo-recovery-time--point-objective)** (Recovery Point Objective): how much recent data you may lose.

| What | RTO | RPO | How |
|---|---|---|---|
| Jobs and steps (Postgres) | 1 hour | 5 minutes | Continuous log backup, restored to a point in time |
| Prompts, manifests, evaluation sets | 1 hour | 0 | In Git, with a copy in the deployed artefact |
| Retrieval index | 1 hour | 24 hours, then catch up | Nightly snapshot, plus replay of changes |
| Deletion log | 1 hour | 0 | Written to separate storage before a delete is confirmed |
| Traces | 1 day | 1 day | Accept some loss, but keep incident evidence |
| Model provider | 5 minutes | — | Second model, already evaluated |

### Restore the index or rebuild it?

People often say "we can always rebuild the index from the source". Do the sums first. Assist has 2 million chunks of about 400 tokens, and an embedding limit of 5 million tokens a minute:

```
Rebuild:  2M × 400            = 800M tokens
          800M ÷ 5M per min   = 160 min to embed
          + building the index  45 min  → about 3 h 25 min
          cost at $0.10 per 1M = $80

Restore:  2M × 1,024 numbers × 4 bytes ≈ 8.2 GB of vectors
          about 16 GB with text and index
          16 GB at 100 MB/s   ≈ 3 min, + up to 24 h of changes to replay
```

The rebuild is cheap, but it misses a one-hour RTO by more than two hours. So take snapshots, and keep the rebuild for changing the embedding model or repairing a damaged index. Production queries share that embedding limit, so a full-speed rebuild would also slow live search.

### The restore that brings back deleted data

A backup from last night still holds everything deleted this morning: a customer who asked to be forgotten, or a document that was restricted. **Restoring a backup undoes deletions.**

1. Write every deletion and permission change to a log kept **outside** the systems being restored.
2. After a restore, replay that log **before** you open the service to users.
3. Check it with a known deleted record, and do not go live until it is gone.

The restored job table has a similar problem. Jobs finished after the backup look unfinished and will run again. Idempotency keys limit the damage only if the other system still remembers them, so start with workers paused and compare recent jobs with the ticket system first.

### Rehearse it

Run this in a separate environment, with a clock running:

| Step | Pass if |
|---|---|
| 1. Someone who did not write the plan leads, using only the document | No help needed from the author |
| 2. Restore Postgres to a point in time | Newest row is under 5 minutes older than that point |
| 3. Restore the index snapshot and replay changes | Document counts match the source |
| 4. Replay the deletion log | The known deleted record cannot be found |
| 5. Compare jobs with the ticket system, then start workers | No duplicate tickets |
| 6. Run the golden set | Within 2 points of the normal score |
| 7. Block the primary model | Traffic moves to the second in under 5 minutes |
| 8. Stop the clock | Total is under the RTO |

Write down the measured times. Until you have them, your RTO is a hope.

---

## Go-live checklist

*In this section*: the short list to go through in a launch review. Every "no" needs an owner and a date, or a written decision to accept it.

**Deploy**
- [ ] Readiness does not depend on the model provider
- [ ] A release during traffic cuts off no answers (tested)
- [ ] Prompt, model and index versions are pinned, and rollback takes minutes (tested)
- [ ] Total requests are limited at the gateway, below the provider's limit

**See**
- [ ] "Good request" is written down and agreed with product
- [ ] Alert rules have tests in CI, and one test alert has reached a real phone
- [ ] There is an alert for missing data
- [ ] Prompts and answers are masked before they leave the app

**Respond**
- [ ] Every page has a runbook, an owner and a first action
- [ ] Every switch has been used in production once
- [ ] The second model has passed the same evaluation, and has enough rate limit
- [ ] Support knows how to report a bad answer, with its trace ID

**Recover**
- [ ] A worker killed mid-step causes no duplicate side effect (tested)
- [ ] A full restore has been timed and is within the RTO
- [ ] Deletions are replayed after a restore (tested)

---

## Anti-patterns

*In this section*: mistakes that pass a design review and hurt in production.

| Anti-pattern | What happens | Instead |
|---|---|---|
| Readiness check calls the model | A provider outage takes down your fallback too | Check only the pod itself |
| Copying the 14.4 burn rate to every target | Low targets get alerts that can never fire | Check the ceiling, `1 ÷ (1 − target)` |
| Paging on a few quality samples | Noise at night, then ignored alerts | Longer window, minimum count, ticket |
| Retrying at every layer | An outage becomes a request storm | Retry in one place, with a limit |
| A fallback model nobody has evaluated | An outage becomes a quality incident | Evaluate it with every release |
| Claiming "exactly once" | Duplicate tickets after a crash | At-least-once, with idempotency keys |
| "We can rebuild the index any time" | Hours of downtime | Do the sums, then keep snapshots |
| Restoring without replaying deletions | Deleted personal data comes back | Separate deletion log, replayed first |
| Fixing the prompt live in an incident | A second incident | Roll back, then fix through the gate |

---

## Interview questions

*In this section*: questions about running AI systems, with short model answers.

**Q1.** Your provider is down for 20 minutes and all your pods restart or leave the load balancer. Why, and what do you change?

<details><summary>Answer</summary>

The health checks call the provider. A failed readiness check removes every pod from the load balancer, and a failed liveness check restarts them. Neither can fix a provider problem, and both remove the fallback path. I would limit readiness to what the pod itself needs, limit liveness to "is the process stuck", track the provider as a metric, and use a circuit breaker that moves traffic to a second, already evaluated model.
</details>

**Q2.** Your quality target is 90%, and you reuse the standard page rule of 14.4 times burn over one hour. What is wrong?

<details><summary>Answer</summary>

It can never fire. The budget is 10%, so the highest possible burn rate is 10, even if every answer is wrong. Quality is also sampled, so one hour holds too few checks. I would use a longer window, such as 24 hours at twice the budget, require a minimum number of checks, open a ticket and stop releases. Harmful answers get their own path and do not wait for a percentage.
</details>

**Q3.** How do you make a background agent run each side effect exactly once?

<details><summary>Answer</summary>

You cannot guarantee it from your side alone. If the worker dies after the other system acts and before you save that fact, you must retry. So aim for at-least-once attempts with one effect: save every step, use a lease and a fencing token so only one worker can save, and send an idempotency key that the other system honours. If it has no such key, look for an existing record first, or ask a person for actions that are expensive to repeat.
</details>

**Q4.** Spend tripled overnight with the same number of requests. Where do you look?

<details><summary>Answer</summary>

Cost is requests × tokens per request × price per token. Requests are flat, so I compare tokens per request and the cached share by release and by route. More tokens suggest longer history, more retrieved text or a looping agent. The same tokens at a higher price suggest a broken prompt cache or a route to a larger model. I would cap spend on background work, roll back if the start matches a release, and add an alert on tokens per request.
</details>

**Q5.** What is special about restoring an AI system from backup?

<details><summary>Answer</summary>

Three things. The index is derived data, but rebuilding it may take hours because of embedding limits, so I compare rebuild time with the RTO and usually keep snapshots. A restore brings back deleted and restricted content, so I replay a separate deletion log before opening to users. And jobs finished after the backup look unfinished, so workers stay paused until recent jobs have been compared with the systems they act on. Afterwards I run the golden set, because "it starts" does not mean "it answers correctly".
</details>

---

## Navigation

**Previous:** [Assessment scenario bank](./21-assessment-scenario-bank.md) · **Next:** [AIOps: using AI to run IT systems](./23-aiops-using-ai-to-run-it-systems.md)

**Related:** [LLMOps](./06-llmops-release-evaluation-and-observability.md) · [Inference capacity planning](./15-inference-capacity-planning.md) · [Deployment and operations](../cca-f-master-guide/18-deployment-and-operations.md) · [Observability in system design](../../03-architecture/system-design/12-observability.md) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: the sources behind the thresholds and configuration on this page.

- [Google SRE Workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/): burn-rate alerts, the 99.9% parameter table, and low-traffic services
- [OpenTelemetry semantic conventions for generative AI](https://github.com/open-telemetry/semantic-conventions-genai): current metric and span names
- [Prometheus: unit testing for rules](https://prometheus.io/docs/prometheus/latest/configuration/unit_testing_rules/)
- [PostgreSQL: SELECT … FOR UPDATE SKIP LOCKED](https://www.postgresql.org/docs/current/sql-select.html): the queue mechanism in the worker
- [Kubernetes: Pod lifecycle and termination](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/)

**Practice**

- Run the worker test. Then remove the idempotency key from the ticket call and see which assertion fails.
- Change the availability target to 90% in the alert rules, keep 14.4, and try to write a test that makes the alert fire.
