# Executive Communication and Stakeholder Management

Executives decide with limited time and limited technical context. Your job is to make the decision easy and the risk clear.

## Principles

1. **Lead with the answer** (BLUF: bottom line up front): the recommendation and the ask come in the first 30 seconds.
2. **Speak in outcomes**: revenue, cost, risk, customer impact, time to market. Translate technical terms.
3. **Quantify**: "reduces checkout failures from 2% to 0.3%, about 40 lost orders a day" beats "improves reliability".
4. **Be honest about uncertainty**: give a range and name the assumptions.
5. **One message per slide, one decision per meeting.**

## The standard structure

```mermaid
flowchart TD
    A["Answer first<br/>recommendation + ask"] --> B["Why it matters<br/>business impact"]
    B --> C["Evidence<br/>2-3 key points"]
    C --> D["Options and risks"]
    D --> E["Next steps and owners"]
```


| Part | Content |
|---|---|
| Situation | One sentence of context they already agree with |
| Problem / opportunity | What is at stake, in business terms |
| Recommendation | What you propose and why it is the best option |
| Alternatives considered | Two or three, with why they lost |
| Cost, timeline, risk | Ranges, plus what could go wrong and how you mitigate it |
| The ask | Exact decision, budget, or support needed, and by when |

## Translating technical topics

| Technical | Executive framing |
|---|---|
| Migrate monolith to services | Teams ship independently; fewer cross-team delays; higher up-front cost |
| Tech debt paydown | Each quarter of delay slows delivery by X%; risk of a repeat of last incident |
| Multi-region | Survives a regional outage; costs about 1.6x infra; RTO from hours to minutes |
| AI coding assistants | Estimated cycle-time reduction, with guardrails for quality and security |

## Writing for executives

- **One-pager first**: problem, recommendation, cost, risk, ask. Details go in an appendix.
- **Use a pre-read** for complex topics; do not read slides aloud.
- Avoid acronyms; define any you must use.
- Show a **decision log**: what was decided, by whom, and when.

## Presenting

- Know your audience's top concern before you walk in (talk to their chief of staff or a peer).
- Prepare the three hardest questions and your answers. Typical ones: "What if we do nothing?", "What is the worst case?", "Why now?"
- If you do not know, say so and commit to a follow-up date.
- Never surprise a stakeholder in a public forum. Pre-wire concerns one-on-one.

## Stakeholder mapping

```mermaid
quadrantChart
    title Stakeholder engagement
    x-axis Low interest --> High interest
    y-axis Low influence --> High influence
    quadrant-1 Manage closely
    quadrant-2 Keep satisfied
    quadrant-3 Monitor
    quadrant-4 Keep informed
    Executive sponsor: [0.85, 0.9]
    Finance: [0.3, 0.75]
    Partner teams: [0.8, 0.5]
    End users: [0.7, 0.25]
    Other orgs: [0.2, 0.2]
```


Plot stakeholders by **influence** and **interest**:

- High influence, high interest: manage closely (co-design with them).
- High influence, low interest: keep satisfied with concise updates.
- Low influence, high interest: keep informed; they are often your advocates or early adopters.
- Low influence, low interest: monitor.

## Reporting status and bad news

- Report early; surprises destroy trust faster than problems do.
- Format: **what happened, impact, what we are doing, when you will update next.**
- Separate facts from hypotheses during an incident.
- After an incident: blameless post-mortem, clear actions with owners and dates, summary for leadership in business terms.

## Negotiating scope and timelines

- Offer options, not refusals: "We can hit that date with scope A, or deliver full scope two sprints later."
- Make trade-offs explicit: scope, time, cost, quality (quality is the one you do not silently trade).
- Document agreements in writing afterwards.

## Interview talking points

- How you explained a complex architecture decision to a non-technical executive.
- A time you delivered bad news and how you framed it.
- How you secured budget or headcount for a platform investment.
- How you handle stakeholders who want conflicting things.

## Further reading

- [Irrational Exuberance (Will Larson)](https://lethain.com/) (blog)
- [The Pragmatic Engineer](https://blog.pragmaticengineer.com/) (blog)
- [Amazon Leadership Principles](https://www.amazon.jobs/en/principles) (reference)
