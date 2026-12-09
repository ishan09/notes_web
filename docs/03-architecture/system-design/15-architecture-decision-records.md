# Architecture Decision Records and Technology Evaluation

An **Architecture Decision Record (ADR)** is a short document capturing one significant decision: the context, the options, the choice, and the consequences. ADRs make the *why* durable.

## When to write one

```mermaid
stateDiagram-v2
    [*] --> Proposed
    Proposed --> Accepted: review and agree
    Proposed --> Rejected: not chosen
    Accepted --> Superseded: new ADR replaces it
    Accepted --> Deprecated: no longer relevant
    Rejected --> [*]
    Superseded --> [*]
    Deprecated --> [*]
```


- The decision is hard or expensive to reverse (data store, messaging backbone, auth model).
- It affects more than one team.
- It sets a standard others will follow.
- People will ask "why did we do it this way?" in a year.

Do not write ADRs for trivial or easily reversible choices.

## Template

```markdown
# ADR-012: Use Kafka for order events

Status: Accepted (2026-03-14)   (Proposed | Accepted | Superseded by ADR-020 | Deprecated)
Deciders: Payments lead, Platform lead
Context: Order, billing and notification services need reliable, replayable events.
         Current point-to-point HTTP calls cause cascading failures. Peak 5k events/s.

Options considered:
1. Keep synchronous HTTP: simple, but coupling and cascading failure risk.
2. RabbitMQ: easier ops, but limited replay and throughput headroom.
3. Kafka: replayable log, high throughput; more operational complexity.

Decision: Kafka (managed service).

Consequences:
+ Decoupled services, replay for recovery, audit trail.
- Need schema governance, consumer lag monitoring, team training.
- Eventual consistency in downstream views.

Review date: 2026-09 (check lag SLOs, cost, team feedback)
```

## Good practices

- Keep it to one or two pages; write it **before** the decision is final so it shapes discussion.
- Record rejected options and why; this is the most useful part later.
- Store in the repo (`docs/adr/`), reviewed by pull request, numbered sequentially.
- Never edit history: supersede instead (new ADR links to the old one).
- Link ADRs from the code and from onboarding docs.

## Decision-making frameworks

| Technique | Use |
|---|---|
| Weighted decision matrix | Compare options on explicit criteria |
| One-way vs two-way door | Decide fast on reversible, slow on irreversible |
| Pre-mortem | "It failed in a year; why?" before committing |
| Spike / proof of concept | Time-boxed test of the riskiest assumption |
| RFC process | Wider async review for cross-team changes |

### Weighted matrix example

| Criterion (weight) | Kafka | RabbitMQ | HTTP |
|---|---|---|---|
| Throughput/headroom (3) | 5 | 3 | 2 |
| Replay (3) | 5 | 1 | 1 |
| Operational simplicity (2) | 2 | 4 | 5 |
| Team skills (2) | 3 | 4 | 5 |
| Cost (1) | 3 | 4 | 5 |

Scores are a discussion tool, not an oracle; revisit the weights if the result feels wrong.

## Evaluating emerging technology

1. **Problem first**: what pain does it solve that current tools do not?
2. **Maturity**: release history, maintainers, adoption, roadmap, license.
3. **Fit**: integration with current stack, team skills, hiring market.
4. **Risk**: security posture, vendor lock-in, exit path, operational burden.
5. **Experiment**: spike with measurable success criteria, then a limited pilot.
6. **Decide and publish**: use a technology radar (Adopt / Trial / Assess / Hold).

## Anti-patterns

- Resume-driven development: choosing a tool because it is trendy.
- Decisions made in chat and lost.
- ADRs written after the fact to justify decisions.
- Never revisiting a decision when the context changed.

## Interview talking points

- Walk through an ADR you wrote and the option you rejected.
- How you balance speed with rigor in architectural decisions.
- How you evaluated and adopted (or rejected) a new technology.

## Further reading

- [Documenting Architecture Decisions (Michael Nygard)](https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions) (article)
- [Architectural Decision Records (adr.github.io)](https://adr.github.io/) (reference)
- [Microservices (Fowler & Lewis)](https://martinfowler.com/articles/microservices.html) (article)
