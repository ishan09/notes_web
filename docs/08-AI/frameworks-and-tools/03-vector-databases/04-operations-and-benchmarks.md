# Vector Databases 4: Operations and Benchmarks

> **Before You Start**: this page is about running vector search for real users: measuring it, sizing it, changing it and restoring it. You should have read [pgvector how-to](./02-pgvector-how-to.md) or [Qdrant how-to](./03-qdrant-how-to.md). It helps to know:
> - [recall](../../ai-glossary.md#recall-and-recallk): here, the share of the true nearest rows that an index finds
> - [p50 and p95](../../ai-glossary.md#p50--p95--p99-percentiles): the time that 50% or 95% of requests stay under

**What you will be able to do after this page**

- Measure recall, speed and throughput on your own data, with scripts that you can defend.
- Choose `ef_search` from a table, not from a blog post.
- Show the difference between "the index works" and "the results are useful".
- Estimate memory before you buy it, and check the estimate.
- Change the embedding model while people search and edit.
- Restore a backup, and know how long that takes.
- Notice in production that search got worse, before a customer does.

**How to read this page**: read [two questions, not one](#two-questions-not-one) and [the results](#the-results) first. The scripts are complete, and they are folded so that you can skip them. If something is wrong today, go to [watching it in production](#watching-it-in-production).

**Tested with** (December 2026): PostgreSQL 17.12 with pgvector 1.0.0, Qdrant 1.21.0, `psycopg` 3.3.10, `qdrant-client` 1.21.0, `fastembed` 0.10.0, `numpy` 2.5.5 and Python 3.13.

---

## Table of Contents

1. [Two questions, not one](#two-questions-not-one)
2. [The benchmark: 100,000 real vectors](#the-benchmark-100000-real-vectors)
3. [The results](#the-results)
4. [What the results teach](#what-the-results-teach)
5. [Choosing ef_search](#choosing-ef_search)
6. [Are the results useful?](#are-the-results-useful)
7. [How much memory?](#how-much-memory)
8. [Changing the embedding model](#changing-the-embedding-model)
9. [Many tenants](#many-tenants)
10. [Backup and restore](#backup-and-restore)
11. [Watching it in production](#watching-it-in-production)
12. [When it gets slow](#when-it-gets-slow)
13. [Before you go live](#before-you-go-live)
14. [Common mistakes](#common-mistakes)
15. [Interview questions](#interview-questions)

---

## Two questions, not one

*In this section*: "is search good?" hides two questions. They have different tests and different fixes.

```mermaid
flowchart LR
    Q["Question"] --> M["Embedding model"]
    M --> I["Index"]
    I --> R["Ten results"]
    M --> X["Exact search"]
    X --> C1["Index recall"]
    R --> C1
    R --> C2["Relevance"]
    P["Answers marked by people"] --> C2
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Index | Looks at a part of the data, so it is fast and can miss rows |
| Exact search | Compares every row. Slow, and always right about distance |
| Index recall | Did the index find the same rows as the exact search? You need no people for this |
| Relevance | Are these rows an answer to the question? You need people, or a trusted judge, to say so |

| | Index recall | Relevance |
|---|---|---|
| **A bad value means** | The index skips too much | The model, the chunks or the search method are wrong |
| **You fix it with** | `ef_search`, a rebuild, a better filter | A better model, better chunks, [hybrid search](../../ai-glossary.md#hybrid-search), a [reranker](../../ai-glossary.md#reranker--reranking) |
| **How often to check** | Every day, automatically | At each change of model, chunks or ranking |

**An index can have perfect recall and useless results.** It then finds, very exactly, the rows that a weak model put nearest. So never show a recall number as proof of quality.

---

## The benchmark: 100,000 real vectors

*In this section*: the data, the rules and the scripts. Run them on your own vectors, because that result matters more than ours.

**The data** is public: [100,000 texts from DBpedia](https://huggingface.co/datasets/Qdrant/dbpedia-entities-openai3-text-embedding-3-small-1536-100K), already turned into vectors of 1,536 numbers by an OpenAI model. You pay for no embeddings.

**The rules**, which make a benchmark worth reading:

1. **Real vectors.** Random ones have no groups, and give misleading recall.
2. **Questions that are not in the index.** We keep 500 vectors out. A question that finds *itself* is too easy.
3. **The truth comes from an exact search**, calculated separately in NumPy.
4. **Recall beside every speed.** A speed without its recall says nothing.
5. **Warm up first**, then measure one client alone, and then eight at once.
6. **Print the query plan.** Otherwise you may measure something else. (We did. See [below](#what-the-results-teach).)

```bash
pip install "psycopg[binary,pool]" pgvector "qdrant-client[fastembed]" numpy huggingface_hub pyarrow
docker run -d --rm --name bench-pg --shm-size=2g -p 5432:5432 -e POSTGRES_PASSWORD=local \
  pgvector/pgvector:1.0.0-pg17 -c shared_buffers=1GB
docker run -d --rm --name bench-qdrant -p 6333:6333 -p 6334:6334 qdrant/qdrant:v1.21.0

export DATABASE_URL=postgresql://postgres:local@localhost:5432/postgres
export QDRANT_URL=http://localhost:6333 QDRANT_GRPC_PORT=6334

python download.py                    # once, 1.7 GB
BENCH_ROWS=5000 python bench_pgvector.py     # a short trial: does everything run? (Ignore its numbers)
python bench_pgvector.py              # then the real one, about 10 minutes
python bench_qdrant.py                # about 3 minutes. Never run both at the same time
```

> **Careful:** the scripts drop and create tables called `items`, `items_plain`, `papers` and `notes`, and collections called `items` and `papers`. Use empty test servers.

<details>
<summary><b>download.py</b> and <b>measure.py</b>: the data, the truth and the clock</summary>

```python title="download.py"
"""Download 100,000 real vectors (1.7 GB) and save them as one file (0.6 GB)."""
import numpy as np
import pyarrow.parquet as pq
from huggingface_hub import hf_hub_download

REPO = "Qdrant/dbpedia-entities-openai3-text-embedding-3-small-1536-100K"
COLUMN = "text-embedding-3-small-1536-embedding"

parts = []
for number in range(4):
    path = hf_hub_download(REPO, f"data/train-0000{number}-of-00004.parquet", repo_type="dataset")
    for batch in pq.ParquetFile(path).iter_batches(2_000, columns=[COLUMN]):
        flat = batch.column(0).flatten().to_numpy()
        parts.append(flat.astype("float32").reshape(-1, 1536))
np.save("dbpedia.npy", np.concatenate(parts))
```

```python title="measure.py"
"""The part of the benchmark that is the same for every database."""
import os
import time
from concurrent.futures import ThreadPoolExecutor

import numpy as np

K, QUESTIONS = 10, 500
ROWS = int(os.environ.get("BENCH_ROWS", 99_000))

everything = np.load(os.environ.get("BENCH_FILE", "dbpedia.npy"), mmap_mode="r")
vectors = np.array(everything[:ROWS])
questions = np.array(everything[-QUESTIONS:])          # never put into the index
groups = np.arange(ROWS) % 100                         # a made-up filter: each group is 1% of the rows


def exact(group=None):
    """The true 10 nearest rows for every question, by checking all of them."""
    scores = questions @ vectors.T
    if group is not None:
        scores[:, groups != group] = -np.inf
    return np.argsort(-scores, axis=1)[:, :K]


def measure(label, search, truth, clients=8):
    """search(vector) returns a list of row IDs. Prints recall, latency and throughput."""
    for question in questions[:50]:
        search(question)                               # warm up: fill caches and open connections
    found, times = [], []
    for question in questions:
        start = time.perf_counter()
        found.append(search(question))
        times.append((time.perf_counter() - start) * 1000)
    recall = np.mean([len(set(f) & set(t)) / K for f, t in zip(found, truth.tolist())])
    with ThreadPoolExecutor(clients) as pool:
        start = time.perf_counter()
        list(pool.map(search, np.tile(questions, (4, 1))))
        per_second = 4 * len(questions) / (time.perf_counter() - start)
    p50, p95 = np.percentile(times, [50, 95])
    print(f"{label:<34} recall {recall:.3f}  p50 {p50:6.1f} ms  p95 {p95:6.1f} ms  {per_second:6.0f}/s", flush=True)
```

</details>

<details>
<summary><b>bench_pgvector.py</b></summary>

```python title="bench_pgvector.py"
import os
import time

import psycopg
from pgvector import HalfVector
from pgvector.psycopg import register_vector
from psycopg_pool import ConnectionPool

from measure import ROWS, exact, groups, measure, vectors

URL = os.environ["DATABASE_URL"]
with psycopg.connect(URL) as connection:
    connection.execute("CREATE EXTENSION IF NOT EXISTS vector")
pool = ConnectionPool(URL, min_size=8, max_size=8, configure=register_vector)


def timed(label, sql):
    start = time.perf_counter()
    with pool.connection() as connection:
        connection.execute("SET LOCAL maintenance_work_mem = '1GB'")
        connection.execute("SET LOCAL max_parallel_maintenance_workers = 4")
        connection.execute(sql)
    print(f"{label}: {time.perf_counter() - start:.0f} s", flush=True)


def size(name):
    with pool.connection() as connection:
        return connection.execute("SELECT pg_size_pretty(pg_total_relation_size(%s))", (name,)).fetchone()[0]


def searcher(where="", table="items", **settings):
    sql = f"SELECT id FROM {table} {where} ORDER BY embedding <=> %s LIMIT 10"
    with pool.connection() as connection:
        plan = connection.execute("EXPLAIN " + sql, (HalfVector(vectors[0]),)).fetchall()
    print("   ", next(line for (line,) in plan if "Scan" in line).strip(" ->").split("  (")[0])

    def search(vector):
        with pool.connection() as connection:
            for name, value in settings.items():
                connection.execute("SELECT set_config(%s, %s, true)", (name.replace("__", "."), str(value)))
            return [row[0] for row in connection.execute(sql, (HalfVector(vector),))]

    return search


with pool.connection() as connection:
    connection.execute("DROP TABLE IF EXISTS items")
    connection.execute("CREATE TABLE items (id int PRIMARY KEY, grp int, embedding halfvec(1536))")
start = time.perf_counter()
with pool.connection() as connection, connection.cursor() as cursor:
    with cursor.copy("COPY items FROM STDIN WITH (FORMAT BINARY)") as copy:
        copy.set_types(["int4", "int4", "halfvec"])
        for row in range(ROWS):
            copy.write_row((row, int(groups[row]), HalfVector(vectors[row])))
print(f"load: {time.perf_counter() - start:.0f} s, table {size('items')}")
timed("analyze", "ANALYZE items")

truth, truth_in_group = exact(), exact(group=7)
measure("no index", searcher(), truth)
with pool.connection() as connection:
    connection.execute("DROP TABLE IF EXISTS items_plain")
    connection.execute("CREATE TABLE items_plain (id int PRIMARY KEY, embedding halfvec(1536) STORAGE PLAIN)")
    connection.execute("INSERT INTO items_plain SELECT id, embedding FROM items")
    connection.execute("ANALYZE items_plain")
measure("no index, STORAGE PLAIN", searcher(table="items_plain"), truth)

timed("build IVFFlat", f"CREATE INDEX items_ivf ON items USING ivfflat (embedding halfvec_cosine_ops) WITH (lists = {max(10, ROWS // 1000)})")
print("IVFFlat size:", size("items_ivf"))
for probes in (1, 5, 10, 20):
    measure(f"IVFFlat probes={probes}", searcher(ivfflat__probes=probes), truth)
timed("drop IVFFlat", "DROP INDEX items_ivf")

timed("build HNSW", "CREATE INDEX items_hnsw ON items USING hnsw (embedding halfvec_cosine_ops)")
print("HNSW size:", size("items_hnsw"))
for ef in (10, 40, 100, 200, 400):
    measure(f"HNSW ef_search={ef}", searcher(hnsw__ef_search=ef), truth)
measure("1% filter, no index for it", searcher("WHERE grp = 7"), truth_in_group)
timed("index on the filter", "CREATE INDEX items_grp ON items (grp)")
measure("1% filter, B-tree index", searcher("WHERE grp = 7"), truth_in_group)
pool.close()
```

</details>

<details>
<summary><b>bench_qdrant.py</b></summary>

```python title="bench_qdrant.py"
import os
import time

from qdrant_client import QdrantClient, models

from measure import ROWS, exact, groups, measure, vectors

client = QdrantClient(os.environ["QDRANT_URL"], prefer_grpc=True, grpc_port=int(os.environ["QDRANT_GRPC_PORT"]), timeout=120)


def searcher(group=None, **parameters):
    only = group is not None and models.Filter(
        must=[models.FieldCondition(key="grp", match=models.MatchValue(value=group))])

    def search(vector):
        answer = client.query_points(
            "items", query=vector.tolist(), limit=10, with_payload=False,
            query_filter=only or None,
            search_params=models.SearchParams(**parameters))
        return [point.id for point in answer.points]

    return search


def wait_for_index(patience=30):
    """Green alone is not enough: it can also mean that nothing is indexed."""
    time.sleep(2)
    green_since = None
    while True:
        info = client.get_collection("items")
        if info.status != models.CollectionStatus.GREEN:
            green_since = None                             # still working
        elif info.indexed_vectors_count >= 0.95 * ROWS:
            return
        else:
            green_since = green_since or time.time()
            if time.time() - green_since > patience:       # Qdrant has no work left, so waiting will not help
                print(f"CAREFUL: only {info.indexed_vectors_count} of {ROWS} rows are indexed. The rest is exact search")
                return
        time.sleep(1)


client.delete_collection("items")
client.create_collection("items", vectors_config=models.VectorParams(size=1536, distance=models.Distance.COSINE))
client.create_payload_index("items", "grp", models.PayloadSchemaType.INTEGER, wait=True)
start = time.perf_counter()
client.upload_collection("items", vectors=vectors, ids=range(ROWS), payload=({"grp": int(g)} for g in groups),
                         batch_size=256, parallel=1, wait=True)
print(f"load: {time.perf_counter() - start:.0f} s")
wait_for_index()
print(f"load and index: {time.perf_counter() - start:.0f} s, indexed {client.get_collection('items').indexed_vectors_count}")

truth, truth_in_group = exact(), exact(group=7)
measure("exact", searcher(exact=True), truth)
for ef in (10, 40, 100, 200, 400):
    measure(f"HNSW hnsw_ef={ef}", searcher(hnsw_ef=ef), truth)
measure("HNSW, 1% filter", searcher(group=7), truth_in_group)

for bits in ("bits4", "bits1"):
    client.update_collection("items", quantization_config=models.TurboQuantization(
        turbo=models.TurboQuantQuantizationConfig(bits=bits, memory="pinned")))
    wait_for_index()
    for oversampling in (1.0, 4.0):
        measure(f"{bits}, ef=100, oversampling={oversampling:.0f}", searcher(
            hnsw_ef=100, quantization=models.QuantizationSearchParams(rescore=True, oversampling=oversampling)), truth)
```

</details>

To use your own data, save your vectors as one NumPy file with length-1 rows, and set `BENCH_FILE`. If the size is not 1,536, change it in both scripts.

---

## The results

*In this section*: what we measured, and what these numbers can't tell you.

**The machine**: an Apple M2 Pro laptop with 12 CPUs and 16 GB of memory. The databases ran in Docker with 8 GB. The scripts ran on the same laptop, so there is almost no network time. 99,000 vectors of 1,536 numbers, 10 results for each search.

### pgvector, with `halfvec`

| Search | Recall | p50 | p95 | Searches per second, 8 clients |
|---|---|---|---|---|
| No index | 1.000 | 322 ms | 667 ms | 12 |
| No index, vectors stored inside the row | 1.000 | 49 ms | 73 ms | 58 |
| HNSW, `ef_search` 10 | 0.814 | 3.0 ms | 4.9 ms | 2,812 |
| HNSW, `ef_search` 40 (default) | 0.959 | 4.2 ms | 7.1 ms | 2,016 |
| HNSW, `ef_search` 100 | 0.987 | 5.8 ms | 8.2 ms | 1,584 |
| HNSW, `ef_search` 200 | 0.994 | 9.0 ms | 14.1 ms | 1,004 |
| HNSW, `ef_search` 400 | 0.997 | 15.7 ms | 22.8 ms | 549 |
| IVFFlat, 1 probe | 0.613 | 3.4 ms | 14.1 ms | 1,894 |
| IVFFlat, 5 probes | 0.884 | 7.4 ms | 13.5 ms | 909 |
| IVFFlat, 10 probes | 0.937 | 12.3 ms | 17.2 ms | 698 |
| IVFFlat, 20 probes | 0.970 | 21.7 ms | 30.1 ms | 358 |
| Filter that keeps 1%, no index for it | 1.000 | 7.9 ms | 11.9 ms | 870 |
| The same, with a B-tree index on the filter | 1.000 | 4.9 ms | 9.1 ms | 1,082 |

Loading took 9 seconds. Building HNSW took 176 seconds, and IVFFlat 17. Each index was 387 MB.

### Qdrant

| Search | Recall | p50 | p95 | Searches per second, 8 clients |
|---|---|---|---|---|
| Exact | 1.000 | 10.6 ms | 12.7 ms | 176 |
| HNSW, `hnsw_ef` 10 | 0.895 | 1.2 ms | 2.1 ms | 1,245 |
| HNSW, `hnsw_ef` 40 | 0.985 | 2.0 ms | 3.5 ms | 1,332 |
| HNSW, `hnsw_ef` 100 | 0.998 | 3.1 ms | 5.4 ms | 617 |
| HNSW, `hnsw_ef` 200 | 1.000 | 4.0 ms | 7.0 ms | 560 |
| HNSW, `hnsw_ef` 400 | 1.000 | 5.9 ms | 10.1 ms | 334 |
| Filter that keeps 1% | 1.000 | 1.0 ms | 1.8 ms | 3,105 |
| 4 bits for each number, `hnsw_ef` 100 | 0.997 | 1.7 ms | 2.8 ms | 2,400 |
| 1 bit, `hnsw_ef` 100, no oversampling | 0.986 | 1.6 ms | 2.4 ms | 2,069 |
| 1 bit, `hnsw_ef` 100, 4 times oversampling | 0.993 | 1.4 ms | 2.3 ms | 2,803 |

Loading and indexing took 39 seconds together.

### What these numbers do not say

- **They do not say which database is better.** The settings with the same name do not do the same work, pgvector used 2 bytes for each number and Qdrant 4, and one laptop is not your server.
- **The questions are other documents**, not questions typed by people. Real questions are shorter, and often harder. Expect lower recall.
- **Everything fits in memory.** If your data doesn't, your times will be much worse.
- **The laptop was not idle.** Normal programs were running, and the Python clients used the same CPUs as the databases. So read searches per second as a rough lower limit.
- **Speeds move between runs.** In our first Qdrant run, `hnsw_ef` 200 reached 206 searches per second, and in the second 560. The table shows the second run, and it still has noise: `hnsw_ef` 10 should not be slower than 40. Recall hardly changed. Repeat every speed test, and trust large differences only.

---

## What the results teach

*In this section*: six lessons that should also hold on your data. Check them.

**1. The last few percent are expensive.** In pgvector, going from 0.959 to 0.987 recall cost a fifth of the throughput. Going on to 0.997 cost two thirds of what was left.

**2. The default is not a decision.** The default `ef_search` of 40 missed 4% of the true results here. That may be fine for a chat assistant that reads ten texts. It is not fine for a legal search.

**3. Exact search is a real option.** With no index at all, a search took 49 ms in PostgreSQL, with the vectors stored inside the row (see lesson 4), and 11 ms in Qdrant. For a tenant with 5,000 rows, it is a small part of that.

**4. Where PostgreSQL stores the vector matters.** A row is kept in a page of 8 KB. PostgreSQL moves values out of the row when the row passes about 2 KB, and a `halfvec` of 1,536 numbers needs 3 KB. An exact search must then fetch each vector from a second place. The planner also believes that the table is tiny, so it uses one process, not several. Keeping the vector in the row made exact search more than six times faster, without an index:

```sql
CREATE TABLE items (id int PRIMARY KEY, embedding halfvec(1536) STORAGE PLAIN);
-- On an existing table, the first line changes new rows only. The second moves the old ones,
-- but it locks the table while it runs:
ALTER TABLE items ALTER COLUMN embedding SET STORAGE PLAIN;
VACUUM FULL items;
```

The price: the whole row must fit in one page, so `PLAIN` works up to about 4,000 numbers in a `halfvec`. Queries that read the other columns of many rows also get slower, because the rows are bigger. Keep long texts in another table, as the [staff project](./05-staff-project.md#the-data-model) does.

**5. A filter needs its own index.** With a filter that keeps 1%, both databases compared the 990 matching rows exactly, and recall was perfect. We had planned to show pgvector losing rows here, but the printed plan said `Seq Scan`: PostgreSQL had not touched the vector index. **Look at the plan before you explain a number.**

The reason was lesson 4. The table looked tiny, so reading all of it looked cheap. We tried the same filter on 20,000 rows, with both kinds of storage:

| Storage | Index on the filter | Plan | Rows found of 10 |
|---|---|---|---|
| Default | No | Every row | 10 |
| `PLAIN` | No | **HNSW, then the filter** | 10. With `iterative_scan = off`, **0** |
| `PLAIN` | Yes | The filter's index, then exact | 10 |

So one change of storage can change the plan of another query. If you use `PLAIN`, add a normal index on each column you filter by. [Page 2](./02-pgvector-how-to.md#searching-with-a-filter) explains the problem behind the 0.

**6. Compression costs less than you would think, with long vectors.** One bit for each number, plus a second look with the full vectors, reached 0.993. This model has 1,536 numbers. With 384, you will lose more.

---

## Choosing ef_search

*In this section*: turn the table into one setting, and keep the reason.

1. **Write down the target first.** For example: recall 0.98, p95 under 20 ms, 300 searches per second.
2. **Run the sweep** on your own vectors, with your real filters and your real `LIMIT`.
3. **Take the smallest value that reaches the recall.** Here, that is 100 for pgvector.
4. **Check speed and load at that value.** 8.2 ms and 1,584 per second: enough.
5. **Look at the worst group, not only the average**: the smallest tenant, the rarest language, the user with the fewest permissions.
6. **If no value is good enough**, build the index with more care (`m`, `ef_construction`, or `indexing_effort` in Qdrant). That needs a rebuild, so it comes last.

`ef_search` must be at least as large as `LIMIT`. If you fetch 100 candidates for a reranker, 40 is too low.

**Save the table with the date** in your repository. In six months, somebody will ask why it says 100.

---

## Are the results useful?

*In this section*: a test with answers chosen by people. It changed our opinion about hybrid search.

[SciFact](https://github.com/allenai/scifact) is a public set of scientific claims. For 300 of them, people marked which of 5,183 abstracts are the right ones. So we can count how often search finds an abstract that a person chose. We used the small model from page 1.

[nDCG](../../ai-glossary.md#ndcg-normalised-discounted-cumulative-gain) also looks at the *order*: a right answer in first place counts more than one in tenth place. For both measures, 1 is perfect.

| Search | Right abstracts in the top 10 | nDCG@10 |
|---|---|---|
| PostgreSQL full-text, all words must match | 0.08 | 0.08 |
| PostgreSQL full-text, any word may match | 0.53 | 0.37 |
| Qdrant, words with [BM25](../../ai-glossary.md#bm25-best-matching-25) | 0.83 | 0.69 |
| Vectors | 0.84 | 0.72 |
| Vectors and PostgreSQL full-text | 0.76 | 0.61 |
| **Vectors and BM25** | **0.88** | **0.74** |

Read the last two lines again:

- **Hybrid search with a weak word search was worse than vectors alone.** [RRF](../../ai-glossary.md#rrf-reciprocal-rank-fusion) trusts both lists equally, so a bad list pushes good results down.
- **Hybrid search with a good word search was the best of all.** Vectors and BM25 fail on different questions, so together they find more.

The difference is the ranking. PostgreSQL's `ts_rank_cd` does not know that a rare word such as "microRNA" says more than "increase". BM25 does.

**What to do with this:**

- **Don't add hybrid search because an article told you to.** Measure both halves alone, then together.
- **In PostgreSQL**, test an extension that adds BM25, give the word list less weight, or use full-text search only for codes and names.
- **If all words must match, long questions find almost nothing**: 0.08.
- **These are scientific texts.** With product codes, the word half may win. Only your own data can tell you.

For your product, 100 questions with marked answers are enough to start. The [evals chapter](../../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) explains how to build such a set.

Download [the data](https://public.ukp.informatik.tu-darmstadt.de/thakur/BEIR/datasets/scifact.zip), and unpack it into a folder called `scifact`. Embedding the abstracts takes some minutes, once.

<details>
<summary><b>scifact.py</b>: the data and the score</summary>

```python title="scifact.py"
"""SciFact: 5,183 abstracts, and 300 claims for which people marked the right abstracts."""
import json
import os
from collections import defaultdict
from math import log2
from pathlib import Path

import numpy as np

FOLDER = Path(os.environ.get("SCIFACT", "scifact"))
documents = [json.loads(line) for line in open(FOLDER / "corpus.jsonl")]
right = defaultdict(set)                                    # claim ID -> document IDs chosen by people
for line in open(FOLDER / "qrels/test.tsv").readlines()[1:]:
    claim, document, score = line.split()
    if int(score) > 0:
        right[claim].add(int(document))
claims = [c for c in map(json.loads, open(FOLDER / "queries.jsonl")) if c["_id"] in right]


def vectors(name, make):
    """Embedding takes minutes, so keep the result in a file."""
    if not Path(name).exists():
        np.save(name, np.array(make()))
    return np.load(name)


def embed(texts, question=False):
    from fastembed import TextEmbedding
    model = TextEmbedding("BAAI/bge-small-en-v1.5")
    return list(model.query_embed(texts) if question else model.embed(texts, batch_size=32))


document_vectors = vectors("sf_docs.npy", lambda: embed([f"{d['title']}. {d['text']}" for d in documents]))
claim_vectors = vectors("sf_q.npy", lambda: embed([c["text"] for c in claims], question=True))


def score(name, search):
    """search(text, vector) returns the IDs of its best 10 abstracts."""
    recall, ndcg = [], []
    for claim, vector in zip(claims, claim_vectors):
        wanted, got = right[claim["_id"]], search(claim["text"], vector)
        gain = sum(1 / log2(place + 2) for place, document in enumerate(got) if document in wanted)
        best = sum(1 / log2(place + 2) for place in range(min(len(wanted), 10)))
        recall.append(len(wanted & set(got)) / len(wanted))
        ndcg.append(gain / best)
    print(f"{name:<22} recall@10 {np.mean(recall):.3f}   nDCG@10 {np.mean(ndcg):.3f}")
```

</details>

<details>
<summary><b>quality_pgvector.py</b> and <b>quality_qdrant.py</b></summary>

```python title="quality_pgvector.py"
import os
import re
from collections import defaultdict

import psycopg
from pgvector.psycopg import register_vector

from scifact import document_vectors, documents, score

connection = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
connection.execute("CREATE EXTENSION IF NOT EXISTS vector")
register_vector(connection)
connection.execute("DROP TABLE IF EXISTS papers")
connection.execute("""CREATE TABLE papers (id int PRIMARY KEY, body text, embedding vector(384),
    words tsvector GENERATED ALWAYS AS (to_tsvector('english', body)) STORED)""")
with connection.cursor() as cursor:
    cursor.executemany("INSERT INTO papers VALUES (%s, %s, %s)", [
        (int(d["_id"]), f"{d['title']}. {d['text']}", v) for d, v in zip(documents, document_vectors)])
connection.execute("CREATE INDEX ON papers USING gin (words)")
connection.execute("ANALYZE papers")


def by_words(text, vector, limit=10, join=" "):
    query = join.join(re.findall(r"\w+", text))
    return [row[0] for row in connection.execute(
        """SELECT id FROM papers, websearch_to_tsquery('english', %s) AS q
           WHERE words @@ q ORDER BY ts_rank_cd(words, q, 1) DESC LIMIT %s""", (query, limit))]


def by_any_word(text, vector, limit=10):
    return by_words(text, vector, limit, join=" or ")


def by_meaning(text, vector, limit=10):
    return [row[0] for row in connection.execute(
        "SELECT id FROM papers ORDER BY embedding <=> %s LIMIT %s", (vector, limit))]


def hybrid(text, vector, limit=10):
    points = defaultdict(float)                             # Reciprocal Rank Fusion
    for search in (by_any_word, by_meaning):
        for rank, document in enumerate(search(text, vector, 50), start=1):
            points[document] += 1 / (60 + rank)
    return sorted(points, key=points.get, reverse=True)[:limit]


score("words, all must match", by_words)
score("words, any may match", by_any_word)
score("meaning", by_meaning)
score("hybrid", hybrid)
```

```python title="quality_qdrant.py"
import os

from qdrant_client import QdrantClient, models as m

from scifact import document_vectors, documents, score

client = QdrantClient(os.environ["QDRANT_URL"], timeout=60)
client.delete_collection("papers")
client.create_collection("papers", vectors_config={"dense": m.VectorParams(size=384, distance=m.Distance.COSINE)})
client.create_payload_index("papers", "text", m.TextIndexParams(
    type="text", scoring=True, stopwords="english", stemmer=m.SnowballParams(type="snowball", language="english")))
client.upload_points("papers", (m.PointStruct(
    id=int(d["_id"]), vector={"dense": v.tolist()}, payload={"text": f"{d['title']}. {d['text']}"})
    for d, v in zip(documents, document_vectors)), wait=True)


def words(text, vector):
    return dict(query=m.TextQuery(text=text), using="text")


def meaning(text, vector):
    return dict(query=vector.tolist(), using="dense")


def hybrid(*weights):
    return lambda text, vector: dict(
        prefetch=[m.Prefetch(**words(text, vector), limit=50), m.Prefetch(**meaning(text, vector), limit=50)],
        query=m.RrfQuery(rrf=m.Rrf(k=60, weights=weights)))


def run(query):
    return lambda text, vector: [p.id for p in client.query_points("papers", limit=10, **query(text, vector)).points]


score("words, BM25", run(words))
score("meaning", run(meaning))
score("hybrid, equal", run(hybrid(1.0, 1.0)))
score("hybrid, meaning x3", run(hybrid(1.0, 3.0)))
```

</details>

---

## How much memory?

*In this section*: an estimate that takes one minute, and how far it was from the truth.

Search is fast while the index is in memory. So memory is usually the first limit, and the largest part of the bill.

```python title="size.py"
"""A first estimate of memory. Real indexes add some overhead, so measure yours."""


def estimate(rows, dimensions, bytes_per_number=4, m=16):
    vectors = rows * dimensions * bytes_per_number
    links = rows * m * 2 * 1.1 * 4                # HNSW keeps about 2 x m neighbours, 4 bytes each
    return vectors / 1e9, links / 1e9


for name, width in (("float32", 4), ("halfvec", 2), ("int8", 1), ("1 bit", 1 / 8)):
    vectors, links = estimate(10_000_000, 1536, width)
    print(f"{name:<8} vectors {vectors:6.1f} GB   links {links:4.1f} GB")
```

```text title="Output"
float32  vectors   61.4 GB   links  1.4 GB
halfvec  vectors   30.7 GB   links  1.4 GB
int8     vectors   15.4 GB   links  1.4 GB
1 bit    vectors    1.9 GB   links  1.4 GB
```

These are ten million vectors of 1,536 numbers. The links are almost the same in each line. The vectors are what you pay for.

**Compare the estimate with a real index.** For our 99,000 rows in `halfvec`, the formula gives 0.32 GB. The real pgvector index was 0.41 GB, about 28% more, because only two such vectors fit in one page of 8 KB. The table with the originals takes as much again. So: **estimate, load 100,000 of your own rows, measure, and multiply.**

```sql
SELECT pg_size_pretty(pg_relation_size('items_hnsw'))   AS index_size,
       pg_size_pretty(pg_total_relation_size('items'))  AS everything;
```

**Then add room for:**

- **A second index.** A rebuild or a change of model needs both at once.
- **Growth**: 12 months, not today.
- **Everything else** in that PostgreSQL server. Your orders need memory too.

**To make it smaller, in this order:**

| Step | Memory | What you risk |
|---|---|---|
| 1. Delete what nobody should find: old versions, duplicates | Often a lot | Nothing |
| 2. `halfvec`, or 2 bytes for each number | Half | Almost nothing. Measure it |
| 3. Fewer numbers, if the model allows it | 1,536 to 512 is a third | Some relevance. Test with marked answers |
| 4. 4 bits or 1 bit in memory, full vectors on disk | An eighth to a thirty-second of `float32` | Some recall, and the disk must be fast |

---

## Changing the embedding model

*In this section*: the change that every system meets one day, with code that survives edits during the work.

A new model means a new vector for **every** text. Vectors from two models cannot be compared, so there is no half-way state for one search.

| Step | What you do | Go on when |
|---|---|---|
| 1. Test | Compare both models on your marked questions, with exact search | The new one is clearly better. Otherwise stop here |
| 2. Prepare | A second place for vectors: a column, a table or a collection | It exists, and nothing reads it |
| 3. Write both | New and changed texts get two vectors | You see both in new rows |
| 4. Backfill | A job gives old texts a new vector, in batches | No row is missing one |
| 5. Index | Build the index after the backfill | It is built, valid and used |
| 6. Compare | Recall of the new index, and relevance of the results | Both reach your targets |
| 7. Switch | Move searches: first your own team, then some users, then all | One or two quiet weeks |
| 8. Clean up | Stop writing the old vectors, then delete them | — |

**Until step 8, going back is one setting.** That is why you write both vectors for so long.

This small version uses a second column. It needs `articles.py` from [page 1](./01-choosing-and-first-search.md#set-up). Two real models take turns, and somebody edits article 1 at the worst moment: after the job has read the text, and before it writes the vector.

```python title="model_change.py"
"""Move a table to a new embedding model while people search and edit."""
import os

import numpy as np
import psycopg
from fastembed import TextEmbedding
from pgvector.psycopg import register_vector

from articles import ARTICLES

MODELS = {"embedding": TextEmbedding("BAAI/bge-small-en-v1.5"),
          "embedding_v2": TextEmbedding("sentence-transformers/all-MiniLM-L6-v2")}       # also 384 numbers!


def embed(column, texts):
    return [np.asarray(vector) for vector in MODELS[column].embed(texts)]


def save(db, id, body):
    """During the change, every write makes BOTH vectors."""
    old, new = embed("embedding", [body])[0], embed("embedding_v2", [body])[0]
    db.execute("""INSERT INTO notes VALUES (%s, %s, %s, %s) ON CONFLICT (id) DO UPDATE SET
        body = excluded.body, embedding = excluded.embedding, embedding_v2 = excluded.embedding_v2""",
               (id, body, old, new))


def backfill(db, batch=5, while_waiting=lambda: None):
    """One batch. Run it until it returns 0. It can stop at any time and continue later."""
    rows = db.execute("SELECT id, body FROM notes WHERE embedding_v2 IS NULL ORDER BY id LIMIT %s", (batch,)).fetchall()
    vectors = embed("embedding_v2", [body for _, body in rows]) if rows else []
    while_waiting()                                                       # only for the test below
    for (id, body), vector in zip(rows, vectors):
        # If someone changed the text while the model was working, this vector is wrong. So leave the row alone.
        db.execute("UPDATE notes SET embedding_v2 = %s WHERE id = %s AND body = %s",
                   (vector, id, body))
    return len(rows)


def search(db, column, question, limit=3):
    """The column chooses the model too, so the two can never be mixed."""
    vector = np.asarray(next(iter(MODELS[column].query_embed(question))))
    return [row[0] for row in db.execute(
        f"SELECT id FROM notes WHERE {column} IS NOT NULL ORDER BY {column} <=> %s LIMIT %s", (vector, limit))]


with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
    db.execute("CREATE EXTENSION IF NOT EXISTS vector")
    register_vector(db)
    db.execute("DROP TABLE IF EXISTS notes")
    db.execute("CREATE TABLE notes (id int PRIMARY KEY, body text NOT NULL, embedding vector(384) NOT NULL)")
    for (id, *_, body) in ARTICLES:
        db.execute("INSERT INTO notes VALUES (%s, %s, %s)", (id, body, embed("embedding", [body])[0]))

    db.execute("ALTER TABLE notes ADD COLUMN embedding_v2 vector(384)")   # quick: no row is rewritten
    backfill(db, while_waiting=lambda: save(db, 1, "Acme gives refunds for 60 days."))       # an edit at a bad moment
    while backfill(db):
        pass

    wrong = [id for id, body, vector in db.execute("SELECT id, body, embedding_v2 FROM notes")
             if vector is None or vector.to_numpy() @ embed("embedding_v2", [body])[0] < 0.999]
    print("rows with a missing or wrong new vector:", wrong)
    for question in ("how do I get my money back?", "my card does not work"):
        print(question, "old:", search(db, "embedding", question), "new:", search(db, "embedding_v2", question))

    for name, asked_with in (("same model on both sides", "embedding_v2"), ("two models mixed", "embedding")):
        first = 0
        for (id, body) in db.execute("SELECT id, body FROM notes").fetchall():        # ask for each article by its own text
            vector = embed(asked_with, [body])[0]
            first += id == db.execute("SELECT id FROM notes ORDER BY embedding_v2 <=> %s LIMIT 1", (vector,)).fetchone()[0]
        print(f"{name}: {first} of {len(ARTICLES)} articles find themselves")
```

```text title="Output"
rows with a missing or wrong new vector: []
how do I get my money back? old: [2, 7, 9] new: [2, 9, 1]
my card does not work old: [7, 8, 2] new: [7, 2, 8]
same model on both sides: 12 of 12 articles find themselves
two models mixed: 11 of 12 articles find themselves
```

**What to copy from it:**

- **`AND body = %s` in the `UPDATE`.** Without it, the job writes the vector of the *old* text beside the new text. We removed that check, and article 1 was wrong. No error appeared.
- **"Which rows have no vector?" is the only progress marker.** The job can crash and continue.
- **The column chooses the model.** `search` can't ask with one model and look in the vectors of the other.

**Mixing two models can look almost right, and that is the danger.** Both of these models give 384 numbers, so PostgreSQL accepts the mix. In our twelve articles, 11 still find themselves. Then we tried it on 2,500 SciFact abstracts with 186 judged claims:

| Question | Stored vectors | Right abstracts in the top 10 |
|---|---|---|
| Old model | Old model | 0.86 |
| New model | New model | 0.83 |
| Old model | New model | **0.29** |
| New model | Old model | **0.38** |

No error, no empty result, and a demo that works. We tested only this pair, so yours may be better or worse. (The first two lines also show why step 1 comes first: here, the "new" model is no better than the old one.)

**A column, a table or a collection?**

| | Good for | Careful |
|---|---|---|
| A second column | One table, one team, up to some hundred thousand rows | Every `UPDATE` writes the whole row again. Run `VACUUM`. Build the index with `CONCURRENTLY` |
| A second table | Large data. Moving one tenant at a time | See the tested version in the [staff project](./05-staff-project.md#changing-the-embedding-model) |
| A second Qdrant collection | Qdrant. An [alias](./03-qdrant-how-to.md#swap-an-index-with-no-downtime) moves all searches at once | Write to both. The alias does not choose the model for the question. Your code must |

**Changing how you cut texts into chunks** is the same job, with the same steps. Do both changes together if you must, but then you can't say which one helped.

---

## Many tenants

*In this section*: how to separate customers, and what each way costs.

| Way | Good when | The weak point |
|---|---|---|
| **A filter** on the tenant | Many small tenants | One forgotten filter is a leak. Add [row-level security](./02-pgvector-how-to.md#tenants-and-row-level-security) |
| **A partition or shard** for each large tenant | A few large tenants, many small ones | Someone must move a tenant when it grows |
| **A table or collection** for each tenant | Tens of tenants with different settings | Thousands of them waste memory, and slow down every migration |
| **A database** for each tenant | A contract demands it | The most work, and the highest price |

Most products need the first two together. The [staff project](./05-staff-project.md) builds it in PostgreSQL, and the [Qdrant page](./03-qdrant-how-to.md) shows the same idea there.

**Three checks that averages hide:**

- **Recall for the smallest tenant**, and for the user with the fewest permissions.
- **The neighbour.** One customer imports a million texts. Does search get slower for the others? Limit writes for each tenant.
- **Leaving.** Delete one tenant in a test, then count its rows everywhere: tables, collections, caches, logs.

---

## Backup and restore

*In this section*: we backed up the benchmark table and restored it. The surprise is what takes the time.

**A PostgreSQL dump contains the vectors, but not the index.** It only contains the command that builds the index. So a restore builds it again:

```bash
docker exec bench-pg pg_dump -U postgres -Fc -t items -f /tmp/items.dump postgres
docker cp bench-pg:/tmp/items.dump .                    # a backup inside the same container is no backup

docker exec bench-pg createdb -U postgres restored      # a new, empty database
docker exec bench-pg psql -U postgres -d restored -c "CREATE EXTENSION vector"     # not in a dump of one table
docker exec -e PGOPTIONS="-c maintenance_work_mem=1GB -c max_parallel_maintenance_workers=4" \
  bench-pg pg_restore -U postgres -d restored /tmp/items.dump
```

Without Docker, the same commands work with `-h` and your own user.

We dumped the benchmark table in 1 minute 46 seconds. The file was 615 MB. Then we restored it twice:

| `maintenance_work_mem` during the restore | Time | |
|---|---|---|
| 64 MB (the default) | **11 min 57 s** | The graph does not fit, so the build becomes slow |
| 1 GB, and 4 parallel workers | **3 min 20 s** | About 3 minutes of this is the index |

That is for 99,000 rows. With ten million, the same mistake is the difference between hours and days.

**What this means for you:**

- **Give the restore memory.** `maintenance_work_mem` must be large enough for the graph. In Docker, `--shm-size` must be larger still.
- **A physical backup is different.** `pg_basebackup`, disk snapshots and most managed services copy the index too. They restore faster, but only to the same major version of PostgreSQL.
- **You can open early.** Restore the data, let searches run without an index for small tenants, and build the large indexes after that.
- **For Qdrant**, take [snapshots](./03-qdrant-how-to.md#snapshots-back-up-and-restore). They include the index, but not the aliases.

**Do you need a backup of the vectors at all?** You can make them again from the texts. For 100,000 texts, that takes minutes and costs almost nothing. For 100 million, it takes days. Calculate it once: *number of texts × tokens for each text ÷ your rate limit*. The texts and permissions always need a backup.

**A restore also brings back the past.** Texts deleted since the backup return, and so do permissions that were taken away. Repeat those changes **before** you open search.

---

## Watching it in production

*In this section*: what to measure, and a script that finds the failure that no error message shows.

Vector search fails quietly. The answer is `200 OK`, in good time, with ten wrong rows.

| Watch | Why | Wake someone when |
|---|---|---|
| p95 time, for each tenant size | An average hides the large tenant | Over the target for 10 minutes |
| **Searches with fewer rows than asked for** | The filter problem, a missing index entry, a wrong permission | It doubles in a day |
| **Index recall**, every day | The data changed, or somebody changed a setting | Below the target |
| Age of the oldest text without a vector | The embedding job has stopped | Over your freshness target |
| Rows in the main database, compared with the search side | Lost updates and deletes | Any difference that stays |
| Index size, compared with memory | Search gets slow suddenly, not slowly | Over 80% |
| Time and errors of the embedding model | It is part of every search | Over the target |

The daily recall check needs no marked answers. It asks the same question twice. Here it checks the `items` table, which `bench_pgvector.py` leaves behind with its HNSW index:

```python title="recall_check.py"
"""Run this every day. It repeats real questions with and without the index, and fails if they differ too much."""
import os
import sys

import numpy as np
import psycopg
from pgvector import HalfVector
from pgvector.psycopg import register_vector

LIMIT, TARGET = 10, 0.95
SEARCH = "SELECT id FROM items ORDER BY embedding <=> %s LIMIT %s"


def ids(connection, vector, exact):
    with connection.transaction():
        # Turn one way off, so that each run really tests what its name says.
        connection.execute(f"SET LOCAL {'enable_indexscan' if exact else 'enable_seqscan'} = off")
        connection.execute("SET LOCAL hnsw.ef_search = 100")                # the same value as in your service
        return {row[0] for row in connection.execute(SEARCH, (HalfVector(vector), LIMIT))}


def check(connection, questions):
    recalls, short = [], 0
    for vector in questions:
        truth, found = ids(connection, vector, exact=True), ids(connection, vector, exact=False)
        short += len(found) < len(truth)                                    # fewer rows than there should be
        recalls.append(len(found & truth) / max(len(truth), 1))
    return np.array(recalls), short


if __name__ == "__main__":
    # In production: 100 to 200 vectors that you logged yesterday, with their real filters.
    questions = np.load(os.environ.get("BENCH_FILE", "dbpedia.npy"), mmap_mode="r")[-100:]
    with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as connection:
        register_vector(connection)
        recalls, short = check(connection, np.array(questions))
    print(f"recall {recalls.mean():.3f}, worst question {recalls.min():.1f}, too few rows: {short}")
    sys.exit(recalls.mean() < TARGET or short > 0)
```

```text title="Output"
recall 0.985, worst question 0.8, too few rows: 0
```

The average is fine, and one question found only eight of its ten rows. **Print the worst one too**, and look at it. The script returns an error code when recall is too low, so any scheduler can raise the alarm.

- **Run it on a replica**, or at a quiet hour. Each exact search reads the whole table.
- **Use real questions with their real filters.** Logged questions can contain personal data, so keep them as short a time as your other logs.
- **In Qdrant**, `exact=True` does the same. The [Qdrant page](./03-qdrant-how-to.md#is-the-index-used-and-how-good-is-it) has the code.

This check says nothing about relevance. For that, watch what people do: do they open a result, ask again, or give a thumbs down?

---

## When it gets slow

*In this section*: where to look, in order. The first two explain most cases.

1. **Is it the database at all?** Measure the embedding call apart. It is often the longest part, and a cache for repeated questions helps.
2. **Is the index used?** [`EXPLAIN`](./02-pgvector-how-to.md#read-the-query-plan) in PostgreSQL, `indexed_vectors_count` in Qdrant.
3. **Does the index still fit in memory?** Look for reads from disk.
4. **Is a filter throwing away most rows?** Look at `Rows Removed by Filter`.
5. **Is something else running?** An index build, `VACUUM`, an import, a backup.
6. **Is it simply load?** Then add capacity.

**How much capacity?** Take the searches per second from your own table, at your own `ef_search`. Plan to use half. With 1,584 per second measured, plan for about 800 on that machine. The rest is for busy moments, and for the day one of two servers is down. Searches only read, so read replicas are the simple way to add more.

---

## Before you go live

*In this section*: a list for the review meeting.

- [ ] Recall is measured on our own vectors, with our filters, and the table is saved with its date.
- [ ] Relevance is measured on at least 100 questions with marked answers.
- [ ] Recall is also measured for the smallest tenant and the user with the fewest permissions.
- [ ] We know the query plan of every search we ship.
- [ ] The index fits in memory, with room for a second one.
- [ ] Too few rows, daily recall and the age of missing vectors are on a dashboard, with alarms.
- [ ] We have restored a backup, and we know how many minutes it took.
- [ ] We know how to change the model, and how to go back.
- [ ] A test proves that one tenant can't find another's text.
- [ ] Load was tested for an hour, while imports were running.

---

## Common mistakes

*In this section*: errors in measuring and operating that we made, or nearly made.

| Mistake | What happens | Do this instead |
|---|---|---|
| Speed without recall | The fastest setting wins, and misses 19% | Always show both |
| Testing with random vectors | Recall numbers that mean nothing | Real vectors |
| Testing with 5,000 rows | Qdrant did not even use its index, and recall was perfect | Your real size. Check that the index is used |
| Testing with one client | Eight at once behave differently | Measure both |
| One run | Noise becomes a decision | Repeat it. Explain strange numbers |
| Recall as proof of quality | A perfect index over a weak model | Marked answers |
| Hybrid search without a test | It can make results worse | Test each half alone |
| Building the index, then loading | Much slower | Load, then build |
| A backfill without a check of the text | Old vectors beside new texts | Compare the text, or its hash, when you write |
| A backup that nobody has restored | You learn the time during the incident | Restore every few months |

---

## Interview questions

*In this section*: six questions, with answers to compare with your own.

**Q1.** Someone shows you a vector database that answers in 2 ms. What do you ask?

<details><summary>Answer</summary>

At what recall? A search that misses a fifth of the results is easy to make fast. Then: how many rows and how many numbers for each vector, did the index fit in memory, how many clients at once, and with which filter? I'd ask whether the vectors were real and whether the questions were outside the index. Then I'd run the same script on our own vectors, because our data and filters decide.
</details>

**Q2.** Recall of your index is 0.99, and users say that search is bad. What now?

<details><summary>Answer</summary>

The index does its job: it finds the rows that the model puts nearest. So the problem is before or after it. I'd collect real failed questions, mark the right texts, and look at where they are. If the right text is not in the top 50, I look at the model, the chunks and word search. If it is there but too low, a reranker can help. Raising `ef_search` would change almost nothing.
</details>

**Q3.** How do you choose `ef_search`?

<details><summary>Answer</summary>

I set targets for recall, time and load first. Then I measure several values on our own vectors, with our filters and our limit, and compare with exact search. I take the smallest value that reaches the recall, and check that the load is fine there. I also check the smallest tenant. In my test, 40 gave 0.959, 100 gave 0.987, and 400 gave 0.997 with a third of the throughput of 100. I save the table, and check recall every day.
</details>

**Q4.** Plan the memory for 10 million vectors with 1,536 numbers.

<details><summary>Answer</summary>

With 4 bytes for each number, that is about 61 GB, plus 1 to 2 GB for the links. With `halfvec`, it is about 31 GB by the formula, but I measured 28% more in a real pgvector index, so I'd plan for 40 GB. I need room for a second index during a rebuild, and for growth. If that is too expensive, I'd test fewer numbers for each vector, or one-bit vectors in memory with the full ones on fast disks.
</details>

**Q5.** What can go wrong while you backfill vectors for a new model?

<details><summary>Answer</summary>

An edit can arrive while the model is working. Then the job writes the vector of the old text beside the new one, with no error. So the write must check that the text is unchanged. New texts need both vectors from the start, or the backfill never ends. The job must be able to stop and continue, and must leave some of the rate limit for new texts. After the switch, I keep writing the old vectors for some time, so that I can go back.
</details>

**Q6.** Does adding keyword search always improve results?

<details><summary>Answer</summary>

No. I measured it on a public set with marked answers. Vectors alone found 84% of the right texts in the top ten. Together with PostgreSQL's full-text ranking, it was 76%, because the weak list pushed good results down. With BM25 it was 88%. So hybrid search helps when both halves are good and fail on different questions. I'd measure each half alone and then together, on our own questions.
</details>

---

## Navigation

**Previous:** [Vector Databases 3: Qdrant how-to](./03-qdrant-how-to.md)

**Next:** [Vector Databases 5: Staff project](./05-staff-project.md)

**Related:** [1: Choosing one](./01-choosing-and-first-search.md) · [2: pgvector how-to](./02-pgvector-how-to.md) · [RAG chapter](../../cca-f-master-guide/10-rag-and-knowledge.md) · [Evals deep dive](../../ai-engineering-architecture/09-evals-deep-dive-tools-and-levers.md) · [Production runbook](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: the sources, and other people's benchmarks.

- [pgvector: performance and monitoring](https://github.com/pgvector/pgvector#performance)
- [ANN-Benchmarks](https://ann-benchmarks.com/): recall against speed for many algorithms
- [BEIR](https://github.com/beir-cellar/beir): public sets with marked answers, SciFact among them
- [PostgreSQL: TOAST](https://www.postgresql.org/docs/17/storage-toast.html): how large values leave the row
- [PostgreSQL: pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)
- [Qdrant: optimizing performance](https://qdrant.tech/documentation/guides/optimize/)

**Practice**

- Run `measure.py` on vectors from your own project. Which `ef_search` do you need for 0.98?
- Change the filter group in the benchmark from 1% to 25% of the rows. Read the plan. Which index does PostgreSQL use now?
- Give the word list in `quality_pgvector.py` a third of the weight. Does hybrid search now beat vectors alone?
- In `model_change.py`, remove `AND body = %s` and the third parameter, `body`. Which article now has a wrong vector?
