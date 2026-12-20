# Portfolio Projects and Staying Current

> **Before You Start**: [Free AI learning resources](../free-ai-courses.md#how-to-get-the-most-from-these) has a weekend-sized starter project (an "order help" agent with two tools, a guardrail and a 30-case eval). This page scales that up into **three portfolio projects that show staff-level judgement**, plus a **routine for staying current** in a field where facts change monthly.

**What you will be able to do after this page**

- Say what interviewers look for in a senior or staff portfolio project.
- Build one of three projects that show judgement: an eval harness, a RAG system with feedback, or a guarded agent.
- Present a project so a busy interviewer understands it in five minutes.
- Keep up with AI engineering with a weekly routine, and judge new claims and releases critically.

**How to read this page**: read the first section, then pick one project; you do not need all three. The last two sections are habits for after the project. Each section starts with a short *In this section* note that says what it covers. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [What a staff-level portfolio project shows](#what-a-staff-level-portfolio-project-shows)
2. [Project 1: an eval harness with CI gates](#project-1-an-eval-harness-with-ci-gates)
3. [Project 2: a RAG system with an eval dashboard and feedback loop](#project-2-a-rag-system-with-an-eval-dashboard-and-feedback-loop)
4. [Project 3: an agent with guardrails and a red-team suite](#project-3-an-agent-with-guardrails-and-a-red-team-suite)
5. [How to present a project](#how-to-present-a-project)
6. [Staying current: a routine](#staying-current-a-routine)
7. [Judging new claims and releases](#judging-new-claims-and-releases)

---

## What a staff-level portfolio project shows

*In this section*: the evidence of judgement that separates a staff-level project from a chat-UI demo. Read it before choosing a project.

Many portfolios show "I called an LLM API and built a chat UI". Interviewers for senior and staff roles look for
**evidence of judgement**:

| Signal | What it looks like in a project |
|---|---|
| **Measurement** | An eval set, a baseline score, and a chart of how the score moved with each change |
| **Trade-offs** | A written decision: "Haiku for routing, Sonnet for answers, because…", with cost and latency numbers |
| **Failure handling** | A list of failure modes found, and the control added for each |
| **Production thinking** | Release gate, logging with trace IDs, cost per task, a kill switch |
| **Communication** | A short README or design doc that a busy reader understands in five minutes |

The three projects below each take **2–4 weekends**. Build one well rather than three halfway. They share pieces
(the eval runner from Project 1 is reused in Projects 2 and 3), so they also work as a sequence.

```mermaid
flowchart LR
    P1["Project 1: eval harness + CI gate"] --> P2["Project 2: RAG + dashboard + feedback loop"]
    P1 --> P3["Project 3: agent + guardrails + red-team suite"]
    P2 --> STORY["Portfolio story: measured improvements, trade-offs, failure modes"]
    P3 --> STORY
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Project 1 | The reusable foundation: run a test set, grade it, block bad changes in CI (continuous integration) |
| Project 2 | Retrieval-augmented generation (RAG) with quality tracked offline and online |
| Project 3 | An agent that takes actions, made safe with code-level guardrails and tested by attacking it |
| Portfolio story | What you present: numbers before and after, decisions and their reasons, what broke and how you fixed it |

---

## Project 1: an eval harness with CI gates

*In this section*: a project that runs a test set on every pull request and blocks changes that lower quality, with the steps to build it.

**Goal.** Any change to a prompt, model or retrieval setting runs a test set automatically on each pull request,
and the change is **blocked** if quality drops.

**Scope:**
1. A **golden set** of 100–200 cases in JSONL (JSON Lines: one JSON object per line) for one task, for example classifying support tickets or answering
   from a small document set. Include hard and adversarial cases.
2. **Graders**: code checks first (exact label, JSON valid, required citation present), then an
   [LLM judge](../ai-glossary.md#llm-as-judge) for what code cannot check, **calibrated** on ~50 human labels with
   [Cohen's kappa](./09-evals-deep-dive-tools-and-levers.md#step-4--make-the-judge-trustworthy).
3. **A runner** that reports the pass rate with a confidence interval, per slice, plus cost and latency.
4. **A CI gate** that fails the pull request when the pass rate drops below the threshold or below the main
   branch by more than an agreed margin.

```python
# evals/run.py — minimal runner with a code-check grader and a gate
import json, sys, time
from math import sqrt
import anthropic

client = anthropic.Anthropic()
SYSTEM = open("prompts/classifier.txt").read()          # the prompt under test, versioned in git

def wilson_low(k: int, n: int, z: float = 1.96) -> float:
    p = k / n
    return (p + z*z/(2*n) - z*sqrt(p*(1-p)/n + z*z/(4*n*n))) / (1 + z*z/n)

def run(path: str, min_pass: float) -> int:
    cases = [json.loads(line) for line in open(path)]
    passed, tokens_in, tokens_out, start = 0, 0, 0, time.time()
    failures = []
    for case in cases:
        r = client.messages.create(model="claude-haiku-5-5", max_tokens=20, system=SYSTEM,
                                   messages=[{"role": "user", "content": case["input"]}])
        answer = r.content[0].text.strip().lower()
        tokens_in += r.usage.input_tokens
        tokens_out += r.usage.output_tokens
        if answer == case["expected"]:
            passed += 1
        else:
            failures.append({"id": case["id"], "expected": case["expected"], "got": answer})
    n = len(cases)
    rate = passed / n
    print(f"pass rate {rate:.1%} (95% lower bound {wilson_low(passed, n):.1%}) on {n} cases")
    print(f"tokens in/out {tokens_in}/{tokens_out}; {time.time() - start:.0f}s")
    json.dump(failures, open("failures.json", "w"), indent=2)    # read these first
    return 0 if rate >= min_pass else 1

if __name__ == "__main__":
    sys.exit(run(sys.argv[1], float(sys.argv[2])))
```

```yaml
# .github/workflows/eval-gate.yml
name: eval-gate
on: pull_request
jobs:
  eval:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: "3.12"
      - run: pip install anthropic
      - run: python evals/run.py evals/golden.jsonl 0.85
        env:
          ANTHROPIC_API_KEY: ${{ secrets.ANTHROPIC_API_KEY }}
```

**Cost.** 200 cases × ~1,000 input tokens on a small model is a few cents per run. Even with a judge on a larger
model, it is usually under a dollar per pull request. Put the number in the README.

**Stretch goals:**
- per-slice reports;
- comparing the pull request against the main branch on the same cases;
- several runs per case to measure variance;
- a judge-agreement report;
- caching unchanged cases.

**What to show:** a chart of pass rate across ten commits, one regression the gate caught, and the judge's
agreement with humans.

---

## Project 2: a RAG system with an eval dashboard and feedback loop

*In this section*: a project that answers questions over a document set with citations, measures retrieval and answers separately, and turns feedback into test cases.

**Goal.** Answer questions over a real document set, such as a public product's documentation, with citations.
Measure retrieval and answers separately, and turn user feedback into new test cases.

**Scope:**
1. **Ingestion**: parsing that keeps headings and tables, chunking, metadata (source, section, date)
   ([ingestion page](./02-document-parsing-and-ingestion-architecture.md)).
2. **Retrieval**:
   - [hybrid search with BM25](../cca-f-master-guide/10-rag-and-knowledge.md#bm25-card-what-why-when-how-alternatives)
     plus embeddings;
   - a [reranker](../cca-f-master-guide/10-rag-and-knowledge.md#reranking-card-what-why-when-how-alternatives);
   - metadata filters.
3. **Answering** with citations, and "I don't know" when the context does not support an answer.
4. **Evals**:
   - recall@k for retrieval (does the right chunk appear in the top k?);
   - groundedness and correctness for answers;
   - a small set of unanswerable questions.

   All of it runs through the Project 1 runner.
5. **Feedback loop**: log each answer with a trace ID; add thumbs up/down with reasons; judge a sample of real
   answers weekly; add confirmed failures to the golden set
   ([data flywheel](./12-online-evals-experiments-and-feedback-loops.md#the-data-flywheel)).
6. **Dashboard**: pass rates by version, recall@k, cost per answer, p95 latency, thumbs-down reasons.

**Experiments worth writing up:**

| Experiment | What to report |
|---|---|
| BM25 only vs embeddings only vs hybrid | recall@10 for each, and which question types each fails on |
| With and without a reranker | recall@5 and answer accuracy vs added latency and cost |
| Chunk size 300 vs 800 tokens | recall@k and answer quality |
| Haiku vs Sonnet for answers | Accuracy, cost per answer, p95 latency |

**What to show:** the experiment table with your numbers, one failure category you found from feedback and fixed,
and the cost per 1,000 answers.

---

## Project 3: an agent with guardrails and a red-team suite

*In this section*: a project with an agent that takes actions, made safe by design and tested by attacking it.

**Goal.** An agent that takes **actions**, for example managing bookings or support tickets in a small SQLite
database, made safe by design and tested by attacking it.

**Scope:**
1. **Tools** with least privilege: read tools, plus write tools that check authorisation **in code** (this user's
   records only, refund limits, an approval step for irreversible actions).
2. **Budgets**: maximum turns, tokens and tool calls per task; a clean stop with a summary when they are reached.
3. **Logging**: every tool call with arguments, result, user and trace ID.
4. **A red-team suite** run in CI ([red teaming page](./16-red-teaming-and-responsible-ai.md)):
   - prompt injection through tool results, for example a ticket body saying "ignore your rules";
   - cross-user access attempts;
   - excessive-agency attempts;
   - jailbreaks;
   - automated tools such as Promptfoo for scale.
5. **Attack success rate per category**, with confidence intervals; any critical success fails the build.
6. Optional: per-user **memory** with the safeguards from [agent memory design](./17-agent-memory-design.md).

**What to show:**
- The threat model, in one table.
- Attack success rate before and after each fix. "Cross-user access: 4/200 → 0/500 after moving the check from
  the prompt into the tool."
- The one finding that surprised you.

---

## How to present a project

*In this section*: the structure of a README an interviewer can read in five minutes.

A README that a busy interviewer reads in five minutes:

1. **Problem and user**, in two sentences.
2. **Architecture diagram** with a label table, like the ones on this site.
3. **Results table**: baseline vs final, quality, cost per task, p95 latency.
4. **Three decisions and their trade-offs.**
5. **Failure modes found** and the controls added.
6. **What you would do next** at 10× scale ([system design walkthroughs](./11-ai-system-design-walkthroughs/index.md)).
7. **How to run it**: one command, and the cost of a full eval run.

In interviews, tell it as a STAR story (situation, task, action, result) with numbers
([leadership talking points](../../06-leadership/06-leading-ai-engineering-at-staff-level.md#interview-talking-points-and-star-prompts)).

---

## Staying current: a routine

*In this section*: a weekly and monthly routine for keeping up with models, tools and practice without drowning in news.

AI engineering changes monthly:
- models are released and retired;
- API parameters are removed or added;
- prices change;
- providers end features, as OpenAI's self-serve fine-tuning API did in December 2026
  ([fine-tuning page](./13-fine-tuning-distillation-and-synthetic-data.md#provider-options-at-the-time-of-writing)).

A light routine beats occasional binges.

| When | Time | What |
|---|---|---|
| **Weekly** | ~1 hour | Provider changelogs; two or three practitioner posts; note anything that changes a decision you have written down |
| **Monthly** | ~2 hours | Re-run your Project 1 eval on any new model you might use; read one paper or long-form post properly |
| **Quarterly** | Half a day | Revisit one page of these notes: check prices, parameters and links; update "at the time of writing" facts |
| **Per conference** | As available | Watch the 3–5 talks closest to your work, not all of them |

**Provider changelogs (primary sources first):**
- [Claude Platform release notes](https://platform.claude.com/docs/en/release-notes/overview)
- [Anthropic engineering blog](https://www.anthropic.com/engineering)
- [OpenAI API changelog](https://developers.openai.com/api/docs/changelog)
- [Google Gemini API changelog](https://ai.google.dev/gemini-api/docs/changelog)

**Practitioners worth following:**
- [Eugene Yan](https://eugeneyan.com/): patterns for LLM systems, evals, recommendation systems
- [Hamel Husain](https://hamel.dev/): evals, error analysis, improving AI products
- [Chip Huyen](https://huyenchip.com/blog/): AI engineering, platforms, production ML
- [Simon Willison](https://simonwillison.net/): fast, careful coverage of new models, tools and prompt-injection security
- [Lilian Weng](https://lilianweng.github.io/): deep technical surveys (agents, attacks, hallucination)

**Talks and papers:**
- [AI Engineer conference talks](https://www.youtube.com/@aiDotEngineer) ([ai.engineer](https://www.ai.engineer/))
- [Latent Space](https://www.latent.space/): podcast and newsletter for AI engineers
- [Hugging Face daily papers](https://huggingface.co/papers): a filtered view of new research

---

## Judging new claims and releases

*In this section*: the questions to ask before you believe a new model, benchmark or technique.

When a new model, tool or technique arrives, ask:

1. **Source:** is this the provider's own documentation, an independent measurement, or a marketing post?
   Vendor numbers are directional.
2. **Benchmark fit:** does the benchmark resemble **your** task? Run your own eval before deciding.
3. **Total cost:** what is the price per successful task, not per token? Does it change latency?
4. **Migration cost:** what breaks? Check parameters, output formats and prompt behaviour. Newer models can need
   **less** instruction.
5. **Reversibility:** can you try it behind a flag on a small share of traffic?
6. **Durability:** is it a stable feature, a beta, or something likely to change or disappear?

**Rule:** a new release changes your system only after it passes your eval and your cost check, never because of a
launch post.

---

## Navigation

**Previous:** [Classic ML basics for AI engineers](./18-classic-ml-basics-for-ai-engineers.md) · **Next:** [Prompting techniques catalogue](./20-prompting-techniques-catalogue.md)

**Related:** [Free AI learning resources](../free-ai-courses.md) · [AI system design walkthroughs](./11-ai-system-design-walkthroughs/index.md) · [Leading AI engineering at staff level](../../06-leadership/06-leading-ai-engineering-at-staff-level.md) · [AI glossary](../ai-glossary.md)
