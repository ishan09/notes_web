# Mentoring and Developing Technical Talent

A senior engineer's team gets better because of them, not only around them. Mentoring is how you scale yourself.

## Mentoring vs coaching vs sponsoring

| Role | What you do | Example |
|---|---|---|
| Mentor | Share experience and advice | "Here is how I would approach designing this service." |
| Coach | Ask questions so they find the answer | "What are the failure modes you have not considered yet?" |
| Sponsor | Use your influence to create opportunities | Recommend them to lead the next design |

Use all three. Sponsorship is the most valuable and the most often forgotten.

## Start with the person

- Ask where they want to be in 1-2 years: depth (staff track), breadth, management, domain.
- Agree on 2-3 concrete growth goals; revisit quarterly.
- Learn how they like feedback and how they learn (pairing, reading, doing).

## Techniques that work

1. **Code reviews as teaching**: explain the *why*, link to principles, praise good decisions, separate must-fix from suggestions.
2. **Pair and mob programming**: let them drive; you navigate and ask questions.
3. **Design review shadowing**: bring juniors into design discussions and have them present a section.
4. **Stretch assignments with a safety net**: give a slightly-too-big task and stay available.
5. **Delegate decisions, not only tasks**: let them own the outcome, and accept that they may choose differently than you would.
6. **Written feedback and docs**: design docs and ADRs are a mentoring tool; review their drafts early.

## Giving feedback

```mermaid
flowchart LR
    S["Situation<br/>when and where"] --> B["Behavior<br/>what you observed"]
    B --> I["Impact<br/>effect on team or outcome"]
    I --> N["Next step<br/>agree what to try"]
    N --> F["Follow up<br/>recognize progress"]
```


Use a simple model such as SBI: **Situation, Behavior, Impact.**

- "In yesterday's incident review (S), you posted the timeline before checking with the on-call (B). It caused confusion about root cause (I)."
- Be specific, timely, and private for corrective feedback; public for praise.
- Pair every critique with a path forward.
- Ask for their view first: they often already see it.

## Developing different levels

| Level | Focus |
|---|---|
| Junior | Fundamentals, debugging, reading code, asking good questions, finishing tasks |
| Mid | Ownership of features, testing, estimating, communicating blockers |
| Senior | Design, trade-offs, mentoring others, cross-team influence |
| Staff+ | Strategy, org-level problems, sponsorship, writing and decision-making |

## Building a team culture of learning

- **Blameless post-mortems** make mistakes safe to discuss.
- **Brown bags / tech talks**: rotating presenters, including juniors.
- **Reading groups** for papers and incident write-ups.
- **Onboarding guide and starter tasks**: reduce time-to-first-PR.
- **Rotations** across services reduce single points of knowledge.

## Hiring and bar raising

- Define the competencies you hire for and use structured interviews with consistent rubrics.
- Calibrate interviewers; share feedback on interviewer quality.
- Hire for growth and judgment, not only current stack knowledge.

## Measuring success

- Mentees take on larger scope and need less review over time.
- People you mentored mentor others.
- Bus factor improves: more than one person can operate each system.
- Retention and internal promotion rates.

## Pitfalls

- Doing the task yourself because it is faster (kills growth).
- Giving answers instead of questions every time.
- Treating everyone the same; adapt to their level and style.
- Only mentoring people who remind you of yourself.

## Interview talking points

- A person you grew from junior to senior: what did you do specifically?
- A time feedback landed badly and what you changed.
- How you raise the technical bar of a team without becoming a bottleneck.
- How you handle an underperforming engineer.

## Further reading

- [Radical Candor](https://www.radicalcandor.com/) (framework)
- [re:Work with Google](https://rework.withgoogle.com/) (guides)
- [Google Engineering Practices: code review](https://google.github.io/eng-practices/review/) (guide)
