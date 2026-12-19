# Leading AI-Augmented Development and Cultural Change

Introducing AI coding tools and agentic workflows is a change-management problem as much as a tooling one. For related technical detail see the `08-AI` section (Claude Code workflows, MCP, agent architecture, security). For leading the **building** of AI products (design docs, platform, eval culture, incidents), see [Leading AI engineering at staff level](./06-leading-ai-engineering-at-staff-level.md).

## Goals

- Increase delivery speed and developer satisfaction without lowering quality or security.
- Make good usage the default through shared standards, not individual heroics.

## Adoption roadmap

```mermaid
flowchart LR
    A["Pilot<br/>small team, clear metrics"] --> B["Guardrails<br/>policy, security, review rules"]
    B --> C["Standardize<br/>shared prompts, tooling, training"]
    C --> D["Scale<br/>org-wide rollout"]
    D --> E["Measure and adjust<br/>quality, cycle time, risk"]
    E -. "feedback" .-> B
```


| Phase | Actions | Exit criteria |
|---|---|---|
| 1. Pilot | Small volunteer group, defined tasks, baseline metrics | Clear signal on value and risks |
| 2. Standardize | Approved tools, data-handling rules, shared prompts and project instructions | Policy and onboarding guide published |
| 3. Scale | Training, champions per team, integrate with CI and review | Broad usage, metrics trending as expected |
| 4. Optimize | Agentic workflows, custom tools, evals for internal use cases | Continuous improvement loop |

## Guardrails (secure and responsible use)

- **Data handling**: no secrets or customer data in prompts to unapproved tools; use enterprise agreements with no-training terms.
- **Human accountability**: the author who commits AI-generated code owns it. Review is mandatory.
- **Security checks stay in CI**: SAST, dependency and secret scanning, license checks, tests. AI output goes through the same gates.
- **Least privilege for agents**: scoped credentials, sandboxed environments, approval for destructive actions, audit logs.
- **Prompt-injection awareness** when agents read external content (issues, web pages, documents).
- **Licensing and IP policy** agreed with legal.

## Reusable standards

- A shared project instruction file per repo (conventions, build/test commands, architecture notes, "do not" list).
- Reviewed prompt and skill library for common tasks (tests, migrations, refactors, code review).
- Coding standards encoded as linters and tests so AI output is checked automatically.
- Definition of done that includes tests, docs, and security review regardless of who wrote the code.

## Measuring impact

Avoid vanity metrics (lines of code, suggestions accepted). Prefer:

- Cycle time and lead time for changes.
- Change failure rate and escaped defects.
- Review turnaround and rework rate.
- Developer experience surveys.
- Time on toil (boilerplate, test writing, migrations).

Compare against a baseline, and watch for quality regressions and increased review burden.

## Cultural change

- **Address fears directly**: tools augment engineers; judgment, design, and accountability remain human.
- **Lead by example**: use the tools publicly, including sharing failures.
- **Champions network**: one enthusiastic engineer per team who shares tips and gathers feedback.
- **Safe experimentation**: time and space to try, and share what did not work.
- **Skill development**: teach prompt engineering, context management, spec-first development, and how to review AI-generated code critically.
- **Update rituals**: design docs and specs become even more important because they are the input to agents.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| Subtle bugs and insecure code | Stronger tests, review, SAST, small diffs |
| Skill atrophy among juniors | Pair with mentors, explain-before-accept practice |
| Inconsistent usage | Shared standards, champions, templates |
| Cost growth | Usage budgets, model selection by task, caching |
| Over-trust in agents | Evals, approval gates, observability of agent actions |

## Agentic workflows at scale

- Start with well-bounded tasks: tests, refactors, dependency upgrades, documentation.
- Provide context through tools and documentation rather than long prompts.
- Build evals for repeated workflows; treat prompts and tools as versioned code.
- Log agent actions and keep a human in the loop at irreversible steps.

## Interview talking points

- How you would roll out AI coding tools to 100 engineers.
- How you measure whether it is working and avoid vanity metrics.
- How you keep security and quality high with AI-generated code.
- How you handle engineers who are skeptical or over-reliant.

## Further reading

- [DORA: State of AI-assisted Software Development](https://dora.dev/research/ai/) (research)
- [Claude Code best practices (Anthropic)](https://www.anthropic.com/engineering/claude-code-best-practices) (article)
- [Building effective agents (Anthropic)](https://www.anthropic.com/engineering/building-effective-agents) (article)
- [Google Engineering Practices: code review](https://google.github.io/eng-practices/review/) (guide)
