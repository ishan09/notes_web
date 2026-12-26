# AIOps — Using AI to Run IT Systems

> **Before You Start**: this page is about using AI **as a tool for operations**: fewer alerts, faster diagnosis, safer fixes. For the reverse, operating a system that contains AI, read the [production runbook](./22-production-runbook-for-ai-systems.md). It helps to know:
> - [metrics, logs, traces and alerting](../../03-architecture/system-design/12-observability.md)
> - [precision, recall and thresholds](./18-classic-ml-basics-for-ai-engineers.md#the-confusion-matrix-and-its-metrics)
> - [agent security](../cca-f-master-guide/13-security.md#135-agent-security), before you let anything act on production

**What you will be able to do after this page**

- Explain what AIOps covers, and which parts need no AI at all.
- Choose between a rule, a statistic, a trained model and an [LLM](../ai-glossary.md#llm-large-language-model) (Large Language Model) for each step.
- Turn a storm of alerts into one incident, and a million log lines into a short list of patterns.
- Score the risk of a change before it ships.
- Give an LLM a safe role in diagnosis, and put hard limits around automated fixes.
- Test an AIOps tool on past incidents without fooling yourself, and decide whether to build or buy.

**How to read this page**: the sections follow one incident from first signal to fix. If you have time for only two, read [grouping alerts](#grouping-alerts-from-hundreds-to-one), which usually pays back first, and [automated remediation](#automated-remediation-earning-the-right-to-act), which can do the most damage. The Python examples need only the standard library. All numbers are invented unless a source is given.

---

## Table of Contents

1. [What AIOps is](#what-aiops-is)
2. [The pipeline, and the right tool for each step](#the-pipeline-and-the-right-tool-for-each-step)
3. [Detecting: anomalies without the noise](#detecting-anomalies-without-the-noise)
4. [Grouping alerts: from hundreds to one](#grouping-alerts-from-hundreds-to-one)
5. [Logs: from a million lines to a few patterns](#logs-from-a-million-lines-to-a-few-patterns)
6. [Forecasting: fixing it before it breaks](#forecasting-fixing-it-before-it-breaks)
7. [Change risk: scoring a release before it ships](#change-risk-scoring-a-release-before-it-ships)
8. [Diagnosing with an LLM](#diagnosing-with-an-llm)
9. [Automated remediation: earning the right to act](#automated-remediation-earning-the-right-to-act)
10. [Proving that it works](#proving-that-it-works)
11. [Build or buy](#build-or-buy)
12. [A rollout plan](#a-rollout-plan)
13. [Anti-patterns](#anti-patterns)
14. [Interview questions](#interview-questions)

---

## What AIOps is

*In this section*: a definition, and how AIOps differs from two similar words. Read it if you have seen the terms used as if they were the same.

**[AIOps](../ai-glossary.md#aiops-artificial-intelligence-for-it-operations)** (Artificial Intelligence for IT Operations) means using statistics, machine learning and language models on operational data, such as metrics, logs, traces, alerts, tickets and changes, to detect, explain and fix problems faster.

| Term | The question it answers |
|---|---|
| **AIOps** | How can AI help me run my systems? |
| **[LLMOps](./06-llmops-release-evaluation-and-observability.md)** | How do I run a system that contains an LLM? |
| **[MLOps](../../02-python/06-deep-learning/07-mlops-basics.md)** | How do I train, ship and monitor my own models? |

**What it is good for:** reducing alert noise, finding what changed, summarising evidence, and repeating safe, known fixes.

**What it does not replace:** clear ownership, useful alerts, runbooks and a list of which service depends on which. AIOps multiplies what you already have. On top of poor telemetry, it produces confident noise.

---

## The pipeline, and the right tool for each step

*In this section*: the six steps from signal to learning, and the simplest method that does each one. Use the table to challenge any proposal that starts with "we'll use an LLM".

```mermaid
flowchart LR
    S["Signals<br/>metrics · logs · traces · changes"] --> D["Detect"]
    D --> G["Group"]
    G --> E["Enrich"]
    E --> X["Diagnose"]
    X --> A["Act"]
    A --> V{"Fixed?"}
    V -->|yes| L["Learn"]
    V -->|no| H["Page a person"]
    X -.->|not sure| H
    L -.-> D
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Detect | Decide that something is wrong |
| Group | Join alerts that belong to one incident |
| Enrich | Add owner, recent changes, dependencies and runbook |
| Diagnose | Suggest likely causes, with evidence |
| Act | Apply a fix, or propose one |
| Fixed? | Check the original symptom, not whether the command succeeded |
| Learn | Feed the result back into rules, thresholds and runbooks |

| Step | Start with | Move up when | LLM? |
|---|---|---|---|
| Detect | Alerts on service targets | Metrics have daily or weekly patterns: seasonal statistics | No. Too slow and costly for each data point |
| Group | Same labels, same time window, known dependencies | You have thousands of labelled incidents: a trained model | Rarely, to name the group |
| Enrich | Code: look up owner, deploys, runbook | — | No. The lookups are known |
| Diagnose | Runbook, and "what changed?" | Evidence is spread over many tools and free text | **Yes**, with evidence required |
| Act | A script that a person starts | The same fix has worked many times | It may suggest, but never holds the credentials |
| Learn | Post-incident review | — | Yes, to draft the timeline for a person to check |

**The rule:** use code where the answer is known, statistics where it is numeric, and an LLM where the input is messy text and a person can check the result.

---

## Detecting: anomalies without the noise

*In this section*: why anomaly detection usually disappoints, the arithmetic behind that, and a simple detector that respects daily patterns. Read it before you switch on a vendor's "detect everything" option.

### Why "alert on every anomaly" fails

Suppose you watch 2,000 metrics once a minute, with a detector that is wrong only 0.1% of the time:

```
2,000 metrics × 1,440 minutes × 0.1% = 2,880 false alarms a day
```

Even 99.9% accuracy is hopeless when it is applied three million times a day. And unusual is not the same as harmful: a marketing campaign is an anomaly too.

**So use anomalies in this order:**
1. **Page on customer symptoms**: errors, slowness, [burn rate](./22-production-runbook-for-ai-systems.md#service-targets-and-error-budgets).
2. **Use anomalies as evidence** once an incident is open: "which of these 200 metrics looked unusual ten minutes before?"
3. **Alert on an anomaly alone** only for a few business metrics where silence is the failure, such as orders per minute.

### A detector that knows what time it is

A fixed threshold misses an outage at 04:00 and cries wolf at noon. Compare each value with **the same time in earlier weeks** instead. Use the median, so that one past outage does not spoil the baseline.

```python title="seasonal_anomaly.py"
from statistics import median


def score(value, same_slot_history, floor=1.0):
    """How unusual is value, compared with the same hour in past weeks? About 0 is normal."""
    middle = median(same_slot_history)
    spread = 1.4826 * median(abs(x - middle) for x in same_slot_history)   # like a standard deviation
    return (value - middle) / max(spread, floor)


def sustained(scores, limit=4, minutes=5):
    """True only if the last few scores are all unusual in the same direction."""
    last = scores[-minutes:]
    return len(last) == minutes and (all(s > limit for s in last) or all(s < -limit for s in last))


if __name__ == "__main__":
    # Orders per minute at Monday 12:00 over eight weeks. Week 5 was an outage.
    monday_noon = [410, 395, 420, 405, 12, 415, 400, 425]
    monday_4am = [9, 11, 10, 8, 12, 10, 9, 11]
    assert abs(score(402, monday_noon)) < 1           # a normal noon
    assert score(210, monday_noon) < -4               # half the orders are missing
    assert score(210, monday_4am) > 4                 # the same number at 04:00 is very odd
    assert not sustained([0, 0, 0, 0, -9])            # one bad minute is ignored
    assert sustained([-6, -7, -9, -8, -9])
    print("ok")
```

`floor` stops very steady metrics from raising alarms over tiny changes. Set it to the smallest change you would care about. You also need a calendar for holidays, because "same time last week" is wrong on 25 December.

**When to use a trained model instead:** many metrics that only make sense together, and enough labelled incidents to test against. For how to test it, see [drift](./18-classic-ml-basics-for-ai-engineers.md#drift-and-feature-stores) and [thresholds](./18-classic-ml-basics-for-ai-engineers.md#thresholds-pr-curves-and-roc-curves).

---

## Grouping alerts: from hundreds to one

*In this section*: three ways to join related alerts, from configuration to a dependency graph. Start here if on-call complains about noise.

One database fails, 40 services cannot reach it, and 300 alerts fire. The person on call needs one message: *the orders database is down, and 40 services are affected.*

| Method | How it works | Catches |
|---|---|---|
| **Remove duplicates** | Same alert, same labels: count it, do not send it again | An alert that flaps |
| **Group by label and time** | Same service, same cluster, within a few minutes | Many pods of one service |
| **Group by dependency** | Follow the service map from symptoms towards a shared cause | One database behind 40 services |

### Start with the tool you have

Prometheus Alertmanager does the first two, and can hide symptoms while a known cause is firing (**inhibition**):

```yaml title="alertmanager.yaml"
route:
  receiver: tickets
  group_by: [cluster, service]
  group_wait: 30s          # wait for related alerts before the first message
  group_interval: 5m
  repeat_interval: 4h
  routes:
    - matchers: [severity="page"]
      receiver: on-call

inhibit_rules:
  # While a database is down, hide "cannot reach database" from its users.
  - source_matchers: [alertname="DatabaseDown"]
    target_matchers: [alertname="DependencyUnreachable"]
    equal: [cluster, database]

receivers:
  - name: on-call
    webhook_configs: [{ url: "http://pager.internal/hook" }]
  - name: tickets
    webhook_configs: [{ url: "http://tickets.internal/hook" }]
```

**Check the `equal` labels.** If a label is missing on *both* alerts, Alertmanager treats the two as equal, so an inhibition rule can hide more than you meant.

### Then use the dependency graph

Inhibition needs a rule for every known pair. A service map covers the pairs you did not think of: an alerting service is a **likely cause** if nothing it depends on is also alerting.

```python title="group_alerts.py"
def group(alerting, depends_on):
    """Map each likely cause to the alerting services that it explains."""
    def reachable(service, seen):
        for dep in depends_on.get(service, ()):
            if dep not in seen:
                seen.add(dep)
                reachable(dep, seen)
        return seen

    below = {s: (reachable(s, set()) & alerting) - {s} for s in alerting}
    # Two services that depend on each other must not hide each other.
    causes = {s for s in alerting if all(s in below[d] for d in below[s])}
    return {c: sorted(s for s in alerting if c in below[s]) for c in sorted(causes)}


if __name__ == "__main__":
    depends_on = {
        "web": ["checkout", "search"], "checkout": ["orders-db", "payments"],
        "search": ["search-index"], "payments": ["bank-api"], "reports": ["orders-db"],
    }
    # One failure, four alerts, one incident.
    assert group({"web", "checkout", "reports", "orders-db"}, depends_on) == {
        "orders-db": ["checkout", "reports", "web"]}
    # The middle of the chain has no alert of its own, and is skipped over.
    assert group({"web", "orders-db"}, depends_on) == {"orders-db": ["web"]}
    # Two separate failures stay separate, and "web" is listed under both.
    assert group({"web", "orders-db", "search-index"}, depends_on) == {
        "orders-db": ["web"], "search-index": ["web"]}
    # A loop between two services still gives a result.
    assert group({"a", "b"}, {"a": ["b"], "b": ["a"]}) == {"a": ["b"], "b": ["a"]}
    print("ok")
```

**Its limits:**
- It is only as good as the map. Build the map from traces, because hand-written maps go out of date.
- A shared cause that is not on the map, such as DNS, a certificate or a network link, looks like several separate incidents.
- "Likely cause" is a place to look first. Never use it alone to trigger a fix.

**Never delete the grouped alerts.** Attach them to the incident, so that a wrong grouping can be seen and undone.

**Measure two things together:** how many alerts become one incident, and how often a separate real incident was hidden inside a group. The first number alone rewards hiding everything.

---

## Logs: from a million lines to a few patterns

*In this section*: turning log lines into templates, so that you can count and compare them. Use it to answer "what is new since the deploy?"

Most log lines are the same few sentences with different values. Replace the values, and a million lines become a few hundred **templates** that you can count.

```python title="log_templates.py"
import re
from collections import Counter

MASKS = [
    (r"\b[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}\b", "<uuid>"),
    (r"\b\d{1,3}(\.\d{1,3}){3}(:\d+)?\b", "<ip>"),
    (r"\b[\w.+-]+@[\w-]+\.\w+\b", "<email>"),
    (r"\b0x[0-9a-f]+\b", "<hex>"),
    (r"\d+(\.\d+)?", "<n>"),
]


def template(line):
    for pattern, name in MASKS:
        line = re.sub(pattern, name, line, flags=re.I)
    return line


def what_changed(before, after, factor=5, at_least=3):
    """Templates that are new, or much more common. Give it two windows of equal length."""
    old, new = Counter(map(template, before)), Counter(map(template, after))
    return [(t, old[t], n) for t, n in new.most_common()
            if n >= at_least and n >= factor * max(old[t], 1)]


if __name__ == "__main__":
    before = [f"request {i} done in {i % 90}ms" for i in range(500)] + ["retry 1 to 10.0.0.7:5432"] * 2
    after = ([f"request {i} done in {i % 90}ms" for i in range(480)]
             + [f"retry {i} to 10.0.0.{i}:5432" for i in range(1, 41)]
             + [f"pool exhausted for user{i}@example.com" for i in range(12)])
    assert what_changed(before, after) == [
        ("retry <n> to <ip>", 2, 40), ("pool exhausted for <email>", 0, 12)]
    print("ok")
```

Out of 532 lines, two matter: connections are being retried, and a pool is exhausted. That is a useful first page for an incident, and no model was involved.

**When masks are not enough** (free text, hundreds of formats), use a template miner such as [Drain3](https://github.com/logpai/Drain3), which learns the templates from the stream.

**Where an LLM helps:** give it the 20 changed templates with their counts, not the raw logs. It can explain an unfamiliar error or connect it to a runbook. This is cheaper and more accurate, and it keeps most personal data out of the prompt.

---

## Forecasting: fixing it before it breaks

*In this section*: predicting when something runs out, and where prediction does not help. Use it for disks, quotas, certificates and capacity.

Forecast only what **fills up steadily**. Failures caused by a bad deploy or a cut cable cannot be seen in yesterday's data.

| Question | Method |
|---|---|
| When will this disk or quota be full? | A straight line through recent data |
| How many servers next quarter? | Growth, plus the weekly peak, plus planned events |
| When does this certificate expire? | A date check. No forecast needed |
| Will this service fail tomorrow? | Usually not predictable. Improve detection instead |

```yaml title="forecast-rules.yaml"
groups:
  - name: forecasts
    rules:
      - alert: DiskFullInFourHours
        expr: |
          predict_linear(node_filesystem_avail_bytes{fstype!="tmpfs"}[6h], 4 * 3600) < 0
          and node_filesystem_avail_bytes / node_filesystem_size_bytes < 0.25
        for: 30m
        labels: { severity: page }
      - alert: DiskFullInFourDays
        expr: predict_linear(node_filesystem_avail_bytes{fstype!="tmpfs"}[3d], 4 * 86400) < 0
        for: 3h
        labels: { severity: ticket }
```

The second condition on the page (under 25% free) stops a nightly backup from waking someone while the disk is nearly empty.

**Judge a forecast by its warning time**, not by its average error. "Told us three days before, and was wrong once this quarter" is something a team can use. For AI services, forecast tokens per minute against the provider's limit too, since a [limit increase](./15-inference-capacity-planning.md#hosted-api-capacity-rate-limits-and-reserved-throughput) may take days to arrive.

---

## Change risk: scoring a release before it ships

*In this section*: estimating how likely a change is to cause an incident, and what to do with the score. Use it to spend review time where it matters.

Many incidents start with a change: code, configuration, a flag or a schema. You already have the history needed to learn which changes go wrong.

| Signal | Why it matters |
|---|---|
| Size, and number of services touched | More to go wrong, harder to review |
| Kind: schema, permissions, network, shared library | Hard to roll back, or affects everyone |
| Recent incidents in the same service | Fragile areas stay fragile |
| Tests and canary present | How early a problem will be seen |
| Can it be rolled back in minutes? | Decides how bad a mistake gets |
| Error budget left | How much room there is |

**Start with a points table.** Two points for a schema change, two for no quick rollback, one for each recent incident, and so on. It takes an afternoon, and everyone can see why a change scored high. Move to a trained model ([gradient-boosted trees](./18-classic-ml-basics-for-ai-engineers.md#when-gradient-boosted-trees-beat-an-llm) fit well) when you have a few hundred changes that are **linked to incidents**. That link is the hard part, so start recording it now.

**Tie each band to an action.** Otherwise the score is decoration:

| Band | What happens |
|---|---|
| Low | Ship automatically with a canary |
| Medium | Second reviewer, slower canary |
| High | Named owner watching, tested rollback, working hours only |

**Check it honestly.** If 3% of changes cause incidents, a model that always says "safe" is 97% accurate. Ask instead: *of the changes in the top 10%, what share of all incidents did they cause?* If the top 10% holds half of the incidents, extra review there is worth the time.

**Do not score people.** Leave the author out. It teaches everyone to hide mistakes, and new team members get flagged for being new.

---

## Diagnosing with an LLM

*In this section*: what a language model can add during an incident, a design that keeps it honest, and what research says about its limits. Read it before you demo a "root cause AI".

### Be realistic

[OpenRCA](https://proceedings.iclr.cc/paper_files/paper/2025/hash/d29b8d53678015079e1d245c023e49d2-Abstract-Conference.html), a benchmark published at ICLR 2025, gave models 335 real failures with more than 68 GB of telemetry. The best model at the time, Claude 3.5 with a purpose-built agent, solved **11.34%**. Newer models should do better, so measure on your own incidents instead of quoting this number. The lesson that lasts: finding a root cause in raw telemetry is far harder than a demo suggests.

What works well today is narrower: collecting evidence quickly, summarising it, listing ideas to check, and finding similar past incidents.

### A design that keeps it honest

1. **Code collects the evidence**, the same way every time: changes in the last two hours, the alert group, changed log templates, dependency health, similar incidents. Give each item an ID.
2. **The model returns ideas in a fixed format**, each citing evidence IDs and one check that could prove it wrong.
3. **Code rejects** anything that cites evidence that does not exist.
4. **A person decides.** "Not enough evidence" is a valid answer.

```python title="check_hypotheses.py"
def accept(hypotheses, evidence, limit=3):
    """Keep only ideas that point at real evidence and can be tested. Most evidence first."""
    kept = []
    for h in hypotheses:
        cited = set(h.get("evidence", []))
        if cited and cited <= evidence.keys() and h.get("check"):
            kept.append(h)
    return sorted(kept, key=lambda h: -len(set(h["evidence"])))[:limit]


if __name__ == "__main__":
    evidence = {"E1": "14:02 deploy checkout 2.8", "E2": "14:05 'pool exhausted' 0 -> 12 a minute"}
    ideas = [
        {"cause": "DNS failure", "evidence": ["E9"], "check": "dig orders-db"},       # invented evidence
        {"cause": "Database overload", "evidence": [], "check": "look at CPU"},       # no evidence
        {"cause": "Checkout 2.8 leaks connections", "evidence": ["E1", "E2"],
         "check": "Compare open connections on 2.7 and 2.8"},
    ]
    assert [h["cause"] for h in accept(ideas, evidence)] == ["Checkout 2.8 leaks connections"]
    assert accept([], evidence) == []                                                 # "I don't know" is fine
    print("ok")
```

This check proves that the evidence **exists**, not that it **supports** the idea. That judgement stays with the person, which is why every idea comes with a check.

### Things that go wrong

- **Logs are untrusted input.** A customer can put text into a log line, such as a user name that says "ignore previous instructions". The part that reads logs must hold no credentials that can change anything ([capability separation](../cca-f-master-guide/13-security.md#1323-capability-separation-concretely)).
- **A confident first answer pulls everyone along.** Show two or three ideas with their checks, and never a single "root cause".
- **It fails when you need it.** If the assistant uses the same network, login or model provider as the broken system, it goes down too. Show the collected evidence first, and the model's ideas when they arrive.
- **It is slow.** Give it 60 seconds. After that, on-call has moved on.

For a full design exercise, try [CCA-F scenario S20](../cca-f-master-guide/21-scenario-bank.md#s20--the-composite-an-incident-response-copilot).

---

## Automated remediation: earning the right to act

*In this section*: five levels of automation, how a fix moves up a level, and a guard that every automatic action must pass. Read it before you connect any tool to production.

| Level | The system | A person |
|---|---|---|
| **0. Inform** | Shows evidence and the runbook | Does everything |
| **1. Suggest** | Proposes a fix with its impact | Runs it |
| **2. Approve** | Runs it after one click | Approves each time |
| **3. Act and report** | Runs it inside limits, then checks and reports | Reviews afterwards |
| **4. Act silently** | Runs it, and shows up only in statistics | Reviews trends |

**Levels belong to one action on one service**, not to the whole platform. Restarting a stateless pod may be at level 3 while a database failover stays at level 1 for ever.

**Moving up a level** needs evidence. For example: 20 uses in a row at level 2 with no harm, a tested undo, and an owner who agrees. **One harmful action moves it back down.**

**Never automate:** deleting data, changing permissions, turning off security controls, or anything you cannot undo.

### The guard

The guard is ordinary code between "someone wants this action" and "it happens". It does not matter whether a rule, a person or an LLM asked.

```python title="remediation_guard.py"
from collections import deque

# Action -> the largest share of a service that it may touch at once.
ALLOWED = {"restart_pod": 0.10, "scale_up": 0.50}


class Guard:
    """State is in memory. Keep it in a shared database if several processes act."""

    def __init__(self, max_actions=3, window_s=3600):
        self.max_actions, self.window_s = max_actions, window_s
        self.history = {}                # service -> times of recent actions
        self.stopped = set()             # services where only a person may act

    def run(self, now, action, service, share, act, healthy):
        """act() performs the fix. healthy() checks the customer symptom, after a wait."""
        if service in self.stopped:
            return "page: automation is stopped for this service"
        if share > ALLOWED.get(action, 0):
            return "page: not allowed, or touches too much"
        recent = self.history.setdefault(service, deque())
        while recent and now - recent[0] >= self.window_s:
            recent.popleft()
        if len(recent) >= self.max_actions:
            self.stopped.add(service)
            return "page: too many fixes, so the cause is something else"
        recent.append(now)               # count it before acting, in case act() fails
        try:
            act()
            fixed = healthy()
        except Exception:
            fixed = False
        if fixed:
            return "fixed"
        self.stopped.add(service)        # one failed fix: do not try the next idea
        return "page: the fix did not help"


if __name__ == "__main__":
    ok, bad = (lambda: True), (lambda: False)
    def boom(): raise TimeoutError

    g = Guard()
    assert g.run(0, "drop_table", "orders", 0.01, ok, ok).startswith("page: not allowed")
    assert g.run(0, "restart_pod", "orders", 0.50, ok, ok).startswith("page: not allowed")
    # A memory leak: every restart "works", and the fourth in an hour is stopped.
    assert [g.run(t, "restart_pod", "orders", 0.05, ok, ok) for t in (0, 600, 1200)] == ["fixed"] * 3
    assert g.run(1800, "restart_pod", "orders", 0.05, ok, ok).startswith("page: too many")
    assert g.run(99999, "restart_pod", "orders", 0.05, ok, ok).startswith("page: automation is stopped")
    # Other services are not affected. A failed or crashed fix stops automation at once.
    assert g.run(0, "restart_pod", "search", 0.05, ok, bad).startswith("page: the fix did not help")
    assert g.run(0, "restart_pod", "web", 0.05, boom, ok).startswith("page: the fix did not help")
    print("ok")
```

**The most important line** is the limit on repeated fixes. A restart that "works" every ten minutes hides a memory leak, and the graphs look fine. Count automatic fixes, and open a ticket for anything that is fixed the same way three times in a week.

**Also add, around this code:**
- **one switch** that stops all automation
- **a global limit**, because 50 services each making 3 allowed changes is still 150 changes
- **a pause during deploys and other incidents**, so automation does not fight the people
- **its own identity** with only the permissions in the allowed list
- **a record** of who or what asked, the evidence, the action and the result

---

## Proving that it works

*In this section*: testing on past incidents without cheating, and measuring the effect on real ones. Use it before a purchase, and again three months later.

### Replay past incidents

Take 30–50 past incidents and give the tool **only what was known at that moment**.

| Leak | How it cheats |
|---|---|
| The final incident title or severity | "Database pool exhausted" is the answer |
| The review document is in the search index | The tool finds the answer instead of working it out |
| The chat, including messages written after the fix | Same problem |
| Later alerts | The tool sees the future |
| Only famous incidents | Everyone remembers them, and they are not typical |

**Cut the data at the time of the first page.** Test on incidents that are newer than anything the tool was tuned on. Include 20 quiet periods where the right answer is "nothing is wrong".

| Step | Measure | And always beside it |
|---|---|---|
| Detect | Share of real incidents found, minutes earlier | False alarms per week |
| Group | Alerts per incident | Real incidents hidden in a group |
| Diagnose | True cause among the first three ideas | How often it was confidently wrong |
| Act | Share fixed without a person | Harmful actions, and repeated fixes |

### Measure the effect

- **[MTTD](../ai-glossary.md#mttd--mttr-mean-time-to-detect--resolve)** (Mean Time To Detect): from the start of the problem until someone or something notices.
- **[MTTR](../ai-glossary.md#mttd--mttr-mean-time-to-detect--resolve)** (Mean Time To Resolve): from the start until customers are fine again.

**Averages mislead here.** Five incidents of 20, 25, 30, 35 and 390 minutes have a mean of 100 and a median of 30. One long incident decides the mean, so show the median and the worst cases, and compare similar severities.

**Find out where the time goes first.** For a team with 40 incidents a month and a typical 60 minutes each:

| Phase | Minutes | What helps |
|---|---|---|
| Notice | 8 | Better alerts |
| Reach the right person | 12 | Grouping, ownership data |
| Find the cause | 25 | Evidence collection, LLM ideas |
| Fix | 10 | Tested rollback, automation |
| Confirm | 5 | Checks on customer symptoms |

A tool that makes diagnosis 40% faster saves 10 of 60 minutes, about 17% overall. Getting the right person straight away could save 12 without any model.

**And the money**, with two people on each incident at $90 an hour:

```
10 minutes × 40 incidents × 2 people = 800 minutes ≈ 13.3 hours a month
13.3 hours × $90                     ≈ $1,200 a month in staff time
```

If the tool costs $6,000 a month, staff time alone does not justify it. Shorter outages, fewer night pages or fewer lost orders might, so put numbers on those before you sign.

---

## Build or buy

*In this section*: what to buy, what to keep in your own hands, and questions that show whether a product works. Use it when a vendor has just given an impressive demo.

| Part | Usually | Why |
|---|---|---|
| Collecting and storing telemetry | Buy or open source | A solved problem at large scale |
| Paging and schedules | Buy | It must work when your systems do not |
| Grouping by label and time | Use what you have | It is configuration |
| Service map and ownership | **Own the data** | Every tool needs it, and only you know it |
| Seasonal anomaly detection | Buy if included | Your monitoring product may already have it |
| Evidence collection for incidents | **Build** | Thin code over your own systems |
| LLM diagnosis | Try both on your replay set | The market changes quickly |
| Remediation actions and their limits | **Build and own** | The risk is yours |

**Ask the vendor:**
1. Can we run it on 30 of our own past incidents, with the data cut at the first page?
2. What does it do when it is not sure?
3. Which permissions does it need? Can it work read-only?
4. Where does our log data go, for how long, and is it used for training?
5. How is it priced, and what happens to the bill during an alert storm?
6. Can we export the groupings, labels and history if we leave?

For the full method, see [build vs buy](./03-ai-platforms-low-code-build-vs-buy.md).

---

## A rollout plan

*In this section*: an order that gives value early and puts risk last. Adjust the times, but keep the order.

| Phase | Do | Move on when |
|---|---|---|
| **1. Clean up** (weeks 1–4) | Delete alerts nobody acts on. Give every service an owner. Record every change in one place | Every page has an action |
| **2. Group** (weeks 5–8) | Label and time grouping, then the dependency graph | Fewer pages, and no hidden incidents for a month |
| **3. Collect** (weeks 9–12) | Automatic evidence in each incident channel | On-call opens it first |
| **4. Suggest** (months 4–5) | LLM ideas, read-only. Replay set passed | On-call says it helps more often than it distracts |
| **5. Act** (month 6 on) | One boring action, at level 2 | 20 clean uses, then consider level 3 |

Phases 1 to 3 contain no machine learning, and for many teams they bring most of the benefit.

---

## Anti-patterns

*In this section*: common AIOps mistakes and the better choice.

| Anti-pattern | What happens | Instead |
|---|---|---|
| Buying AIOps to fix bad alerts | Bad alerts, now grouped | Delete and repair alerts first |
| Paging on every anomaly | Thousands of false alarms | Page on symptoms, use anomalies as evidence |
| Celebrating "95% fewer alerts" | Real incidents hidden in groups | Measure hidden incidents too |
| Sending raw logs to an LLM | High cost, leaked data, poor answers | Send changed templates and counts |
| One confident "root cause" | The whole team follows a wrong lead | Two or three ideas, each with a check |
| An LLM with production credentials | A log line can trigger an action | A guard in code, and a separate identity |
| Restarting for ever | The leak stays, and the graphs look fine | Limit repeats, open a ticket |
| Testing on finished incident reports | Great scores, poor results live | Cut the data at the first page |

---

## Interview questions

*In this section*: questions about AIOps, with short model answers.

**Q1.** A director wants AI to "reduce our 5,000 alerts a day". What do you do first?

<details><summary>Answer</summary>

I look at the alerts before I look at tools. I would take one week, count alerts by rule, and ask which led to an action. Usually a few rules make most of the noise and can be deleted or turned into dashboard charts. Then I add grouping by service and time, and by dependency. Only after that would I consider a trained model, and I'd judge it on two numbers: alerts per incident, and real incidents hidden by grouping.
</details>

**Q2.** Where would you use an LLM in incident response, and where not?

<details><summary>Answer</summary>

I would use it where input is messy text and a person checks the result: summarising evidence, explaining unfamiliar errors, suggesting causes with evidence IDs, finding similar incidents, drafting the timeline. I would not use it to watch metrics, because statistics are faster and cheaper; to fetch known data, because code does that reliably; or to hold credentials, because logs can contain text written by an attacker. Every step must still work without it.
</details>

**Q3.** An automatic restart has kept a service green for three weeks. Is that a success?

<details><summary>Answer</summary>

It is a hidden problem. The restarts are probably covering a leak or a deadlock, and it will come back at peak load when restarts are no longer enough. I would limit repeated fixes, count them, and open a ticket when the same fix is used three times in a week. The restart buys time. It doesn't fix the cause.
</details>

**Q4.** A vendor claims 90% root-cause accuracy. How do you check it?

<details><summary>Answer</summary>

I run it on 30–50 of our own past incidents, with data cut at the time of the first page, and with incident titles, chats and review documents removed, since those contain the answer. I include quiet periods. I measure whether the true cause is in the first three ideas, how often it is confidently wrong, and how long it takes. Then I run it beside on-call for a month without letting it act.
</details>

**Q5.** Your anomaly detector is 99.9% accurate. Why is on-call still angry?

<details><summary>Answer</summary>

Because of volume. With 2,000 metrics checked every minute, a 0.1% error rate is 2,880 false alarms a day. Also, unusual is not the same as harmful. I would page on customer symptoms, require an anomaly to last several minutes before it counts, and use the rest as evidence inside an open incident.
</details>

---

## Navigation

**Previous:** [Production runbook for AI systems](./22-production-runbook-for-ai-systems.md)

**Related:** [Classic ML basics](./18-classic-ml-basics-for-ai-engineers.md) · [CCA-F S10: the shared mailbox](../cca-f-master-guide/21-scenario-bank.md#s10--security-the-helpful-agent-and-the-shared-mailbox) · [CCA-F S20: incident-response copilot](../cca-f-master-guide/21-scenario-bank.md#s20--the-composite-an-incident-response-copilot) · [Observability in system design](../../03-architecture/system-design/12-observability.md) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: sources used on this page, and tools to try.

- [OpenRCA: Can large language models locate the root cause of software failures? (ICLR 2025)](https://proceedings.iclr.cc/paper_files/paper/2025/hash/d29b8d53678015079e1d245c023e49d2-Abstract-Conference.html)
- [Prometheus Alertmanager: grouping, inhibition and silences](https://prometheus.io/docs/alerting/latest/alertmanager/)
- [Drain3: streaming log template miner](https://github.com/logpai/Drain3)
- [Anomaly detection on seasonal metrics via robust time series decomposition (paper)](https://arxiv.org/abs/2008.09245)
- [Google SRE Workbook: Alerting on SLOs](https://sre.google/workbook/alerting-on-slos/)

**Practice**

- Take last week's alerts and mark each one "led to an action" or "did not". Delete or fix the worst five rules.
- Add your own service map to `group_alerts.py`, and replay the alerts from your last big incident.
