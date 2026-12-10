# Self-Healing Systems and Resilience Engineering

A resilient system keeps working under failure and recovers without human intervention where it safely can. Related notes: reliability and fault tolerance, failure modes, and the microservices resilience note.

## Self-healing layers

```mermaid
flowchart LR
    A["Detect<br/>health checks, SLO alerts"] --> B["Contain<br/>timeouts, circuit breakers,<br/>load shedding"]
    B --> C["Recover<br/>restart, reschedule, failover"]
    C --> D["Verify<br/>health restored?"]
    D -- no --> E["Escalate to on-call"]
    D -- yes --> F["Learn<br/>postmortem, fix root cause"]
```


| Layer | Mechanism |
|---|---|
| Process | Supervisors/restart policies (systemd, Kubernetes restarts, Erlang/OTP supervisors) |
| Instance | Health checks replace unhealthy instances (load balancer + autoscaling group) |
| Orchestration | Kubernetes liveness/readiness/startup probes, ReplicaSets, PodDisruptionBudgets |
| Service call | Timeouts, retries with backoff and jitter, circuit breakers, bulkheads, fallbacks |
| Data | Replica promotion, automatic failover, repair of replicas |
| Traffic | Outlier detection, load shedding, regional failover |
| Operations | Auto-remediation runbooks (restart, scale, rollback) triggered by alerts |

## Health checks done right

- **Liveness**: is the process stuck? Restarting fixes it. Keep it cheap and independent of dependencies, otherwise a database outage restarts every pod.
- **Readiness**: can it take traffic now? Include critical dependencies; remove from rotation instead of restarting.
- **Startup**: protects slow-starting apps from early liveness kills.

## Patterns for graceful degradation

- **Timeouts everywhere**, shorter than the caller's timeout (budget propagates down the chain).
- **Retries** only for idempotent operations, with exponential backoff and jitter, plus a **retry budget** to avoid retry storms.
- **Circuit breaker**: stop calling a failing dependency; half-open to probe recovery.
- **Bulkheads**: isolate pools (threads, connections) per dependency so one slow dependency cannot exhaust everything.
- **Load shedding and backpressure**: reject early when overloaded to protect latency for admitted work.
- **Fallbacks**: cached data, default responses, read-only mode, feature flags to disable non-critical features.
- **Idempotency keys** so retries and replays are safe.

## Safe automatic remediation

- Automate **reversible, well-understood** actions first: restart, scale out, roll back a deploy, drain a node.
- Add **guard rails**: rate limits on remediation (do not restart the whole fleet), blast-radius limits, and a kill switch.
- Always log and notify; automation is not an excuse to hide incidents.
- Automated rollback on SLO burn after a deploy (progressive delivery: canary, blue/green) catches most bad releases.

## Chaos engineering

```mermaid
flowchart LR
    A["Define steady state<br/>(SLI baseline)"] --> B["Hypothesis:<br/>steady state holds"]
    B --> C["Inject failure<br/>(small blast radius)"]
    C --> D{"Steady state<br/>held?"}
    D -- yes --> E["Increase scope"]
    D -- no --> F["Stop, fix weakness"]
    E --> C
    F --> A
```


Test resilience by deliberately injecting failure.

1. Define **steady state** with a metric (e.g. checkout success rate).
2. Form a hypothesis: "if one availability zone is lost, success rate stays above 99.5%."
3. Inject failure with a small blast radius (kill instances, add latency, drop dependency, fail a zone).
4. Observe, compare with the hypothesis, learn.
5. Fix weaknesses, expand scope, automate.

Start in staging, then limited production with abort conditions. Tools: Chaos Mesh, Litmus, Gremlin, AWS Fault Injection Service.

## Game days

A planned exercise where teams respond to a simulated failure.

- Prepare a scenario (e.g. primary database failover during peak load) and success criteria.
- Include on-call engineers, product, and support; practice communication.
- Capture timeline, detection time, mitigation time, and gaps.
- Convert findings into tracked improvements.

## Learning from incidents

- **Blameless post-mortems**: focus on system and process conditions, not individuals.
- Record timeline, contributing factors, detection and mitigation gaps, and follow-up actions with owners.
- Track themes across incidents; fix classes of problems rather than single bugs.
- Share widely; publish learnings internally.

## Capacity and dependency resilience

- Load-test regularly; know your saturation point and scaling lag.
- Maintain headroom for failover (N+1 or N+2).
- Inventory critical dependencies, their SLOs, and what happens when they fail.
- Use quotas and limits to prevent noisy neighbors.

## Metrics of resilience

- Time to detect (TTD) and time to recover (MTTR).
- SLO attainment and error budget burn.
- Percentage of incidents resolved by automation.
- Game day findings closed within target time.

## Pitfalls

- Liveness probes that check dependencies (cascading restarts).
- Unbounded retries causing retry storms.
- Auto-remediation without limits (flapping or fleet-wide restarts).
- Chaos testing with no hypothesis or abort conditions.
- Never testing failure of the "reliable" components (DNS, config service, certificate renewal).

## Interview talking points

- Design a self-healing deployment for a stateless service and a stateful database.
- How you prevent retry storms and cascading failures.
- A chaos experiment or game day you ran and what changed afterward.

## Further reading

- [Principles of Chaos Engineering](https://principlesofchaos.org/) (manifesto)
- [Postmortem Culture (SRE book)](https://sre.google/sre-book/postmortem-culture/) (book chapter)
- [AWS Well-Architected: Reliability Pillar](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html) (official docs)
- [Addressing Cascading Failures (SRE book)](https://sre.google/sre-book/addressing-cascading-failures/) (book chapter)
