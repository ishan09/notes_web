# Disaster Recovery and High Availability

High availability (HA) handles *component* failures automatically. Disaster recovery (DR) handles the loss of a whole site or region, or data corruption.

## Key terms

- **RPO (Recovery Point Objective)**: maximum acceptable data loss, measured in time. RPO of 5 minutes means you can lose up to 5 minutes of writes.
- **RTO (Recovery Time Objective)**: maximum acceptable time to restore service.
- **MTTR**: mean time to recover; the actual measure of how well you meet RTO.

Define RPO/RTO **per system tier** with the business, based on cost of downtime. Tier-0 payments differs from an internal wiki.

## DR strategies (cost vs recovery speed)

| Strategy | Description | RTO | RPO | Cost |
|---|---|---|---|---|
| Backup and restore | Periodic backups copied to another region; rebuild on demand | Hours | Hours (since last backup) | Lowest |
| Pilot light | Core data replicated; minimal infra running; scale up on disaster | Tens of minutes | Minutes | Low |
| Warm standby | Scaled-down full copy always running | Minutes | Seconds-minutes | Medium |
| Active-active (multi-region) | Traffic served from multiple regions at once | Near zero | Near zero | Highest |

## Multi-region design considerations

```mermaid
flowchart LR
  U[Users] --> D[Global DNS / traffic manager]
  D --> A[Region A: app + DB primary]
  D --> B[Region B: app + DB replica]
  A -. async replication .-> B
```

- **Data replication**: synchronous (no data loss, higher latency) vs asynchronous (low latency, possible data loss = RPO).
- **Write strategy**: single-writer primary with failover, or multi-writer with conflict resolution (CRDTs, last-write-wins, per-key ownership).
- **Traffic routing**: health-checked DNS, anycast, or global load balancers; keep DNS TTLs low for failover.
- **State and sessions**: keep services stateless; externalize sessions; replicate caches or tolerate cold caches.
- **Dependencies**: third-party services and shared infrastructure (auth, queues) need their own DR plan.
- **Capacity**: the surviving region must absorb 100% of the load (or you degrade gracefully).
- **Cost and complexity**: multi-region doubles operational surface; use it only where the business case exists.

## Backups that actually work

- Follow **3-2-1**: three copies, two media types, one off-site (or off-account).
- Make backups **immutable** and in a separate account to protect against ransomware and operator error.
- Use point-in-time recovery for databases, with tested restore procedures.
- **A backup that has never been restored is not a backup.** Automate periodic restore tests and measure restore time against RTO.
- Back up configuration, infrastructure code, secrets metadata, and schemas, not only data.

## Failover mechanics

```mermaid
flowchart TD
    D["Detect failure<br/>(health checks, alarms)"] --> E{"Meets declared<br/>disaster criteria?"}
    E -- no --> F["Handle in-region:<br/>restart, scale, roll back"]
    E -- yes --> G["Decide and declare<br/>(named decision maker)"]
    G --> H["Promote DR data store<br/>and start DR compute"]
    H --> I["Shift traffic<br/>(DNS / global load balancer)"]
    I --> J["Verify health and data integrity"]
    J --> K["Communicate status, then plan failback"]
```


1. Detect: health checks and monitoring decide a region is unhealthy (avoid flapping).
2. Decide: automatic for clear failures; human-in-the-loop for ambiguous ones where split-brain is a risk.
3. Promote: replica becomes primary; fence the old primary to prevent split-brain.
4. Redirect: update routing.
5. Verify: synthetic checks and key business metrics.
6. Fail back: planned, tested, often harder than failover; resync data first.

## Testing DR

- Tabletop exercises: walk through scenarios with all teams.
- Game days: simulate region loss in a staging or low-risk production slice.
- Regular restore drills with recorded timings.
- Document runbooks and keep them in version control; make them executable where possible.

## Typical scenarios to plan for

- Region or availability-zone outage.
- Data corruption or an erroneous deploy that wrote bad data (needs point-in-time recovery, not just replicas; replication copies corruption).
- Ransomware or credentials compromise.
- Dependency or cloud provider control-plane outage.
- Accidental deletion.

## Pitfalls

- Replicas treated as backups (they replicate deletions and corruption).
- Untested runbooks and expired credentials in the DR region.
- Capacity limits or quotas in the failover region.
- DR environment drifting from production (use infrastructure as code).
- No plan for failing back.

## Interview talking points

- How you would meet an RPO of 1 minute and an RTO of 15 minutes.
- Trade-offs of active-active vs warm standby.
- How you tested DR and what you learned.
- How you prevent split-brain during failover.

## Further reading

- [Disaster Recovery of Workloads on AWS (whitepaper)](https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-workloads-on-aws.html) (whitepaper)
- [AWS Well-Architected: Reliability Pillar](https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html) (official docs)
- [Postmortem Culture (SRE book)](https://sre.google/sre-book/postmortem-culture/) (book chapter)
