# Amazon Bedrock — Managed Foundation Models on AWS

> **Before You Start**: Know what an LLM, a prompt and RAG are. See the [AI notes](../../08-AI/cca-f-master-guide/README.md) for prompting, tool use and RAG concepts; this page is about **running them on AWS**. Read [IAM](../iam/01-iam-policies.md) first.

**In 3 sentences**:
- **Bedrock** is a managed service that gives you API access to foundation models from several providers (including Anthropic Claude) without managing GPUs or model hosting.
- Around the raw model API it adds **Knowledge Bases** (managed RAG), **Agents**, **Guardrails**, evaluation and customization, all governed by IAM and logged to CloudTrail.
- Interview focus: when to use Bedrock vs calling a provider API directly, how to keep data private, and how to control cost, latency and safety.

---

## Table of Contents

1. [What Bedrock Provides](#what-bedrock-provides)
2. [Calling Models](#calling-models)
3. [Knowledge Bases (Managed RAG)](#knowledge-bases-managed-rag)
4. [Agents](#agents)
5. [Guardrails](#guardrails)
6. [Throughput and Cost](#throughput-and-cost)
7. [Security and Privacy](#security-and-privacy)
8. [Reference Architecture](#reference-architecture)
9. [Anti-Patterns](#anti-patterns)
10. [Interview Questions](#interview-questions)

---

## What Bedrock Provides

```mermaid
flowchart LR
    APP["Your application"] --> API["Bedrock runtime API<br/>(IAM authenticated)"]
    API --> FM["Foundation models<br/>Anthropic, Amazon, Meta,<br/>Mistral, Cohere, others"]
    API --> KB["Knowledge Bases<br/>managed RAG"]
    API --> AG["Agents<br/>tool orchestration"]
    API --> GR["Guardrails<br/>safety filters"]
    KB --> VS[("Vector store")]
    AG --> LAM["Lambda action groups"]
```

| Capability | What it gives you |
|---|---|
| Model access | One API surface for many model families; availability varies by region and requires enabling access |
| Knowledge Bases | Ingest documents from S3, chunk, embed, store in a vector index, retrieve at query time |
| Agents | Multi-step tool-using workflows with action groups backed by Lambda or OpenAPI |
| Guardrails | Content, topic, sensitive-information and grounding checks on inputs and outputs |
| Customization | Fine-tuning or continued pre-training for supported models |
| Evaluation | Compare models and prompts on your own datasets |

---

## Calling Models

Two main runtime styles:

- **InvokeModel**: send the provider's native request body. Flexible, but each model family has its own schema.
- **Converse API**: a consistent request/response shape across models, with built-in support for system prompts, multi-turn messages, **tool use** and streaming. Prefer it for portability.

Streaming variants (`InvokeModelWithResponseStream`, `ConverseStream`) return tokens as they are generated, which improves perceived latency.

```mermaid
sequenceDiagram
    participant C as Client
    participant L as Your service (IAM role)
    participant B as Bedrock Runtime
    participant M as Model
    C->>L: User request
    L->>B: Converse (messages, tools, guardrail id)
    B->>M: Prompt after input guardrail checks
    M-->>B: Output (or tool call)
    B-->>L: Response after output guardrail checks
    L-->>C: Answer (streamed or full)
```

Tips:
- Pin **model IDs** explicitly and test upgrades behind a flag; model behavior changes between versions.
- Use **cross-Region inference profiles** where available to absorb regional capacity limits, after checking data residency rules.
- Handle `ThrottlingException` with exponential backoff and jitter.

---

## Knowledge Bases (Managed RAG)

```mermaid
flowchart LR
    subgraph Ingestion
        S3[("S3 documents")] --> CH["Chunk"] --> EM["Embed<br/>(embedding model)"] --> VS[("Vector store")]
    end
    subgraph Query
        Q["User question"] --> QE["Embed query"] --> RT["Retrieve top-k chunks"]
        RT --> GEN["Generate answer<br/>with retrieved context"] --> ANS["Answer + citations"]
    end
    VS --> RT
```

- `Retrieve` returns passages only; `RetrieveAndGenerate` also calls a model and returns an answer with citations.
- Vector store options include OpenSearch Serverless, Aurora PostgreSQL (pgvector) and others; choose by existing skills and scale.
- Quality depends on **chunking, metadata filters and re-ranking**, not just the model. Evaluate retrieval separately from generation. Concepts are covered in the [RAG notes](../../08-AI/cca-f-master-guide/10-rag-and-knowledge.md).
- Keep source access control in mind: a shared index can leak documents users shouldn't see unless you filter by metadata or use per-tenant indexes.

---

## Agents

A Bedrock **Agent** plans steps, calls **action groups** (Lambda functions or API schemas) and optionally queries a knowledge base, then composes a final answer.

- Define each action's schema narrowly and validate arguments inside the Lambda.
- Give the agent's execution role **least privilege**; an agent can only be as safe as the tools you expose.
- Use traces to debug reasoning and tool selection, and set limits on steps and tokens.
- For simple tasks, a direct Converse call with tool use is often easier to reason about than a managed agent. See [agent architecture](../../08-AI/cca-f-master-guide/09-agent-architecture.md).

---

## Guardrails

Policy checks applied to prompts and responses:

- **Content filters** (hate, violence, sexual, prompt attacks) with adjustable strength.
- **Denied topics** and **word filters**.
- **Sensitive information filters**: detect and block or mask PII.
- **Contextual grounding checks** to flag unsupported answers in RAG.

Attach a guardrail by ID to Converse calls. Guardrails reduce risk but are one layer; still validate output and design for prompt injection (see [security notes](../../08-AI/cca-f-master-guide/13-security.md)).

---

## Throughput and Cost

| Mode | Use when | Trade-off |
|---|---|---|
| On-demand | Variable or low traffic | Pay per token; subject to quotas and throttling |
| Batch inference | Offline bulk jobs | Lower unit cost, asynchronous results via S3 |
| Provisioned Throughput | Steady, high, latency-sensitive load or custom models | Committed capacity, paid by time |

Cost levers: smaller model for easy tasks, **prompt caching** where supported, shorter prompts and capped output tokens, retrieval instead of stuffing context, and caching repeated answers. See [performance and cost](../../08-AI/cca-f-master-guide/14-performance-and-cost.md).

---

## Security and Privacy

- Provider access is through **IAM**: grant `bedrock:InvokeModel` / `bedrock:Converse` only on needed model ARNs.
- Use **VPC interface endpoints (PrivateLink)** so traffic doesn't traverse the public internet; see [VPC networking](../networking/01-vpc-networking.md).
- AWS states that your prompts and completions are not used to train the base models and are not shared with model providers; confirm the current terms for your use case.
- Encrypt customizations, knowledge base data and logs with **KMS** customer managed keys ([KMS page](../security/01-kms-and-secrets-manager.md)).
- Turn on **model invocation logging** to S3/CloudWatch for audit, and treat the logs as sensitive since they contain prompts.
- Store third-party API keys used by action groups in **Secrets Manager**, never in prompts or code.

---

## Reference Architecture

```mermaid
flowchart TD
    U["Users"] --> APIGW["API Gateway / ALB"]
    APIGW --> SVC["Service on Lambda or ECS<br/>(task role: invoke model only)"]
    SVC --> GR["Bedrock Converse<br/>+ Guardrail"]
    GR --> KBQ["Knowledge Base<br/>retrieve"]
    KBQ --> VS[("Vector store")]
    SVC --> CACHE[("Response cache")]
    SVC --> LOG["Invocation logs<br/>CloudWatch / S3 (KMS encrypted)"]
    SVC -. "VPC endpoint" .- GR
```

---

## Anti-Patterns

- Calling the model with admin or wildcard IAM permissions.
- No guardrails or output validation on a customer-facing assistant.
- One shared vector index across tenants with no access filtering.
- Treating model output as trusted input to downstream systems.
- No throttling strategy, so traffic spikes cause user-visible errors.
- Using the largest model for every request.
- Hardcoding a model ID with no evaluation before upgrades.

---

## Interview Questions

1. **Bedrock or calling a provider API directly?** Bedrock when you want IAM, VPC endpoints, AWS billing, logging and data-handling in your AWS governance; direct APIs when you need the newest features first or a provider-specific capability not yet on Bedrock.
2. **How do you keep data private?** IAM least privilege, PrivateLink endpoints, KMS encryption, invocation logging with access controls, and tenant-aware retrieval filters.
3. **How would you build a document Q&A assistant?** Knowledge Base on S3 documents, retrieval with metadata filtering, a guardrail with grounding checks, citations in the answer and evaluation sets for retrieval and answers.
4. **How do you handle throttling?** Backoff with jitter, queue and smooth bursts (see [SQS](../messaging/01-sqs-sns-eventbridge.md)), request quota increases, use cross-Region profiles or Provisioned Throughput.
5. **How do you control cost?** Right-size the model per task, cache, limit tokens, batch offline work, and monitor tokens per feature.

---

## Further reading

- [What is Amazon Bedrock?](https://docs.aws.amazon.com/bedrock/latest/userguide/what-is-bedrock.html) (official docs)
- [Converse API](https://docs.aws.amazon.com/bedrock/latest/userguide/conversation-inference.html) (official docs)
- [Knowledge Bases for Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/kb-how-it-works.html) (official docs)
- [Amazon Bedrock Agents](https://docs.aws.amazon.com/bedrock/latest/userguide/agents.html) (official docs)
- [Amazon Bedrock Guardrails](https://docs.aws.amazon.com/bedrock/latest/userguide/guardrails.html) (official docs)
- [Security in Amazon Bedrock](https://docs.aws.amazon.com/bedrock/latest/userguide/security.html) (official docs)
- [Claude on Amazon Bedrock (Anthropic docs)](https://docs.claude.com/en/api/claude-on-amazon-bedrock) (official docs)
