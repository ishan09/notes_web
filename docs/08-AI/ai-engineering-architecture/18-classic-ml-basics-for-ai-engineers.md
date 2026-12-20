# Classic ML Basics for AI Engineers

> **Before You Start**: [Small classifiers: what, why, when](./01-model-topology-and-inference-economics.md#small-classifiers--what-why-when) explains when a small model beats an LLM and shows the confidence-threshold fallback pattern. This page is the **classic machine learning (ML) toolkit** that AI engineers are still expected to know:
> - metrics for classifiers: precision, recall, F1, ROC-AUC, PR-AUC, and choosing a threshold
> - **calibration**: when a model's probabilities can be trusted
> - splits, leakage, **training–serving skew**, drift and feature stores
> - when **gradient-boosted trees** beat an LLM

**What you will be able to do after this page**

- Read a confusion matrix and explain precision, recall and F1, and why accuracy misleads on rare events.
- Choose a threshold from a precision–recall curve, and check whether scores are calibrated.
- Run a small scikit-learn example that compares [ROC-AUC](../ai-glossary.md#roc-auc-receiver-operating-characteristic--area-under-the-curve) (area under the receiver operating characteristic curve) with PR-AUC (area under the precision-recall curve) on imbalanced data.
- Avoid leakage and training–serving skew, and detect drift.
- Say when gradient-boosted trees beat an LLM.

**How to read this page**: the metric sections build on each other, so read them in order up to the runnable example. The later sections (splits, drift, trees vs LLMs) can be read on their own. Each section starts with a short *In this section* note that says what it covers and when you need it, so you can skip safely. Abbreviations link to the [AI Glossary](../ai-glossary.md) on first use.

---

## Table of Contents

1. [Why this still matters](#why-this-still-matters)
2. [The confusion matrix and its metrics](#the-confusion-matrix-and-its-metrics)
3. [Worked example: 99% accuracy that catches nothing](#worked-example-99-accuracy-that-catches-nothing)
4. [Thresholds, PR curves and ROC curves](#thresholds-pr-curves-and-roc-curves)
5. [Calibration](#calibration)
6. [Runnable example](#runnable-example)
7. [Splits, leakage and training–serving skew](#splits-leakage-and-trainingserving-skew)
8. [Drift and feature stores](#drift-and-feature-stores)
9. [When gradient-boosted trees beat an LLM](#when-gradient-boosted-trees-beat-an-llm)
10. [Anti-patterns](#anti-patterns)
11. [Interview questions](#interview-questions)

---

## Why this still matters

*In this section*: where classic classification problems hide inside LLM systems, and why their metrics apply.

LLM systems are full of classic classification problems, and the same metrics judge them:
- **routers** decide which model to call;
- **guardrails** flag unsafe inputs;
- **judges** score answers as pass or fail;
- **escalation** decides when to hand over to a human;
- **retrieval** decides whether a document is relevant.

A staff engineer is expected to ask "what is the precision at the recall we need?" rather than "what is the
accuracy?". They should also know when a tree model on tabular data is the right answer instead of an LLM.

---

## The confusion matrix and its metrics

*In this section*: the four outcomes of a yes/no prediction (true and false positives and negatives) and the metrics built from them.

For a yes/no decision, for example "is this transaction fraud?", every prediction falls into one of four boxes:

| | Actually yes | Actually no |
|---|---|---|
| **Predicted yes** | True positive (TP; see [confusion matrix](../ai-glossary.md#confusion-matrix-tp-fp-fn-tn)) | False positive (FP): a false alarm |
| **Predicted no** | False negative (FN): a miss | True negative (TN) |

| Metric | Formula | Question it answers | Care most when |
|---|---|---|---|
| **Precision** | TP ÷ (TP + FP) | Of the items we flagged, how many were right? | False alarms are costly (blocking good customers) |
| **Recall** | TP ÷ (TP + FN) | Of the real cases, how many did we catch? | Misses are costly (fraud, safety, medical) |
| **[F1](../ai-glossary.md#f1-score)** | 2 × P × R ÷ (P + R) | One number that balances P and R | You need a single summary and both matter |
| **Accuracy** | (TP + TN) ÷ all | How often are we right overall? | Classes are balanced, and only then |
| **False positive rate** | FP ÷ (FP + TN) | Of the real negatives, how many did we wrongly flag? | Used in ROC curves |

The same words are used for retrieval, in [recall@k](../ai-glossary.md#recall-and-recallk) and precision@k, and
for LLM judges, where the question is "how many real failures does the judge catch?".

---

## Worked example: 99% accuracy that catches nothing

*In this section*: a fraud example that shows why accuracy is the wrong metric on imbalanced data.

**Setup.** 10,000 transactions, of which 100 (1%) are fraud.

**Model A: always says "not fraud".**
Accuracy = 9,900 ÷ 10,000 = **99%**. Recall = 0 ÷ 100 = **0%**. Useless.

**Model B flags 150 transactions, 80 of which are fraud:**

```text
TP = 80   FP = 70   FN = 20   TN = 9,830
Precision = 80 ÷ 150          = 53%    (about half the alerts are real)
Recall    = 80 ÷ 100          = 80%    (it catches 4 in 5 frauds)
F1        = 2 × 0.53 × 0.80 ÷ (0.53 + 0.80) ≈ 0.64
Accuracy  = (80 + 9,830) ÷ 10,000 = 99.1%   (barely different from Model A!)
False positive rate = 70 ÷ 9,900 ≈ 0.7%
```

**Lesson.** With **imbalanced classes**, where one class is rare, accuracy hides everything. Report precision and
recall, or the confusion matrix, and say which errors cost more.

---

## Thresholds, PR curves and ROC curves

*In this section*: how the threshold you choose trades precision for recall, and how the curves show that trade-off.

Most classifiers output a **score** (often a probability) and you choose a **threshold**: flag if the score is at
least t.
- A **lower threshold** catches more (higher recall) but raises more false alarms (lower precision).
- A **higher threshold** does the opposite.

**Choosing the threshold is a business decision.** Start from the error costs. "We must catch at least 80% of
fraud; at that recall, how many good customers do we bother?"

| Curve | Plots | Summary number | Good for | Weakness |
|---|---|---|---|---|
| **PR curve** (precision–recall) | Precision vs recall across thresholds | **PR-AUC** / average precision (area under the PR curve) | **Imbalanced** problems: fraud, safety flags, rare intents | The baseline depends on how common positives are |
| **ROC curve** (receiver operating characteristic) | True positive rate (recall) vs false positive rate | **[ROC-AUC](../ai-glossary.md#roc-auc-receiver-operating-characteristic--area-under-the-curve)** (area under the ROC curve): the chance a random positive scores higher than a random negative | Balanced problems; comparing ranking quality | Can look excellent on imbalanced data while precision is poor |

```mermaid
flowchart LR
    S["Model score per item"] --> T{"Threshold t"}
    T -->|"score ≥ t"| F["Flag: positive"]
    T -->|"score < t"| N["Pass: negative"]
    F --> CM["Confusion matrix at t"]
    N --> CM
    CM --> PR["Precision and recall at t"]
    PR --> SWEEP["Repeat for many t: PR and ROC curves"]
    SWEEP --> PICK["Pick t from business costs"]
```

**Diagram label mapping**

| Diagram label | Meaning in the text |
|---|---|
| Model score per item | The classifier's output, e.g. probability of fraud |
| Threshold t | The cut-off you choose; changing it trades precision against recall |
| Confusion matrix at t | TP, FP, FN, TN counts for that threshold |
| PR and ROC curves | The same counts computed at every threshold, plotted as curves |
| Pick t from business costs | For example: the highest precision that still reaches the recall the business needs |

**The same logic applies to LLM routing.** The [confidence-threshold fallback](./01-model-topology-and-inference-economics.md#small-classifiers--what-why-when)
picks the threshold where the small model's accuracy meets the bar. An LLM judge used as a release gate needs high
**recall on failures**, because its job is to catch them.

---

## Calibration

*In this section*: what it means for a model's probabilities to be trustworthy, and how to check and fix it.

**What.** A model is **[calibrated](../ai-glossary.md#confidence-score--calibration)** when its probabilities
mean what they say. Among items scored 0.8, about 80% are really positive.

**Why it matters.**
- Thresholds, expected-cost calculations and "escalate if confidence < 0.7" rules all assume calibrated scores.
- Many models are **over-confident**, or their scores are useful only for ranking.

**How to check:**
- **Reliability diagram:** group predictions into bins (0–0.1, 0.1–0.2, …) and plot each bin's average predicted
  probability against the share that were really positive. A calibrated model lies on the diagonal.
- **Brier score:** the mean squared difference between predicted probability and outcome (0 or 1). Lower is
  better.

**How to fix:**
- Fit a small mapping on a **separate** calibration set: Platt scaling (a logistic curve) or isotonic regression
  (a flexible, monotonic step function).
- Re-check after every retrain and when traffic drifts.

**And for LLMs?** Claude does not return a confidence score, and a number the model writes about itself
("confidence: 0.9") is usually poorly calibrated. Use computed signals (validation rules, agreement between
models, retrieval scores) or a separate classifier calibrated on labelled data
([Design 4](./11-ai-system-design-walkthroughs/04-document-extraction-pipeline.md)).

---

## Runnable example

*In this section*: a short scikit-learn script, with its real output, that puts the metrics, threshold and calibration together.

Train a gradient-boosted tree on imbalanced data, compare ROC-AUC with PR-AUC, pick a threshold from a recall
target, and check calibration (scikit-learn 1.6 or later):

```python
from sklearn.datasets import make_classification
from sklearn.model_selection import train_test_split
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.calibration import CalibratedClassifierCV
from sklearn.frozen import FrozenEstimator
from sklearn.metrics import (average_precision_score, brier_score_loss, confusion_matrix,
                             precision_recall_curve, roc_auc_score)

# Imbalanced toy data: ~3% positives (think: fraudulent transactions)
X, y = make_classification(n_samples=20_000, n_features=20, n_informative=6,
                           weights=[0.97, 0.03], random_state=0)
X_train, X_rest, y_train, y_rest = train_test_split(X, y, test_size=0.4, stratify=y, random_state=0)
X_cal, X_test, y_cal, y_test = train_test_split(X_rest, y_rest, test_size=0.5, stratify=y_rest, random_state=0)

model = HistGradientBoostingClassifier(random_state=0).fit(X_train, y_train)
p = model.predict_proba(X_test)[:, 1]

print("ROC-AUC:", round(roc_auc_score(y_test, p), 3))
print("PR-AUC (average precision):", round(average_precision_score(y_test, p), 3))

# Pick the threshold with the best precision among those reaching at least 80% recall
prec, rec, thr = precision_recall_curve(y_test, p)
best_prec, best_rec, best_thr = max((pr, r, t) for pr, r, t in zip(prec[:-1], rec[:-1], thr) if r >= 0.80)
print(f"threshold={best_thr:.3f}  precision={best_prec:.2f}  recall={best_rec:.2f}")
print(confusion_matrix(y_test, p >= best_thr))       # [[TN FP] [FN TP]]

# Calibration: fit on a separate set, then compare Brier scores (lower is better)
calibrated = CalibratedClassifierCV(FrozenEstimator(model), method="isotonic").fit(X_cal, y_cal)
print("Brier before:", round(brier_score_loss(y_test, p), 4),
      " after:", round(brier_score_loss(y_test, calibrated.predict_proba(X_test)[:, 1]), 4))
```

**What it printed when this page was written:**

```text
ROC-AUC: 0.89
PR-AUC (average precision): 0.61
threshold=0.011  precision=0.20  recall=0.80
[[3417  443]
 [  28  112]]
Brier before: 0.02  after: 0.0202
```

**Reading it:**
- A ROC-AUC of 0.89 sounds strong. But at 80% recall, only **1 in 5 alerts is real** (precision 0.20): 443
  false alarms for 112 catches. The PR view tells the operational truth.
- Calibration did not help here: the boosted model's probabilities were already about as good. **Measure before
  and after; do not assume.**

---

## Splits, leakage and training–serving skew

*In this section*: how to split data so the test score is honest, and the ways information leaks between splits or from training to serving.

**Splits.**
- **Train** (fit the model), **validation** (tune, pick thresholds) and **test** (final, untouched estimate).
- Split **by entity or time**, not randomly row by row, when rows are related. Examples: all of one customer's
  tickets in the same split; train on January–September and test on October–December.

**Leakage** is information in training that will not exist at prediction time, so offline scores look much better
than production. Classic cases:
- a "refund_issued" feature used to predict "will request a refund";
- near-duplicate documents in both train and test;
- statistics computed on the full dataset before splitting.

**[Training–serving skew](../ai-glossary.md#trainingserving-skew)** is when features are computed differently in
training than in production. The model then sees inputs it was never trained on:

| Cause | Example | Fix |
|---|---|---|
| Two code paths | Training uses a SQL query; serving re-implements it in Python, with a timezone bug | One shared feature definition used by both ([feature store](#drift-and-feature-stores)) |
| Data timing | Training uses end-of-day values; serving has only values as of the request | Point-in-time correct training data |
| Pre-processing drift | Tokenizer or normalisation changed in serving only | Version pre-processing with the model |
| Missing values | Nulls filled with 0 in training, dropped in serving | Same handling, tested by comparing feature distributions |

**LLM versions of the same problems:**
- The eval set's prompt template differs from production's.
- Retrieval in the eval uses a different index version.
- Few-shot examples overlap with test cases.

---

## Drift and feature stores

*In this section*: the kinds of drift after deployment, how to detect them, and what a feature store does.

**Drift** is when the world changes after training.
- **Data drift:** inputs look different, such as a new product line or new phrasing.
- **Concept drift:** the right answer changes, such as a new fraud pattern or a new refund policy.

Detect drift by:
- monitoring input feature distributions;
- monitoring prediction rates, for example the share flagged;
- monitoring outcome metrics when labels arrive.

Respond by retraining on recent data or revising labels.

**Feature store.** A system that stores feature **definitions** and their computed values, and serves the
**same** features to training (historical, point-in-time correct) and to production (low-latency lookups). It
exists mainly to prevent training–serving skew and to let teams reuse features.

| Use one when | Skip it when |
|---|---|
| Several models share features; real-time features are needed; skew has bitten you before | One model, batch predictions, simple features: a well-tested shared library is enough |

---

## When gradient-boosted trees beat an LLM

*In this section*: the tasks where a classic tree model is cheaper, faster and more accurate than an LLM.

**Gradient-boosted trees** build many small decision trees, each correcting the previous ones' errors.
Examples are XGBoost, LightGBM, CatBoost and scikit-learn's HistGradientBoosting. They are often the strongest
choice for **tabular data**.

| Problem | Better choice | Why |
|---|---|---|
| Rows and columns of numbers and categories (fraud, churn, credit risk, demand) | **Boosted trees** | Strong accuracy on tabular data; fast; cheap; explainable with feature importance |
| Free text, documents, conversation | LLM, or a small fine-tuned text model | Language understanding is the hard part |
| Text + tabular (a ticket plus customer history) | **Combine**: LLM or embedding features from the text, fed with the tabular columns into a boosted tree | Each model does what it is good at |
| Millions of predictions per second, under 1 ms | Boosted trees or linear models | LLMs are orders of magnitude slower and costlier |
| Regulated decisions needing explanations | Trees or linear models, with documented features | Easier to explain and audit |

**Interview line:** "If the input is a table, start with gradient-boosted trees as the baseline. Use an LLM for the
language parts, and let the eval decide."

---

## Anti-patterns

*In this section*: common classic-ML mistakes that also appear in LLM systems.

- **Reporting accuracy on imbalanced data.**
- **ROC-AUC alone** for rare-event problems.
- **Thresholds picked by default (0.5)** instead of from error costs.
- **Treating scores as probabilities** without checking calibration.
- **Random splits on related rows**, which leak information between train and test.
- **Re-implementing features for serving** without tests that compare them with training.
- **Using an LLM for a tabular prediction problem** because it is the tool at hand.

---

## Interview questions

*In this section*: questions interviewers ask on this topic. Try to answer each using the sections above before you look anything up.

1. A fraud model has 99% accuracy. Why is that not enough information?
2. Define precision and recall. Which matters more for a safety filter, and for a spam filter on important email?
3. ROC-AUC is 0.89 but the operations team is drowning in false alarms. Explain.
4. How do you choose a classifier's threshold?
5. What is calibration, how do you measure it, and how do you fix it?
6. Give three examples of training–serving skew and how to prevent them.
7. When would you use gradient-boosted trees instead of an LLM?

<details><summary>Short answers</summary>

1. With 1% fraud, "never fraud" scores 99%. You need precision, recall and the confusion matrix.
2. Precision = flagged items that are right; recall = real cases caught. A safety filter usually needs high recall
   (misses are costly); a spam filter on important mail needs high precision (false alarms hide real mail).
3. ROC-AUC measures ranking and can look high on imbalanced data; at the needed recall, precision can still be low,
   as in the example (0.20).
4. From business costs: for example, the highest precision that reaches the required recall, measured on a
   validation set and re-checked on test.
5. Whether predicted probabilities match observed frequencies. Measure with a reliability diagram and the Brier
   score; fix with Platt scaling or isotonic regression on a separate set, and re-check after retraining.
6. Different feature code in training and serving; using data in training that is not available at request time;
   pre-processing changes in one path only. Prevent with shared feature definitions, point-in-time data and tests
   comparing distributions.
7. Tabular inputs, very high throughput or low latency, regulated decisions needing explanations, or as the final
   model on top of text features from an LLM.
</details>

---

## Navigation

**Previous:** [Agent memory design](./17-agent-memory-design.md)

**Related:** [Small classifiers](./01-model-topology-and-inference-economics.md#small-classifiers--what-why-when) · [Evals deep dive: statistics](./09-evals-deep-dive-tools-and-levers.md#step-5--read-the-numbers-honestly) · [Online evals and experiments](./12-online-evals-experiments-and-feedback-loops.md) · [AI glossary](../ai-glossary.md)

---

## Further reading

*In this section*: documentation and guides on the metrics and methods on this page.

**How-to guides**

- [scikit-learn: model evaluation (metrics and scoring)](https://scikit-learn.org/stable/modules/model_evaluation.html)
- [scikit-learn: probability calibration](https://scikit-learn.org/stable/modules/calibration.html)
- [Google ML Crash Course: classification (thresholds, confusion matrix, ROC and AUC)](https://developers.google.com/machine-learning/crash-course/classification)
- [Google: Rules of Machine Learning](https://developers.google.com/machine-learning/guides/rules-of-ml): practical advice including training–serving skew
- [XGBoost documentation](https://xgboost.readthedocs.io/)

**Papers**

- [Sculley et al.: Hidden technical debt in machine learning systems (paper)](https://papers.nips.cc/paper/5656-hidden-technical-debt-in-machine-learning-systems)
- [Saito and Rehmsmeier: The precision-recall plot is more informative than the ROC plot on imbalanced datasets (paper)](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0118432)
- [Grinsztajn et al.: Why do tree-based models still outperform deep learning on tabular data? (paper)](https://arxiv.org/abs/2207.08815)

**Practice**

- Re-run the scikit-learn example with `weights=[0.99, 0.01]` (1% positives instead of 3%) and compare: ROC-AUC usually barely moves while PR-AUC (area under the precision-recall curve) drops.
- Pick a threshold for a classifier you know by writing down the cost of a false positive and of a false negative first, then reading it off the precision-recall curve.
