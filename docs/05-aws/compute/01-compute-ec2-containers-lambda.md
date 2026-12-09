# AWS Compute — EC2, ECS, EKS, Fargate and Lambda

> **Before You Start**: Know what a VM, a container and a function are. Read [IAM](../iam/01-iam-policies.md) and [VPC networking](../networking/01-vpc-networking.md) first; every compute choice below runs inside a VPC and uses IAM roles.

**In 3 sentences**:
- AWS offers a spectrum from **EC2** (you manage the OS) to **containers** (ECS/EKS, you manage the image) to **Lambda** (you manage only the function); each step trades control for less operational work.
- Pick the **highest-level option that meets the requirement** (runtime limits, latency, cost shape, team skills), not the one you know best.
- In interviews, the signal is whether you can justify the choice with workload shape, cost model and operational burden.

---

## Table of Contents

1. [The Compute Spectrum](#the-compute-spectrum)
2. [EC2](#ec2)
3. [ECS vs EKS](#ecs-vs-eks)
4. [Fargate](#fargate)
5. [Lambda](#lambda)
6. [Choosing — Decision Guide](#choosing--decision-guide)
7. [Scaling and Load Balancing](#scaling-and-load-balancing)
8. [Anti-Patterns](#anti-patterns)
9. [Interview Questions](#interview-questions)

---

## The Compute Spectrum

```mermaid
flowchart LR
    A["EC2<br/>you manage OS, patching, scaling"] --> B["ECS / EKS on EC2<br/>you manage nodes + containers"]
    B --> C["ECS / EKS on Fargate<br/>you manage containers only"]
    C --> D["Lambda<br/>you manage only the function"]
    A -. "more control, more ops work" .- B
    C -. "less control, less ops work" .- D
```

---

## EC2

Virtual machines. You choose the instance family, size, AMI and storage, and you own OS patching, hardening and scaling.

| Purchase option | Use for | Trade-off |
|---|---|---|
| On-Demand | Spiky or unknown load, short experiments | Highest unit price, no commitment |
| Savings Plans / Reserved | Steady baseline load | Commitment (1 or 3 years) for a discount |
| Spot | Fault-tolerant, interruptible work (batch, CI, stateless workers) | Can be reclaimed on short notice |

Key concepts:
- **Instance families** target a resource shape: general purpose, compute optimized, memory optimized, storage optimized, accelerated (GPU).
- **Auto Scaling Groups (ASG)** keep a desired number of instances across AZs and replace unhealthy ones.
- **EBS** is network-attached block storage that survives instance stop; **instance store** is local and ephemeral.
- **Launch templates** define AMI, instance type, security groups and user data for repeatable launches.
- Prefer **immutable instances**: bake an AMI (or use containers) and replace, rather than patching in place.

Use EC2 directly when you need a custom kernel/OS, special hardware, licensing tied to a host, or very predictable high utilization where it is the cheapest option.

---

## ECS vs EKS

Both orchestrate containers. The difference is the control plane.

| | ECS | EKS |
|---|---|---|
| What it is | AWS-native orchestrator | Managed Kubernetes control plane |
| Learning curve | Lower | Higher (Kubernetes concepts) |
| Portability | AWS-specific | Standard Kubernetes API, portable across clouds |
| Ecosystem | AWS integrations (ALB, IAM task roles, CloudWatch) | Large CNCF ecosystem (Helm, operators, service meshes) |
| Choose when | You want containers on AWS with minimal overhead | You need Kubernetes APIs/tooling, multi-cloud, or the team already runs Kubernetes |

Both can run on **EC2 nodes** (you manage capacity, cheaper at scale and allows GPUs/daemons) or on **Fargate**.

Related notes: [Kubernetes fundamentals](../../06-devops/orchestration/01-kubernetes-fundamentals.md) and [Docker fundamentals](../../06-devops/containers/01-docker-fundamentals.md).

### IAM for containers

Give permissions to the **task** (ECS task role) or **pod** (EKS IAM Roles for Service Accounts / Pod Identity), never to the node. A node-level role is shared by everything on it.

---

## Fargate

Serverless compute for containers: you specify CPU and memory per task or pod, and AWS provisions the underlying capacity.

- **Pros**: no node patching or capacity planning, per-task isolation, simple scaling.
- **Cons**: higher unit price than well-utilized EC2, fewer knobs (no privileged containers or daemon sets in the usual sense), startup time is longer than a warm instance.
- **Good fit**: services with variable load, small teams, and workloads that don't need node-level access.

---

## Lambda

```mermaid
flowchart LR
    T1["API Gateway / ALB"] --> F
    T2["S3 event"] --> F
    T3["SQS queue"] --> F
    T4["EventBridge / schedule"] --> F
    F["Lambda function<br/>stateless, max 15 min"] --> S1[("DynamoDB")]
    F --> S2[("S3")]
    F --> S3["Other AWS services"]
    F -. "failed async / batch" .-> DLQ["Dead-letter queue"]
```


Event-driven functions billed per invocation and execution time (memory-scaled).

How it behaves:
- **Triggers**: API Gateway/ALB, S3, SQS, SNS, EventBridge, DynamoDB streams, schedules.
- **Concurrency**: each concurrent request gets its own execution environment; scale-out is automatic, bounded by account and function concurrency limits.
- **Cold start**: the first request on a new environment pays initialization time. Mitigate with provisioned concurrency, smaller packages, lighter runtimes, and SnapStart (for supported Java runtimes).
- **Limits**: maximum execution time is 15 minutes, memory and package size are capped, and the filesystem is ephemeral. Check current quotas in the docs before designing against them.
- **Statelessness**: keep state in DynamoDB, S3 or a cache, not in the function.

Patterns:
- API backend: API Gateway → Lambda → DynamoDB.
- Async processing: SQS → Lambda with a **dead-letter queue** and partial-batch failure handling.
- Glue code: EventBridge rule → Lambda for automation.

Watch for:
- **Retries and idempotency**: asynchronous invokes and queue triggers can deliver more than once. Make handlers idempotent (see [distributed patterns](../../03-architecture/system-design/13-distributed-patterns.md)).
- **Downstream limits**: a Lambda burst can overwhelm a relational database; use RDS Proxy or limit concurrency.
- **Cost inversion**: at constant high throughput, containers or EC2 are usually cheaper.

---

## Choosing — Decision Guide

```mermaid
flowchart TD
    Q1{"Runs longer than<br/>15 minutes?"} -- yes --> Q2{"Fault tolerant<br/>batch job?"}
    Q1 -- no --> Q3{"Spiky or event driven,<br/>low steady traffic?"}
    Q2 -- yes --> SPOT["EC2 Spot / AWS Batch"]
    Q2 -- no --> Q4
    Q3 -- yes --> LAM["Lambda"]
    Q3 -- no --> Q4{"Need Kubernetes API<br/>or portability?"}
    Q4 -- yes --> EKS["EKS"]
    Q4 -- no --> Q5{"Need host access, GPUs<br/>or lowest cost at high utilization?"}
    Q5 -- yes --> EC2["EC2 / ECS or EKS on EC2"]
    Q5 -- no --> FG["ECS on Fargate"]
```


| Situation | Likely choice |
|---|---|
| Spiky, event-driven, short tasks, small team | Lambda |
| Long-running HTTP services, steady traffic, want minimal ops | ECS on Fargate |
| Team already on Kubernetes, need its ecosystem or portability | EKS |
| Need GPUs, custom AMIs, host-level control, or lowest cost at high steady utilization | EC2 (or ECS/EKS on EC2) |
| Batch / fault-tolerant jobs | EC2 Spot or AWS Batch |
| Job longer than 15 minutes | Containers (Fargate/EC2), Step Functions, or Batch, not Lambda |

Ask in order: runtime limits → traffic shape → state and latency needs → team skills → cost at expected scale.

---

## Scaling and Load Balancing

- **ALB** (layer 7: HTTP routing by path/host, supports Lambda and containers as targets) vs **NLB** (layer 4: very high throughput, static IPs, TCP/TLS).
- Scale on a metric that reflects load (request count per target, queue depth, CPU), not just CPU.
- Spread across **at least two AZs** and use health checks so failed targets are removed. See [reliability and fault tolerance](../../03-architecture/system-design/03-reliability-fault-tolerance.md).
- For queue-driven work, scale consumers on **queue depth or age of oldest message**.

---

## Anti-Patterns

- Long-lived "pet" EC2 instances patched by hand.
- One shared IAM role for every workload on a node or account.
- Lambda used as a long-running or high-constant-throughput server.
- No autoscaling, or autoscaling on CPU for an IO-bound service.
- Running everything in a single AZ.
- Choosing Kubernetes for a small system that ECS or Lambda would serve with far less operational cost.

---

## Interview Questions

1. **ECS or EKS for a new platform?** ECS if the team wants the least overhead on AWS; EKS if Kubernetes tooling or portability is a real requirement. Don't choose EKS only for résumé reasons.
2. **A Lambda API has latency spikes. Why?** Likely cold starts or downstream throttling. Check init duration, use provisioned concurrency or SnapStart, and look at database connection limits.
3. **How do you cut EC2 cost for a batch pipeline?** Spot instances with checkpointing and retries, right-sized instances, and Savings Plans for the steady portion.
4. **How do you give a container access to S3 safely?** A task or pod-level IAM role scoped to the bucket/prefix, not node credentials or access keys.
5. **When would you not use Lambda?** Jobs over 15 minutes, sustained high throughput, workloads needing large local state, or strict latency where cold starts are unacceptable.

---

## Further reading

- [Amazon EC2 documentation](https://docs.aws.amazon.com/ec2/) (official docs)
- [Amazon ECS Developer Guide](https://docs.aws.amazon.com/AmazonECS/latest/developerguide/Welcome.html) (official docs)
- [Amazon EKS User Guide](https://docs.aws.amazon.com/eks/latest/userguide/what-is-eks.html) (official docs)
- [AWS Fargate](https://aws.amazon.com/fargate/) (official docs)
- [AWS Lambda Developer Guide](https://docs.aws.amazon.com/lambda/latest/dg/welcome.html) (official docs)
- [Lambda quotas](https://docs.aws.amazon.com/lambda/latest/dg/gettingstarted-limits.html) (official docs)
