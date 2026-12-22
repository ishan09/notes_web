# Vector Databases 1: Choosing One, and Your First Search

> **Before You Start**: this page shows how to store text as numbers, search it by meaning, and choose a tool for the job. You need basic Python and a little SQL. It helps to know:
> - [what an embedding is](../../ai-glossary.md#embedding): a list of numbers that stands for the meaning of a text
> - [how RAG works](../../cca-f-master-guide/10-rag-and-knowledge.md) (retrieval-augmented generation): finding text first, then letting a model answer from it

**What you will be able to do after this page**

- Search text by meaning in ten lines of Python, with no database.
- Say what a similarity score means, and why "keep everything above 0.7" is a bad rule.
- Name the questions that vector search answers badly, and show it with a test.
- Do the same add, search, filter, update and delete in five different tools.
- Decide whether you need an index, or a separate vector database, at all.
- Keep your choice replaceable, with one small file and one test.

**How to read this page**: read the first five sections in order and run the code. Then use the five tool sections as recipes, and [the decision tables](#which-one-should-you-choose) when you must choose. If you already use one of these tools, start with [what vector search is bad at](#what-vector-search-is-bad-at).

**Tested with** (December 2026): Python 3.13, PostgreSQL 17.12 with pgvector 1.0.0, `pgvector` 0.5.1, `psycopg` 3.3.10, `qdrant-client` 1.21.0, `chromadb` 1.5.9, `lancedb` 0.42.1, `faiss-cpu` 1.16.1, `fastembed` 0.10.0 and `numpy` 2.5.5. The scores come from a real embedding model on our computer (an Apple M2 Pro). We **ran** pgvector, Qdrant's local mode, Chroma, LanceDB and FAISS. We only **read the documentation** of Weaviate, Milvus, Pinecone, Elasticsearch and OpenSearch, and the tables say so.

---

## Table of Contents

1. [What a vector database does](#what-a-vector-database-does)
2. [Set up](#set-up)
3. [Search in ten lines](#search-in-ten-lines)
4. [Three ways to compare vectors](#three-ways-to-compare-vectors)
5. [What the score means](#what-the-score-means)
6. [What vector search is bad at](#what-vector-search-is-bad-at)
7. [One job, five tools](#one-job-five-tools)
8. [Do you need an index?](#do-you-need-an-index)
9. [Indexes in plain words](#indexes-in-plain-words)
10. [Which one should you choose?](#which-one-should-you-choose)
11. [The products compared](#the-products-compared)
12. [Choosing an embedding model](#choosing-an-embedding-model)
13. [Keep it replaceable](#keep-it-replaceable)
14. [Questions for a vendor](#questions-for-a-vendor)
15. [Common mistakes](#common-mistakes)
16. [Interview questions](#interview-questions)

---

## What a vector database does

*In this section*: "find similar text" is one line of maths. The product is everything around that line.

An embedding model turns text into a **vector**: a list of a few hundred or a few thousand numbers. Texts with a similar meaning get vectors that point in a similar direction. Searching means finding the stored vectors nearest to the question's vector.

```mermaid
flowchart LR
    T["Your texts"] --> E1["Embedding model"]
    E1 --> S[("Vectors, text, metadata")]
    Q["Question"] --> E2["Embedding model"]
    E2 --> F["Filter"]
    F --> N["Nearest vectors"]
    S --> F
    N --> R["Best texts"]
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Embedding model | The same model on both sides. Vectors from two models cannot be compared |
| Vectors, text, metadata | What you store: the numbers, the words, and facts such as owner and language |
| Filter | Which rows this user may see at all |
| Nearest vectors | The comparison. A database makes it fast |
| Best texts | What you show, or pass to an [LLM](../../ai-glossary.md#llm-large-language-model) (large language model) |

The comparison is easy. These jobs are the reason to use a database:

| Job | The question to ask |
|---|---|
| **Store** | Is the data still there after a restart, and in a backup? |
| **Index** | Is it fast with ten million rows? |
| **Filter** | Can it return *Acme's public* articles only, and still find enough? |
| **Update** | When a text changes, is the old version gone at once? |
| **Protect** | Can one customer ever see another customer's text? |

Most products are quick at the first two. The last three cause more trouble in real projects, so we test them with every tool below.

---

## Set up

*In this section*: install the packages and create two small files that every example uses.

```bash
python -m venv .venv && source .venv/bin/activate
pip install fastembed numpy "psycopg[binary]" pgvector qdrant-client chromadb lancedb faiss-cpu pytest
docker run -d --rm --name notes-pg -p 5432:5432 -e POSTGRES_PASSWORD=local pgvector/pgvector:pg17
export DATABASE_URL=postgresql://postgres:local@localhost:5432/postgres
```

You need no API key. The first run downloads a small open model.

```python title="embed.py"
"""Turn text into vectors on your own computer. No API key needed."""
from fastembed import TextEmbedding

MODEL, SIZE = "BAAI/bge-small-en-v1.5", 384
_model = TextEmbedding(MODEL)


def embed_documents(texts):
    return list(_model.embed(texts))


def embed_question(text):
    return next(iter(_model.query_embed(text)))
```

```python title="articles.py"
"""A tiny help centre. Two companies (tenants) share one system."""
ARTICLES = [
    # id, tenant, topic, public, text
    (1, "acme", "refunds", True, "You can return an item within 14 days of delivery and get your money back."),
    (2, "acme", "refunds", True, "Refunds go back to the original card. The bank needs 5 to 10 days."),
    (3, "acme", "refunds", False, "Internal: agents may approve refunds up to 200 dollars without a manager."),
    (4, "acme", "shipping", True, "Standard delivery takes 3 to 5 working days. Express arrives the next day."),
    (5, "acme", "shipping", True, "We do not ship batteries by air because of safety rules."),
    (6, "acme", "account", True, "To change your password, open Settings and choose Security."),
    (7, "acme", "account", True, "Error E-4012 means that your card was declined. Try another card."),
    (8, "acme", "account", True, "Error E-4021 means that your session has expired. Sign in again."),
    (9, "globex", "refunds", True, "Globex gives refunds within 30 days, but only as store credit."),
    (10, "globex", "shipping", True, "Globex delivers furniture in two weeks. A driver calls you first."),
    (11, "globex", "account", True, "Globex staff sign in with their company email address."),
    (12, "globex", "refunds", False, "Internal: Globex refunds above 500 euros need the finance team."),
]
```

There are separate functions for documents and questions because many models treat the two differently. This small model does not: here, both give the same vector. Keep the two functions anyway. Then you can change the model later without searching through your code.

---

## Search in ten lines

*In this section*: a complete search with no database. It compares the question with every row, so the ranking is always exact.

```python title="first_search.py"
import numpy as np

from articles import ARTICLES
from embed import embed_documents, embed_question

vectors = np.array(embed_documents([text for *_, text in ARTICLES]))      # 12 rows, 384 numbers each


def search(question, keep=lambda article: True, limit=3):
    scores = vectors @ embed_question(question)                           # one score for each article
    best_first = scores.argsort()[::-1]
    found = [(float(scores[i]), ARTICLES[i]) for i in best_first if keep(ARTICLES[i])]
    return found[:limit]


if __name__ == "__main__":
    question = "how do I get my money back?"
    for score, (number, tenant, _, _, text) in search(question):
        print(f"{score:.2f} #{number} {tenant}: {text}")

    globex = lambda article: article[1] == "globex" and article[3]        # their public articles
    print("filter first:", [article[0] for _, article in search(question, globex)])
    print("filter last:", [article[0] for _, article in search(question) if globex(article)])
```

```text title="Output"
0.75 #2 acme: Refunds go back to the original card. The bank needs 5 to 10 days.
0.73 #1 acme: You can return an item within 14 days of delivery and get your money back.
0.67 #7 acme: Error E-4012 means that your card was declined. Try another card.
filter first: [9, 10, 11]
filter last: []
```

The question says "money back", and article 2 does not contain either word. It still comes first. That is the strength of searching by meaning.

Now look at the last two lines, because they show the most common design error:

- **Filter first**: look only at Globex's public articles, then rank them. You get three.
- **Filter last**: rank everything, take the best three, then remove what the user may not see. You get **none**, although a good answer (article 9) exists.

Filtering last also reads other customers' text into your program before removing it. So the filter belongs *inside* the search. Every tool below can do that.

---

## Three ways to compare vectors

*In this section*: which distance to choose. For most text models, there is a simple answer.

| Name | It measures | Best value |
|---|---|---|
| **[Cosine similarity](../../ai-glossary.md#cosine-similarity)** | The angle between two vectors. Length is ignored | 1 |
| **Dot product** (inner product) | The angle *and* the lengths | Higher is better |
| **Euclidean distance** (L2) | The straight line between two points | 0 |

Many text models return vectors of length 1. We call them **normalised**. For these, all three give the **same order**, and the dot product is the cheapest to calculate. That is why `vectors @ question` works above.

**What to do:**

1. Read the model's page, and use the measure it recommends.
2. If you are not sure, choose cosine. It is right for normalised vectors, and it is safe for others.
3. Check once: `np.linalg.norm(vector)` should print about 1.
4. If you shorten vectors to save space, normalise them again.

**Watch the direction.** Some tools return a *similarity* (higher is better), others a *distance* (lower is better). Cosine distance is `1 - similarity`. In the recipes below, we convert everything to similarity.

---

## What the score means

*In this section*: why a score can order results, but can't tell you whether a result is right.

```python title="scores.py"
from first_search import search

for question in (
    "Can I return something after three weeks?",
    "What does error E-4013 mean?",          # this code does not exist
    "I forgot my login details",
    "asdf qwerty",
    "What is the capital of France?",
):
    print(question, [(round(score, 2), f"#{article[0]}") for score, article in search(question)])
```

```text title="Output"
Can I return something after three weeks? [(0.81, '#1'), (0.72, '#2'), (0.68, '#9')]
What does error E-4013 mean? [(0.77, '#7'), (0.75, '#8'), (0.55, '#11')]
I forgot my login details [(0.67, '#8'), (0.64, '#6'), (0.57, '#7')]
asdf qwerty [(0.51, '#7'), (0.5, '#1'), (0.49, '#11')]
What is the capital of France? [(0.43, '#4'), (0.4, '#8'), (0.38, '#12')]
```

Read the lines slowly:

- **E-4013 does not exist**, but article 7, about E-4012, scores **0.77**.
- **"I forgot my login details"** has a good answer: article 6, about passwords. It scores **0.64**, and it is only second.
- **Nonsense** still scores 0.51. With this model, unrelated text doesn't come close to 0.

So a rule such as "keep everything above 0.7" would keep the wrong error code and throw away the right password article. The score says "this is nearer than that". It does not say "this is correct".

| You want to | Don't | Do |
|---|---|---|
| Order results | — | Use the score |
| Compare two models | Compare their scores | Compare how often the right text is in the top five |
| Say "I found nothing" | Use a number from a blog | Measure a limit on your own questions, with some that have no answer. Or let a [reranker](../../ai-glossary.md#reranker--reranking) or the LLM judge the text |
| Show "87% match" to users | Show it at all | Show the text and its source |

---

## What vector search is bad at

*In this section*: four weak spots, measured. Know them before a user finds them.

```python title="weak_spots.py"
import numpy as np

from embed import embed_documents, embed_question
from first_search import search


def similarity(first, second):
    a, b = embed_documents([first, second])
    return round(float(a @ b), 2)


print("accepted / not accepted:", similarity("The card was accepted.", "The card was not accepted."))
print("accepted / went through:", similarity("The card was accepted.", "The payment went through."))
print("not about refunds:", [article[2] for _, article in search("Which articles are not about refunds?")])
print("in German:", [article[0] for _, article in search("Wie bekomme ich mein Geld zurück?")])

# 500 articles that differ mostly in their code
reasons = ["your card was declined", "your session has expired", "the address is not complete",
           "the item is out of stock", "the file is too large"]
codes = [f"E-{number}" for number in np.random.default_rng(1).choice(range(1000, 10_000), 500, replace=False)]
vectors = np.array(embed_documents([f"Error {code} means that {reasons[i % 5]}." for i, code in enumerate(codes)]))
ranks = []
for i, code in enumerate(codes[:200]):
    scores = vectors @ embed_question(f"What does error {code} mean?")
    ranks.append(int((scores > scores[i]).sum()) + 1)
print(f"right article first: {np.mean(np.array(ranks) == 1):.0%}, worst place: {max(ranks)}")
```

```text title="Output"
accepted / not accepted: 0.84
accepted / went through: 0.83
not about refunds: ['refunds', 'refunds', 'refunds']
in German: [12, 7, 8]
right article first: 80%, worst place: 7
```

| Weak spot | What we saw | What helps |
|---|---|---|
| **The word "not"** | "Accepted" is as near to "not accepted" as to "went through" | Let an LLM read the text. Turn "not X" into a filter |
| **Codes and exact names** | With 500 similar error articles, the right one came first for 80% of questions | Keyword search beside vector search: [hybrid search](../../ai-glossary.md#hybrid-search) |
| **Another language** | This model knows English. The German question about money found an *internal* article first | A multilingual model |
| **Dates and numbers** | "Newer than May" and "under 100 dollars" are rules, not meanings | Store them as columns, and filter |

**Be fair to it.** In our 12 articles, the question "What does error E-4021 mean?" finds the right article first. A small demo with five codes will look perfect. The problem grows with the number of similar texts, so test with your real data and your real codes.

The German result is a warning about **permissions** too. An internal note came first because the function did not filter. Search does not know who may read what, unless you tell it.

---

## One job, five tools

*In this section*: the same task in five tools, so that you can compare them line by line.

Each file does this:

1. Add the 12 articles.
2. Ask "Can you send batteries by air?" for Acme, public articles only.
3. **Update** article 4, and **delete** article 5, which held the old answer.
4. Ask again.

All five print the same answer (Chroma shows its IDs as text):

```text title="Output"
before: [(5, 0.71), (1, 0.53)]
after: [(4, 0.74), (1, 0.53)]
```

Note one thing in all of them: **a new text needs a new vector**. If you change only the text, the search still finds the old meaning, and no tool will warn you. So write both in one function, as `save` does.

### pgvector: inside PostgreSQL

```python title="store_pgvector.py"
import os

import psycopg
from pgvector.psycopg import register_vector

from articles import ARTICLES
from embed import SIZE, embed_documents, embed_question

db = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
db.execute("CREATE EXTENSION IF NOT EXISTS vector")
register_vector(db)                                    # lets psycopg send numpy arrays as vectors
db.execute("DROP TABLE IF EXISTS first_articles")
db.execute(f"""CREATE TABLE first_articles (
    id bigint PRIMARY KEY, tenant text NOT NULL, public boolean NOT NULL,
    content text NOT NULL, embedding vector({SIZE}) NOT NULL)""")


def save(rows):
    vectors = embed_documents([row[3] for row in rows])
    with db.cursor() as cursor:
        cursor.executemany(
            """INSERT INTO first_articles VALUES (%s, %s, %s, %s, %s)
               ON CONFLICT (id) DO UPDATE SET content = excluded.content, embedding = excluded.embedding""",
            [(*row, vector) for row, vector in zip(rows, vectors)])


def search(question, tenant, limit=2):
    vector = embed_question(question)
    rows = db.execute(
        """SELECT id, embedding <=> %s AS distance FROM first_articles
           WHERE tenant = %s AND public ORDER BY distance LIMIT %s""", (vector, tenant, limit)).fetchall()
    return [(id, round(1 - distance, 2)) for id, distance in rows]


save([(number, tenant, public, text) for number, tenant, _, public, text in ARTICLES])
print("before:", search("Can you send batteries by air?", "acme"))
save([(4, "acme", True, "We send batteries by road only. This takes a week.")])          # update: new text AND new vector
db.execute("DELETE FROM first_articles WHERE id = %s", (5,))
print("after:", search("Can you send batteries by air?", "acme"))
db.close()
```

- `<=>` is cosine **distance**. The others are `<->` for Euclidean distance and `<#>` for the *negative* inner product.
- Text, vector and rights are in one row, so one transaction changes them together. No other tool on this page gives you that beside your business data.
- This table has no vector index, so the result is exact. The [pgvector page](./02-pgvector-how-to.md) adds indexes and keyword search.

### Qdrant: a separate search server

```python title="store_qdrant.py"
from qdrant_client import QdrantClient, models

from articles import ARTICLES
from embed import SIZE, embed_documents, embed_question

client = QdrantClient(":memory:")                      # for a server: QdrantClient(url="http://localhost:6333")
client.create_collection("articles", vectors_config=models.VectorParams(
    size=SIZE, distance=models.Distance.COSINE))


def save(rows):
    vectors = embed_documents([row[3] for row in rows])
    client.upsert("articles", wait=True, points=[
        models.PointStruct(id=number, vector=vector.tolist(),
                           payload={"tenant": tenant, "public": public, "content": text})
        for (number, tenant, public, text), vector in zip(rows, vectors)])


def search(question, tenant, limit=2):
    rules = models.Filter(must=[
        models.FieldCondition(key="tenant", match=models.MatchValue(value=tenant)),
        models.FieldCondition(key="public", match=models.MatchValue(value=True))])
    found = client.query_points("articles", query=embed_question(question).tolist(),
                                query_filter=rules, limit=limit)
    return [(point.id, round(point.score, 2)) for point in found.points]


save([(number, tenant, public, text) for number, tenant, _, public, text in ARTICLES])
print("before:", search("Can you send batteries by air?", "acme"))
save([(4, "acme", True, "We send batteries by road only. This takes a week.")])
client.delete("articles", points_selector=models.PointIdsList(points=[5]), wait=True)
print("after:", search("Can you send batteries by air?", "acme"))
```

- `:memory:` runs a copy written in Python inside your program. It is good for learning and tests. It has no real index, and the client warns you above 20,000 points. A server uses the same calls. The [Qdrant page](./03-qdrant-how-to.md) uses a real one.
- The facts beside a vector are called the **payload**. On a server, create a payload index for each field that you filter on.
- `wait=True` means that the call returns after the change is applied. Without it, a search just after a write may miss it.

### Chroma: quick to start

```python title="store_chroma.py"
import chromadb

from articles import ARTICLES
from embed import embed_documents, embed_question

client = chromadb.PersistentClient("chroma_data")      # a folder on this computer
articles = client.get_or_create_collection(
    "articles", embedding_function=None, configuration={"hnsw": {"space": "cosine"}})


def save(rows):
    articles.upsert(
        ids=[str(number) for number, *_ in rows],
        embeddings=embed_documents([text for *_, text in rows]),
        documents=[text for *_, text in rows],
        metadatas=[{"tenant": tenant, "public": public} for _, tenant, public, _ in rows])


def search(question, tenant, limit=2):
    found = articles.query(query_embeddings=[embed_question(question)], n_results=limit,
                           where={"$and": [{"tenant": tenant}, {"public": True}]})
    return [(id, round(1 - distance, 2)) for id, distance in zip(found["ids"][0], found["distances"][0])]


save([(number, tenant, public, text) for number, tenant, _, public, text in ARTICLES])
print("before:", search("Can you send batteries by air?", "acme"))
save([(4, "acme", True, "We send batteries by road only. This takes a week.")])
articles.delete(ids=["5"])
print("after:", search("Can you send batteries by air?", "acme"))
```

- **Set the distance yourself.** Without the `configuration`, Chroma uses squared Euclidean distance, and `1 - distance` is then not a cosine similarity.
- `embedding_function=None` says that we bring our own vectors. Otherwise, Chroma can embed text for you with its own default model.
- IDs must be text.

### LanceDB: files, without a server

```python title="store_lancedb.py"
import lancedb

from articles import ARTICLES
from embed import embed_documents, embed_question

database = lancedb.connect("lance_data")               # a folder, or an address such as s3://bucket/path


def with_vectors(rows):
    vectors = embed_documents([text for *_, text in rows])
    return [{"id": number, "tenant": tenant, "public": public, "content": text, "vector": vector}
            for (number, tenant, public, text), vector in zip(rows, vectors)]


articles = database.create_table("articles", mode="overwrite", data=with_vectors(
    [(number, tenant, public, text) for number, tenant, _, public, text in ARTICLES]))


def save(rows):
    articles.merge_insert("id").when_matched_update_all().when_not_matched_insert_all().execute(with_vectors(rows))


def search(question, tenant, limit=2):
    if tenant not in {"acme", "globex"}:               # the filter is text, so allow only names we know
        raise ValueError("unknown tenant")
    found = (articles.search(embed_question(question)).distance_type("cosine")
             .where(f"tenant = '{tenant}' AND public").limit(limit).to_list())
    return [(row["id"], round(1 - row["_distance"], 2)) for row in found]


print("before:", search("Can you send batteries by air?", "acme"))
save([(4, "acme", True, "We send batteries by road only. This takes a week.")])
articles.delete("id = 5")
print("after:", search("Can you send batteries by air?", "acme"))
```

- The data is a folder of files. It can also be in object storage such as S3.
- **The filter is a piece of SQL text**, so never put a user's words into it. Here we accept only tenant names that we know.
- `merge_insert` is how you update: match on `id`, change what exists, add what doesn't.

### FAISS: a library, not a database

```python title="store_faiss.py"
import faiss
import numpy as np

from articles import ARTICLES
from embed import SIZE, embed_documents, embed_question

index = faiss.IndexIDMap2(faiss.IndexFlatIP(SIZE))     # exact search; IP is the dot product
rows_by_id = {}                                        # FAISS keeps only numbers. The rest is our job


def save(rows):
    ids = np.array([number for number, *_ in rows], dtype=np.int64)
    index.remove_ids(ids)                              # there is no update, so remove and add
    index.add_with_ids(np.array(embed_documents([text for *_, text in rows])), ids)
    rows_by_id.update({row[0]: row for row in rows})


def search(question, tenant, limit=2):
    allowed = [number for number, owner, public, _ in rows_by_id.values() if owner == tenant and public]
    only = faiss.SearchParameters(sel=faiss.IDSelectorBatch(np.array(allowed, dtype=np.int64)))
    scores, ids = index.search(embed_question(question)[None], limit, params=only)
    return [(int(id), round(float(score), 2)) for id, score in zip(ids[0], scores[0]) if id != -1]


save([(number, tenant, public, text) for number, tenant, _, public, text in ARTICLES])
print("before:", search("Can you send batteries by air?", "acme"))
save([(4, "acme", True, "We send batteries by road only. This takes a week.")])
index.remove_ids(np.array([5], dtype=np.int64))
del rows_by_id[5]
print("after:", search("Can you send batteries by air?", "acme"))
faiss.write_index(index, "articles.faiss")             # saving to disk is our job too
```

- FAISS stores numbers and their IDs, and nothing else. Texts, rights, saving, backups and safe use by several processes are **your** code.
- It is very good at its one job: many kinds of index, with full control. Choose it for research, for offline work, or inside a tool that you are building.

### What the comparison shows

| | pgvector | Qdrant | Chroma | LanceDB | FAISS |
|---|---|---|---|---|---|
| Runs as | Part of PostgreSQL | Server (local mode for tests) | In your program, or a server | In your program | In your program |
| Filter | SQL | Objects in Python | A dictionary | SQL text | A list of IDs |
| Update | `ON CONFLICT DO UPDATE` | `upsert` | `upsert` | `merge_insert` | Remove, then add |
| Keeps the text | Yes | Yes | Yes | Yes | **No** |
| Joins with your other tables | **Yes** | No | No | No | No |

---

## Do you need an index?

*In this section*: how long it takes to compare *every* row. The numbers are smaller than most people expect.

A search with no index is called **exact search**, or brute force. It never misses a result, it needs no tuning, and filters always work. The only question is speed. This script uses random vectors, because the time does not depend on what the vectors mean:

```python title="exact_speed.py"
import os
import time

import numpy as np
import psycopg
from pgvector.psycopg import register_vector

SIZE = 384
random = np.random.default_rng(0)


def middle_time(run, times=15):
    """Milliseconds. The middle value, so that one slow run does not matter."""
    seconds = []
    for _ in range(times):
        start = time.perf_counter()
        run()
        seconds.append(time.perf_counter() - start)
    return sorted(seconds)[times // 2] * 1000


with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True) as db:
    db.execute("CREATE EXTENSION IF NOT EXISTS vector")
    register_vector(db)
    for rows in (10_000, 100_000):
        vectors = random.standard_normal((rows, SIZE), dtype=np.float32)
        vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
        question = vectors[0]
        numpy_ms = middle_time(lambda: np.argpartition(vectors @ question, -5)[-5:])

        db.execute("DROP TABLE IF EXISTS speed")
        db.execute(f"CREATE TABLE speed (id bigint, embedding vector({SIZE}))")
        with db.cursor().copy("COPY speed FROM STDIN WITH (FORMAT BINARY)") as copy:
            copy.set_types(["int8", "vector"])
            for number, vector in enumerate(vectors):
                copy.write_row((number, vector))
        db.execute("VACUUM ANALYZE speed")
        postgres_ms = middle_time(lambda: db.execute(
            "SELECT id FROM speed ORDER BY embedding <=> %s LIMIT 5", (question,)).fetchall())
        print(f"{rows:>7,} rows: numpy {numpy_ms:.1f} ms, PostgreSQL without an index {postgres_ms:.0f} ms")
    db.execute("DROP TABLE speed")
```

Our results, on a laptop that was also doing other work:

| Rows (384 numbers each) | NumPy, in memory | PostgreSQL, no index |
|---|---|---|
| 10,000 | 0.7 ms | 9 ms |
| 100,000 | 4 ms | 54 ms |

The times moved by up to four times between runs, so read them as sizes, not as exact values. Run it on your own machine, and use your model's vector size. Bigger vectors cost more: in a separate test, NumPy needed 26 ms for 100,000 rows of 1,536 numbers.

**What this means:**

- **Below about 10,000 rows, start without an index.** You would only add a way to miss results.
- **The rows that count are the rows after the filter.** If you have 5 million rows, but each customer has 3,000, an ordinary index on the customer column may be enough.
- **Many users at once change the answer.** 54 ms of work for each search is fine for five searches per second, and not for five hundred.
- **Keep exact search for tests**, even after you add an index. It gives you the right answer to compare with.

The [operations page](./04-operations-and-benchmarks.md) measures the next step: 100,000 real vectors, with and without an index.

---

## Indexes in plain words

*In this section*: three ideas that make search fast, and what each one costs.

An index looks at only a part of the data, so it can miss a true neighbour. This is **approximate** search, or [ANN](../../ai-glossary.md#ann-approximate-nearest-neighbour). The share of true neighbours that it finds is its [recall](../../ai-glossary.md#recall-and-recallk).

| Idea | A picture | Gives | Costs |
|---|---|---|---|
| **[HNSW](../../ai-glossary.md#hnsw-hierarchical-navigable-small-world)** | A map of streets. Start on the motorway, then take smaller roads towards the address | Fast search with high recall | Memory, and slow building |
| **[IVF](../../ai-glossary.md#ivf-inverted-file-index)** | Books sorted onto shelves. Look only at the nearest shelves | Quick to build, smaller | Lower recall at the same speed. Shelves go out of date as data changes |
| **[Quantisation](../../ai-glossary.md#quantisation)** | A small photo instead of the original | Much less memory | Less precise, so you check the best few again with the full vectors |

HNSW is the usual first choice. The RAG chapter explains [how these work inside](../../cca-f-master-guide/10-rag-and-knowledge.md#1054-vector-search-algorithms-and-libraries).

**Memory is easy to estimate.** A number takes 4 bytes. One million vectors of 1,536 numbers need about 6 GB for the numbers alone, before the index. The same million with 384 numbers need 1.5 GB. The size of the vector often matters more to your bill than the brand of the database.

---

## Which one should you choose?

*In this section*: a first choice for your situation, and the signs that it is time to change.

| Your situation | Start with | Why |
|---|---|---|
| You already run PostgreSQL | **pgvector** | One backup, one login, one transaction, joins |
| Up to some thousand texts that rarely change | **NumPy**, or any embedded tool | There is nothing to operate |
| A demo or a notebook | **Chroma** or **LanceDB** | Installed in a minute |
| Search is your product, with heavy filters and load | **Qdrant**, **Weaviate** or **Milvus** | Built for it, and scaled apart from your main database |
| You already run Elasticsearch or OpenSearch for keywords | **That one** | Both searches in one place |
| No one can run servers | **Pinecone**, or the managed version of another | You pay instead of operating |
| Vectors live beside big files in object storage | **LanceDB** | It is built around files |
| Research, or your own index | **FAISS** | Full control |

### When PostgreSQL is enough

It is enough more often than vendors suggest. Choose it when most of these are true:

- [ ] Your data already lives there.
- [ ] You have up to a few million vectors, or each search touches a small part of them.
- [ ] Rights depend on your own tables: who is in which team, who has left.
- [ ] A deleted document must disappear at once.
- [ ] Your team knows PostgreSQL, and knows no vector database.

**Signs that you have outgrown it:**

- The vector index no longer fits in memory, and searches read from disk.
- Search load slows down the orders and payments in the same database. (First try a read replica.)
- Building the index takes longer than you can accept.
- You need features that you would otherwise write yourself.

Prove the sign with a measurement. "It will not scale" is not a measurement.

**The hidden price of a second database** is keeping it equal to the first. A document is deleted in PostgreSQL, the call to the search server fails, and customers still find the text. You need an outbox or a sync job, a regular comparison of both sides, and an alert. That is weeks of work, so include it when you compare prices.

---

## The products compared

*In this section*: facts that decide a choice. They were checked in the official documentation in December 2026. Check them again, because these products change every month.

| Product | Licence | How it runs | Tried here? |
|---|---|---|---|
| [pgvector](https://github.com/pgvector/pgvector) | PostgreSQL-style, open source | Extension of PostgreSQL | **Ran it** |
| [Qdrant](https://github.com/qdrant/qdrant-client) | Apache 2.0 | Server, cluster, or managed cloud | **Ran it** (local mode) |
| [Chroma](https://docs.trychroma.com/reference/architecture/overview) | Apache 2.0 | In your program, one server, or its cloud | **Ran it** (in the program) |
| LanceDB | Apache 2.0 for the library | In your program, or a paid enterprise version | **Ran it** (in the program) |
| [FAISS](https://github.com/facebookresearch/faiss) | MIT | Library for C++ and Python | **Ran it** |
| [Weaviate](https://github.com/weaviate/weaviate/blob/main/LICENSE) | BSD-3 for most code. One folder (`wl`) needs a paid licence | Server, cluster, or managed cloud | Read only |
| [Milvus](https://milvus.io/docs/install-overview.md) | Apache 2.0 | In your program (Lite), one server, or a cluster | Read only |
| Pinecone | Closed, a paid service | Managed only. Some products can run in your own cloud account | Read only |
| Elasticsearch | [Your choice](https://www.elastic.co/pricing/faq/licensing) of AGPL, SSPL or Elastic License for most code | Server, cluster, or managed cloud | Read only |
| [OpenSearch](https://docs.opensearch.org/latest/vector-search/) | Apache 2.0 | Server, cluster, or managed cloud | Read only |

| Product | Keyword and vector together | Many customers in one system | Strongest when |
|---|---|---|---|
| pgvector | You combine it with PostgreSQL full-text search in SQL | A column with ordinary rules, or [partitions](https://github.com/pgvector/pgvector) | The data is already in PostgreSQL |
| Qdrant | Built in | [Payload field, own shard, or both](https://qdrant.tech/documentation/manage-data/multitenancy/) | Filters are complex and load is high |
| Chroma | The [combined search](https://docs.trychroma.com/cloud/search-api/hybrid-search) is documented for its cloud. Locally you can filter by words | Separate collections, or a metadata filter | You need a start today |
| LanceDB | [Built in](https://docs.lancedb.com/oss/v0-42-1/search/hybrid-search) | Separate tables, or a filter | Data sits in files |
| FAISS | No | Your own code | You build the tool yourself |
| Weaviate | [Built in](https://docs.weaviate.io/weaviate/search/hybrid) | [A separate shard for each tenant](https://docs.weaviate.io/weaviate/manage-collections/multi-tenancy) | Many customers with separate data |
| Milvus | Built in | [Database, collection, partition or partition key](https://milvus.io/docs/multi_tenancy.md) | The number of vectors is very large |
| Pinecone | Built in | [One namespace for each tenant](https://docs.pinecone.io/guides/index-data/implement-multitenancy) | Nobody should operate a server |
| Elasticsearch | [Built in](https://www.elastic.co/docs/solutions/search/hybrid-search) | Indexes or filters | You already use it for keyword search |
| OpenSearch | Built in | Indexes or filters | The same, with an Apache licence |

**About prices.** Managed services charge for different things: memory, stored data, reads, writes. You can't compare them from a price list. Calculate your own case. Look for the minimum too: [Pinecone's documentation](https://docs.pinecone.io/guides/manage-cost/understanding-cost), for example, gives a monthly minimum of $50 for Standard and $500 for Enterprise, and a free Starter plan.

**About benchmarks.** Most are published by a company that sells one of the products. The public [ANN-Benchmarks](https://ann-benchmarks.com/) compares algorithms, not whole products with filters and updates. Your own data and filters matter more.

---

## Choosing an embedding model

*In this section*: the choice that affects your results more than the database does.

If the model puts the wrong text nearest, a better database finds the wrong text faster. Choose the model first.

| Question | Why it matters |
|---|---|
| Which languages? | An English model fails without any error, as our German question showed |
| How long is a text? | Text beyond the model's limit is usually cut off |
| How many numbers for each vector? | It sets your memory and speed. Some models let you choose a shorter vector |
| Does it separate documents and questions? | If yes, use both modes. With Voyage, that is `input_type="document"` and `input_type="query"` |
| May the text leave your network? | If not, run an open model yourself |
| Can you still get it in two years? | Changing the model means embedding **everything** again |

**Anthropic has no embedding model of its own.** Its [documentation](https://platform.claude.com/docs/en/build-with-claude/embeddings) uses Voyage AI as the example provider, and advises you to compare several. The database and the LLM don't need to come from the same company.

**The price is usually small.** 100,000 articles of 500 tokens are 50 million tokens. At the [listed price](https://docs.voyageai.com/docs/pricing) of $0.06 per million for `voyage-4`, that is $3, once. (The first 200 million tokens are free there at the time of writing.) Storing long vectors for years, and embedding again after a change of model, cost more.

**How to choose:**

1. Take 50 to 100 real questions, and mark the right text for each.
2. Embed your texts with two or three models.
3. Use the ten-line search from this page. Count how often the right text is in the top five.
4. Choose the smallest and cheapest model that is good enough.

Public lists such as the [MTEB leaderboard](https://huggingface.co/spaces/mteb/leaderboard) help you find candidates. They can't tell you which one is best for *your* texts.

**Save the model's name beside each vector**, or in the table's name. One day you will change it. The [operations page](./04-operations-and-benchmarks.md) covers that change.

---

## Keep it replaceable

*In this section*: one small file that hides the database, and one test that both versions must pass.

You will probably change something: the database, the model, or the way you filter. If search calls are spread over 40 files, you won't dare. Put them in one:

```python title="stores.py"
"""The only file that knows which database we use."""
from dataclasses import asdict, dataclass
from typing import Protocol
from uuid import NAMESPACE_URL, uuid5

from pgvector import Vector
from pgvector.psycopg import register_vector
from qdrant_client import QdrantClient, models


@dataclass(frozen=True)
class Article:
    id: int
    tenant: str
    public: bool
    content: str


@dataclass(frozen=True)
class Reader:
    """Who is asking. Our server fills this in from the login."""
    tenant: str
    staff: bool = False


class ArticleSearch(Protocol):
    def save(self, article: Article, vector) -> None: ...
    def delete(self, tenant: str, id: int) -> None: ...
    def search(self, vector, reader: Reader, limit: int) -> list[Article]: ...      # best first


class PostgresSearch:
    def __init__(self, connection, size):
        self.db = connection
        self.db.execute("CREATE EXTENSION IF NOT EXISTS vector")
        register_vector(self.db)
        self.db.execute(f"""CREATE TABLE IF NOT EXISTS search_articles (
            tenant text, id bigint, public boolean NOT NULL, content text NOT NULL,
            embedding vector({size}) NOT NULL, PRIMARY KEY (tenant, id))""")

    def save(self, article, vector):
        self.db.execute(
            """INSERT INTO search_articles VALUES (%s, %s, %s, %s, %s) ON CONFLICT (tenant, id) DO UPDATE
               SET public = excluded.public, content = excluded.content, embedding = excluded.embedding""",
            (article.tenant, article.id, article.public, article.content, Vector(vector)))

    def delete(self, tenant, id):
        self.db.execute("DELETE FROM search_articles WHERE tenant = %s AND id = %s", (tenant, id))

    def search(self, vector, reader, limit):
        rows = self.db.execute(
            """SELECT id, tenant, public, content FROM search_articles
               WHERE tenant = %s AND (public OR %s) ORDER BY embedding <=> %s LIMIT %s""",
            (reader.tenant, reader.staff, Vector(vector), limit)).fetchall()
        return [Article(*row) for row in rows]


class QdrantSearch:
    def __init__(self, client: QdrantClient, size):
        self.client = client
        client.create_collection("search_articles", vectors_config=models.VectorParams(
            size=size, distance=models.Distance.COSINE))

    def _filter(self, **values):
        return models.Filter(must=[models.FieldCondition(key=key, match=models.MatchValue(value=value))
                                   for key, value in values.items()])

    def _point_id(self, tenant, id):
        return str(uuid5(NAMESPACE_URL, f"{tenant}/{id}"))       # Qdrant IDs are numbers or UUIDs

    def save(self, article, vector):
        self.client.upsert("search_articles", wait=True, points=[models.PointStruct(
            id=self._point_id(article.tenant, article.id), vector=list(vector), payload=asdict(article))])

    def delete(self, tenant, id):
        self.client.delete("search_articles", wait=True,
                           points_selector=models.PointIdsList(points=[self._point_id(tenant, id)]))

    def search(self, vector, reader, limit):
        rules = {"tenant": reader.tenant} | ({} if reader.staff else {"public": True})
        found = self.client.query_points("search_articles", query=list(vector),
                                         query_filter=self._filter(**rules), limit=limit)
        return [Article(**point.payload) for point in found.points]
```

The design is small on purpose:

- **Your words, not the vendor's.** The rest of the code knows `Article` and `Reader`. It never sees a point, a payload or SQL.
- **You cannot forget the tenant.** `search` demands a `Reader`, and `delete` demands a tenant. There is no way to call it without one.
- **No score comes back.** The two tools count differently, and [the score means little](#what-the-score-means) to the caller. The order is enough.
- **Tenants may use the same IDs.** Qdrant needs a number or a UUID as an ID, so the class makes one from the tenant and the ID.

The test runs the same rules against both:

```python title="test_stores.py"
import os

import psycopg
import pytest
from qdrant_client import QdrantClient

from stores import Article, PostgresSearch, QdrantSearch, Reader


@pytest.fixture(params=["postgres", "qdrant"])
def store(request):
    if request.param == "qdrant":
        yield QdrantSearch(QdrantClient(":memory:"), size=2)
    else:
        with psycopg.connect(os.environ["DATABASE_URL"]) as connection:
            yield PostgresSearch(connection, size=2)
            connection.rollback()                      # leave nothing behind


def ids(store, reader, limit=10):
    return [article.id for article in store.search([1.0, 0.0], reader, limit)]


def test_every_store_follows_the_same_rules(store):
    store.save(Article(1, "acme", True, "near"), [1.0, 0.1])
    store.save(Article(2, "acme", True, "far"), [0.1, 1.0])
    store.save(Article(3, "acme", False, "internal"), [1.0, 0.0])
    store.save(Article(1, "globex", True, "another company, same ID"), [1.0, 0.0])

    assert ids(store, Reader("acme")) == [1, 2]                      # best first, public only
    assert ids(store, Reader("acme", staff=True)) == [3, 1, 2]
    assert ids(store, Reader("acme"), limit=1) == [1]
    assert ids(store, Reader("initech")) == []

    store.save(Article(1, "acme", False, "now internal"), [1.0, 0.1])   # an update changes the rights at once
    assert ids(store, Reader("acme")) == [2]
    store.delete("acme", 1)
    assert ids(store, Reader("acme", staff=True)) == [3, 2]
    assert ids(store, Reader("globex")) == [1]                       # the other company is untouched
```

This test is worth more than the interface. It describes, in 20 lines, what your product needs: order, rights, limits, updates and deletes. When someone suggests a new database, write a third class and run it.

**Don't hide too much.** Do not add options "for later", and do not try to support every feature of every tool. If you need something special, such as keyword search, add one method with a name from *your* product.

---

## Questions for a vendor

*In this section*: a list to take into a sales call. Ask for a demonstration, not a slide.

- [ ] Show a filter that matches 1 row in 10,000. How many of the ten results come back, and how fast?
- [ ] After a delete, when is the text gone from search? From disk? From backups?
- [ ] How do you stop one customer from reading another's data? Is it a separate space, or a filter that we must remember?
- [ ] What happens to search while an index is being built, or while we add a million rows?
- [ ] How do we get all vectors and metadata **out**? Show the export.
- [ ] What does the bill look like with our numbers: rows, vector size, searches per second, updates per day?
- [ ] What is the smallest bill for a month with no traffic?
- [ ] Which features need the more expensive plan: single sign-on, audit logs, private network, backups?
- [ ] Where is the data stored, and who at your company can read it?

---

## Common mistakes

*In this section*: errors that look fine in a demo.

| Mistake | What happens | Do this instead |
|---|---|---|
| Choosing the database before the model | Weeks of tuning, wrong results | Test the model with exact search first |
| Filtering after the search | Too few results, or none | Filter inside the search |
| A fixed limit such as 0.7 | Good results lost, bad ones kept | Measure on your own questions |
| Changing the text but not the vector | Search finds the old meaning | One function that writes both |
| Two models in one table | Much worse results, with no error. A small demo can still [look fine](./04-operations-and-benchmarks.md#changing-the-embedding-model) | One table or collection for each model |
| Only vector search for codes and names | The wrong error code is found | Add keyword search |
| No tenant in the search function | One customer reads another's text | Make it a required argument |
| An index on 2,000 rows | You can miss results and gain nothing | Exact search |
| A second database "because it is modern" | Two systems that slowly differ | Stay with one until a measurement says no |

---

## Interview questions

*In this section*: six questions, with answers to compare with your own.

**Q1.** Your team already runs PostgreSQL and wants search over 200,000 help articles. Someone suggests a separate vector database. What do you say?

<details><summary>Answer</summary>

I would start with pgvector. At that size, even a search without an index takes well under a second, and an index makes it faster. We keep one backup and one set of access rules, and a deleted article disappears in the same transaction. A second database adds work to keep both sides equal. I would hide search behind a small interface, measure recall and speed with real questions, and name the numbers that would make us move.
</details>

**Q2.** A user asks about error E-4013, and the bot explains E-4012. Why, and how do you fix it?

<details><summary>Answer</summary>

To an embedding model, the two sentences mean almost the same, so the wrong one gets a high score. A score limit doesn't help, because the wrong text can score higher than a right answer to another question. I would add keyword search and combine the two, so that an exact code wins. If no article contains the code, the bot should say so. I'd add questions with codes, including codes that don't exist, to the test set.
</details>

**Q3.** Search returns fewer than ten results for some customers, though they have hundreds of documents. What do you suspect?

<details><summary>Answer</summary>

That the filter runs after the search. The system takes the nearest rows from all customers, and then removes those that belong to others. A small customer has few or none left. I'd check it by running the same question as exact search with the filter. The fix is to filter inside the search. How well that works with an approximate index depends on the tool and its settings, so I would test it with a very small customer.
</details>

**Q4.** What does a similarity of 0.82 tell you?

<details><summary>Answer</summary>

On its own, very little. It says that this text is nearer to the question than one with 0.75, for the same model. Another model may give 0.4 for a perfect match. With the model I tested, nonsense scored 0.51, and a wrong error code scored 0.77. I use scores to order results. To decide whether an answer exists at all, I measure on real questions, or let a reranker or the LLM judge.
</details>

**Q5.** When would you *not* use an approximate index?

<details><summary>Answer</summary>

When exact search is fast enough: some tens of thousands of rows, or a filter that leaves few rows. Exact search never misses a result, needs no tuning, and works with every filter. I also use it when missing a result is serious, such as a legal search, and in tests, to measure how much an index misses. I'd add an index when a measurement with real load shows that we need it.
</details>

**Q6.** How do you make sure you can leave a vector database later?

<details><summary>Answer</summary>

I keep the original texts and rights in our main database, so the vector store can always be built again. One module knows the product, and the rest of the code uses our own types. A test suite describes the rules, such as order, rights and deletes, and a new store must pass it. I also note which embedding model made each vector, and I try the export before we sign. The texts are what matters. Vectors can be made again.
</details>

---

## Navigation

**Previous:** [LangGraph staff project](../02-langgraph/04-staff-project.md)

**Next:** [Vector Databases 2: pgvector how-to](./02-pgvector-how-to.md)

**Related:** [3: Qdrant how-to](./03-qdrant-how-to.md) · [4: Operations and benchmarks](./04-operations-and-benchmarks.md) · [5: Staff project](./05-staff-project.md) · [RAG chapter](../../cca-f-master-guide/10-rag-and-knowledge.md) · [Frameworks & Tools](../index.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: official pages behind the facts on this page.

- [pgvector](https://github.com/pgvector/pgvector): the README is the manual
- [Anthropic: Embeddings](https://platform.claude.com/docs/en/build-with-claude/embeddings): choosing a model, and documents compared with questions
- [Qdrant Python client](https://github.com/qdrant/qdrant-client), including its local mode
- [Chroma architecture](https://docs.trychroma.com/reference/architecture/overview): local, one server, or distributed
- [Milvus: ways to run it](https://milvus.io/docs/install-overview.md)
- [ANN-Benchmarks](https://ann-benchmarks.com/): algorithms compared on public data

**Practice**

- Write ten questions about your own notes or documents, and mark the right text for each. Run `first_search.py` on them. How often is the right one in the top three?
- Find a question for which the best result is wrong but has a score above 0.75.
- Add a `language` field to all five store files, and filter on it. Which tool needed the smallest change?
- Write a third class for `stores.py` with Chroma or LanceDB, and make `test_stores.py` pass.
