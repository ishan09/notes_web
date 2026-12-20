# AI Platforms, Low-Code and Build vs Buy

> **Before You Start**: Read [model topology and inference economics](./01-model-topology-and-inference-economics.md) and the [Amazon Bedrock](../../05-aws/ai/01-amazon-bedrock.md) page. This domain is about *where* AI solutions get built: [SaaS](../ai-glossary.md#saas-software-as-a-service) (Software as a Service) products, low-code tools, cloud AI platforms or custom code — and how to choose.

**In 3 sentences**:
- There is a spectrum from **buy** (a SaaS AI product) through **low-code** (visual builders and workflow tools) and **managed cloud AI platforms** (Bedrock, Azure, Vertex) to **custom code** (your own services calling model APIs) — each step trades speed for control.
- Low-code is excellent for prototypes and simple internal workflows, but breaks down on complex logic, testing, versioning, scale and governance; plan the "graduation path" before you start.
- The architect's question is **enterprise stack fit**: identity, data location, network, security controls, observability, cost management and the team's skills — not which tool has the nicest demo.

**What you will be able to do after this page**

- Place a solution on the build-to-buy spectrum and say what each step trades.
- Run a build vs buy decision with a structured framework instead of a gut feeling.
- Say when low-code AI tools fit and when to move off them.
- Compare the AWS, Azure and Google Cloud AI platforms, and check enterprise stack fit.
- Prototype quickly without the prototype becoming unowned production.

**How to read this page**: the spectrum and the decision framework come first because the rest of the page applies them. Read the platform comparison and the stack-fit checklist when you are choosing a vendor. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [The Build-to-Buy Spectrum](#the-build-to-buy-spectrum)
2. [Build vs Buy — Decision Framework](#build-vs-buy--decision-framework)
3. [Low-Code AI — What, Why, How](#low-code-ai--what-why-how)
4. [Cloud AI Platforms Compared](#cloud-ai-platforms-compared)
5. [Enterprise Stack Fit Checklist](#enterprise-stack-fit-checklist)
6. [Rapid Prototyping Without Creating Debt](#rapid-prototyping-without-creating-debt)
7. [Reference Architecture — Hybrid Approach](#reference-architecture--hybrid-approach)
8. [Anti-Patterns](#anti-patterns)
9. [Interview Questions](#interview-questions)

---

## The Build-to-Buy Spectrum

*In this section*: the four options from buying a SaaS product to writing custom code, and what you trade at each step. Read it first; the rest of the page uses these four names.

```mermaid
flowchart LR
    BUY["Buy SaaS AI product<br/>(e.g. AI features in your<br/>CRM, helpdesk, office suite)"] --> LC["Low-code / no-code<br/>(visual agent builders,<br/>workflow automation)"]
    LC --> PLAT["Managed cloud AI platform<br/>(model access + agents +<br/>knowledge bases + guardrails)"]
    PLAT --> CUSTOM["Custom code<br/>(your services, open-source<br/>frameworks, any model)"]
    BUY -. "fastest, least control" .- CUSTOM
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Buy SaaS AI product | Use AI features in products you already buy |
| Low-code / no-code | Build with visual tools, little code |
| Managed cloud AI platform | A cloud service that bundles models, agents, knowledge bases and guardrails |
| Custom code | Build it yourself with any model and framework |
| fastest, least control | Left is quickest to start; right gives most control and most work |

| | Buy SaaS | Low-code | Managed platform | Custom |
|---|---|---|---|---|
| Time to value | Days | Days–weeks | Weeks | Weeks–months |
| Differentiation | None (competitors have it too) | Low | Medium | High |
| Control over quality | Low | Low–medium | Medium–high | Full |
| Testing / [CI/CD](../ai-glossary.md#ci-continuous-integration) (Continuous Integration / Continuous Delivery) | Vendor's | Often weak | Good | Full |
| Data stays where? | Vendor | Tool vendor / your tenant | Your cloud account | Your choice |
| Who can build | Admins | Business + citizen developers | Engineers | Engineers |
| Typical risk | Vendor lock-in, data terms | Sprawl, shadow AI, no tests | Platform lock-in | Maintenance burden |

---

## Build vs Buy — Decision Framework

*In this section*: a decision tree and criteria for choosing build or buy, so the decision is not made by habit or by a sales pitch. Use it in any build vs buy discussion.

**What**: a structured way to decide, instead of defaulting to "engineers build everything" or "buy whatever sales pitched."

**Why**: AI capabilities commoditize fast. Building something that becomes a standard SaaS feature next year wastes money; buying something that is your core differentiator gives it to competitors.

```mermaid
flowchart TD
    A{"Is this capability a<br/>competitive differentiator?"} -- no --> B{"Does a product meet<br/>~80% of needs today?"}
    B -- yes --> C{"Acceptable on data,<br/>security, compliance, cost?"}
    C -- yes --> BUY["BUY<br/>(configure, integrate, measure)"]
    C -- no --> PLAT
    B -- no --> LC{"Simple workflow,<br/>low volume, internal?"}
    LC -- yes --> LOW["LOW-CODE<br/>(with governance)"]
    LC -- no --> PLAT["MANAGED PLATFORM<br/>or CUSTOM"]
    A -- yes --> D{"Need deep control of<br/>models, data, UX, latency?"}
    D -- yes --> BUILD["BUILD (custom)<br/>on a platform where useful"]
    D -- no --> PLAT
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Competitive differentiator? | Does this capability make your product better than rivals? |
| ~80% of needs | Does an existing product already do most of it? |
| Acceptable on data, security, compliance, cost? | Can you accept the vendor's terms? |
| BUY | Configure and integrate a product |
| LOW-CODE | Build with governed visual tools |
| MANAGED PLATFORM or CUSTOM | Build on a cloud AI platform, or fully custom |
| BUILD (custom) | Write your own system, using platform parts where they help |

**How to score options** (weight each 1–5 for your context):

| Criterion | Questions |
|---|---|
| Strategic value | Differentiator or commodity? |
| Fit | How much of the requirement is met without workarounds? |
| Total cost of ownership | Licences per seat/usage vs engineering + hosting + maintenance + evals over 3 years |
| Time to value | When does the business see results? |
| Data and compliance | Residency, training on your data, retention, audit, certifications |
| Integration | Identity ([SSO](../ai-glossary.md#sso-single-sign-on) (Single Sign-On)), data sources, APIs, events |
| Quality control | Can you evaluate it on your data? Can you change behaviour? |
| Exit cost | Can you export data, prompts, configurations? |
| Team skills | Can your team operate it? |

**Worked example — weighted scoring for an internal IT-helpdesk assistant** (weights 1–5 for importance, scores 1–5 for how well each option does):

| Criterion | Weight | Buy (helpdesk vendor's AI add-on) | Managed platform build |
|---|---|---|---|
| Strategic value | 2 | 3 → 6 | 3 → 6 |
| Fit | 4 | 4 → 16 | 5 → 20 |
| 3-year [TCO](../ai-glossary.md#tco--roi-total-cost-of-ownership--return-on-investment) (total cost of ownership) | 4 | 4 → 16 | 2 → 8 |
| Time to value | 3 | 5 → 15 | 2 → 6 |
| Data and compliance | 5 | 3 → 15 | 5 → 25 |
| Quality control (own evals) | 3 | 2 → 6 | 5 → 15 |
| Exit cost | 2 | 2 → 4 | 4 → 8 |
| **Total** | | **78** | **88** |

How to read it: the platform wins *because* data/compliance is weighted 5 (say the tickets contain regulated employee data). If the data were low-sensitivity and that weight dropped to 2, Buy would score 69 against 73 — close enough that time to value would likely decide it. In an interview, say which weight would flip the decision; that is the "what would change your mind" answer.

**TCO (Total Cost of Ownership) mini-example over 3 years** (illustrative): Buy = 1,000 seats × $20/month × 36 = **$720k**. Build = 2 engineers × 9 months to build ($300k) + 0.5 engineer to run it ongoing ($225k over the remaining time) + model usage ($60k/year → $180k) + hosting and eval tooling ($45k) = **$750k**. They are close; build only wins if the custom version delivers measurably more value or the vendor fails a hard constraint.

**Build vs buy is rarely binary**: a common outcome is *buy* the commodity layer (e.g., meeting summaries in your office suite) and *build* the differentiating workflow on a platform.

### Worked example: 3-year TCO and the break-even month

*In this section*: the TCO mini-example above as a script, run for three seat counts, so you can see how the answer flips with scale.

```python
# tco.py: 3-year total cost of ownership, build vs buy, with the break-even month
def buy(month, seats, per_seat=20):
    return seats * per_seat                                   # licence per month

def build(month):
    usage = 60_000 / 12                                       # model usage, all 36 months (testing, then production)
    if month <= 9:  return 300_000 / 9 + usage                # 2 engineers building for 9 months
    return 225_000 / 27 + 45_000 / 27 + usage                 # 0.5 engineer running it + hosting and eval tooling

def compare(seats):
    cb = cu = 0; even = None
    for m in range(1, 37):
        cb += buy(m, seats); cu += build(m)
        if even is None and m > 9 and cu <= cb: even = m
    return cb, cu, even

for seats in [1_000, 1_500, 2_000]:
    cb, cu, even = compare(seats)
    print(f"{seats:>5} seats: buy ${cb/1e3:,.0f}k  build ${cu/1e3:,.0f}k  "
          f"break-even month: {even if even else 'none in 3 years'}")
```

Output:

```text
 1000 seats: buy $720k  build $750k  break-even month: none in 3 years
 1500 seats: buy $1,080k  build $750k  break-even month: 14
 2000 seats: buy $1,440k  build $750k  break-even month: 10
```

**What it shows**: at 1,000 seats buying is cheaper over 3 years; at 1,500 seats building pays back in month 14. Build costs are front-loaded and then flat, while licence costs grow with seats, so **scale decides**. The script leaves out things that are hard to price: the risk that the build is late, the vendor's roadmap, and the opportunity cost of two engineers. Put those in the decision record next to the numbers.

---

## Low-Code AI — What, Why, How

*In this section*: what low-code AI tools are, where they shine, where they break, and how to plan the move to code. Read it before a team builds something important in a visual tool.

**What**: visual tools where you connect triggers, models, data sources and actions with little or no code. Examples include workflow automation tools (e.g., n8n, Zapier, Microsoft Power Automate), agent and chatbot builders (e.g., Microsoft Copilot Studio, the agent builders in cloud AI platforms) and open-source [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) app builders (e.g., Dify, Flowise, Langflow).

**Why use it**:
- Prototype an idea in days and show users something real.
- Let domain experts automate their own simple workflows.
- Connect many SaaS systems with ready-made connectors.

**Where it breaks down**:

| Limit | Symptom |
|---|---|
| Complex logic and state | Flows become unreadable "spaghetti"; branching and retries are hard |
| Testing and evals | No unit tests, no eval gates, changes go live untested |
| Versioning and review | Hard to diff, review or roll back |
| Scale and performance | Per-run pricing, throttling, timeouts |
| Governance | Many unmanaged bots ("shadow AI"), unclear data flows, credentials in flows |
| Lock-in | Logic only exists in the tool's format |

**How to use low-code responsibly**:
1. **Govern the platform**: approved tools only, SSO, environment separation (dev/test/prod), data-loss-prevention policies on connectors.
2. **Route model calls through the company AI gateway** so policies, logging and cost limits still apply.
3. **Set graduation criteria** up front: e.g., more than N users, business-critical, needs complex logic or evals → rebuild as code.
4. **Keep prompts and configuration exportable**.

**Example — graduation criteria written down before the first flow ships** (any one triggers a rebuild in code):

| Trigger | Threshold (example) | Why it matters |
|---|---|---|
| Users | More than 200 active users, or any external customers | Failures now have real business impact |
| Criticality | Feeds a decision about money, employment or customers | Needs tests, eval gates and audit |
| Complexity | More than ~15 branches, loops, or state kept between runs | Flows become unreadable and untestable |
| Volume | Per-run pricing above the cost of a small service | Low-code is now the expensive option |
| Data | Starts to touch restricted or regulated data | Needs the gateway's redaction and logging guarantees |

Agreeing these numbers up front turns "should we rewrite it?" from an argument into a check.

---

## Cloud AI Platforms Compared

*In this section*: the AWS, Azure and Google Cloud managed AI services side by side, capability by capability. Use it to translate one cloud's product names into another's.

**What**: managed services from cloud providers that bundle model access, agents, retrieval, guardrails, evaluation and monitoring inside your cloud account.

| Capability | AWS | Microsoft Azure | Google Cloud |
|---|---|---|---|
| Model access | Amazon Bedrock (many model providers) | Microsoft Foundry, formerly Azure AI Foundry (Azure OpenAI and other models) | Vertex AI (Gemini and Model Garden) |
| Agents | Bedrock Agents, AgentCore | Foundry Agent Service | Vertex AI Agent Builder |
| Managed [RAG](../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation) | Bedrock Knowledge Bases | Azure AI Search integration | Vertex AI Search / RAG Engine |
| Guardrails / safety | Bedrock Guardrails | Azure AI Content Safety | Vertex AI safety filters |
| Low-code | Partner and console builders | Copilot Studio, Power Platform | Agent Builder console |

Product names and features change frequently (for example, Azure AI Studio became Azure AI Foundry, then Microsoft Foundry around the end of 2025); check current docs before relying on a specific feature. Model catalogues also overlap: Anthropic's Claude models, for instance, are offered on Amazon Bedrock, Google Cloud Vertex AI and Microsoft Foundry as well as on Anthropic's own API, but new features and model versions do not always reach every platform on the same day — check feature availability per platform before you commit.

**Why pick a platform**: it inherits your cloud's identity, networking (private endpoints), logging, billing and compliance certifications — which is most of "enterprise stack fit." **Why not only a platform**: platform abstractions can lag the newest model features, and multi-cloud organizations may prefer a cloud-neutral layer (gateway + open-source frameworks).

**How to choose**: usually the cloud where your data and identity already live. Moving data to the AI is harder than moving AI to the data.

---

## Enterprise Stack Fit Checklist

*In this section*: the questions to ask about identity, data, network, security, observability and cost before you adopt any AI product or platform.

| Area | Questions to answer |
|---|---|
| Identity | SSO with your IdP (identity provider, e.g. Entra ID, Okta)? Per-user permissions passed to data sources? Service identities for agents? |
| Data | Where is data processed and stored? Retention? Used for training? Residency guarantees? |
| Network | Private connectivity (no public internet)? Egress controls? |
| Security | Encryption with your keys? Secrets management? Pen-test reports, certifications ([SOC 2](../ai-glossary.md#soc-2-system-and-organization-controls-2), ISO 27001)? |
| Governance | Central policies, audit logs, model allow-lists, cost budgets? |
| Observability | Traces, token/cost metrics, export to your monitoring stack? |
| Evaluation | Can you run your own evals and gate releases? |
| Integration | APIs, events, connectors to your systems? |
| Operations | SLAs (service level agreements), quotas, regional availability, support? |
| Exit | Export of data, prompts, configurations; migration path? |

---

## Rapid Prototyping Without Creating Debt

*In this section*: a four-step way to prototype quickly while keeping evals, ownership and security in place. Read it before you build a demo.

**What**: building a working demo quickly to validate value with real users.

**Why it often goes wrong**: the prototype becomes production by accident — no evals, no security review, hard-coded keys, no owner.

**How to prototype well**:

```mermaid
flowchart LR
    P1["1. Define success<br/>metric + 20-50 real<br/>test questions"] --> P2["2. Build the thinnest<br/>version (low-code or<br/>notebook + hosted model)"]
    P2 --> P3["3. Evaluate on the<br/>test set + 5 real users"]
    P3 --> D{"Meets the bar?"}
    D -- no --> P2
    D -- "no, after a few tries" --> STOP["Stop: document learnings"]
    D -- yes --> P4["4. Production design:<br/>gateway, ingestion pipeline,<br/>evals in CI, security review"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| 1. Define success | Agree the metric and gather 20–50 real test questions before building |
| 2. Build the thinnest version | Fastest possible prototype |
| 3. Evaluate | Score it on the test set and with a few real users |
| Meets the bar? | Does it reach the agreed metric? |
| Stop: document learnings | After a few failed tries, stop and record why |
| 4. Production design | Only now design the real system: gateway, ingestion, evals in CI (continuous integration), security review |

Keep these from day one even in a prototype: the evaluation set, use of the AI gateway (or at least no keys in code), synthetic or approved data only, and a named owner.

**Example — the smallest useful prototype eval** (a dozen lines that turn "it feels good" into a number):

```python
import json
import anthropic

client = anthropic.Anthropic()   # key from the environment or a secrets manager, never hard-coded

# eval.jsonl: one line per real question, e.g. {"q": "How many days of leave...?", "must_contain": "25"}
cases = [json.loads(line) for line in open("eval.jsonl")]

passed = 0
for case in cases:
    resp = client.messages.create(
        model="claude-opus-5-5",
        max_tokens=1024,
        system="Answer from the HR handbook context provided. Say 'I don't know' if it is not covered.",
        messages=[{"role": "user", "content": case["q"]}],   # in the real prototype, add retrieved context
    )
    answer = next((b.text for b in resp.content if b.type == "text"), "")
    passed += case["must_contain"].lower() in answer.lower()

print(f"{passed}/{len(cases)} passed")   # the "meets the bar?" box in the diagram above
```

String-matching is crude, but it is enough to compare two prompt versions on the same 30 questions. Later you can swap in an LLM-as-judge rubric or human grading.

---

## Reference Architecture — Hybrid Approach

*In this section*: one diagram showing how bought, low-code and custom pieces share governed layers for model access, data access and policy. Use it as a target picture for a mixed estate.

```mermaid
flowchart TB
    subgraph Users
        BU["Business users"]
        DEV["Engineers"]
    end
    BU --> LCT["Low-code tools<br/>(approved, governed)"]
    BU --> SAAS["Bought SaaS AI features"]
    DEV --> APPS["Custom AI services<br/>(differentiating workflows)"]
    LCT --> GW["Central AI gateway<br/>auth · routing · PII redaction ·<br/>quotas · audit · cost"]
    APPS --> GW
    GW --> M1["Hosted models<br/>(cloud platform)"]
    GW --> M2["Self-hosted models"]
    APPS --> KB[("Shared retrieval layer<br/>permission-aware indexes")]
    LCT --> KB
    SAAS -. "vendor-managed;<br/>governed by contract + DLP" .- GOV["AI governance board<br/>policies · risk reviews · inventory"]
    GW -.-> GOV
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Business users / Engineers | The two groups building with AI |
| Low-code tools | Approved visual builders for simple internal workflows |
| Bought SaaS AI features | AI inside products you buy (software as a service) |
| Custom AI services | Code your engineers write for workflows that set you apart |
| Central AI gateway | Single path to models for auth, routing, PII redaction, quotas, audit and cost |
| Hosted / Self-hosted models | Models from a cloud platform or run on your own servers |
| Shared retrieval layer | One set of permission-aware search indexes |
| AI governance board | Group that sets policy and reviews risk |
| DLP | Data loss prevention: tools that stop sensitive data leaving |
| Dotted lines | Governance and oversight, not request flow |

The point: whatever is bought, built or low-coded, **model access, data access and policy enforcement go through shared, governed layers**.

---

## Anti-Patterns

*In this section*: common build vs buy mistakes. Use it to review a proposal.

- Building a custom chatbot for a commodity need a licensed product already covers.
- Buying a product for a core differentiator, then fighting its limits.
- Letting low-code bots spread without inventory, SSO or connector policies.
- Prototypes promoted to production without evals, security review or an owner.
- Choosing a platform by demo instead of stack fit and evaluation on your data.
- Ignoring exit costs: prompts, flows and data locked in one vendor's format.
- Comparing licence cost against "free" in-house build (ignoring engineering, hosting, evals and maintenance).

---

## Interview Questions

*In this section*: questions interviewers ask about platforms and build vs buy, with the key points of a good answer.

<details><summary>1. The business wants an internal HR assistant in 4 weeks. Build or buy?</summary>

Start with buy: check whether the AI features in your HR or office software meet most needs with acceptable data terms. If not, use a managed cloud AI platform with knowledge bases and guardrails. Build custom only if the assistant is strategic or needs deep integration. Either way, define success and a test set first. See [Build vs buy — decision framework](#build-vs-buy--decision-framework).
</details>

<details><summary>2. When does low-code stop being the right tool?</summary>

When the workflow has complex logic or state, needs automated tests and eval gates, runs at high volume, is business-critical, or must meet strict governance. Then move it to code, keeping the prototype's test set. See [Low-code AI](#low-code-ai--what-why-how).
</details>

<details><summary>3. How do you prevent shadow AI from low-code tools?</summary>

Publish an approved tool list, require SSO (single sign-on), separate dev and prod environments, apply connector [DLP](../ai-glossary.md#dlp-data-loss-prevention) (data loss prevention) policies, force all model calls through the AI gateway, and keep an inventory of bots with named owners. See [Reference architecture](#reference-architecture--hybrid-approach).
</details>

<details><summary>4. How do you compare the TCO of build vs buy?</summary>

Take a three-year view of [TCO](../ai-glossary.md#tco--roi-total-cost-of-ownership--return-on-investment) (total cost of ownership). Buy: licences or usage fees plus integration. Build: engineering, hosting, model usage, evals, maintenance, on-call and the opportunity cost of not building something else. Find the month where the two cumulative lines cross. See the 3-year TCO mini-example in [Build vs buy — decision framework](#build-vs-buy--decision-framework).
</details>

<details><summary>5. Which cloud AI platform would you choose?</summary>

Usually the one where your data and identity already live, since moving data and permissions costs the most. Then check model availability, guardrails, private networking, regional hosting and eval support for your use case. See [Cloud AI platforms compared](#cloud-ai-platforms-compared).
</details>

---

## Navigation

**Previous:** [Document parsing and ingestion architecture](./02-document-parsing-and-ingestion-architecture.md) · **Next:** [AI governance and control plane](./04-ai-governance-and-control-plane.md)

**Related:** [Amazon Bedrock](../../05-aws/ai/01-amazon-bedrock.md) · [Architecture decision records](../../03-architecture/system-design/15-architecture-decision-records.md)

## Further reading

*In this section*: official documentation for the platforms and tools named on this page.

- [What is Amazon Bedrock?](https://docs.aws.amazon.com/bedrock/latest/userguide/what-is-bedrock.html) (official docs)
- [Azure AI Foundry documentation](https://learn.microsoft.com/en-us/azure/ai-foundry/) (official docs)
- [Vertex AI documentation](https://cloud.google.com/vertex-ai/docs) (official docs)
- [Microsoft Copilot Studio overview](https://learn.microsoft.com/en-us/microsoft-copilot-studio/fundamentals-what-is-copilot-studio) (official docs)
- [n8n documentation](https://docs.n8n.io/) (workflow automation)
- [Dify documentation](https://docs.dify.ai/) (open-source LLM app builder)
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents) (Anthropic — when simple workflows beat agents)

### More from Anthropic, OpenAI and independent writers

**Anthropic (incl. Claude docs and MCP)**

- [Building agents with the Claude Agent SDK](https://claude.com/resources/articles/building-agents-with-the-claude-agent-sdk) — SDK (Software Development Kit): the gather-context → act → verify loop, sub-agents and compaction in the SDK
- [Claude on Amazon Bedrock (Claude docs)](https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy) — calling Claude through a cloud provider for residency and procurement reasons

**OpenAI — useful to compare approaches**

- [A practical guide to building agents](https://openai.com/business/guides-and-resources/a-practical-guide-to-building-ai-agents/) — OpenAI's take on when to build an agent, single vs multi-agent, and guardrails
- [Agents (OpenAI docs)](https://developers.openai.com/api/docs/guides/agents) — building blocks for agents on the OpenAI platform

**Independent practitioners, papers and standards**

- [a16z — Emerging architectures for LLM applications](https://a16z.com/emerging-architectures-for-llm-applications/) — reference stack: data pipelines, embeddings, vector DBs, orchestration, caching, logging
- [Martin Fowler site — Emerging patterns in building GenAI products](https://martinfowler.com/articles/gen-ai-patterns/) — RAG, guardrails, evals and fine-tuning described as engineering patterns
- [What we learned from a year of building with LLMs](https://applied-llms.org/) — tactical, operational and strategic lessons from six practitioners
