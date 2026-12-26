# Vector Databases 2: pgvector How-To

> **Before You Start**: this page shows how to search by meaning inside PostgreSQL. You need basic SQL and Python. It helps to know:
> - [what a vector database does, and how to choose one](./01-choosing-and-first-search.md). That page also gives you `embed.py` and `articles.py`, which the Python examples here import
> - [embeddings](../../ai-glossary.md#embedding): lists of numbers that place similar texts close together
> - [HNSW](../../ai-glossary.md#hnsw-hierarchical-navigable-small-world): the graph index that makes this search fast

**What you will be able to do after this page**

- Design tables for text chunks and their vectors, with the right type and constraints.
- Load, update and search vectors from Python, one row at a time or in bulk.
- Build an HNSW or IVFFlat index without blocking your users.
- Read a query plan, and say why PostgreSQL ignored your index.
- Combine filters, full-text search and vector search in one SQL query.
- Keep tenants apart with row-level security, and know what it costs.

**How to read this page**: read the first five sections in order, and run the files. After that, use it as a how-to list. If you already use pgvector, read [what changed in 1.0](#what-changed-in-10), [why the index is not used](#why-the-index-is-not-used) and [searching with a filter](#searching-with-a-filter).

**Tested with** (December 2026): pgvector 1.0.0, PostgreSQL 17.12, `pgvector` for Python 0.5.1, `psycopg` 3.3.10, `fastembed` 0.10.0 and Python 3.13. All outputs on this page come from real runs on a laptop, in Docker. The query plans use made-up vectors with 64 numbers each. Use them to learn the *shape* of a plan, not to predict your speed. [Page 4](./04-operations-and-benchmarks.md) measures real embeddings.

---

## Table of Contents

1. [Install and upgrade](#install-and-upgrade)
2. [What changed in 1.0](#what-changed-in-10)
3. [Design the tables](#design-the-tables)
4. [Load and update documents](#load-and-update-documents)
5. [Search from Python](#search-from-python)
6. [Load many rows with COPY](#load-many-rows-with-copy)
7. [Operators and operator classes](#operators-and-operator-classes)
8. [Build an HNSW index](#build-an-hnsw-index)
9. [IVFFlat, the smaller choice](#ivfflat-the-smaller-choice)
10. [Read the query plan](#read-the-query-plan)
11. [Why the index is not used](#why-the-index-is-not-used)
12. [Searching with a filter](#searching-with-a-filter)
13. [Hybrid search in one query](#hybrid-search-in-one-query)
14. [Smaller indexes with one-bit vectors](#smaller-indexes-with-one-bit-vectors)
15. [Tenants and row-level security](#tenants-and-row-level-security)
16. [Updates, deletes and VACUUM](#updates-deletes-and-vacuum)
17. [Connections, async code and LangChain](#connections-async-code-and-langchain)
18. [Translating old tutorials](#translating-old-tutorials)
19. [Common mistakes](#common-mistakes)
20. [Interview questions](#interview-questions)

---

## Install and upgrade

*In this section*: get a database with pgvector, turn it on, and upgrade it later.

**pgvector** is an *extension*: extra code that adds a vector type, distance operators and two index types to PostgreSQL. It is not a separate server.

```bash
docker run -d --name vectors --shm-size=1g -p 5432:5432 \
  -e POSTGRES_PASSWORD=local pgvector/pgvector:1.0.0-pg17

export DATABASE_URL=postgresql://postgres:local@localhost:5432/postgres
pip install "psycopg[binary,pool]==3.3.10" "pgvector==0.5.1" "fastembed==0.10.0" numpy
```

`--shm-size` is shared memory. Building an HNSW index with several workers needs it, and the container's small default is a common cause of failed builds.

Turn it on **once in each database**. The extension is called `vector`, not `pgvector`:

```sql
CREATE EXTENSION IF NOT EXISTS vector;
SELECT extversion FROM pg_extension WHERE extname = 'vector';     -- 1.0.0
```

**On a managed service** (Amazon RDS, Cloud SQL, Azure, Supabase, Neon and others) you don't install files. You only run `CREATE EXTENSION`. But the provider decides which version you can have, and it may be behind. Run the second query before you copy any setting from this page.

**To upgrade**, two steps are needed. People often forget the second:

1. Install the new files, for example with a new Docker image or a package.
2. In **every** database, run `ALTER EXTENSION vector UPDATE;`.

---

## What changed in 1.0

*In this section*: three new defaults that change your results or your speed. Read it before you upgrade a real system.

| Setting | Before 1.0 | Since 1.0 | What you will notice |
|---|---|---|---|
| `hnsw.iterative_scan` | `off` | `strict_order` | Filtered searches return enough rows. Before, they often returned too few |
| `ivfflat.probes` | `1` | `-1`, which means the square root of `lists` | Better results, slower queries |
| PostgreSQL 13 and 14 | Supported | Not supported | Upgrade PostgreSQL first |

There is one trap. If a query has a **distance limit in `WHERE`**, the first change can make it much slower. We show this [below](#a-distance-limit-in-where), with the fix.

To keep the old behaviour while you test, set it for the database:

```sql
ALTER DATABASE postgres SET hnsw.iterative_scan = off;
ALTER DATABASE postgres SET ivfflat.probes = 1;
-- and to go back to the new defaults:
ALTER DATABASE postgres RESET hnsw.iterative_scan;
ALTER DATABASE postgres RESET ivfflat.probes;
```

Both apply to new connections only.

---

## Design the tables

*In this section*: a schema for documents and their chunks, and which vector type to choose.

First, a small file for connections. `register_vector` teaches the driver about vectors, so that you can pass numpy arrays.

```python title="db.py"
import os

from pgvector.psycopg import register_vector
from psycopg_pool import ConnectionPool

URL = os.environ["DATABASE_URL"]          # postgresql://user:password@host:5432/name


def prepare(connection):
    register_vector(connection)           # numpy arrays in. Out come Vector objects: use .to_numpy()


def open_pool() -> ConnectionPool:
    """The extension must exist first, because register_vector looks up its types."""
    return ConnectionPool(URL, min_size=1, max_size=5, configure=prepare, open=True)
```

Now the tables. A long document is cut into [chunks](../../ai-glossary.md#chunk--chunking), and each chunk has one vector.

```python title="schema.py"
import psycopg

import db

SCHEMA = """
CREATE EXTENSION IF NOT EXISTS vector;
CREATE SCHEMA IF NOT EXISTS kb;

CREATE TABLE IF NOT EXISTS kb.documents (
    id            bigint PRIMARY KEY,
    tenant_id     text NOT NULL,
    topic         text NOT NULL,
    public        boolean NOT NULL,
    content_hash  text NOT NULL,                 -- has the text changed since we embedded it?
    updated_at    timestamptz NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)
);

CREATE TABLE IF NOT EXISTS kb.chunks (
    id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    document_id      bigint NOT NULL,
    tenant_id        text NOT NULL,              -- copied here, so a search needs no join
    position         integer NOT NULL CHECK (position >= 0),
    body             text NOT NULL CHECK (body <> ''),
    embedding_model  text NOT NULL,
    embedding        halfvec(384) NOT NULL,
    search           tsvector GENERATED ALWAYS AS (to_tsvector('english', body)) STORED,
    UNIQUE (document_id, position),
    FOREIGN KEY (tenant_id, document_id)         -- a chunk cannot belong to another tenant
        REFERENCES kb.documents (tenant_id, id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS chunks_embedding ON kb.chunks USING hnsw (embedding halfvec_cosine_ops);
CREATE INDEX IF NOT EXISTS chunks_search    ON kb.chunks USING gin (search);
CREATE INDEX IF NOT EXISTS chunks_tenant    ON kb.chunks (tenant_id);
"""


def create() -> None:
    with psycopg.connect(db.URL) as connection:
        connection.execute("SELECT pg_advisory_xact_lock(4202)")     # two deploys at once are safe
        connection.execute(SCHEMA)


if __name__ == "__main__":
    create()
    print("schema ready")
```

**Why each part is there**

- **`content_hash`** tells you whether a text changed. Creating embeddings costs time or money, so skip what is the same.
- **`embedding_model`** says which model made the vector. Vectors from two models can't be compared, even if they have the same length. [Page 4](./04-operations-and-benchmarks.md) shows how to change models without downtime.
- **`tenant_id` is in both tables.** A search can filter without a join. The two-column foreign key makes sure that both copies agree.
- **`halfvec(384)`** fixes the length. A vector of another length is refused: `expected 384 dimensions, not 768`.
- **`NOT NULL`** on the vector. A row with a null vector, or with only zeros, is **not in the index**. It appears in an exact search and silently disappears from an indexed one.
- **`search`** is for full-text search. PostgreSQL fills it in by itself.

In a real project, put this SQL in your migration tool. Build the index on a big table with [`CONCURRENTLY`](#build-an-hnsw-index), not as shown here.

### vector or halfvec?

`vector` stores each number in 4 bytes. `halfvec` uses 2 bytes. We stored 2,000 vectors of 1,536 numbers and measured:

| Type | One value | Table, for each row | HNSW index, for each row | 1 million rows, table and index |
|---|---|---|---|---|
| `vector(1536)` | 6,148 bytes | 8.4 KB | 8.2 KB | about 16.6 GB |
| `halfvec(1536)` | 3,076 bytes | 4.2 KB | 4.1 KB | about 8.3 GB |

The rows take more space than the values, because PostgreSQL stores data in 8 KB pages, and a large value can't always fill a page.

**Start with `halfvec`.** The lost precision rarely changes which chunks are found, but measure it on your data. There is a second reason: the limits.

| Type | Longest vector you can store | Longest vector you can index with HNSW |
|---|---|---|
| `vector` | 16,000 | **2,000** |
| `halfvec` | 16,000 | **4,000** |
| `bit` | — | 64,000 |

A 3,072-number embedding in a `vector` column works well until the day you add an index:

```text
ERROR:  vector column cannot have more than 2000 dimensions for hnsw index
HINT:  Use halfvec or binary quantization.
```

If the table already uses `vector`, you can index a smaller copy. The query must then use **the same expression**:

```sql
CREATE INDEX ON items USING hnsw ((embedding::halfvec(1536)) halfvec_cosine_ops);
SELECT id FROM items ORDER BY embedding::halfvec(1536) <=> $1 LIMIT 5;
```

---

## Load and update documents

*In this section*: save a document so that running the job twice is safe, and changed text gets new vectors.

```python title="ingest.py"
import hashlib

import db
import schema
from articles import ARTICLES
from embed import MODEL, embed_documents


def save(connection, document_id, tenant, topic, public, pieces) -> bool:
    """Save one document. Returns False if the text is the same, so no embedding was needed."""
    digest = hashlib.sha256("\x00".join([MODEL, *pieces]).encode()).hexdigest()
    old = connection.execute("SELECT content_hash FROM kb.documents WHERE id = %s", (document_id,)).fetchone()
    if old and old[0] == digest:                  # same text, but someone may have made it private
        connection.execute("UPDATE kb.documents SET topic = %s, public = %s, updated_at = now() "
                           "WHERE id = %s AND (topic, public) IS DISTINCT FROM (%s, %s)",
                           (topic, public, document_id, topic, public))
        return False

    vectors = embed_documents(pieces)             # slow, so do it before any row is locked
    connection.execute(
        """INSERT INTO kb.documents (id, tenant_id, topic, public, content_hash)
           VALUES (%s, %s, %s, %s, %s)
           ON CONFLICT (id) DO UPDATE SET topic = EXCLUDED.topic, public = EXCLUDED.public,
               content_hash = EXCLUDED.content_hash, updated_at = now()""",
        (document_id, tenant, topic, public, digest))
    with connection.cursor() as cursor:
        cursor.executemany(
            """INSERT INTO kb.chunks (document_id, tenant_id, position, body, embedding_model, embedding)
               VALUES (%s, %s, %s, %s, %s, %s)
               ON CONFLICT (document_id, position) DO UPDATE SET body = EXCLUDED.body,
                   embedding_model = EXCLUDED.embedding_model, embedding = EXCLUDED.embedding""",
            [(document_id, tenant, n, text, MODEL, vector)
             for n, (text, vector) in enumerate(zip(pieces, vectors))])
    connection.execute("DELETE FROM kb.chunks WHERE document_id = %s AND position >= %s",
                       (document_id, len(pieces)))            # the new version may be shorter
    return True


def load_articles(pool) -> int:
    changed = 0
    for document_id, tenant, topic, public, text in ARTICLES:
        with pool.connection() as connection:                 # one transaction for each document
            changed += save(connection, document_id, tenant, topic, public, [text])
    return changed


if __name__ == "__main__":
    schema.create()
    with db.open_pool() as pool:
        load_articles(pool)
        print("changed the second time:", load_articles(pool))
        with pool.connection() as connection:
            save(connection, 99, "acme", "notes", True, ["A short note."])
            save(connection, 99, "acme", "notes", False, ["A short note."])      # only `public` changed
            row = connection.execute("SELECT public FROM kb.documents WHERE id = 99").fetchone()
            print("still public:", row[0])
            connection.execute("DELETE FROM kb.documents WHERE id = 99")
```

It prints `changed the second time: 0` and `still public: False`. Five details to copy:

1. **The model name is part of the hash.** If you change the model, every document counts as changed.
2. **The embedding is made before any write.** A slow call inside a transaction holds locks while it waits.
3. **`ON CONFLICT … DO UPDATE`** inserts a new row or updates the old one. This is called an *upsert*.
4. **"Same text" does not mean "nothing changed".** An early version of this file returned at once when the hash matched. A document that became private then stayed public, with no error. Always save the permissions.
5. **The last `DELETE`** removes leftover chunks. Without it, a document that shrinks from ten chunks to six keeps four old ones, and your search will find them.

---

## Search from Python

*In this section*: the basic search, with one filter.

```python title="search.py"
import db
import schema
from embed import embed_question
from ingest import load_articles

SEARCH = """
SELECT document_id, body, 1 - (embedding <=> %(q)s::halfvec(384)) AS similarity
FROM kb.chunks
WHERE tenant_id = %(tenant)s
ORDER BY embedding <=> %(q)s::halfvec(384)
LIMIT %(k)s
"""


def search(connection, tenant: str, question: str, k: int = 3):
    return connection.execute(SEARCH, {"q": embed_question(question), "tenant": tenant, "k": k}).fetchall()


if __name__ == "__main__":
    schema.create()
    with db.open_pool() as pool:
        load_articles(pool)
        with pool.connection() as connection:
            for document_id, body, similarity in search(connection, "acme", "how do I get my money back?"):
                print(document_id, round(similarity, 2), body)
```

```text
2 0.75 Refunds go back to the original card. The bank needs 5 to 10 days.
1 0.73 You can return an item within 14 days of delivery and get your money back.
7 0.67 Error E-4012 means that your card was declined. Try another card.
```

- `<=>` is the **distance**, so smaller is better, and you sort upwards. For people, show `1 - distance`, which is the [cosine similarity](../../ai-glossary.md#cosine-similarity).
- **Write the type after the parameter**: `%(q)s::halfvec(384)`. The driver sends numpy arrays as `vector`. The cast makes both sides the same type as the index.
- **There is always a "best" result.** Article 7 has nothing to do with money back, and still scores 0.67. A search with no good answer looks just like this one. Choose a limit from tests on your own questions, or let a [reranker](../../ai-glossary.md#reranker--reranking) or the model reject weak results.

With twelve rows, PostgreSQL does not use the vector index at all. It compares every row. This is called **exact search**: it is always right, and for a few thousand rows it is also fast.

---

## Load many rows with COPY

*In this section*: the quick way to load a first big set.

`COPY` sends rows as one stream, not as thousands of separate `INSERT` commands. Load first, and build the index after.

```python title="bulk_load.py"
import time

import numpy as np
from pgvector import HalfVector

import db
import schema

schema.create()
vectors = np.random.default_rng(1).normal(size=(20_000, 64)).astype(np.float32)

with db.open_pool() as pool, pool.connection() as connection:
    connection.execute("DROP TABLE IF EXISTS bulk_demo")
    connection.execute("CREATE TABLE bulk_demo (id bigint PRIMARY KEY, embedding halfvec(64) NOT NULL)")

    started = time.perf_counter()
    with connection.cursor().copy(
            "COPY bulk_demo (id, embedding) FROM STDIN WITH (FORMAT BINARY)") as copy:
        copy.set_types(["int8", "halfvec"])       # binary COPY never converts, so types must match exactly
        for row_id, vector in enumerate(vectors):
            copy.write_row((row_id, HalfVector(vector)))
    print(f"copied in {time.perf_counter() - started:.1f} s")

    connection.execute("SET LOCAL maintenance_work_mem = '256MB'")
    started = time.perf_counter()
    connection.execute("CREATE INDEX ON bulk_demo USING hnsw (embedding halfvec_cosine_ops)")
    print(f"indexed in {time.perf_counter() - started:.1f} s")
    print(connection.execute("SELECT count(*) FROM bulk_demo").fetchone()[0], "rows")
```

On our laptop, 20,000 short vectors were copied in 0.1 seconds, and the index took 6.4. **The index is the slow part**, so plan time for it.

> **Careful:** binary `COPY` does not convert types. If the column is `halfvec`, wrap each array in `HalfVector(...)`, and name the types with `set_types`. A plain numpy array gives a confusing error: `'numpy.ndarray' object has no attribute 'to_binary'`.

---

## Operators and operator classes

*In this section*: four ways to measure distance. The index must match the operator.

| Operator | Distance | Operator class for `vector` | For `halfvec` |
|---|---|---|---|
| `<=>` | Cosine | `vector_cosine_ops` | `halfvec_cosine_ops` |
| `<#>` | Inner product, times -1 | `vector_ip_ops` | `halfvec_ip_ops` |
| `<->` | Straight line (L2) | `vector_l2_ops` | `halfvec_l2_ops` |
| `<+>` | Sum of differences (L1) | `vector_l1_ops` | `halfvec_l1_ops` |

An **operator class** tells an index which operator it helps with. An index with `vector_cosine_ops` helps `<=>`, and nothing else.

**Which one?** Use the one your embedding model's page recommends. For most text models, that is cosine. If all your vectors have length 1, then cosine, inner product and L2 give the same *order*, and `<#>` needs the least work. `<#>` gives negative numbers, because PostgreSQL can only sort upwards with an index. Multiply by -1 to show the value.

---

## Build an HNSW index

*In this section*: build it without stopping your users, watch it, and choose how hard each search looks.

**HNSW** joins each vector to its near neighbours. A search walks along these connections and skips most of the table. The result is *approximate*: it can miss a row. The share of true results that it finds is called [recall](../../ai-glossary.md#recall-and-recallk).

The rest of this page uses a table called `lab`. Run this in `psql`:

```sql title="lab.sql"
CREATE EXTENSION IF NOT EXISTS vector;
DROP TABLE IF EXISTS lab;
CREATE TABLE lab (
    id        integer PRIMARY KEY,
    tenant    integer NOT NULL,
    embedding vector(64) NOT NULL
);

-- 200 groups of similar vectors, 30,000 rows. Tenant 7 owns only 1% of them.
SELECT setseed(0.42);
CREATE TEMP TABLE centre AS
SELECT c, array_agg(random() - 0.5 ORDER BY d) AS v
FROM generate_series(0, 199) c, generate_series(1, 64) d GROUP BY c;

INSERT INTO lab
SELECT i, CASE WHEN i % 100 = 0 THEN 7 ELSE i % 5 END,
       (SELECT array_agg(centre.v[d] + 0.35 * (random() - 0.5) ORDER BY d)
        FROM generate_series(1, 64) d WHERE i = i)::vector
FROM generate_series(1, 30000) i
JOIN centre ON c = abs(hashint4(i)) % 200;

CREATE INDEX lab_hnsw ON lab USING hnsw (embedding vector_cosine_ops);
ANALYZE lab;
```

For a real table with users on it, build it like this:

```sql
SET maintenance_work_mem = '512MB';             -- the graph should fit in this
SET max_parallel_maintenance_workers = 4;       -- plus the main process

CREATE INDEX CONCURRENTLY chunks_embedding_new
ON kb.chunks USING hnsw (embedding halfvec_cosine_ops)
WITH (m = 16, ef_construction = 64);            -- these two are the defaults
```

- **`CONCURRENTLY`** lets others keep writing. Without it, every insert waits until the build ends. It can't run inside a transaction, so tell your migration tool.
- **If it fails**, it leaves a broken index with the state `INVALID`. Drop it, and try again.
- **Memory decides the speed.** If the graph does not fit, you get a warning, and the build becomes much slower: `hnsw graph no longer fits into maintenance_work_mem after 4321 tuples`. The default is only 64 MB. In Docker, `--shm-size` must be larger than this setting. We used 2 GB with too little shared memory, and the build failed with `could not resize shared memory segment … No space left on device`.
- **`m`** is the number of connections for each vector, and **`ef_construction`** is how carefully the graph is built. Change them only if recall is still too low after you raise `ef_search`.

Watch the progress from another window:

```sql
SELECT phase, round(100.0 * blocks_done / nullif(blocks_total, 0), 1) AS percent
FROM pg_stat_progress_create_index;
```

### How hard each search looks

`hnsw.ef_search` is the number of candidates a search keeps while it walks. The default is 40. A higher value finds more true results and takes longer. Set it **for one transaction**, so that it can't affect the next user of the same connection:

```sql
BEGIN;
SET LOCAL hnsw.ef_search = 100;
SELECT id FROM lab ORDER BY embedding <=> (SELECT embedding FROM lab WHERE id = 100) LIMIT 10;
COMMIT;
```

Find the right number by measuring, as on [page 4](./04-operations-and-benchmarks.md).

---

## IVFFlat, the smaller choice

*In this section*: the other index type, and when it is worth using.

**IVFFlat** sorts vectors into groups, called *lists*. A search looks only into the nearest few lists, called *probes*.

```sql
CREATE INDEX lab_ivf ON lab USING ivfflat (embedding vector_cosine_ops) WITH (lists = 30);
DROP INDEX lab_ivf;          -- the next sections use only HNSW
```

On our `lab` table:

| | HNSW | IVFFlat |
|---|---|---|
| Build time | 2.4 s | 0.35 s |
| Size | 16 MB | 8.2 MB |
| Can be built on an empty table | Yes | No. The groups come from the data |
| Speed at the same recall | Better | Worse |
| When the data changes a lot over time | Stays good | Groups get old. Rebuild it |

**The size advantage disappears with long vectors.** With 1,536 numbers, the vectors fill almost the whole index, and both types took the same space in our [test on page 4](./04-operations-and-benchmarks.md#the-results). Only the short build time was left.

**How many lists?** The pgvector authors suggest `rows / 1000` up to one million rows, and the square root of the rows above that. With the 1.0 default, the number of probes is the square root of `lists`.

If you build it too early, PostgreSQL warns you:

```text
NOTICE:  ivfflat index created with little data
DETAIL:  This will cause low recall.
HINT:  Drop the index until the table has more data.
```

**Choose HNSW by default.** Choose IVFFlat if you rebuild the whole table often, for example every night, or if the HNSW graph does not fit in memory while you build it.

---

## Read the query plan

*In this section*: check what PostgreSQL really does. Do this for every search query you ship.

In `psql`, save a question vector in a variable, then ask for the plan:

```sql title="plan.sql"
SELECT embedding AS q FROM lab WHERE id = 100 \gset

EXPLAIN (ANALYZE, BUFFERS)
SELECT id FROM lab ORDER BY embedding <=> :'q' LIMIT 5;
```

```text
Limit  (cost=173.41..175.61 rows=5 width=12) (actual time=1.462..1.500 rows=5 loops=1)
  Buffers: shared hit=290
  ->  Index Scan using lab_hnsw on lab  (cost=173.41..13404.00 rows=30000 …) (actual … rows=5 loops=1)
        Order By: (embedding <=> '[…]'::vector)
        Buffers: shared hit=290
```

(`…` marks text that we cut.) Read these four things:

1. **`Index Scan using lab_hnsw`** with an **`Order By`** line: the vector index is used. `Seq Scan` plus `Sort` means that every row is compared.
2. **`Buffers: shared hit=290`**: it read 290 pages of 8 KB, all from memory. A line with `read=` means pages that came from disk. When an index does not fit in memory, that number is where your time goes.
3. **`rows=5`** in the `actual` part: check that you got as many rows as you asked for.
4. **`Rows Removed by Filter`**: work that was thrown away. We use it in the next sections.

---

## Why the index is not used

*In this section*: eight reasons, each one tried on the `lab` table. Your search is correct in all these cases, only slower.

An index scan needs all of this: `ORDER BY`, then **the column, the operator and a value**, going **upwards**, with a `LIMIT`.

| What we wrote | Plan | Why |
|---|---|---|
| `ORDER BY embedding <=> :'q' LIMIT 5` | **Index scan** | This is the correct form |
| `ORDER BY embedding <-> :'q' LIMIT 5` | Seq scan | The index is for `<=>` (cosine), not `<->` |
| `ORDER BY embedding <=> :'q'` | Seq scan | No `LIMIT` |
| `ORDER BY 1 - (embedding <=> :'q') DESC LIMIT 5` | Seq scan | It sorts by a calculation, not by the operator |
| `ORDER BY embedding <=> :'q' DESC LIMIT 5` | Seq scan | An index can only find the *nearest*, never the farthest |
| `ORDER BY cosine_distance(embedding, :'q') LIMIT 5` | Seq scan | Same maths, but a function is not the operator |
| `ORDER BY embedding::halfvec(64) <=> :'q' LIMIT 5` | Seq scan | The index is on `embedding`, not on the converted value |
| `WHERE embedding <=> :'q' < 0.1` | Seq scan | A limit on distance alone gives no order to follow |
| The correct form, on a table with 200 rows | Seq scan | Reading 200 rows is cheaper. This is a good decision |

The fourth one is the most common, because people want to *show* the similarity. Calculate it in the `SELECT` part, and sort by the plain distance, as `search.py` does.

A second sort key is fine: `ORDER BY embedding <=> :'q', id LIMIT 5` still used the index.

To check whether PostgreSQL *can't* use the index or just *doesn't want to*, turn off the other way for one transaction:

```sql
BEGIN;
SET LOCAL enable_seqscan = off;
EXPLAIN SELECT id FROM lab ORDER BY embedding <=> :'q' LIMIT 5;
ROLLBACK;
```

If the plan still shows a sequential scan, your query doesn't fit the index. Never use this setting in production code.

### A distance limit in WHERE

"Give me up to 500 results that are closer than 0.1" looks harmless:

```sql
SELECT id FROM lab
WHERE embedding <=> :'q' < 0.1
ORDER BY embedding <=> :'q' LIMIT 500;
```

```text
Index Scan using lab_hnsw on lab (actual time=0.234..158.799 rows=36 loops=1)
  Rows Removed by Filter: 18833
Execution Time: 159.349 ms
```

Only 36 rows are that close. PostgreSQL does not know that the rest are all farther away, so it goes on looking for 464 more. It stops only at a safety limit. A plain scan of the whole table took 4 ms.

Take the nearest rows first, and apply the distance limit **outside**:

```sql
WITH nearest AS MATERIALIZED (
    SELECT id, embedding <=> :'q' AS distance FROM lab ORDER BY distance LIMIT 100
)
SELECT id, distance FROM nearest WHERE distance < 0.1 ORDER BY distance;
```

```text
CTE Scan on nearest (actual time=0.230..0.639 rows=36 loops=1)
Execution Time: 0.693 ms
```

The same 36 rows, over 200 times faster. Before 1.0, the first query was fast too, because the search stopped after 40 candidates. So **look for this pattern before you upgrade.**

(The exact answer is 37 rows. The index missed one. That is what "approximate" means.)

---

## Searching with a filter

*In this section*: the classic problem of vector search, what 1.0 does about it, and four other ways to solve it.

### The problem

An HNSW index knows nothing about your `WHERE`. It finds the nearest vectors first, and PostgreSQL then removes the ones that don't fit. In `lab`, tenant 7 owns only 1% of the rows. This is the old behaviour:

```sql
SET hnsw.iterative_scan = off;
SELECT id FROM lab WHERE tenant = 7 ORDER BY embedding <=> :'q' LIMIT 10;
RESET hnsw.iterative_scan;
```

```text
Limit (actual … rows=1 loops=1)
  ->  Index Scan using lab_hnsw on lab (actual … rows=1 loops=1)
        Filter: (tenant = 7)
        Rows Removed by Filter: 39
```

We asked for ten rows and got **one**. The search kept 40 candidates, and 39 belonged to other tenants. There was no error. This is why a small customer says "the search finds nothing", while your own tests look fine.

The same limit applies without a filter: with `iterative_scan = off`, `LIMIT 100` returned only 40 rows.

### What 1.0 does

With an **iterative scan**, the search continues until it has enough rows:

```text
Limit (actual time=0.156..4.705 rows=10 loops=1)
  ->  Index Scan using lab_hnsw on lab (actual … rows=10 loops=1)
        Filter: (tenant = 7)
        Rows Removed by Filter: 781
Execution Time: 4.720 ms
```

Now there are ten rows, but it had to look at about 800 to find them. That took 20 times as long as the unfinished answer.

| Setting | Meaning |
|---|---|
| `hnsw.iterative_scan = strict_order` | The default. Results are in exact order of distance |
| `hnsw.iterative_scan = relaxed_order` | A little faster and often better recall, but the order can be slightly wrong. Sort again outside |
| `hnsw.max_scan_tuples` | Stop after about this many rows. The default is 20,000 |
| `hnsw.scan_mem_multiplier` | How much memory a scan may use, in units of `work_mem` |

> **Careful:** you can still get too few rows. When we lowered `max_scan_tuples` to 1,000 and asked for 100 rows of tenant 7, we got 10. With `work_mem` at 64 kB, we got 3. So always compare the number of rows you got with the number you wanted, and count the difference in your metrics.

IVFFlat has the same feature, but it is **off** by default there: `SET ivfflat.iterative_scan = relaxed_order;`.

### Four other ways

**1. A normal index on the filter column.** For a rare value, PostgreSQL takes all its rows and sorts them exactly. We gave a new tenant 8 only 30 rows:

```sql
CREATE INDEX lab_tenant ON lab (tenant);
```

```text
Limit (actual time=0.034..0.036 rows=10 loops=1)
  ->  Sort
        ->  Bitmap Heap Scan on lab (actual … rows=30 loops=1)
              ->  Bitmap Index Scan on lab_tenant
                    Index Cond: (tenant = 8)
```

It is fast, and it has perfect recall. PostgreSQL chooses between the two indexes from its statistics, so run `ANALYZE` after a big load. For tenant 7, with 300 rows, it still chose HNSW.

**2. A partial index.** This is an HNSW index for one value only:

```sql
CREATE INDEX lab_t7 ON lab USING hnsw (embedding vector_cosine_ops) WHERE tenant = 7;
-- when you have compared the plans: DROP INDEX lab_t7;
```

The same search took 0.23 ms instead of 4.7 ms, and removed no rows. The index was 176 kB. It is good for a few big values, such as `WHERE public`. It is not good for 5,000 tenants. There is a trap: the value must be visible when PostgreSQL makes the plan. With a reusable (generic) plan for `tenant = $1`, our partial index was ignored.

**3. Partitions.** PostgreSQL keeps each tenant, or group of tenants, in its own table with its own index:

```sql
CREATE TABLE lab_part (LIKE lab) PARTITION BY LIST (tenant);
CREATE TABLE lab_part_7 PARTITION OF lab_part FOR VALUES IN (7);
CREATE TABLE lab_part_rest PARTITION OF lab_part DEFAULT;
INSERT INTO lab_part SELECT * FROM lab;
CREATE INDEX ON lab_part USING hnsw (embedding vector_cosine_ops);
ANALYZE lab_part;
```

A search for tenant 7 read only `lab_part_7`. With 300 rows, it did an exact scan in 0.4 ms. Deleting a tenant becomes `DROP TABLE`, which is quick and leaves nothing behind. The price is that a primary key must include `tenant`, a search over all tenants must ask every partition, and thousands of partitions make planning slow.

**4. Relaxed limits for one query**: `SET LOCAL hnsw.ef_search = 200`. This is a small help for filters that keep, say, a quarter of the rows. It does not solve the 1% case.

| Your filter keeps | Start with |
|---|---|
| Most rows | Nothing special. The 1.0 default works |
| A few hundred rows | A normal index on the column |
| One of a few common values | A partial index |
| One tenant out of many, always | Partitions for large tenants, one shared partition for the rest |

Made-up vectors make these problems look worse than real ones, because in real data a tenant's texts are often similar to its questions. The effect is real, but measure its size on your own data.

---

## Hybrid search in one query

*In this section*: join search by meaning with search by words. In PostgreSQL, one query can do both.

> **Careful: test it before you ship it.** On a public set with marked answers, the method in this section found *fewer* right texts than vectors alone: 76% against 84%. The words half was too weak. With BM25 ranking, hybrid search was the best, with 88%. See [page 4](./04-operations-and-benchmarks.md#are-the-results-useful). It helps most with codes, names and exact words.

Vectors are good at meaning and weak at exact codes, names and numbers. Full-text search is the opposite. [Hybrid search](../../ai-glossary.md#hybrid-search) runs both and joins the two lists. **RRF** ([Reciprocal Rank Fusion](../../ai-glossary.md#rrf-reciprocal-rank-fusion)) is a simple way to join them: each list gives a row `1 / (60 + place)` points, and you add the points.

```mermaid
flowchart LR
    Q["Question"] --> E["Embedding"]
    E --> V["Vector index"]
    Q --> W["Text index"]
    V --> A["50 by meaning"]
    W --> B["50 by words"]
    A --> F["RRF"]
    B --> F
    F --> T["Best 3"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Embedding | The question as a vector |
| Vector index | HNSW, on `embedding` |
| Text index | GIN, on `search`. It maps each word to the rows that contain it |
| 50 by meaning, 50 by words | Two lists, each with its own order |
| RRF | Adds points for the place in each list |
| Best 3 | What you give to the model, or to a reranker |

```python title="hybrid.py"
import db
import schema
from embed import embed_question
from ingest import load_articles

HYBRID = """
WITH by_meaning AS (
    SELECT id, row_number() OVER (ORDER BY distance, id) AS place
    FROM (SELECT id, embedding <=> %(q)s::halfvec(384) AS distance
          FROM kb.chunks WHERE tenant_id = %(tenant)s
          ORDER BY distance LIMIT 50)
), by_words AS (
    SELECT id, row_number() OVER (ORDER BY score DESC, id) AS place
    FROM (SELECT id, ts_rank_cd(search, query) AS score
          FROM kb.chunks, websearch_to_tsquery('english', %(text)s) AS query
          WHERE tenant_id = %(tenant)s AND search @@ query
          ORDER BY score DESC LIMIT 50)
)
SELECT document_id, body, by_meaning.place, by_words.place,
       coalesce(1.0 / (60 + by_meaning.place), 0) + coalesce(1.0 / (60 + by_words.place), 0) AS score
FROM by_meaning
FULL JOIN by_words USING (id)
JOIN kb.chunks USING (id)
ORDER BY score DESC, id
LIMIT %(k)s
"""


def hybrid(connection, tenant: str, text: str, k: int = 3):
    return connection.execute(
        HYBRID, {"q": embed_question(text), "text": text, "tenant": tenant, "k": k}).fetchall()


if __name__ == "__main__":
    schema.create()
    with db.open_pool() as pool:
        load_articles(pool)
        with pool.connection() as connection:
            for text in ("E-4012", "how do I get my money back?"):
                print(text)
                for document_id, body, meaning, words, score in hybrid(connection, "acme", text):
                    print(f"  article {document_id}: meaning={meaning} words={words} score={score:.4f}")
```

```text
E-4012
  article 7: meaning=1 words=1 score=0.0328
  article 8: meaning=2 words=None score=0.0161
  article 2: meaning=3 words=None score=0.0159
how do I get my money back?
  article 1: meaning=2 words=1 score=0.0325
  article 2: meaning=1 words=None score=0.0164
  article 7: meaning=3 words=None score=0.0159
```

For the code, the words list contains exactly one article: the right one. By meaning, the two error codes look almost the same. With twelve articles the vector still won, but with thousands of codes you can't rely on that. For the second question, both lists agree on article 1, so it moves to the top.

- **The filter is in both halves.** If you forget it in one, you show another tenant's text.
- **`FULL JOIN`** keeps rows that are in only one list.
- **Each half has its own `LIMIT` in an inner query.** That gives the vector half the form that the index needs.
- **You can't add the two raw scores.** They have different scales. RRF uses only the places.

### Four problems with the words half

**1. All words must match.** `websearch_to_tsquery` joins words with AND. The question "why do I get E-4021 when I log in?" finds **nothing**, because article 8 does not contain "log". For questions from people, use OR and let the ranking decide:

```sql
SELECT document_id
FROM kb.chunks,
     (SELECT replace(websearch_to_tsquery('english', 'why do I get E-4021 when I log in?')::text,
                     ' & ', ' | ')::tsquery AS query)
WHERE search @@ query
ORDER BY ts_rank_cd(search, query) DESC;
```

Now article 8 is found, next to article 1, which contains only "get". The vector half helps to put them in order. This short trick is fine for simple questions, but its ranking is weak on long ones, so measure it. It has not been made for questions with quotes or minus signs.

**2. Codes are cut up in a surprising way.** PostgreSQL reads `E-4021` as `e` followed by `-4021`, a negative number. Searching for `E-4021` works, because the question is cut in the same way. Searching for `4021` finds **nothing**. If people search for codes, take them out with a regular expression when you load the text, and store them in their own column with a normal index.

**3. The language matters.** `'english'` turns "refunds" into "refund" and drops "the". For German text it does the wrong thing. Store the language with each document and use the matching configuration, or use `'simple'`, which changes nothing except upper case.

**4. The ranking is not [BM25](../../ai-glossary.md#bm25-best-matching-25).** `ts_rank_cd` does not know that a rare word matters more than a common one. In our test on page 4, this was the difference between a hybrid search that hurt and one that helped. If your tests show the same, look at an extension that adds BM25, or at a search engine.

The next step after joining is usually a reranker, which reads the best 20 to 50 texts again, more carefully. See [reranking in the RAG chapter](../../cca-f-master-guide/10-rag-and-knowledge.md#107-reranking).

---

## Smaller indexes with one-bit vectors

*In this section*: make the index about 20 times smaller, and get the lost quality back.

**Binary quantization** keeps one bit for each number: is it positive or not? In our test with 1,536 numbers, the index took 397 bytes for each row, not 8,196. One bit loses a lot, so you use it only to find candidates. Then you sort those with the full vectors.

```python title="binary_search.py"
"""Search one-bit vectors first, then put the best 100 in order with the full vectors."""
import numpy as np
from pgvector import HalfVector

import db
import schema

ROWS, SIZE, K = 20_000, 256, 10
rng = np.random.default_rng(3)
centres = rng.normal(size=(200, SIZE))
points = (centres[rng.integers(200, size=ROWS)] + 0.8 * rng.normal(size=(ROWS, SIZE))).astype(np.float32)
questions = points[:50] + 0.3 * rng.normal(size=(50, SIZE)).astype(np.float32)

EXACT = "SELECT id FROM bits_demo ORDER BY embedding <=> %(q)s::halfvec(256) LIMIT 10"
BITS = """SELECT id FROM bits_demo
          ORDER BY binary_quantize(embedding)::bit(256) <~> binary_quantize(%(q)s::halfvec(256)) LIMIT 10"""
RERANKED = """SELECT id FROM (
                  SELECT id, embedding FROM bits_demo
                  ORDER BY binary_quantize(embedding)::bit(256) <~> binary_quantize(%(q)s::halfvec(256))
                  LIMIT 100)
              ORDER BY embedding <=> %(q)s::halfvec(256) LIMIT 10"""


def ids(connection, sql, question):
    return {row[0] for row in connection.execute(sql, {"q": question})}


schema.create()
with db.open_pool() as pool, pool.connection() as connection:
    connection.execute("DROP TABLE IF EXISTS bits_demo")
    connection.execute("CREATE TABLE bits_demo (id int PRIMARY KEY, embedding halfvec(256) NOT NULL)")
    with connection.cursor().copy("COPY bits_demo FROM STDIN WITH (FORMAT BINARY)") as copy:
        copy.set_types(["int4", "halfvec"])
        for row_id, point in enumerate(points):
            copy.write_row((row_id, HalfVector(point)))
    connection.execute("""CREATE INDEX bits_index ON bits_demo
        USING hnsw ((binary_quantize(embedding)::bit(256)) bit_hamming_ops)""")
    connection.execute("SET LOCAL hnsw.ef_search = 100")          # at least as large as the inner LIMIT

    truth = [ids(connection, EXACT, q) for q in questions]        # no index fits this, so it is exact
    for name, sql in (("bits only", BITS), ("bits, then full vectors", RERANKED)):
        found = sum(len(ids(connection, sql, q) & t) for q, t in zip(questions, truth))
        print(f"{name}: recall {found / (K * len(questions)):.2f}")
```

```text
bits only: recall 0.38
bits, then full vectors: recall 0.99
```

The second step is not optional. Two more rules:

- **Take 10 times more candidates than you need**, and set `hnsw.ef_search` at least as high.
- **It works best with long vectors.** With 1,000 numbers or more, one bit each is still a lot of information. With 384 or fewer, test carefully before you use it.

Use it when the full index no longer fits in memory. Before that, it is only extra complexity.

---

## Tenants and row-level security

*In this section*: let the database add the tenant filter, so that one forgotten `WHERE` can't leak data.

**Row-level security** (RLS) is a rule on a table. PostgreSQL adds it to every query of a role.

```python title="tenants.py"
import psycopg

import db
import schema
from embed import embed_question
from ingest import load_articles

POLICY = """
DO $$ BEGIN CREATE ROLE kb_app NOLOGIN; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
GRANT USAGE ON SCHEMA kb TO kb_app;
GRANT SELECT ON kb.chunks TO kb_app;
ALTER TABLE kb.chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE kb.chunks FORCE ROW LEVEL SECURITY;              -- the table's owner must obey too
DROP POLICY IF EXISTS one_tenant ON kb.chunks;
CREATE POLICY one_tenant ON kb.chunks
    USING (tenant_id = (SELECT current_setting('app.tenant', true)));
"""

# There is no tenant in this query. The database adds it.
SEARCH = "SELECT document_id, tenant_id FROM kb.chunks ORDER BY embedding <=> %s::halfvec(384) LIMIT 5"


def search_as(pool, tenant: str, question: str):
    vector = embed_question(question)
    with pool.connection() as connection:                    # one transaction
        connection.execute("SET LOCAL ROLE kb_app")          # in production: log in as this role
        connection.execute("SELECT set_config('app.tenant', %s, true)", (tenant,))     # true = LOCAL
        return connection.execute(SEARCH, (vector,)).fetchall()


if __name__ == "__main__":
    schema.create()
    with psycopg.connect(db.URL) as admin:
        admin.execute("SELECT pg_advisory_xact_lock(4202)")
        admin.execute(POLICY)
    with db.open_pool() as pool:
        load_articles(pool)
        for tenant in ("acme", "globex"):
            print(tenant, {row[1] for row in search_as(pool, tenant, "refund")})

        with pool.connection() as connection:                # the same pool, but nobody set a tenant
            connection.execute("SET LOCAL ROLE kb_app")
            print("no tenant set:", connection.execute("SELECT count(*) FROM kb.chunks").fetchone()[0], "rows")
```

```text
acme {'acme'}
globex {'globex'}
no tenant set: 0 rows
```

The query has no tenant in it, and each customer sees only its own rows. If the code forgets to set the tenant, it gets nothing. That is the safe way to fail.

**Four ways to believe you are protected when you are not**

1. **You are logged in as a superuser.** Superusers ignore every policy, even with `FORCE`. So do roles with `BYPASSRLS`. Your app needs its own ordinary role.
2. **You are logged in as the table's owner.** The owner ignores policies too, unless you use `FORCE ROW LEVEL SECURITY`. In our test, the owner saw all rows before `FORCE`, and only the allowed ones after it.
3. **The setting stays on the connection.** The third argument of `set_config` must be `true`, which means "until the end of this transaction". With `false`, the tenant stays on the pooled connection, and the next request sees the last customer's data.
4. **The tenant comes from the request body.** Take it from the login.

After such a transaction, `current_setting` returns an **empty string**, not null. With a text column that is harmless. With a number, write `nullif(current_setting('app.tenant', true), '')::int`, or the empty string causes an error.

### What it does to your plans

- **Vector search still uses HNSW**, and the policy acts as a filter. So you have the [filter problem](#searching-with-a-filter) again, for every small tenant. In our test with iterative scans off, the 1% tenant again got one row instead of ten.
- **Full-text search stops using its GIN index.** PostgreSQL will not run an operator on hidden rows unless the operator is marked *leakproof* (it can't reveal their content), and `@@` is not. Our plan changed from the index on `search` to the index on `tenant_id`, and the words became a filter:

```text
Bitmap Heap Scan on chunks
  Recheck Cond: (tenant_id = (InitPlan 1).col1)
  Filter: (search @@ '''e'' <-> ''-4021'''::tsquery)
  ->  Bitmap Index Scan on chunks_tenant
```

That is fine for a tenant with thousands of chunks, and slow for one with millions. So index the tenant column, and use partitions for large tenants.

RLS is a second lock on the door. Keep the tenant filter in your queries too: it helps the planner, and it shows the intention. Permissions *inside* a tenant, such as private documents, are covered in [access-controlled retrieval](../../cca-f-master-guide/10-rag-and-knowledge.md#10111-access-controlled-retrieval).

---

## Updates, deletes and VACUUM

*In this section*: what happens to the index when rows change, and how to clean up.

**An update writes a new row version.** PostgreSQL never changes a row in place. If any indexed column changed, the new version also needs a new entry in *every* index, including the vector index. On a copy of `lab`, changing only a number in 15,000 rows took 2.8 seconds, because each row had to find its place in the graph again.

So keep columns that change often, such as `last_viewed_at` or `view_count`, **in another table**. If you must keep them here, don't index them, and leave free space in the pages (`WITH (fillfactor = 80)`). Then PostgreSQL can usually skip the indexes: in our test, 505 of 506 updates did.

**A delete only marks the row.** The vector stays in the graph until `VACUUM` removes it. PostgreSQL runs `VACUUM` by itself, but cleaning an HNSW graph is slow, because the neighbours must be joined again. After we deleted half of 30,000 rows, `VACUUM` took 12.9 seconds. Building the whole index took about 2.5.

After a **large** delete, build the index again first:

```sql
REINDEX INDEX CONCURRENTLY kb.chunks_embedding;
VACUUM (ANALYZE) kb.chunks;
```

`CONCURRENTLY` keeps the table usable, but needs space for a second copy of the index.

If a customer asks you to delete their data, remember that a deleted row stays on disk until `VACUUM`, and in your backups for longer.

---

## Connections, async code and LangChain

*In this section*: pools, the async version, and using pgvector through a framework.

**Pool.** `db.py` already uses one. `register_vector` runs once for each new connection, through `configure`. The extension must exist *before* the pool opens, or you get an error that the `vector` type was not found.

**Async.** Use `register_vector_async`. Creating the embedding is heavy work, so move it to a thread, or it stops every other request:

```python title="async_search.py"
import asyncio

from pgvector.psycopg import register_vector_async
from psycopg_pool import AsyncConnectionPool

import db
import schema
from embed import embed_question
from ingest import load_articles
from search import SEARCH


async def main():
    async with AsyncConnectionPool(db.URL, configure=register_vector_async) as pool:
        vector = await asyncio.to_thread(embed_question, "my card does not work")   # CPU work
        async with pool.connection() as connection:
            cursor = await connection.execute(SEARCH, {"q": vector, "tenant": "acme", "k": 1})
            print((await cursor.fetchone())[1])


schema.create()
with db.open_pool() as setup_pool:
    load_articles(setup_pool)
asyncio.run(main())
```

**Settings and poolers.** `SET LOCAL` inside a transaction is safe with PgBouncer in transaction mode. A plain `SET` is not, because the next query may use another connection.

**LangChain** has a pgvector integration, in the `langchain-postgres` package. It creates its own tables. That is quick for a first version. For a real product, keep the schema from this page, and wrap your search function as a [tool or retriever](../01-langchain/03-rag-testing-and-production.md). You then keep your constraints, your tenant rule and your hybrid query.

---

## Translating old tutorials

*In this section*: advice you will find in older articles, and what is true now.

| Old advice | Now |
|---|---|
| "Filtered HNSW searches return too few rows" | Fixed by default since 1.0. Before that, set `hnsw.iterative_scan` (from 0.8) |
| "Put the distance limit in `WHERE`" | Use a `MATERIALIZED` CTE, or it can be very slow on 1.0 |
| "Set `ivfflat.probes`, because the default is 1" | The default is the square root of `lists` |
| "pgvector can only index 2,000 dimensions" | 4,000 with `halfvec`, 64,000 with one-bit vectors |
| "Start with IVFFlat" | Start with HNSW |
| `embedding vector(1536)` everywhere | `halfvec(1536)` takes half the space |
| "Normalise, then use L2" | Use `<=>`, or `<#>` if the length is 1 |
| Building strings such as `'[0.1,0.2]'` in Python | `register_vector`, and pass a numpy array |
| `from pgvector.psycopg2 import …` in new code | `from pgvector.psycopg import …`, for psycopg 3 |

---

## Common mistakes

*In this section*: a list to check your code against before a review.

| Mistake | What happens | Do this instead |
|---|---|---|
| Sorting by `1 - distance` | The whole table is read | Sort by the distance, calculate the similarity in `SELECT` |
| Index for one operator, query with another | The whole table is read, with no warning | Match the operator class |
| Testing only with your largest tenant | Small tenants get few or no results | Test with the smallest |
| Trusting `LIMIT 10` to give ten rows | Missing results that nobody sees | Count the rows |
| `CREATE INDEX` without `CONCURRENTLY` on a live table | All writes wait | `CONCURRENTLY`, outside a transaction |
| Mixing vectors from two models in one search | Much worse results, with no error | Store the model name, and filter by it |
| Running the app as owner or superuser | RLS protects nothing | An ordinary role, plus `FORCE` |
| `view_count` next to the vector, and indexed | Every view updates the graph | A separate table |
| No exact search to compare with | You never learn your recall | Measure it, as on [page 4](./04-operations-and-benchmarks.md) |

---

## Interview questions

*In this section*: six questions, with answers you could say out loud.

**Q1.** Your vector search takes two seconds on one million rows, although there is an HNSW index. What do you check?

<details><summary>Answer</summary>

I run `EXPLAIN (ANALYZE, BUFFERS)`. If I see a sequential scan, the query does not fit the index: another operator, no `LIMIT`, sorting by a calculated similarity, or a missing cast. If the index is used, I look at the buffers. Many pages from disk mean that the index does not fit in memory, so I'd consider `halfvec` or one-bit vectors. If many rows are removed by the filter, the filter is the problem, and I'd look at a normal index, a partial index or partitions.
</details>

**Q2.** A small customer reports that search finds nothing, but it works for large ones. Why?

<details><summary>Answer</summary>

All customers probably share one HNSW index, and the filter runs after the search. The index returns 40 candidates, and none of them belongs to the small customer. Before pgvector 1.0 that was the default behaviour. I'd check the version and `hnsw.iterative_scan`, and compare with an exact search. For the long term, I'd add an index on the tenant column, so that small tenants get an exact search, and partitions for the largest ones. I'd also add a metric for searches that return too few rows.
</details>

**Q3.** What do you check before upgrading from pgvector 0.8 to 1.0?

<details><summary>Answer</summary>

Queries with a distance limit in `WHERE`, because iterative scans are now on by default and such a query can read a large part of the index. I move the limit outside a materialized CTE. I check IVFFlat queries, because they now use more probes, so they are slower but better. I check that we run PostgreSQL 15 or newer. Then I run `ALTER EXTENSION vector UPDATE` in each database, and compare recall and latency on our own questions. If something goes wrong, I can set the old defaults for the database.
</details>

**Q4.** Why use hybrid search, and why not just add the two scores?

<details><summary>Answer</summary>

Vectors find meaning, but they are weak on codes, names and numbers. Full-text search finds exact words and misses other ways to say the same thing. The two scores have different scales, so a sum would mostly follow the larger one. RRF uses only the place in each list, so no scaling is needed. In PostgreSQL I'd also watch that `websearch_to_tsquery` requires all words, which finds nothing for long questions.
</details>

**Q5.** Is row-level security enough to separate tenants in a vector search?

<details><summary>Answer</summary>

It's a good second barrier if it's set up correctly. The app must use an ordinary role, not the owner or a superuser, and the tenant must be set for one transaction only, from the login. It does not solve quality or speed. The policy is a filter after the index, so small tenants can lose results, and full-text search can't use its GIN index. I'd keep the tenant in the query as well, index it, and use partitions for large tenants. I'd have a test that tries to read another tenant's row.
</details>

**Q6.** When would you leave pgvector for a dedicated vector database?

<details><summary>Answer</summary>

When I have measured a limit. Examples are an index that doesn't fit in the memory of the largest server we want to pay for, search traffic that slows down our normal transactions, or filters that partitions can't handle. Before that, I'd try `halfvec`, one-bit vectors with a second step, and a separate read replica for search. Leaving means keeping two systems in step, so a deleted document must also disappear from the second one, and permissions must be built again.
</details>

---

## Navigation

**Previous:** [Vector Databases 1: Choosing and first search](./01-choosing-and-first-search.md)

**Next:** [Vector Databases 3: Qdrant how-to](./03-qdrant-how-to.md)

**Related:** [4: Operations and benchmarks](./04-operations-and-benchmarks.md) · [5: Staff project](./05-staff-project.md) · [LangChain 3: RAG, testing and production](../01-langchain/03-rag-testing-and-production.md) · [RAG chapter: vector databases](../../cca-f-master-guide/10-rag-and-knowledge.md#105-vector-databases) · [Document ingestion](../../ai-engineering-architecture/02-document-parsing-and-ingestion-architecture.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: the sources behind this page. pgvector changes fast, so check them against your version.

- [pgvector README](https://github.com/pgvector/pgvector) and [changelog](https://github.com/pgvector/pgvector/blob/master/CHANGELOG.md)
- [pgvector for Python](https://github.com/pgvector/pgvector-python)
- [PostgreSQL: Using EXPLAIN](https://www.postgresql.org/docs/17/using-explain.html)
- [PostgreSQL: Row security policies](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)
- [PostgreSQL: Full text search](https://www.postgresql.org/docs/17/textsearch.html)
- [PostgreSQL: Table partitioning](https://www.postgresql.org/docs/17/ddl-partitioning.html)

**Practice**

- Add a `language` column to `kb.chunks`, and make the words half of `hybrid.py` use it.
- Give a new tenant three articles in a table with 30,000 others. Compare the results with `hnsw.iterative_scan` on and off, then with an index on the tenant.
- Write a test that connects as `kb_app`, sets the tenant to `acme`, and fails if any `globex` row comes back, also when the query has no `ORDER BY`.
