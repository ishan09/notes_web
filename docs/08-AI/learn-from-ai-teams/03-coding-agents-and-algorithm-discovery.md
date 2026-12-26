# Coding Agents and Algorithm Discovery — Cursor, Google DeepMind

> **Before You Start**: read the [study method](./index.md#how-to-study-a-team). Related pages: the [coding agent platform walkthrough](../ai-engineering-architecture/11-ai-system-design-walkthroughs/03-coding-agent-platform.md), [CCA-F ch. 7 Claude Code](../cca-f-master-guide/07-claude-code.md) and [reinforcement learning](../cca-f-master-guide/01-llm-and-claude-foundations.md#119-foundation-models-and-reinforcement-learning).

**What you will be able to do after this page**

- Explain how Cursor's agent combines grep with semantic search, and how Cursor measured the benefit offline and with an A/B test.
- Explain how Cursor trained its Composer model with reinforcement learning in real coding environments.
- Describe AlphaEvolve's loop (models propose programs, automated evaluators score them, an evolutionary database keeps the best) and its reported results.
- Name the common thread: **agents improve fastest where results can be checked automatically**.

**How to read this page**: two cards, a runnable evolutionary loop, and a build exercise.

---

## Table of Contents

1. [Cursor: AI coding agents](#cursor-ai-coding-agents)
2. [Google DeepMind: AlphaEvolve](#google-deepmind-alphaevolve)
3. [The common thread: verifiable feedback](#the-common-thread-verifiable-feedback)
4. [Worked example: the AlphaEvolve loop in miniature](#worked-example-the-alphaevolve-loop-in-miniature)
5. [Build exercise](#build-exercise)
6. [Further reading](#further-reading)

---

## Cursor: AI coding agents

*In this section*: two Cursor write-ups, one on retrieval and one on training their own agent model.

**1. Semantic search for the agent** (*Improving agent with semantic search*). Cursor's agent searches code with grep (exact text and regular expressions) **and** semantic search ("where do we handle authentication?"). They report:

| Measurement | Result |
|---|---|
| Offline eval (Cursor Context Bench: codebase questions with known answers), all frontier models | **12.5% higher accuracy on average** with semantic search (6.5%–23.5% depending on the model) |
| A/B test, same model, with vs without semantic search: code retention | **+0.3%** overall, **+2.6%** on large codebases (1,000+ files) |
| A/B test: dissatisfied follow-up requests | **2.2% more** when semantic search was not available |

How they trained the embedding model: from **agent traces**. When an agent eventually found the right code after several searches, an LLM ranked, in hindsight, what would have been most helpful at each step, and the embedding model was trained to match those rankings. Their conclusion: "the combination of these two [grep and semantic search] leads to the best outcomes".

**2. Training an agent model with RL** (*Composer: Building a fast frontier model with RL*). Composer is a mixture-of-experts model specialised for software engineering through **reinforcement learning in real development environments**: during training it uses the same tools as the product (reading and editing files, terminal commands, semantic search). Cursor reports frontier-level coding results at about **four times** the generation speed of similar models. Notable details:

- **The eval is their own**: Cursor Bench, built from real agent requests by Cursor engineers with hand-curated solutions, scoring correctness **and** adherence to the codebase's existing abstractions.
- **Speed is part of the reward**: the model is pushed towards efficient tool use and parallel calls, and away from unnecessary responses and unsupported claims.
- **Emergent behaviours**: during RL it learned on its own to run complex searches, fix linter errors and write and run unit tests.

**What to copy**: give agents **both** exact and semantic search; build an eval from your own users' real requests; measure with an offline benchmark **and** an online A/B test; use agent traces as training data.

**Be careful**: the online effects are small percentages because most requests don't need search. Small, real, measured gains are normal; be suspicious of large unmeasured ones.

---

## Google DeepMind: AlphaEvolve

*In this section*: how AlphaEvolve works and what it found.

**What it is**: "an evolutionary coding agent powered by large language models for general-purpose algorithm discovery and optimization". It pairs Gemini models (Flash for **breadth** of ideas, Pro for **depth**) with **automated evaluators** that check and score every proposed program, inside an evolutionary loop that keeps improving the most promising ones. It can evolve whole codebases, not just single functions.

```mermaid
flowchart LR
    P["Prompt sampler<br/>task + best programs so far"] --> L["LLM ensemble<br/>Flash: many ideas<br/>Pro: deeper edits"]
    L --> C["New programs<br/>(code changes)"]
    C --> E["Automated evaluators<br/>run, check, score"]
    E --> DB["Programs database<br/>evolutionary selection"]
    DB --> P
```

**Reading this diagram** — each label, its other names, and where it is explained:

| Label in the diagram | What it means (also called) | Explained in |
|---|---|---|
| Prompt sampler | Builds the prompt from the task and selected earlier programs (parents) | Worked example below |
| LLM ensemble | Several models: a fast one proposes many variants, a strong one proposes fewer, better ones (mutation operator) | [Model routing](../ai-engineering-architecture/01-model-topology-and-inference-economics.md) |
| New programs | Proposed code changes (children, candidates) | Worked example below |
| Automated evaluators | Code that runs each program and returns scores; the source of truth (fitness function, verifier) | [RL with verifiable rewards](../cca-f-master-guide/01-llm-and-claude-foundations.md#119-foundation-models-and-reinforcement-learning) |
| Programs database | Stores scored programs and decides which to build on next (population, evolutionary algorithm) | Worked example below |

**Reported results** (DeepMind blog):

| Area | Result |
|---|---|
| Data-centre scheduling (Borg) | A heuristic in production for over a year that recovers on average **0.7%** of Google's worldwide compute |
| AI training | Sped up a key matrix-multiplication kernel in Gemini's architecture by **23%**, cutting Gemini's training time by **1%**; up to **32.5%** speed-up for a FlashAttention kernel |
| Hardware | Proposed a Verilog rewrite removing unnecessary bits in an arithmetic circuit for matrix multiplication |
| Mathematics | Multiplies 4×4 complex-valued matrices with **48** scalar multiplications, improving on Strassen's 1969 algorithm in that setting. On 50+ open problems it rediscovered the best known solutions in about **75%** of cases and **improved** them in about **20%** (e.g. the kissing number problem) |

**What to copy**: when a task has an **automatic scorer** (a benchmark, a test suite, a cost function), a loop of "propose, evaluate, keep the best" with an LLM proposing changes can beat one-shot generation by a wide margin.

**Be careful**: everything depends on the evaluator. If it can be gamed, the loop will game it ([reward hacking](../ai-glossary.md#reward-hacking)). And it only applies where results can be scored by code; it is not a general chat technique.

---

## The common thread: verifiable feedback

*In this section*: why both stories are about the same thing.

| | Cursor | AlphaEvolve |
|---|---|---|
| **What gives feedback** | Tests, linters, agent traces, users keeping or rejecting code | Automated evaluators scoring each program |
| **How feedback is used** | RL training of the model; training the embedding model | Selection in an evolutionary loop at run time |
| **Lesson for you** | Build evals from real requests; reward efficiency too | Invest in the evaluator first; the generator is the easy part |

Coding and algorithms progress quickly with AI because **results can be checked automatically**. When you design any agent, ask: what is my automatic check, and how fast can the agent get that feedback?

---

## Worked example: the AlphaEvolve loop in miniature

*In this section*: propose, evaluate, keep the best, with a random mutator standing in for the LLM.

The "program" is a small formula, and the evaluator scores how well it fits some data, with a small penalty per term. The loop must discover `x³ − 2x + 1` starting from `x`.

```python
"""The AlphaEvolve loop in miniature: propose program variants, score them with an
automated evaluator, keep the best in a database, repeat. Here the 'program' is a
small formula and a random mutator stands in for the LLM.
Run: python evolve.py"""
import random

rng = random.Random(7)
# Task: find a cheap formula for f(x) = x**3 - 2*x + 1 from samples (evaluator knows the data).
data = [(x / 4, (x / 4) ** 3 - 2 * (x / 4) + 1) for x in range(-12, 13)]
OPS = ["x", "x*x", "x*x*x", "1"]

def evaluate(program):                      # automated evaluator: error + size penalty
    err = sum((sum(c * eval(t, {"x": x}) for c, t in program) - y) ** 2 for x, y in data)
    return err + 0.01 * len(program)

def mutate(program):                        # stand-in for "LLM proposes an edit"
    p = [list(t) for t in program]
    choice = rng.random()
    if choice < 0.4 and p:                  # tweak a coefficient
        i = rng.randrange(len(p)); p[i][0] = round(p[i][0] + rng.choice([-1, -0.5, 0.5, 1]), 2)
    elif choice < 0.7:                      # add a term
        p.append([rng.choice([-2, -1, 1, 2]), rng.choice(OPS)])
    elif p:                                 # remove a term
        p.pop(rng.randrange(len(p)))
    return [tuple(t) for t in p]

database = [([(1, "x")], evaluate([(1, "x")]))]          # start: f(x) = x
for gen in range(1, 2001):
    parent = min(rng.sample(database, min(3, len(database))), key=lambda e: e[1])[0]
    child = parent
    for _ in range(rng.randint(1, 3)):                    # 1-3 edits per proposal
        child = mutate(child)
    database.append((child, evaluate(child)))
    database = sorted(database, key=lambda e: e[1])[:20]  # keep the best 20
    if gen in (1, 100, 500, 2000):
        best, score = database[0]
        print(f"gen {gen:>3}: score {score:8.3f}  program: " +
              " + ".join(f"{c}*{t}" for c, t in best))
```

Output:

```text
gen   1: score 1199.517  program: 1*x
gen 100: score  130.659  program: 0.5*x*x*x + -1.5*1 + 2.5*1 + 1*x
gen 500: score  130.659  program: 0.5*x*x*x + -1.5*1 + 2.5*1 + 1*x
gen 2000: score    0.060  program: 1.0*x*x*x + -1.5*1 + 2.5*1 + -3*x + 2*x + -1*x
```

**How to read it**:

- **Progress comes in jumps**, then plateaus: by generation 100 it has found the cubic term, then nothing improves for hundreds of generations until a lucky combination fixes the linear term. Real systems use an LLM instead of random edits precisely to make better proposals and shorten those plateaus.
- **Generation 2000 fits the data exactly** (score 0.060 is just the size penalty: 6 terms × 0.01), but the program is **bloated**: `−1.5 + 2.5` is just `+1`, and `−3x + 2x − x` is `−2x`. The evaluator only lightly penalised size, so that is all it got. **You get what the evaluator rewards**, the same lesson as reward hacking.
- Swap the evaluator for a test suite plus a speed benchmark, and the mutator for an LLM call, and this is the shape of AlphaEvolve.

---

## Build exercise

*In this section*: a small project using both ideas.

1. Pick a function in your codebase with a test suite and a performance benchmark.
2. Write an evaluator: tests must pass, then score by runtime.
3. Loop: ask a model for one improvement at a time, given the current best code and its score; keep a database of the top five versions; run 20 iterations.
4. Log every proposal and score. Did it game anything? (Look for skipped work, cached results, weakened checks.) Tighten the evaluator and run again.

---

## Further reading

*In this section*: the primary sources for this page.

- [Cursor — Improving agent with semantic search](https://cursor.com/blog/semsearch)
- [Cursor — Composer: Building a fast frontier model with RL](https://cursor.com/blog/composer)
- [Google DeepMind — AlphaEvolve blog post](https://deepmind.google/discover/blog/alphaevolve-a-gemini-powered-coding-agent-for-designing-advanced-algorithms/) and the [AlphaEvolve paper](https://arxiv.org/abs/2506.13131)
- On this site: [coding agent platform walkthrough](../ai-engineering-architecture/11-ai-system-design-walkthroughs/03-coding-agent-platform.md), [vector search](../cca-f-master-guide/10-rag-and-knowledge.md#1054-vector-search-algorithms-and-libraries)
