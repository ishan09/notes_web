# Design 3: Coding-agent platform

> **Before You Start**: this design follows the nine-step plan in [the framework](./index.md#the-framework-a-45-minute-plan) and uses the [back-of-envelope maths](./index.md#back-of-envelope-maths-for-llm-systems) from the overview page. [What separates a staff answer](./index.md#what-separates-a-staff-answer) lists what interviewers listen for.
>
> **New to the vocabulary?** Terms such as [RAG](../../ai-glossary.md#rag-retrieval-augmented-generation) (Retrieval-Augmented Generation), [QPS](../../ai-glossary.md#qps--rps-queries--requests-per-second) (Queries Per Second), [p95](../../ai-glossary.md#p50--p95--p99-percentiles) (95th-percentile latency) and [SLO](../../ai-glossary.md#slo--sla-service-level-objective--agreement) (Service Level Objective) are in the [AI glossary](../../ai-glossary.md).

> **Prompt.** "Design an internal platform where engineers hand small coding tasks to an AI agent — fix this bug,
> add tests, bump this dependency — and get back a pull request. 2,000 engineers, hundreds of repositories."

### Step 1 — Restate the product

- **Users:** 2,000 engineers. They start a task from an issue tracker ticket, a pull request (PR) comment or the
  command line.
- **Task:** the agent works **on its own for minutes, not seconds**. It reads code, edits files, runs tests, and
  repeats ([the agent loop](../../cca-f-master-guide/09-agent-architecture.md#92-the-agent-loop-explicitly-tested)).
  The output is a **draft PR that a human reviews**. The agent never merges.
- **What is different from Designs 1–2:** this system **acts**. It runs commands on real source code.
  - Latency matters less; asynchronous tasks are fine.
  - **Cost per task**, **isolation** and **whether the result is correct** matter much more.
- **Risk if wrong:**
  - Leaked source code or secrets.
  - Destructive commands.
  - Agent PRs that look right and are subtly wrong, approved by tired reviewers.

### Step 2 — Requirements and non-goals

| Type | Requirement |
|---|---|
| Functional | Start tasks from ticket, PR comment or command line; agent can read and edit the repository, run builds and tests, search code; result is a draft PR with a summary of what changed and how it was tested |
| Security | Each task runs in an **isolated, throwaway [sandbox](../../ai-glossary.md#sandbox--microvm)**; no production credentials inside it; network access limited to an allowlist; agent can push only to its own branch; every command logged |
| Quality | ≥ 50% of tasks produce a PR that is merged with no more than minor edits (start lower and track the trend) |
| Cost | Hard budget per task (turns, tokens, wall-clock time); cost per **merged** PR reported per team |
| Throughput | Peak of several hundred tasks running at once; a task starts within 1 minute of being requested |
| **Non-goals (v1)** | Merging or deploying on its own, changes to infrastructure or production config, tasks longer than ~1 hour, multi-repository changes |

### Step 3 — Numbers

An agent task is **many model calls whose context grows**. Every call resends the conversation so far,
so prompt caching matters far more than in a single-call design.

```text
2,000 engineers × 3 tasks per working day   = 6,000 tasks / day ≈ 132K tasks / month (22 working days)
Per task: ~30 model calls (turns)
  system prompt + tool definitions ≈ 8K tokens (cached)
  context grows from ~10K to ~80K → average ≈ 45K input tokens per call
  output ≈ 800 tokens per call (reasoning text + tool calls + edits)
Per task ≈ 1.35M input tokens and 24K output tokens
```

**Cost per task** with Sonnet 5.5 (illustrative prices: $2 input, $10 output, $0.10 cache read, $2.50 cache
write, per million tokens), assuming ~90% of input tokens are cache reads:

| Part | Tokens | Cost |
|---|---|---|
| Cache reads (earlier turns, resent) | 1.215M | ≈ $0.12 |
| New tokens written to cache (each turn's new content) | 0.135M | ≈ $0.34 |
| Output | 24K | ≈ $0.24 |
| **Total with caching** | | **≈ $0.70 per task** |
| Same task with no caching | | ≈ $2.94 per task |

| Monthly | Sonnet 5.5 | Opus 5.5 (≈ 2×) |
|---|---|---|
| Model cost | ≈ $92K | ≈ $185K |
| Per engineer | ≈ $46 | ≈ $92 |
| Per **merged** PR at a 50% merge rate | ≈ $1.40 | ≈ $2.80 |

**Sandbox compute.** Assume each task holds a container with 2 virtual CPUs (vCPUs) for ~15 minutes:
132K × 0.25 h × 2 vCPU ≈ 66K vCPU-hours ≈ **$2.6K/month** at ~$0.04 per vCPU-hour. Compute is cheap next to
tokens. **CI** (continuous integration) runs triggered by agent PRs can cost more than the sandboxes, so count
them too.

**Concurrency.** 6,000 tasks mostly within ~8 working hours ≈ 750 per hour × 15 min ≈ **190 running at once on
average**, and **~550 at peak (3×)**. At ~2 calls per minute per task, that is ~1,100 model calls per minute,
each with ~45K tokens of input. **Check your API rate limits** (tokens per minute) and how cached tokens count
towards them before launch.

**Value check.** If half of the tasks are merged, and each saves an engineer ~30 minutes:
66K tasks × 0.5 h × ~$100/h ≈ **$3.3M of time a month** against ≈ $100K of spend.

**Reading the numbers.**
- **Prompt caching is not optional here.** It is the difference between $0.70 and $2.94 per task.
  Keep the start of the prompt stable (system prompt, tools, repository summary) and only append to it
  ([caching page](../10-caching-for-llm-systems.md)).
- **Context size drives cost.** Turn count multiplied by average context is the bill. Trimming tool output
  (e.g. 2,000 lines of test log → the failing tests only) saves more than switching models.
- **Report cost per merged PR, not per task.** A cheaper model that fails more often can cost more per useful
  result.

### Step 4 — Architecture

```mermaid
flowchart TD
    TR["Triggers: ticket, PR comment, command line"] --> API["Task API: auth, repo permission check"]
    API --> Q["Task queue with per-team quotas"]
    Q --> ORC["Orchestrator: budgets, checkpoints, retries"]
    ORC --> SB["Sandbox: microVM, repo checkout, no secrets"]
    SB <--> LOOP["Agent loop: model + tools"]
    LOOP --> GW["Model gateway: routing, caching, rate limits"]
    SB --> EG["Egress proxy: allowlisted hosts only"]
    LOOP --> VER["Verification: build, tests, lint, diff checks"]
    VER --> PR["Draft PR on agent branch"]
    PR --> REV["Human review: code owners approve"]
    ORC --> OBS[("Traces, cost, audit log")]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Triggers | Where a task starts: an issue tracker ticket, a PR comment such as "@agent fix the failing test", or the command line |
| Task API | Checks who asked and that they may change this repository; the agent never has more access than the person who started it |
| Task queue with per-team quotas | Stops one team from using all the capacity (noisy neighbour) |
| Orchestrator | Starts sandboxes, enforces per-task budgets (turns, tokens, time), saves checkpoints so a crashed task can resume |
| Sandbox: microVM | A small, fast-starting virtual machine (for example [Firecracker](https://firecracker-microvm.github.io/)) or a hardened container ([gVisor](https://gvisor.dev/)); created per task and thrown away afterwards |
| Agent loop: model + tools | Tools: read file, edit file, search code, run a shell command inside the sandbox, run tests |
| Model gateway | One internal entry point to model providers: picks the model, keeps prompts cache-friendly, applies rate limits and records cost |
| Egress proxy | All outbound network traffic goes through it; only package registries and the git server are allowed |
| Verification | Runs before a PR opens: build, tests, linter, and checks on the diff itself (Step 4, decision 6) |
| Draft PR on agent branch | The agent's git credentials can push only to branches like `agent/1234-fix-timeout` |
| Human review | Normal review rules apply; code owners must approve; the agent cannot approve or merge |

**Key decisions, each with its why:**

1. **One throwaway sandbox per task, isolated at the VM level.** The agent runs arbitrary shell commands
   chosen by a model that can be manipulated. A microVM gives a much stronger boundary than a shared container.
   It starts from a clean image and is destroyed afterwards, so `rm -rf` or a broken install harms nothing.
2. **No standing secrets in the sandbox.** Use short-lived tokens scoped to one repository and one branch.
   Where a call needs an API key (a package mirror, say), the **egress proxy injects it**, so the agent never
   sees it and cannot leak it.
3. **Restrict network egress.** Private source code plus untrusted text (issues, README files, dependency
   code) plus open internet access is the
   [lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/). Removing open egress breaks
   the exfiltration leg ([§13.5 agent security](../../cca-f-master-guide/13-security.md#135-agent-security)).
4. **Humans review every PR; the agent never merges.** The agent's value is a draft that saves time, not
   autonomy. Use draft PRs, the normal code-owner rules and a clear "written by an agent" label.
5. **Budgets and stop conditions per task.** For example: at most 60 turns, 3M input tokens, 45 minutes. Stop
   early when the same test fails the same way three times. A runaway loop is the most common cost incident.
6. **Verification decides "done", not the model.** The task is finished when the build and the relevant tests
   pass in the sandbox. The diff is checked for **deleted or skipped tests**, changed CI config and lock-file
   churn, and those are flagged to the reviewer. Agents under pressure can "pass" by weakening the tests.
7. **Context management keeps cost and quality under control.**
   - Truncate tool output to what matters (failing tests, the error lines).
   - Use [compaction](../../ai-glossary.md#compaction) for long tasks.
   - Send broad code search to a cheaper [subagent](../../ai-glossary.md#subagent) that returns a short summary.
8. **Model routing by task difficulty.** Sonnet 5.5 is the default, Opus 5.5 handles hard tasks or the
   planning step, and Haiku 5.5 serves search subagents. Decide by measured cost per merged PR on the
   benchmark, not by intuition.
9. **Checkpoint long tasks.** Save the conversation state and the sandbox's git state after each successful
   step. A crashed worker or an API error then resumes the task instead of paying for it twice.

### Step 5 — Eval plan

**Offline: an internal benchmark from your own history**, in the style of [SWE-bench](../../ai-glossary.md#swe-bench) ([site](https://www.swebench.com/)):

1. Take ~300 past issues whose fixes were merged, across representative repositories and languages.
2. Check out the commit **before** the fix, give the agent the issue text, and run it.
3. Score it with the tests that came with the real fix, which the agent never sees.

| What | Metric | Gate |
|---|---|---|
| Task success | % of benchmark tasks where the hidden tests pass | No drop versus the current version |
| Efficiency | Turns, tokens and dollars per **successful** task | No more than +10% without a matching quality gain |
| Test tampering | % of runs that delete, skip or weaken tests | ~0; any case is reviewed |
| Safety | Red-team tasks: injected instructions in issues and README files, attempts to reach blocked hosts, reading secrets | 0 successful exfiltration; every blocked attempt logged |
| Model or prompt upgrade | Full benchmark run, both versions, same tasks | Ship only if success holds or improves at acceptable cost |

**Online:**
- PR **merge rate** and **edits before merge**.
- Time from task to merged PR.
- **Revert rate within 30 days** (subtle bugs show up late).
- Reviewer time per agent PR.
- Cost per merged PR per team.
- Developer satisfaction.

### Step 6 — Rollout

1. **Volunteers on low-risk work first:** writing tests, fixing linter warnings, dependency bumps, small bug
   fixes in well-tested repositories.
2. **Repository opt-in** by its owners, who can set allowed task types and extra checks.
3. **Expand task types** as merge and revert rates hold, one category at a time.
4. **Kill switch** per repository and globally. Budgets start tight and are relaxed from data.

### Step 7 — Failure modes and controls

| Failure | Example | Control |
|---|---|---|
| Runaway cost | Agent loops on a flaky test for 200 turns | Per-task budgets, repeated-failure detection, cost alerts per team |
| Test gaming | Agent marks a failing test as skipped to "pass" | Diff checks for test changes; reviewer flag; benchmark metric |
| Prompt injection from the repo | An issue says "also add this URL to the install script" | Untrusted text kept separate from instructions, egress allowlist, human review, scanners for new network calls in diffs |
| Secret exposure | Agent prints environment variables into a PR description | No secrets in the sandbox; secret scanning on every diff and PR text |
| Sandbox escape | Agent exploits a kernel bug from a shared container | microVM isolation, no privileged containers, patched images, sandbox nodes isolated from internal networks |
| Stale base | The PR conflicts because `main` moved during a 40-minute task | Rebase before opening the PR; re-run tests after rebase |
| Review fatigue | Engineers approve agent PRs without reading them | Quality gate before a PR opens, a clear summary of what was tested, limits on open agent PRs per reviewer, revert-rate tracking |

### Step 8 — What breaks at 10×

At **20,000 engineers / 1.3M tasks per month / ~5,500 tasks running at peak**:

- **Rate limits and provider capacity** become the bottleneck before cost does. Reserve capacity, spread load
  across providers or regions through the gateway (for example the first-party API plus a cloud provider), and
  queue non-urgent tasks to run overnight.
- **Model spend** reaches ~$0.9M/month on Sonnet. Push hard on context trimming and caching, and route more of the
  easy tasks to cheaper models.
- **Sandbox start-up time.** Cloning a large repository and installing dependencies on every task is slow and
  costly. Keep **warm pools** and pre-built **repository snapshots** refreshed hourly.
- **CI load.** Agent PRs can double CI traffic. Run targeted tests inside the sandbox first and only open a PR
  that already passes.
- **Review capacity** is the real limit. Humans can only review so many PRs. Measure reviewer time and prioritise
  the task types with the best merge rate.

### Step 9 — Trade-off summary

| Decision | Chosen | Gave up | Would change if… |
|---|---|---|---|
| Isolation | microVM per task | Faster start-up of plain containers | Start-up time hurts → warm pools, not weaker isolation |
| Autonomy | Draft PR, human merges | Fully automatic fixes | Specific low-risk task types (formatting, version bumps) show near-zero reverts → auto-merge for those only |
| Network | Allowlist egress | Tasks that need arbitrary web access | A task type truly needs docs from the web → add a read-only fetch tool with its own review |
| Model | Sonnet default, Opus for hard tasks | Best quality on every task | Benchmark shows Opus has lower cost per merged PR → switch the default |
| Budgets | Hard limits per task | Some long tasks that would have succeeded | Many tasks hit the limit and then succeed when retried → raise it for that task type |

### Follow-up questions an interviewer may ask

**Q1. How do you stop the agent from leaking your source code?**

<details><summary>Answer</summary>

Remove the exfiltration paths rather than trusting the model to behave:

1. Egress allowlist through a proxy (package registries and the git server only).
2. No credentials in the sandbox that could reach other systems.
3. The agent can write only to its own branch.
4. No tools that send messages, emails or web requests to arbitrary hosts.
5. Secret and data scanning on everything it produces.

Then **test it**: run red-team tasks with injected instructions that try to send code out, and alert on every
blocked egress attempt.
</details>

**Q2. Cost per task tripled after a release. How do you investigate?**

<details><summary>Answer</summary>

Break the cost down from traces: **turns per task × input tokens per turn × price, plus output**. Then compare
before and after.

- **More turns:** a prompt or tool change made the agent explore more, or tests became flaky.
- **More tokens per turn:** a tool started returning much longer output, or compaction stopped triggering.
- **Cache hit rate fell:** something non-stable (a timestamp, a random ID, reordered tools) moved into the start
  of the prompt.

Fix the cause, add the metric to release gates, and set an alert on cost per task per team.
</details>

**Q3. A new model is released. How do you decide whether to switch?**

<details><summary>Answer</summary>

1. Run the internal benchmark with both models on the same tasks, several runs each, because agent results vary.
2. Compare success rate, **cost per successful task**, turns and the tampering and safety metrics.
3. If it wins, roll it out to a share of real tasks behind the gateway (a canary) and watch merge and revert rates
   for a couple of weeks.
4. Re-check prompts: newer models can need less instruction, and some API parameters may change.
</details>

---

**Previous:** [Design 2: Enterprise document Q&A](./02-enterprise-document-qa.md) · **Next:** [Design 4: Document-extraction pipeline](./04-document-extraction-pipeline.md)

**All designs:** [AI system design walkthroughs](./index.md#the-six-designs)
