# AWS Step Functions — Workflow Orchestration

> **Before You Start**: Read [compute (Lambda)](../compute/01-compute-ec2-containers-lambda.md) and [messaging (SQS, SNS, EventBridge)](../messaging/01-sqs-sns-eventbridge.md). Know the [saga pattern](../../03-architecture/system-design/13-distributed-patterns.md) for distributed transactions.

**In 3 sentences**:
- **Step Functions** runs a **state machine** (defined in Amazon States Language, JSON) that calls AWS services and your code step by step, handling retries, branching, parallelism, timeouts and waiting, with every execution's history visible.
- **Standard** workflows are durable and long-running (up to a year, exactly-once step execution) and priced per state transition; **Express** workflows are short (up to 5 minutes), high-volume and priced by requests and duration.
- Use it when a business process has multiple steps, needs compensation on failure (sagas), waits for humans or external systems, or fans out over large datasets, instead of chaining Lambdas or hand-rolling state in a database.

---

## Table of Contents

1. [When to Use Step Functions](#when-to-use-step-functions)
2. [Standard vs Express](#standard-vs-express)
3. [State Types](#state-types)
4. [Service Integration Patterns](#service-integration-patterns)
5. [Error Handling — Retry and Catch](#error-handling--retry-and-catch)
6. [Saga Example — Order Processing](#saga-example--order-processing)
7. [Large-Scale Fan-out — Distributed Map](#large-scale-fan-out--distributed-map)
8. [Orchestration vs Choreography](#orchestration-vs-choreography)
9. [Limits and Cost](#limits-and-cost)
10. [Anti-Patterns](#anti-patterns)
11. [Interview Questions](#interview-questions)

---

## When to Use Step Functions

```mermaid
flowchart TD
    A{"Multi-step process with<br/>state, retries or branching?"} -- no --> L["Single Lambda / queue consumer"]
    A -- yes --> B{"Needs to wait hours/days<br/>(human approval, callbacks)?"}
    B -- yes --> STD["Step Functions Standard"]
    B -- no --> C{"High volume (thousands/sec),<br/>short (< 5 min), idempotent steps?"}
    C -- yes --> EXP["Step Functions Express"]
    C -- no --> STD
    A2{"Loosely coupled teams reacting<br/>to business events?"} -- yes --> EB["Choreography with EventBridge<br/>(Step Functions inside each service)"]
```

Good fits: order processing, payment flows, data/ML pipelines, document processing, infrastructure automation, human-in-the-loop approvals, batch fan-out over S3 objects.

---

## Standard vs Express

| | Standard | Express |
|---|---|---|
| Max duration | 1 year | 5 minutes |
| Execution semantics | Exactly-once per step | At-least-once (async) / at-most-once (sync) |
| Start rate | Lower (quota-limited) | Very high |
| Pricing | Per state transition | Per request + duration and memory |
| Execution history | Stored and visible in console/API | Sent to CloudWatch Logs |
| Callback (`.waitForTaskToken`) and `.sync` jobs | Supported | Not supported |
| Use for | Long-running, auditable business processes | High-volume event processing, API backends, IoT ingestion |

A common combination: a Standard parent workflow calls Express child workflows for high-volume inner steps.

---

## State Types

| State | Purpose |
|---|---|
| `Task` | Do work: call Lambda, or call an AWS service API directly (DynamoDB, SQS, SNS, ECS, Glue, Bedrock...) |
| `Choice` | Branch on input values |
| `Parallel` | Run fixed branches concurrently, wait for all |
| `Map` | Iterate over an array (inline) or a huge dataset (distributed) |
| `Wait` | Pause for a duration or until a timestamp |
| `Pass` | Pass or reshape data |
| `Succeed` / `Fail` | Terminal states |

Data between states can be shaped with JSONPath (`InputPath`, `Parameters`, `ResultSelector`, `ResultPath`, `OutputPath`) or with **JSONata** and workflow **variables** in newer definitions, which reduce the amount of glue Lambda code.

Prefer **direct service integrations** (for example `arn:aws:states:::dynamodb:putItem`) over a Lambda that only calls one SDK method: fewer moving parts, less cost, less code.

---

## Service Integration Patterns

```mermaid
sequenceDiagram
    participant SF as Step Functions
    participant SVC as Service / Worker
    Note over SF,SVC: Request-response (default)
    SF->>SVC: Call API
    SVC-->>SF: Immediate response, move on
    Note over SF,SVC: Run a job (.sync)
    SF->>SVC: Start job (ECS task, Glue, Batch, child workflow)
    SVC-->>SF: Job completed (Step Functions polls/listens)
    Note over SF,SVC: Wait for callback (.waitForTaskToken)
    SF->>SVC: Send message with task token (SQS, SNS, Lambda...)
    Note right of SVC: Human approves / external system finishes<br/>(minutes to months)
    SVC->>SF: SendTaskSuccess(token, output)
```

- **Request-response**: fire the call and continue.
- **`.sync`**: wait for a job to finish (ECS/Fargate task, Glue job, Batch job, nested state machine).
- **`.waitForTaskToken`**: pause until someone calls `SendTaskSuccess`/`SendTaskFailure` with the token. Always set a `HeartbeatSeconds` or `TimeoutSeconds` so a lost token doesn't hang forever.

---

## Error Handling — Retry and Catch

```json
"ChargeCard": {
  "Type": "Task",
  "Resource": "arn:aws:states:::lambda:invoke",
  "Parameters": { "FunctionName": "charge-card", "Payload.$": "$" },
  "TimeoutSeconds": 30,
  "Retry": [
    {
      "ErrorEquals": ["Lambda.TooManyRequestsException", "States.Timeout", "PaymentGatewayUnavailable"],
      "IntervalSeconds": 2,
      "BackoffRate": 2.0,
      "MaxAttempts": 4,
      "JitterStrategy": "FULL"
    }
  ],
  "Catch": [
    { "ErrorEquals": ["CardDeclined"], "ResultPath": "$.error", "Next": "NotifyDeclined" },
    { "ErrorEquals": ["States.ALL"], "ResultPath": "$.error", "Next": "ReleaseInventory" }
  ],
  "Next": "ShipOrder"
}
```

- **Retry** transient errors with exponential backoff and jitter; never retry business errors like `CardDeclined`.
- **Catch** routes to compensation or a failure path, keeping the error in `ResultPath` so you don't lose the original input.
- Set **`TimeoutSeconds`** on every Task; the default can be very long.
- Steps that may be retried must be **idempotent** (pass an idempotency key, for example the execution name or order ID).

---

## Saga Example — Order Processing

```mermaid
stateDiagram-v2
    [*] --> ReserveInventory
    ReserveInventory --> ChargeCard
    ReserveInventory --> OrderFailed: out of stock
    ChargeCard --> ShipOrder
    ChargeCard --> ReleaseInventory: declined / error
    ShipOrder --> NotifyCustomer
    ShipOrder --> RefundCard: shipping failed
    RefundCard --> ReleaseInventory
    ReleaseInventory --> OrderFailed
    NotifyCustomer --> [*]
    OrderFailed --> [*]
```

Each forward step has a **compensating action** (release inventory, refund card) that runs in reverse order when a later step fails. The state machine makes the saga explicit, visible and testable instead of scattered across services.

---

## Large-Scale Fan-out — Distributed Map

```mermaid
flowchart LR
    S3IN["S3: millions of objects<br/>or a large CSV/JSONL"] --> DM["Distributed Map<br/>(MaxConcurrency, batching,<br/>tolerated failure %)"]
    DM --> C1["Child execution"]
    DM --> C2["Child execution"]
    DM --> C3["... thousands in parallel"]
    C1 --> RES["Results written to S3"]
    C2 --> RES
    C3 --> RES
```

- Iterates over S3 objects or large files with up to thousands of concurrent child executions.
- Control downstream pressure with **MaxConcurrency** and item batching; set a **tolerated failure** threshold so a few bad items don't fail the whole job.
- Good for batch ETL, re-processing, bulk ML inference and media processing without managing a cluster.

---

## Orchestration vs Choreography

| | Orchestration (Step Functions) | Choreography (EventBridge / SNS) |
|---|---|---|
| Control | Central coordinator knows the flow | Each service reacts to events independently |
| Visibility | One execution graph per business transaction | Need distributed tracing to see the flow |
| Coupling | Coordinator depends on participants | Loose; producers don't know consumers |
| Compensation | Explicit and easy | Harder, spread across services |
| Best for | Flows inside one bounded context, strict sequencing | Cross-team, cross-domain integration |

Common pattern: **choreography between domains, orchestration within a domain**. A service publishes `OrderPlaced` on EventBridge; the fulfilment service's own Step Functions workflow handles the steps.

---

## Limits and Cost

- Payload between states is limited (256 KB); store large data in S3 and pass references.
- Standard execution history has an event limit (around 25,000 events); for very long loops, start a new execution (continue-as-new) or use Map/child workflows.
- Standard is billed per state transition, so a tight polling loop with `Wait` + `Choice` can get expensive; prefer `.sync` or callbacks.
- Express cost depends on duration and memory; keep steps short.
- Check current quotas in the docs before designing for very high start rates.

---

## Anti-Patterns

- A Lambda that orchestrates other Lambdas (and pays for waiting).
- Lambdas that only wrap one SDK call where a direct integration exists.
- No `TimeoutSeconds` or heartbeat on tasks and callbacks.
- Retrying non-idempotent steps or retrying business errors.
- Passing large payloads between states.
- Polling loops in Standard workflows driving up transition costs.
- Using Express for flows that need exactly-once steps or callbacks.
- One giant state machine spanning several domains and teams.

---

## Interview Questions

1. **Why Step Functions over chaining Lambdas?** Built-in retries, error handling, timeouts, waiting, parallelism and a visual, auditable execution history; no paying for Lambdas that wait.
2. **Standard vs Express?** Standard: long-running, exactly-once steps, per-transition pricing, callbacks. Express: short, high-volume, at-least-once (async), per-request/duration pricing.
3. **How do you implement a saga?** Each step has a compensating action; `Catch` routes failures to compensations in reverse order; steps are idempotent.
4. **How do you wait for a human approval?** `.waitForTaskToken`: send the token in an email/Slack/SQS message; the approval handler calls `SendTaskSuccess`. Set a timeout.
5. **How would you process 10 million S3 objects?** Distributed Map over the S3 inventory or prefix, with batching, MaxConcurrency to protect downstream systems and a tolerated failure percentage.
6. **Orchestration or choreography?** Orchestration inside a bounded context for explicit flows and compensation; choreography across domains for loose coupling.

---

## Navigation

**Related:**
- [Compute: EC2, containers and Lambda](../compute/01-compute-ec2-containers-lambda.md)
- [Messaging: SQS, SNS and EventBridge](../messaging/01-sqs-sns-eventbridge.md)
- [Distributed patterns](../../03-architecture/system-design/13-distributed-patterns.md)
- [Amazon Bedrock](../ai/01-amazon-bedrock.md) (Step Functions can call Bedrock directly)

## Further reading

- [What is Step Functions?](https://docs.aws.amazon.com/step-functions/latest/dg/welcome.html) (official docs)
- [Choosing workflow type (Standard vs Express)](https://docs.aws.amazon.com/step-functions/latest/dg/choosing-workflow-type.html) (official docs)
- [Discover service integration patterns](https://docs.aws.amazon.com/step-functions/latest/dg/connect-to-resource.html) (official docs)
- [Handling errors in Step Functions workflows](https://docs.aws.amazon.com/step-functions/latest/dg/concepts-error-handling.html) (official docs)
- [Using Map state in Distributed mode](https://docs.aws.amazon.com/step-functions/latest/dg/state-map-distributed.html) (official docs)
- [Step Functions service quotas](https://docs.aws.amazon.com/step-functions/latest/dg/service-quotas.html) (official docs)
- [Saga pattern](https://microservices.io/patterns/data/saga.html) (Chris Richardson)
- [Serverless Land — Step Functions workflows](https://serverlessland.com/workflows) (AWS examples)
