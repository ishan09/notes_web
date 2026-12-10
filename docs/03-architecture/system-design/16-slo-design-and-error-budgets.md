# SLO Design, Error Budgets and Alerting

The observability note covers how to measure systems. This note covers how to decide *what good looks like* and act on it.

## Definitions

```mermaid
flowchart LR
    SLI["SLI<br/>what you measure<br/>(e.g. % good requests)"] --> SLO["SLO<br/>internal target<br/>(e.g. 99.9%)"]
    SLO --> EB["Error budget<br/>100% minus SLO"]
    SLO -. "looser than" .-> SLA["SLA<br/>contract with<br/>consequences"]
```


- **SLI (Service Level Indicator)**: a measurement of service behavior, e.g. proportion of successful requests.
- **SLO (Service Level Objective)**: a target for an SLI over a window, e.g. 99.9% of requests succeed over 30 days.
- **SLA (Service Level Agreement)**: a contractual commitment with consequences. Set SLAs looser than SLOs.
- **Error budget**: `1 - SLO`. For 99.9% over 30 days, about 43 minutes of full unavailability.

## Choosing SLIs

Pick indicators users feel. Use the **request-driven** and **pipeline** patterns:

| Service type | Good SLIs |
|---|---|
| API / web | Availability (good requests / valid requests), latency (share under a threshold, e.g. p95 < 300 ms) |
| Data pipeline | Freshness (age of newest data), correctness, throughput |
| Storage | Durability, availability, latency |
| Batch | Success rate, completion within deadline |

Guidelines:
- Measure at the edge closest to the user (load balancer, client), not only inside the service.
- Define "good" and "valid" events precisely (exclude client errors such as 4xx where appropriate).
- Use percentiles for latency, never averages.
- Prefer 3-5 SLIs per critical user journey.

## Setting targets

- Start from user expectations and current performance, not from "five nines".
- Each extra nine costs roughly an order of magnitude more in effort and money.
- Dependencies cap you: if your hard dependencies are 99.9%, you cannot promise 99.99% without redundancy.

| SLO | Allowed downtime / 30 days |
|---|---|
| 99% | ~7.2 hours |
| 99.9% | ~43 minutes |
| 99.95% | ~22 minutes |
| 99.99% | ~4.3 minutes |

## Error budget policy

```mermaid
flowchart TD
    A["Measure SLI over window"] --> B{"Error budget<br/>remaining?"}
    B -- "plenty" --> C["Ship features, take risk"]
    B -- "low" --> D["Slow down risky changes,<br/>prioritize reliability work"]
    B -- "exhausted" --> E["Freeze feature releases<br/>until budget recovers"]
    C --> A
    D --> A
    E --> A
```


An error budget turns reliability into a shared decision with product teams.

- Budget remaining: ship features, take reasonable risks.
- Budget burning fast: slow releases, prioritize reliability fixes.
- Budget exhausted: freeze non-critical releases until it recovers; agree on this *in advance* with product and leadership.

## Alerting on SLOs: burn rate

Alert on how fast you consume the budget, not on every blip.

- **Burn rate** = observed error rate / allowed error rate. A burn rate of 1 uses the budget exactly over the window.
- Multi-window, multi-burn-rate alerts (commonly used values):
  - Page: burn rate 14.4 over 1 hour (confirmed over 5 minutes), which consumes about 2% of a 30-day budget.
  - Page: burn rate 6 over 6 hours.
  - Ticket: burn rate 1 over 3 days.
- Pairing a long and a short window reduces false positives and speeds reset.

## Implementation checklist

1. Identify critical user journeys (checkout, login, search).
2. Define SLIs and how they are computed (metrics, logs, synthetic probes).
3. Agree SLOs with product and stakeholders; document in a repo.
4. Build dashboards: SLO attainment, budget remaining, burn rate.
5. Create burn-rate alerts and link them to runbooks.
6. Review monthly: adjust targets, discuss budget use in planning.
7. Include SLO status in post-mortems and quarterly reviews.

## Example: checkout API

- SLI 1: successful responses (status below 500) divided by valid requests.
- SLI 2: share of requests faster than 400 ms.
- SLO: 99.95% availability and 95% under 400 ms, rolling 30 days.
- Policy: if budget is below 25%, the team prioritizes reliability work in the next sprint.

## Pitfalls

- SLOs nobody uses in decisions (decorative dashboards).
- Too many SLOs, or SLIs that do not reflect user pain.
- Aiming for 100%: leaves no room to ship.
- Alerting on causes (CPU) instead of symptoms (user-visible errors).

## Interview talking points

- How you would define SLOs for a new payments service.
- How error budgets changed behavior of a team you led.
- Why you alert on burn rate rather than raw error counts.

## Further reading

- [Implementing SLOs (SRE Workbook)](https://sre.google/workbook/implementing-slos/) (book chapter)
- [Alerting on SLOs (SRE Workbook)](https://sre.google/workbook/alerting-on-slos/) (book chapter)
- [Site Reliability Engineering (Google SRE book)](https://sre.google/sre-book/table-of-contents/) (book, free online)
- [DORA research (Accelerate metrics)](https://dora.dev/research/) (research)
