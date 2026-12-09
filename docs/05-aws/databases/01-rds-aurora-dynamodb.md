# AWS Databases — RDS, Aurora and DynamoDB

> **Before You Start**: Know the difference between relational and key-value stores and basic ideas like indexes and transactions. See [storage fundamentals](../../03-architecture/system-design/01-storage-fundamentals.md) and [CAP and consistency](../../03-architecture/system-design/06-cap-theorem-consistency.md).

**In 3 sentences**:
- **RDS/Aurora** give you managed relational databases (SQL, joins, transactions); **DynamoDB** gives you a managed key-value/document store that scales horizontally if you model data around known access patterns.
- The choice follows the **access pattern**: ad hoc queries and relational integrity point to SQL; predictable key-based access at large scale points to DynamoDB.
- High availability, backups and failover are managed features you must still **configure and test** (Multi-AZ, PITR, restore drills).

---

## Table of Contents

1. [Choosing a Database](#choosing-a-database)
2. [RDS](#rds)
3. [Aurora](#aurora)
4. [DynamoDB](#dynamodb)
5. [High Availability and DR](#high-availability-and-dr)
6. [Security](#security)
7. [Anti-Patterns](#anti-patterns)
8. [Interview Questions](#interview-questions)

---

## Choosing a Database

```mermaid
flowchart TD
    A{"Need joins, ad hoc queries,<br/>relational integrity?"} -- yes --> B{"Need higher throughput,<br/>fast failover, many replicas?"}
    A -- no --> C{"Known key-based access<br/>patterns at large scale?"}
    B -- yes --> AUR["Aurora"]
    B -- no --> RDS["RDS"]
    C -- yes --> DDB["DynamoDB"]
    C -- no --> RDS
```


| Need | Pick |
|---|---|
| Relational model, joins, transactions, existing SQL skills | RDS (PostgreSQL/MySQL/etc.) |
| Same, but higher throughput, faster failover, read scaling | Aurora |
| Single-digit-millisecond key lookups at very high scale, serverless ops | DynamoDB |
| Cache in front of either | ElastiCache |
| Search / analytics | OpenSearch / Redshift / Athena (separate concern) |

Start from the questions you must answer, then choose the store.

---

## RDS

```mermaid
flowchart LR
    APP["Application"] -- writes + reads --> P[("Primary<br/>AZ-a")]
    P -- "sync replication<br/>(high availability)" --> S[("Multi-AZ standby<br/>AZ-b")]
    P -- "async replication<br/>(read scaling, lag)" --> R[("Read replica")]
    APP -- "read-only queries" --> R
    S -. "automatic failover" .-> P
```


Managed relational engines (PostgreSQL, MySQL, MariaDB, Oracle, SQL Server). AWS handles provisioning, patching, backups and failover; you still design schema, indexes and queries.

- **Multi-AZ**: a synchronous standby in another AZ for **high availability**. It is for failover, not for read scaling.
- **Read replicas**: asynchronous copies for **read scaling** (and cross-region DR). Replica lag means reads can be stale.
- **Backups**: automated backups with **point-in-time recovery (PITR)** plus manual snapshots. Test restores; a backup you've never restored is a guess.
- **Storage and IOPS**: choose volume type for the workload; monitor IOPS, CPU and connections.
- **Connections**: many short-lived clients (e.g. Lambda) can exhaust connections; use **RDS Proxy** or a pooler.

---

## Aurora

A cloud-native MySQL/PostgreSQL-compatible engine with a distributed storage layer.

- Storage is replicated across **three AZs** and grows automatically.
- Up to 15 low-lag **Aurora Replicas** share the same storage; failover is typically faster than classic RDS Multi-AZ.
- **Aurora Serverless v2** scales capacity up and down for variable workloads.
- **Global Database** replicates to other regions for low-latency reads and regional DR.
- Cost is usually higher per instance than RDS, so justify it with throughput, availability or operational benefits.

---

## DynamoDB

### Data model
- A table has a **partition key** and optionally a **sort key**. Items are located by key; there are no joins.
- **Single-table design** puts several entity types in one table, keyed so that one query returns what a screen needs. It is powerful but harder to evolve; use it when access patterns are stable and well understood.

### Design process

```mermaid
flowchart LR
    A["1. List access patterns"] --> B["2. Choose partition + sort keys"]
    B --> C{"Every pattern is a<br/>Query on a key?"}
    C -- no --> D["3. Add a GSI / LSI"]
    D --> C
    C -- yes --> E["4. Check hot keys<br/>and item size"]
```

1. List access patterns first (queries, frequency, latency).
2. Choose keys so each pattern is a `Query` on a key or index, never a `Scan`.
3. Add **GSI/LSI** for alternate patterns (a GSI has its own capacity and is eventually consistent).

### Key behaviors
- **Hot partitions**: uneven key distribution throttles one partition. Choose high-cardinality keys and spread writes (for example by adding a suffix).
- **Capacity modes**: **on-demand** (pay per request, easy for unpredictable load) vs **provisioned** with auto scaling (cheaper for steady load).
- **Consistency**: reads are eventually consistent by default; **strongly consistent reads** are available per request on the base table.
- **Transactions**: `TransactWriteItems` for all-or-nothing across items, at higher cost.
- **Item size limit**: 400 KB. Store large blobs in S3 and keep the pointer in DynamoDB.
- **TTL** expires items automatically; **Streams** emit change events (for Lambda triggers, outbox-style patterns).
- **Global Tables** provide multi-region, multi-writer replication with last-writer-wins conflict resolution.

### When DynamoDB is the wrong choice
Ad hoc reporting, many unknown query shapes, heavy relational integrity, or teams without time to model access patterns up front.

---

## High Availability and DR

| Option | RPO / RTO shape | Notes |
|---|---|---|
| RDS Multi-AZ | Near-zero RPO, minutes of failover | Same region |
| Read replica promotion | Lag-dependent RPO, manual step | Cross-region possible |
| Aurora Global Database | Low RPO, fast regional failover | Costlier |
| DynamoDB PITR | Restore to a new table | Plan the cutover |
| DynamoDB Global Tables | Multi-region active-active | Design for conflicts |

Define RPO/RTO first, then pick the mechanism: see [disaster recovery](../../03-architecture/system-design/17-disaster-recovery.md).

---

## Security

- Place databases in **private subnets**; allow access only from application security groups (see [VPC networking](../networking/01-vpc-networking.md)).
- **Encryption at rest** (KMS) and **in transit** (TLS).
- Use IAM database authentication or **Secrets Manager** with rotation instead of hardcoded passwords.
- For DynamoDB, scope IAM to specific tables and, where useful, to items via condition keys.
- Audit with CloudTrail and enable deletion protection on production databases.

---

## Anti-Patterns

- Treating Multi-AZ as a read scaling feature.
- Public database endpoints.
- Using DynamoDB `Scan` for routine queries.
- A low-cardinality partition key (for example a status field).
- Modeling DynamoDB like a relational schema and then needing joins.
- No tested restore procedure.
- Unbounded Lambda concurrency against a fixed-size relational database.

---

## Interview Questions

1. **Multi-AZ vs read replica?** Multi-AZ is synchronous and for availability; replicas are asynchronous and for read scaling or cross-region DR.
2. **How do you design a DynamoDB table?** Enumerate access patterns, pick partition/sort keys to serve them with queries, add GSIs for the rest, and plan for hot keys.
3. **Why might DynamoDB throttle at low overall usage?** A hot partition: traffic concentrated on a few keys.
4. **RDS or Aurora?** Aurora when you need higher throughput, quicker failover or many replicas and the cost is justified; otherwise RDS.
5. **How would you run a database in two regions?** Aurora Global Database or DynamoDB Global Tables, with explicit decisions on write location, conflict handling and failover runbooks.

---

## Further reading

- [Amazon RDS User Guide](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/Welcome.html) (official docs)
- [Amazon Aurora User Guide](https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/CHAP_AuroraOverview.html) (official docs)
- [Amazon DynamoDB Developer Guide](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/Introduction.html) (official docs)
- [DynamoDB: Best practices for designing and architecting](https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/best-practices.html) (official docs)
- [The DynamoDB Book (Alex DeBrie)](https://www.dynamodbbook.com/) (book)
- [Designing Data-Intensive Applications](https://dataintensive.net/) (book)
