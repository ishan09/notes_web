# AWS Messaging — SQS, SNS and EventBridge

> **Before You Start**: Know the basics of asynchronous messaging and why decoupling helps. See [distributed patterns](../../03-architecture/system-design/13-distributed-patterns.md) and [Kafka](../../03-architecture/messaging/kafka-comprehensive-guide.md) for the streaming alternative.

**In 3 sentences**:
- **SQS** is a durable **queue** (one consumer group pulls and deletes each message); **SNS** is a **pub/sub topic** that pushes each message to many subscribers; **EventBridge** is an **event bus** that routes events by content-based rules.
- The classic combination is **SNS fan-out to multiple SQS queues**, so each consumer gets its own durable, independently scaled buffer.
- Delivery is **at-least-once** in the standard variants, so every consumer must be idempotent and every queue needs a dead-letter queue.

---

## Table of Contents

1. [Which Service When](#which-service-when)
2. [SQS](#sqs)
3. [SNS](#sns)
4. [Fan-out Pattern](#fan-out-pattern)
5. [EventBridge](#eventbridge)
6. [Reliability Patterns](#reliability-patterns)
7. [SQS vs Kinesis vs Kafka](#sqs-vs-kinesis-vs-kafka)
8. [Anti-Patterns](#anti-patterns)
9. [Interview Questions](#interview-questions)

---

## Which Service When

```mermaid
flowchart TD
    A{"One consumer group should<br/>process each message?"} -- yes --> SQS["SQS<br/>work queue, buffering, retry"]
    A -- no --> B{"Many independent subscribers<br/>need the same message?"}
    B -- yes --> C{"Route by event content<br/>or from SaaS / AWS services?"}
    C -- yes --> EB["EventBridge<br/>rules, schedules, many targets"]
    C -- no --> SNS["SNS (+ SQS per consumer)<br/>simple, high fan-out"]
    B -- no --> D{"Need replay, ordering at scale,<br/>stream processing?"}
    D -- yes --> KIN["Kinesis / MSK (Kafka)"]
    D -- no --> SQS
```

---

## SQS

| | Standard | FIFO |
|---|---|---|
| Delivery | At-least-once, may duplicate | Exactly-once processing (deduplication window) |
| Ordering | Best effort | Strict per **message group ID** |
| Throughput | Very high | Lower, scales with number of message groups |
| Use for | Most workloads | Order-sensitive flows (per entity) |

Key behaviors:
- **Visibility timeout**: after a consumer receives a message it is hidden; if not deleted before the timeout, it reappears. Set it above your processing time.
- **Long polling**: wait up to 20 seconds for messages, reducing empty responses and cost.
- **Retention**: configurable (default 4 days, up to 14).
- **Dead-letter queue (DLQ)**: after `maxReceiveCount` failed receives a message moves to the DLQ. Alarm on DLQ depth and use redrive to replay after a fix.
- **Delay queues and message timers** postpone delivery.
- Message size is limited (check current quota); put large payloads in S3 and send a pointer.

```mermaid
sequenceDiagram
    participant P as Producer
    participant Q as SQS queue
    participant C as Consumer
    participant D as DLQ
    P->>Q: SendMessage
    C->>Q: ReceiveMessage (long poll)
    Q-->>C: Message (hidden for visibility timeout)
    alt processed successfully
        C->>Q: DeleteMessage
    else failure / timeout
        Q-->>C: Redelivered after timeout
        Q->>D: Move after maxReceiveCount
    end
```

### With Lambda

An event source mapping polls the queue and invokes your function with batches. Enable **partial batch responses** (`ReportBatchItemFailures`) so one bad message doesn't retry the whole batch, and cap concurrency so you don't overload downstream systems. See [compute](../compute/01-compute-ec2-containers-lambda.md).

---

## SNS

A topic publishes each message to all subscribers: SQS, Lambda, HTTP(S), email/SMS, mobile push, Kinesis Data Firehose.

- **Filter policies** let each subscriber receive only messages whose attributes (or body) match.
- **FIFO topics** preserve order and deduplicate, and can fan out to FIFO queues.
- SNS retries deliveries with a policy and can send failed ones to a subscription **DLQ**.
- SNS does not store messages for slow consumers; pair it with SQS when you need buffering.

---

## Fan-out Pattern

```mermaid
flowchart LR
    SVC["Order service"] -- "OrderPlaced" --> T(("SNS topic"))
    T -- "filter: all" --> Q1["SQS: billing"]
    T -- "filter: priority = high" --> Q2["SQS: fulfilment"]
    T --> Q3["SQS: analytics"]
    Q1 --> W1["Billing worker"]
    Q2 --> W2["Fulfilment worker"]
    Q3 --> W3["Analytics worker"]
    Q1 -. fail .-> D1["DLQ"]
```

Each consumer scales and fails independently; adding a consumer is a new subscription, not a change to the publisher.

---

## EventBridge

A serverless **event bus**:
- **Rules** match event patterns (JSON content) and route to targets (Lambda, SQS, SNS, Step Functions, API destinations and more).
- Receives events from **AWS services**, your apps and **SaaS partners**; supports cross-account and cross-Region buses.
- **Schedules** (cron/rate) for periodic jobs; **Pipes** connect a source to a target with filtering and enrichment.
- **Archive and replay** events; **schema registry** for event shapes.
- Higher per-event overhead and lower raw throughput than SNS/SQS, so it suits routing and integration rather than the highest-volume data path.

---

## Reliability Patterns

- **Idempotent consumers**: store a processed-message key (or use conditional writes) so duplicates are harmless. Related: [Stripe-style idempotency](https://stripe.com/blog/idempotency).
- **Retry with backoff, then DLQ**: never retry forever; park poison messages for inspection.
- **Outbox**: write the business change and the event in one DB transaction, then publish, to avoid lost or phantom events. See [transactional outbox](https://microservices.io/patterns/data/transactional-outbox.html).
- **Backpressure**: queues absorb bursts; scale consumers on queue depth or age of oldest message.
- **Message contracts**: version event schemas and keep changes backward compatible.
- **Encryption**: enable server-side encryption with KMS ([KMS page](../security/01-kms-and-secrets-manager.md)) and restrict queue/topic policies to known principals.

---

## SQS vs Kinesis vs Kafka

| | SQS | Kinesis Data Streams | Kafka (MSK / self-managed) |
|---|---|---|---|
| Model | Queue, delete on consume | Ordered stream per shard, retained | Ordered log per partition, retained |
| Replay | No (use DLQ redrive) | Yes, within retention | Yes |
| Consumers | Competing consumers | Multiple, read the same data | Multiple consumer groups |
| Ops effort | Lowest | Low | Highest |
| Best for | Task and job queues | AWS-native streaming | Rich ecosystem, high throughput streaming |

---

## Anti-Patterns

- Visibility timeout shorter than processing time, causing duplicate processing.
- No DLQ, so poison messages loop forever.
- Assuming exactly-once on a standard queue.
- Using SNS alone for slow consumers (no buffering).
- Relying on ordering from a standard queue.
- Large payloads inside messages.
- Unbounded Lambda concurrency draining a queue into a fragile database.

---

## Interview Questions

1. **SQS vs SNS?** Queue (pull, one consumer group handles each message) vs topic (push, every subscriber gets it). Often used together.
2. **How do you avoid processing a message twice?** You can't fully prevent duplicates on standard queues; make consumers idempotent. FIFO deduplicates within its window.
3. **Messages keep reappearing. Why?** Visibility timeout too short, consumer failing before delete, or an exception causing retries until the DLQ.
4. **How do you guarantee ordering?** FIFO queue with a message group ID per entity; accept lower throughput per group.
5. **SNS+SQS or EventBridge?** SNS+SQS for simple high-throughput fan-out; EventBridge for content-based routing, SaaS/AWS event sources and schedules.

---

## Further reading

- [What is Amazon SQS?](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/welcome.html) (official docs)
- [SQS visibility timeout](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html) (official docs)
- [SQS dead-letter queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html) (official docs)
- [SQS FIFO queues](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues.html) (official docs)
- [What is Amazon SNS?](https://docs.aws.amazon.com/sns/latest/dg/welcome.html) (official docs)
- [SNS message filtering](https://docs.aws.amazon.com/sns/latest/dg/sns-message-filtering.html) (official docs)
- [What is Amazon EventBridge?](https://docs.aws.amazon.com/eventbridge/latest/userguide/eb-what-is.html) (official docs)
- [Using Lambda with Amazon SQS](https://docs.aws.amazon.com/lambda/latest/dg/with-sqs.html) (official docs)
