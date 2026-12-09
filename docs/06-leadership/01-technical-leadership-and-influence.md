# Technical Leadership and Influence

At staff/principal level, your output is measured by what the organization ships and avoids, not by your own commits. This note covers how to lead without relying on authority.

## What changes at senior levels

| Level | Scope | Primary output |
|---|---|---|
| Senior | A feature or service | Correct, maintainable code |
| Staff | A team or domain | Designs and decisions that unblock others |
| Principal | Multiple teams / the org | Direction, standards, and leverage |

The shift: from "I solve the problem" to "I make sure the right problem gets solved well, by the right people."

## The four leadership modes

1. **Set direction**: define the technical vision and the guardrails (see the strategy-to-vision note).
2. **Multiply others**: mentoring, reviews, templates, paved roads.
3. **Make decisions legible**: write decisions down so they survive staff turnover (see ADRs under system-design).
4. **Stay close to the code**: keep credibility by doing hands-on work on the hardest problems, not the most.

## Influence without authority

Influence is built from trust, evidence, and relationships, in that order.

- **Earn credibility first**: deliver a visible win in a team before proposing changes to it.
- **Lead with the problem, not the solution**: "p99 checkout latency doubled" persuades more than "we should adopt Kafka".
- **Socialize before the meeting**: talk to each affected lead one-on-one. Nobody should first hear a proposal in a group review.
- **Make the cost of inaction concrete**: translate into incidents, delay, money, or risk.
- **Offer a smaller first step**: a pilot with a clear exit criterion is easier to say yes to.
- **Give credit away**: the team that adopts the idea owns it.

## Leading across organizational boundaries

- Identify the *real* stakeholders: who decides, who is affected, who can block.
- Agree on shared metrics (e.g., lead time, change failure rate) so teams optimize the same thing.
- Use lightweight forums: an architecture review that is advisory and fast, not a gate that creates queues.
- Prefer **paved roads over mandates**: make the right way the easy way (templates, libraries, golden paths). Teams opt in because it saves them time.
- Resolve disagreements with data and a time-boxed experiment, then **disagree and commit**.

## Driving technical decisions

```mermaid
flowchart LR
    A["Frame the problem<br/>and constraints"] --> B["Write options<br/>and trade-offs (ADR)"]
    B --> C["Gather input from<br/>affected teams"]
    C --> D{"Consensus?"}
    D -- yes --> E["Decide and record"]
    D -- no --> F["Decision owner decides<br/>(disagree and commit)"]
    F --> E
    E --> G["Revisit on new evidence"]
```


A repeatable loop:

1. Frame the problem and constraints (scale, team size, deadlines, compliance).
2. List at least three options, including "do nothing".
3. Compare on explicit criteria (cost, risk, reversibility, operability, team skills).
4. Choose, record it in an ADR, and set a review date.
5. Communicate the *why*, not just the outcome.

Prefer **reversible decisions made fast** and **irreversible ones made carefully** (one-way vs two-way doors).

## Running an effective architecture review

- Circulate a short written doc 2 days ahead; the meeting is for decisions, not reading.
- Require stated alternatives and failure modes.
- Timebox, assign an owner, and record action items.
- Review for *risk*, not style. Do not relitigate decisions already in an ADR without new information.

## Handling conflict and pushback

- Separate people from positions: ask what outcome they are protecting.
- Restate their argument until they agree you have it right.
- If stuck, escalate the *decision*, not the person, with both options and a recommendation.

## Common failure modes

- **Ivory tower architect**: designs without shipping. Fix: pair on implementation, own an on-call rotation share.
- **Hero engineer**: becomes the bottleneck. Fix: delegate decisions, write docs, grow successors.
- **Mandate-first**: standards imposed without buy-in get ignored. Fix: co-create with the teams who must follow them.

## Interview talking points

- A time you changed a direction without being anyone's manager: what evidence did you use?
- How you balance being hands-on with leading multiple teams.
- How you handled a technical disagreement with another senior engineer.
- An example of a standard or platform you built that teams adopted voluntarily.

## Further reading

- [The Staff Engineer's Path / StaffEng](https://staffeng.com/book) (book)
- [Staff engineer archetypes (StaffEng)](https://staffeng.com/guides/staff-archetypes/) (guide)
- [Irrational Exuberance (Will Larson)](https://lethain.com/) (blog)
