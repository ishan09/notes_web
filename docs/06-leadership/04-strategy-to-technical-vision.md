# Translating Business Strategy into Technical Vision

A technical vision explains how the technology will enable the business strategy over the next 2-3 years. It guides many small decisions made by many teams.

## Strategy to execution chain

```mermaid
flowchart LR
  A[Business strategy] --> B[Technical vision]
  B --> C[Architecture principles]
  C --> D[Roadmap and bets]
  D --> E[Team-level decisions]
  E --> F[Measured outcomes]
  F --> B
```

## Step 1: Understand the strategy

- Where is the company trying to win: new markets, margin, retention, speed, compliance?
- What are the top 3 business risks and the top 3 opportunities?
- What constraints exist: budget, headcount, regulatory, contracts, deadlines?

Ask "what would have to be true technically for this strategy to work?"

## Step 2: Assess the current state

- Architecture map and dependency graph.
- Delivery metrics (DORA): deployment frequency, lead time, change failure rate, time to restore.
- Reliability: SLO attainment, incident themes.
- Cost: infrastructure cost per transaction or user.
- Tech debt register and the people-risk (key-person dependencies).

## Step 3: Define the vision

A good vision is short, memorable, and testable.

Example: "Any team can ship a safe change to production in under a day, and the platform survives the loss of an availability zone without human intervention."

Elements:
- **Target state** in 2-3 years.
- **Principles** that settle trade-offs, e.g. "buy before build for non-differentiating capabilities", "APIs are products", "automate recovery rather than document it".
- **Non-goals**: what you deliberately will not do.

## Step 4: Roadmap with themes and bets

| Horizon | Focus | Example |
|---|---|---|
| Now (0-3 months) | Stop the bleeding, quick wins | Fix top incident causes, add SLOs |
| Next (3-9 months) | Foundational investments | Event backbone, CI/CD golden path |
| Later (9-24 months) | Strategic bets | Multi-region, AI-assisted development at scale |

- Express each item as an **outcome** with a metric, not a technology.
- Show dependencies and sequencing.
- Reserve capacity (often 15-25%) for debt and platform work.

## Step 5: Align and fund

- Present to executives in business terms (see the executive communication note).
- Co-create with team leads so the roadmap is not seen as imposed.
- Tie investments to metrics the business already tracks.

## Step 6: Measure and adapt

- Review quarterly: are leading indicators moving?
- Retire bets that are not working; say so openly.
- Update the vision when strategy changes.

## Build vs buy vs partner

| Question | Lean toward |
|---|---|
| Is it a differentiator? | Build if yes, buy if no |
| Time to value is critical? | Buy or partner |
| Heavy data or compliance constraints? | Build or self-host |
| Do we have the team to operate it long-term? | If no, buy |

Include total cost of ownership: integration, on-call, upgrades, and exit cost.

## Evaluating emerging technology

1. Link it to a real problem; avoid solutions looking for problems.
2. Time-boxed spike (1-2 weeks) with success criteria.
3. Assess maturity, ecosystem, security, hiring pool, and exit path.
4. Pilot in a low-risk area; measure.
5. Decide: adopt, trial, assess, or hold (a technology radar is a good way to publish this).

## Common mistakes

- A vision that is a list of technologies instead of outcomes.
- Overly ambitious rewrites without incremental value.
- No explicit trade-offs or non-goals.
- Vision that never reaches the engineers doing the work.

## Interview talking points

- A strategy you translated into a roadmap and what changed as a result.
- How you decided to build vs buy.
- A bet you stopped, and how you decided.
- How you balance feature delivery with platform investment.

## Further reading

- [Learn Wardley Mapping](https://learnwardleymapping.com/) (guide)
- [Team Topologies](https://teamtopologies.com/) (book / framework)
- [Irrational Exuberance (Will Larson)](https://lethain.com/) (blog)
