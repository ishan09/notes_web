# Vector Databases 3: Qdrant How-To

> **Before You Start**: this page is a set of recipes for one dedicated vector database, Qdrant. You need basic Python and Docker. It helps to know:
> - [what a vector search does, and which database to choose](./01-choosing-and-first-search.md). That page also creates `embed.py` and `articles.py`, which the examples here import
> - [how the same jobs look in PostgreSQL](./02-pgvector-how-to.md)
> - the words [embedding](../../ai-glossary.md#embedding) and [HNSW](../../ai-glossary.md#hnsw-hierarchical-navigable-small-world)

**What you will be able to do after this page**

- Run Qdrant safely, with keys that can do only what they should.
- Design a collection with filters and tenants, in the right order.
- Combine keyword and vector search, with one filter that covers both.
- Check whether your index is really used, and measure what it misses.
- Swap an index with no downtime, take a snapshot and restore it.
- Keep Qdrant in step with your main database, even when messages arrive late.

**How to read this page**: read the first five sections in order, because every later example uses the collection built there. After that, use it as a how-to list. If you already use Qdrant, read [tenants](#tenants-keep-customers-apart), [hybrid search](#hybrid-search) and [old tutorials](#translating-old-tutorials). Those three have changed the most.

**Tested with** (December 2026): Qdrant server 1.21.0, `qdrant-client` 1.21.0, `fastembed` 0.10.0 and Python 3.13. Every titled example was run against a real server with **one node**. Replication and sharding are explained from the documentation, and were not tested. Your scores may differ slightly.

---

## Table of Contents

1. [When to choose Qdrant](#when-to-choose-qdrant)
2. [Run it](#run-it)
3. [The words you need](#the-words-you-need)
4. [Create a collection and load it](#create-a-collection-and-load-it)
5. [Search](#search)
6. [Writes that are not visible yet](#writes-that-are-not-visible-yet)
7. [Filters](#filters)
8. [Tenants: keep customers apart](#tenants-keep-customers-apart)
9. [Keys and permissions](#keys-and-permissions)
10. [Hybrid search](#hybrid-search)
11. [Other useful queries](#other-useful-queries)
12. [Is the index used, and how good is it?](#is-the-index-used-and-how-good-is-it)
13. [Quantization: use less memory](#quantization-use-less-memory)
14. [Updates, deletes and late messages](#updates-deletes-and-late-messages)
15. [Swap an index with no downtime](#swap-an-index-with-no-downtime)
16. [Snapshots: back up and restore](#snapshots-back-up-and-restore)
17. [Keep Qdrant in step with your database](#keep-qdrant-in-step-with-your-database)
18. [More than one node](#more-than-one-node)
19. [Watch it and upgrade it](#watch-it-and-upgrade-it)
20. [Translating old tutorials](#translating-old-tutorials)
21. [Common mistakes](#common-mistakes)
22. [Interview questions](#interview-questions)

---

## When to choose Qdrant

*In this section*: what a separate vector database gives you, and what it costs. Decide this before you install anything.

Qdrant does one job: it stores vectors with some data attached, and finds the nearest ones. It is open source and written in Rust.

| Stay with PostgreSQL and pgvector when | Choose Qdrant when |
|---|---|
| You already run PostgreSQL, and the vectors fit on that server | Search load would disturb your main database |
| You need joins and transactions with other tables | You need strong filters *and* fast search on many millions of vectors |
| One system to back up is worth more than features | You need built-in hybrid search, compressed vectors or many tenants |
| | You want to add search servers without touching the main database |

**The real cost is not the server. It is the second copy.** Your main database stays the source of truth, and Qdrant holds a copy that can be late or wrong. You must write code to keep them in step. This page [shows how](#keep-qdrant-in-step-with-your-database). If that sounds like too much for your project, use pgvector.

---

## Run it

*In this section*: a local server, and the settings you must add before anyone else can reach it.

```bash
docker run -d --name qdrant \
  -p 127.0.0.1:6333:6333 -p 127.0.0.1:6334:6334 \
  -v qdrant_data:/qdrant/storage \
  qdrant/qdrant:v1.21.0

pip install "qdrant-client[fastembed]==1.21.0"
export QDRANT_URL=http://localhost:6333
```

- **Port 6333** is the HTTP API. Open `http://localhost:6333/dashboard` to browse your data. **Port 6334** is gRPC, which is faster for large uploads.
- **The volume keeps your data.** Without `-v`, everything is gone when the container is removed. The server prints a warning about this in its log.
- **Pin the version.** `latest` can jump over a version, and [that is not supported](#watch-it-and-upgrade-it).

> **Careful:** Qdrant has **no login by default**. Anyone who can reach the port can read and delete everything. That is why the command above binds to `127.0.0.1`. Before you open it to a network, set an API key, and put TLS (encryption on the wire) in front of it. A key sent over plain HTTP can be copied.

A single small file creates the connection for all examples:

```python title="client.py"
import os

from qdrant_client import QdrantClient

client = QdrantClient(
    url=os.environ.get("QDRANT_URL", "http://localhost:6333"),
    api_key=os.environ.get("QDRANT_API_KEY"),       # None is fine for a local test server
    timeout=30,                                     # seconds
)
```

`QdrantClient(":memory:")` runs inside your Python process, with no server. It is handy for a quick try. But it is a separate implementation, so don't use it to test index settings, speed or permissions.

---

## The words you need

*In this section*: five words, compared with a normal database.

| Qdrant | In PostgreSQL terms | Notes |
|---|---|---|
| **Collection** | Table | Fixes the vector size and the way to measure distance |
| **Point** | Row | An ID, one or more vectors, and a payload |
| **Payload** | A JSON column | The data you filter on, and show to users |
| **Named vector** | A second vector column | For example `title` and `body`, or an old and a new model |
| **Payload index** | An index on one JSON field | Needed for every field that you filter on |

An ID must be a whole number or a UUID. Any other text, such as `"doc-17"`, is refused. The next section shows the usual solution.

```mermaid
flowchart LR
    DB[("Main database")] -->|"changes"| S["Sync worker"]
    S -->|"upsert, delete"| C
    subgraph Q["Qdrant"]
        A["Alias: help"] --> C["Collection: help_v2"]
        C --> V["Vectors + HNSW graph"]
        C --> P["Payload + indexes"]
        C --> T["Text index (BM25)"]
    end
    APP["Your API"] -->|"query + tenant filter"| A
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Main database | The source of truth. Qdrant can always be rebuilt from it |
| Sync worker | Your code. It copies each change to Qdrant |
| Alias | A second name that points to a collection, so you can swap it |
| Vectors + HNSW graph | The data and the index for "similar meaning" |
| Payload + indexes | The data and the indexes for filters |
| Text index (BM25) | The index for exact words and codes |
| Your API | The only thing users talk to. It adds the tenant filter |

---

## Create a collection and load it

*In this section*: the setup file that most later examples import. The order of its steps matters.

```python title="help_centre.py"
from uuid import NAMESPACE_URL, uuid5

from qdrant_client import models

from articles import ARTICLES
from client import client
from embed import SIZE, embed_documents


def point_id(tenant: str, article_id: int) -> str:
    """The same article always gets the same ID, so loading twice changes nothing."""
    return str(uuid5(NAMESPACE_URL, f"{tenant}/articles/{article_id}"))


def create(name: str) -> None:
    client.delete_collection(name)                                   # for these examples only!
    client.create_collection(
        name,
        vectors_config={"dense": models.VectorParams(size=SIZE, distance=models.Distance.COSINE)},
        strict_mode_config=models.StrictModeConfig(
            enabled=True,
            unindexed_filtering_retrieve=False,                      # no slow filters by accident
            require_tenant_filter=True,                              # no search without a tenant
        ),
    )
    # Indexes first, data second.
    client.create_payload_index(name, "tenant", models.KeywordIndexParams(type="keyword", is_tenant=True))
    client.create_payload_index(name, "topic", models.PayloadSchemaType.KEYWORD)
    client.create_payload_index(name, "public", models.PayloadSchemaType.BOOL)
    client.create_payload_index(name, "text", models.TextIndexParams(
        type="text", scoring=True, stopwords="english",
        stemmer=models.SnowballParams(type="snowball", language="english")))


def load(name: str) -> None:
    vectors = embed_documents([text for *_, text in ARTICLES])
    points = [
        models.PointStruct(
            id=point_id(tenant, article_id),
            vector={"dense": vector.tolist()},
            payload={"article_id": article_id, "tenant": tenant, "topic": topic, "public": public, "text": text},
        )
        for (article_id, tenant, topic, public, text), vector in zip(ARTICLES, vectors)
    ]
    client.upsert(name, points)


def only(tenant: str, *more) -> models.Filter:
    """Every search starts from this filter."""
    match = models.FieldCondition(key="tenant", match=models.MatchValue(value=tenant))
    return models.Filter(must=[match, *more])
```

Four choices to copy:

- **Create payload indexes before you load data.** Qdrant adds extra links to its search graph for each indexed field, and those links make filtered search good. They are added only when the graph is built. If you add an index later, the filter works, but the extra links are missing until the graph is rebuilt.
- **Make IDs with `uuid5`.** It turns your own key into a UUID, and the same key always gives the same UUID. With `uuid4`, every reload would create a second copy of each article.
- **`upsert` means "insert, or replace".** It replaces the *whole* point, including payload fields that you left out.
- **Turn on strict mode** from the first day. It refuses slow or unsafe requests while you develop, not on the night they hurt you.

For many points, use `upload_points`. It takes any iterator, sends batches and retries. The Qdrant guide suggests 64 to 256 points in a batch.

```python
client.upload_points(name, points=point_generator(), batch_size=256, parallel=2)
```

If you use `parallel`, put the call under `if __name__ == "__main__":`, because it starts new processes.

---

## Search

*In this section*: one method for all kinds of search, and how to read its answer.

```python title="first_search.py"
from embed import embed_question
from client import client
from help_centre import create, load, only

if __name__ == "__main__":
    create("first")
    load("first")
    load("first")                                            # twice, to show that nothing is doubled
    print("points:", client.count("first", count_filter=only("acme")).count)

    found = client.query_points(
        "first",
        query=embed_question("how do I get my money back?").tolist(),
        using="dense",                                       # which named vector to search
        query_filter=only("acme"),
        limit=3,
        with_payload=["article_id", "text"],
    )
    for point in found.points:
        print(round(point.score, 2), point.payload["article_id"], point.payload["text"])
```

```text title="Output"
points: 8
0.75 2 Refunds go back to the original card. The bank needs 5 to 10 days.
0.73 1 You can return an item within 14 days of delivery and get your money back.
0.67 7 Error E-4012 means that your card was declined. Try another card.
```

**Read the scores with care.** The third result is about a declined card. It scores 0.67 and is not an answer. With this model, even unrelated texts get scores above 0.5. So a rule such as "keep everything above 0.6" does not work unless you measured it on your own questions. `score_threshold` exists, and each embedding model needs its own value.

---

## Writes that are not visible yet

*In this section*: why a search may miss something you just saved.

```python title="wait_demo.py"
import time

import numpy as np
from qdrant_client import models

from client import client

client.delete_collection("wait_demo")
client.create_collection("wait_demo", vectors_config=models.VectorParams(size=384, distance=models.Distance.COSINE))
vectors = np.random.default_rng(1).normal(size=(3000, 384)).tolist()
points = [models.PointStruct(id=i, vector=vector) for i, vector in enumerate(vectors)]

answer = client.upsert("wait_demo", points, wait=False)
print(answer.status.value, "| visible now:", client.count("wait_demo").count)
while client.count("wait_demo").count < 3000:
    time.sleep(0.05)
print("a moment later:", client.count("wait_demo").count)

print(client.upsert("wait_demo", points[:10], wait=True).status.value)
```

In one run it printed `acknowledged | visible now: 192`, then `a moment later: 3000`, then `completed`. Your middle number will differ.

| | `wait=True` | `wait=False` |
|---|---|---|
| The call returns when | The change can be searched | The change is safely in the log |
| Status | `completed` | `acknowledged` |
| Use it for | "Save, then show it", tests, sync workers | Large loads |

**The defaults differ, so set it yourself.** In the Python client, `upsert` waits, but `upload_points` and `upload_collection` do not. The HTTP API does not wait either. A test that uploads and searches at once can fail one time in ten for this reason.

---

## Filters

*In this section*: how to write conditions, with dates and lists of objects.

A filter has three lists. They combine like this:

| List | Meaning | Like |
|---|---|---|
| `must` | All of these are true | `AND` |
| `should` | At least one of these is true | `OR` |
| `must_not` | None of these is true | `NOT` |

```python title="filters.py"
from qdrant_client import models as m

from client import client

client.delete_collection("filters")
client.create_collection("filters", vectors_config=m.VectorParams(size=2, distance=m.Distance.COSINE))
for field, kind in (("topic", "keyword"), ("price", "float"), ("updated", "datetime"),
                    ("offers[].country", "keyword"), ("offers[].stock", "integer")):
    client.create_payload_index("filters", field, kind)

rows = [
    {"topic": "chair", "price": 80.0, "updated": "2026-11-02T09:00:00Z",
     "offers": [{"country": "FI", "stock": 0}, {"country": "SE", "stock": 9}]},
    {"topic": "chair", "price": 240.0, "updated": "2026-12-01T09:00:00Z",
     "offers": [{"country": "FI", "stock": 4}]},
    {"topic": "lamp", "price": 35.0, "updated": "2026-12-10T09:00:00Z", "offers": []},
]
client.upsert("filters", [m.PointStruct(id=i, vector=[1.0, 0.1 * i], payload=row) for i, row in enumerate(rows, 1)])


def matching(**lists) -> list[int]:
    points, _ = client.scroll("filters", scroll_filter=m.Filter(**lists), limit=10)
    return sorted(point.id for point in points)


def field(key, value):
    return m.FieldCondition(key=key, match=m.MatchValue(value=value))


print("chairs under 100:", matching(must=[field("topic", "chair"), m.FieldCondition(key="price", range=m.Range(lt=100))]))
print("changed in December:", matching(must=[
    m.FieldCondition(key="updated", range=m.DatetimeRange(gte="2026-12-01T00:00:00Z"))]))
print("chair or lamp, but not under 50:", matching(
    must=[m.FieldCondition(key="topic", match=m.MatchAny(any=["chair", "lamp"]))],
    must_not=[m.FieldCondition(key="price", range=m.Range(lt=50))]))

in_stock = m.FieldCondition(key="stock", range=m.Range(gt=0))
print("wrong way, in stock in FI:", matching(must=[
    field("offers[].country", "FI"), m.FieldCondition(key="offers[].stock", range=m.Range(gt=0))]))
print("right way, in stock in FI:", matching(must=[
    m.NestedCondition(nested=m.Nested(key="offers", filter=m.Filter(must=[field("country", "FI"), in_stock])))]))
```

```text title="Output"
chairs under 100: [1]
changed in December: [2, 3]
chair or lamp, but not under 50: [1, 2]
wrong way, in stock in FI: [1, 2]
right way, in stock in FI: [2]
```

**Look at the last two lines.** Product 1 has no stock in Finland. The "wrong way" still returns it, because *one* offer is in Finland and *another* has stock. When two conditions must be true for the **same** item in a list, use `NestedCondition`.

- Write dates as text in the format above, with a time zone, and create a `datetime` index.
- **A search with a very strict filter can miss results**, because few links in the graph lead to matching points. The payload indexes help most. If several strict filters together still lose results, try the ACORN search option (`search_params=SearchParams(acorn=...)`). It looks further, and is slower. Measure before and after.

---

## Tenants: keep customers apart

*In this section*: three designs for many customers, one setting that catches a forgotten filter, and the two doors it leaves open.

A **tenant** is one customer whose data nobody else may see.

| Design | Good for | Cost |
|---|---|---|
| One collection, a `tenant` field with `is_tenant=True` | Many small tenants. **Start here** | One forgotten filter shows another customer's data |
| One collection, its own shard for each large tenant | A few large tenants among many small ones | Needs a cluster and custom sharding |
| One collection for each tenant | A few tenants with different models, or a legal need to separate | Each collection uses memory, even when quiet. Hundreds are a problem |

`is_tenant=True` tells Qdrant to store each tenant's points together, which means fewer disk reads.

**`require_tenant_filter` is new in 1.21, and you want it.** `help_centre.py` turns it on. Without a tenant condition in the top-level `must`, the request is refused:

```python title="tenants.py"
from qdrant_client import models
from qdrant_client.http.exceptions import UnexpectedResponse

from client import client
from embed import embed_question
from help_centre import create, load, only, point_id

if __name__ == "__main__":
    create("tenants")
    load("tenants")
    question = embed_question("refund rules").tolist()

    try:
        client.query_points("tenants", query=question, using="dense")
    except UnexpectedResponse as error:
        print("no filter:", error.status_code)

    try:
        weak = models.Filter(should=only("acme").must)               # "should" is not strict enough
        client.query_points("tenants", query=question, using="dense", query_filter=weak)
    except UnexpectedResponse as error:
        print("tenant in should:", error.status_code)

    # Door 1: reading by ID does not take a filter.
    leaked = client.retrieve("tenants", [point_id("globex", 12)])
    print("read by ID:", leaked[0].payload["text"][:30])

    # The safe way to read by ID.
    wanted = models.HasIdCondition(has_id=[point_id("globex", 12)])
    points, _ = client.scroll("tenants", scroll_filter=only("acme", wanted))
    print("read by ID with a filter:", points)
```

```text title="Output"
no filter: 400
tenant in should: 400
read by ID: Internal: Globex refunds above
read by ID with a filter: []
```

- **Door 1: `retrieve`.** It reads by ID and checks no tenant. If an ID can come from a user, use `scroll` with `only(...)` and `HasIdCondition`.
- **Door 2: the wrong tenant.** Qdrant checks *that* there is a filter, not that it is the right one. Take the tenant from the login, never from the request body or from a model's tool call.

So keep one function in your code that may talk to Qdrant, and make `tenant` a required argument.

If tenants are never searched together, you can also set `hnsw_config=HnswConfigDiff(m=0, payload_m=16)`. Qdrant then builds a small graph for each tenant instead of one large one, which makes loading faster.

---

## Keys and permissions

*In this section*: three kinds of key, and proof that a limited key is limited.

Start a second server with keys. The examples use fixed values. Yours must be long, random and kept in a secret store.

```bash
docker run -d --name qdrant-secure -p 127.0.0.1:6343:6333 \
  -e QDRANT__SERVICE__API_KEY="$ADMIN_KEY" \
  -e QDRANT__SERVICE__JWT_RBAC=true \
  -e QDRANT__SERVICE__JWT_SECRET="$SIGNING_KEY" \
  -e QDRANT__SERVICE__JWT_REQUIRE_ACCESS_CLAIM=true \
  qdrant/qdrant:v1.21.0
```

| Key | Can do | Give it to |
|---|---|---|
| Admin key (`API_KEY`) | Everything | Deploy jobs only |
| Read-only key (`READ_ONLY_API_KEY`) | Read every collection | A dashboard |
| Signed token (JWT, JSON Web Token) | Read or write **named collections**, until a time you choose | Each service |

You make the tokens yourself, by signing them. No call to Qdrant is needed:

```python title="keys.py"
import os
import time

import jwt                                                  # pip install pyjwt
from qdrant_client import QdrantClient, models
from qdrant_client.http.exceptions import UnexpectedResponse

URL = os.environ["QDRANT_SECURE_URL"]


def connect(key):
    return QdrantClient(url=URL, api_key=key, timeout=30)


def token(collection: str, access: str) -> str:
    claims = {"exp": int(time.time()) + 3600, "access": [{"collection": collection, "access": access}]}
    return jwt.encode(claims, os.environ["SIGNING_KEY"], algorithm="HS256")


def attempt(what, action):
    try:
        action()
        print(what, "-> allowed")
    except UnexpectedResponse as error:
        print(what, "->", error.status_code)


admin = connect(os.environ["ADMIN_KEY"])
for name in ("help", "salaries"):
    admin.delete_collection(name)
    admin.create_collection(name, vectors_config=models.VectorParams(size=2, distance=models.Distance.COSINE))

reader = connect(token("help", "r"))
point = [models.PointStruct(id=1, vector=[1.0, 0.0])]
attempt("no key", lambda: connect(None).get_collections())
attempt("reader reads help", lambda: reader.count("help"))
attempt("reader writes help", lambda: reader.upsert("help", point))
attempt("reader reads salaries", lambda: reader.count("salaries"))
no_claim = jwt.encode({"exp": int(time.time()) + 3600}, os.environ["SIGNING_KEY"], algorithm="HS256")
attempt("token without access", lambda: connect(no_claim).get_collections())
```

```text title="Output"
no key -> 401
reader reads help -> allowed
reader writes help -> 403
reader reads salaries -> 403
token without access -> 401
```

- **Set `JWT_REQUIRE_ACCESS_CLAIM`.** By default, a token *without* the `access` part has **full** rights. One spelling mistake in your code would create an admin token.
- **Set `JWT_SECRET`.** Without it, tokens are signed with the admin key, so changing one breaks the other.
- **A token limits collections, not tenants.** In a shared collection, a reader can read every tenant. The tenant filter in your API is still your job.
- `/healthz` and `/readyz` work without a key. `/metrics` needs one.

---

## Hybrid search

*In this section*: combine exact words with meaning, and avoid a filter mistake that shows another customer's data.

Vector search is good at meaning and weak at codes. Keyword search is the opposite. [Hybrid search](../../ai-glossary.md#hybrid-search) runs both and joins the two lists.

**New, and simpler than before:** Qdrant can now rank text itself with [BM25](../../ai-glossary.md#bm25-best-matching-25), using a text index with `scoring=True`. Older tutorials create "sparse vectors" with an extra model for this. You no longer need that for plain keyword search.

```python title="hybrid.py"
from qdrant_client import models
from qdrant_client.http.exceptions import UnexpectedResponse

from client import client
from embed import embed_question
from help_centre import create, load, only


def words(text, where=None, limit=20):
    return models.Prefetch(query=models.TextQuery(text=text), using="text", filter=where, limit=limit)


def meaning(text, where=None, limit=20):
    return models.Prefetch(query=embed_question(text).tolist(), using="dense", filter=where, limit=limit)


def hybrid(name: str, tenant: str, text: str, limit: int = 3):
    public = models.FieldCondition(key="public", match=models.MatchValue(value=True))
    return client.query_points(
        name,
        prefetch=[words(text), meaning(text)],
        query=models.RrfQuery(rrf=models.Rrf(k=60)),
        query_filter=only(tenant, public),                        # applies to both searches
        limit=limit,
    ).points


def ids(points):
    return sorted(point.payload["article_id"] for point in points)


if __name__ == "__main__":
    create("hybrid")
    load("hybrid")
    for question in ("E-4021", "how do I get my money back?"):
        only_words = client.query_points("hybrid", query=models.TextQuery(text=question), using="text",
                                         query_filter=only("acme"), limit=3).points
        print(question, "| words", ids(only_words), "| hybrid", ids(hybrid("hybrid", "acme", question)))

    # The mistake: a filter in one of the two searches, and none on the outside.
    def careless():
        return client.query_points("hybrid", prefetch=[words("refunds", only("acme")), meaning("refunds")],
                                   query=models.RrfQuery(rrf=models.Rrf()), limit=20).points

    try:
        careless()
    except UnexpectedResponse as error:
        print("careless, with the tenant check:", error.status_code)
    client.update_collection("hybrid", strict_mode_config=models.StrictModeConfig(require_tenant_filter=False))
    print("careless, without it:", {point.payload["tenant"] for point in careless()} - {"acme"}, "leaked")
```

```text title="Output"
E-4021 | words [7, 8] | hybrid [2, 7, 8]
how do I get my money back? | words [1, 2] | hybrid [1, 2, 7]
careless, with the tenant check: 400
careless, without it: {'globex'} leaked
```

The IDs are sorted by number here, not by rank, because fusion often gives two results the same score. Notice that the keyword search for `E-4021` returns article 7, which is about `E-4012`. The text index splits the code into `e` and `4021`, and both articles contain `e`. For exact codes, store the code in its own payload field and filter on it.

How to read it:

- **`prefetch`** is a list of searches that run first. Each returns its best 20.
- **`RrfQuery`** joins the lists by *position*, not by score. This is [RRF](../../ai-glossary.md#rrf-reciprocal-rank-fusion) (Reciprocal Rank Fusion). BM25 scores and cosine scores have different scales, so adding them makes no sense. `Rrf(weights=[2.0, 1.0])` gives one list more influence. `FusionQuery(fusion=Fusion.DBSF)` uses normalised scores instead. Start with RRF.
- **`k`** decides how much the first places count. If you leave it out, Qdrant uses a small value that favours the top strongly. The research paper used 60.

> **Careful: put the filter on the outer query.** Qdrant passes it down to every prefetch, and to prefetches inside them. We tested this with 100 points of a large tenant in front of 10 of a small one: the small tenant still got its full 5 results. A filter inside *one* prefetch covers only that one. In the last example, the vector search had none, so another customer's articles came back. `require_tenant_filter` caught it. Without that setting, there was no error.

**Keyword scores and tenants.** BM25 gives rare words more weight, and counts how rare a word is over *all* tenants. To count inside one tenant, add `search_params=models.SearchParams(idf=models.IdfCorpusParams(corpus=only(tenant)))` to the keyword search.

### Search in two stages

A prefetch can also feed a slower, better ranking. For example, find 100 candidates with a small vector, then order them with a large one:

```python
client.query_points(
    name,
    prefetch=models.Prefetch(query=small_vector, using="small", limit=100),
    query=large_vector, using="large",
    query_filter=where, limit=10,
)
```

The same shape works for *late interaction* models such as [ColBERT](../../ai-glossary.md#colbert--late-interaction), which store one vector for each word. Use them for the second stage only, because they need far more space. Try a [reranker](../../ai-glossary.md#reranker--reranking) first. It needs no extra storage.

---

## Other useful queries

*In this section*: counting, listing, grouping and "more like this".

```python title="more_queries.py"
from client import client
from embed import embed_question
from help_centre import create, load, only, point_id

if __name__ == "__main__":
    create("more")
    load("more")
    acme = only("acme")

    print("how many:", client.count("more", count_filter=acme, exact=True).count)
    print("by topic:", {hit.value: hit.count for hit in client.facet("more", "topic", facet_filter=acme).hits})

    seen, offset = 0, None                                   # read everything, page by page
    while True:
        page, offset = client.scroll("more", scroll_filter=acme, limit=3, offset=offset)
        seen += len(page)
        if offset is None:
            break
    print("scrolled:", seen)

    groups = client.query_points_groups("more", query=embed_question("delivery and refunds").tolist(),
                                        using="dense", query_filter=acme, group_by="topic", limit=3, group_size=1)
    print("best of each topic:", {g.id: g.hits[0].payload["article_id"] for g in groups.groups})

    similar = client.query_points("more", query=point_id("acme", 7), using="dense", query_filter=acme, limit=1)
    print("most like article 7:", similar.points[0].payload["article_id"])
```

```text title="Output"
how many: 8
by topic: {'account': 3, 'refunds': 3, 'shipping': 2}
scrolled: 8
best of each topic: {'refunds': 1, 'shipping': 4, 'account': 7}
most like article 7: 8
```

- **`scroll`** reads points in ID order. Use it for exports and checks, not for search.
- **`query_points_groups`** solves a common RAG problem: five chunks of the *same* document fill the whole answer. Group by `document_id` and take one or two from each.
- **Search with an ID** means "more like this one". Check first that the user may see that point.

---

## Is the index used, and how good is it?

*In this section*: a green light that means less than you think, and how to measure what the index misses.

Qdrant builds the [HNSW](../../ai-glossary.md#hnsw-hierarchical-navigable-small-world) graph in the background, and only for parts of the data (called *segments*) above a size limit. Smaller parts are searched by comparing everything. That is correct, but slow when there is a lot.

```python title="recall.py"
import time

import numpy as np
from qdrant_client import models as m

from client import client

NAME, COUNT, SIZE = "recall", 9_000, 256


def make_data():
    """Grouped points, because real embeddings are grouped too. Pure noise gives misleading results."""
    rng = np.random.default_rng(1)
    centres = rng.normal(size=(200, SIZE))

    def sample(n):
        return (centres[rng.integers(0, 200, n)] * 0.5 + rng.normal(size=(n, SIZE))).astype("float32")

    return sample(COUNT), sample(100)


def wait_for_index():
    while True:
        info = client.get_collection(NAME)
        if info.status == m.CollectionStatus.GREEN and info.indexed_vectors_count >= 0.9 * COUNT:
            return info
        time.sleep(0.3)


def search(questions, **settings) -> list[set]:
    requests = [m.QueryRequest(query=q.tolist(), limit=10, params=m.SearchParams(**settings)) for q in questions]
    return [{point.id for point in answer.points} for answer in client.query_batch_points(NAME, requests)]


def recall(found: list[set], truth: list[set]) -> float:
    return sum(len(a & b) for a, b in zip(found, truth)) / (10 * len(truth))


if __name__ == "__main__":
    vectors, questions = make_data()
    client.delete_collection(NAME)
    client.create_collection(
        NAME, vectors_config=m.VectorParams(size=SIZE, distance=m.Distance.COSINE),
        optimizers_config=m.OptimizersConfigDiff(default_segment_number=1),
        hnsw_config=m.HnswConfigDiff(full_scan_threshold=100))
    client.upload_collection(NAME, vectors=vectors, ids=range(COUNT), batch_size=500, wait=True)
    time.sleep(1)
    info = client.get_collection(NAME)
    print(info.status.value, "| points", info.points_count, "| indexed", info.indexed_vectors_count)

    client.update_collection(NAME, optimizers_config=m.OptimizersConfigDiff(indexing_threshold=1_000))
    info = wait_for_index()
    print(info.status.value, "| points", info.points_count, "| indexed", info.indexed_vectors_count)

    truth = search(questions, exact=True)                    # compares with every vector: always right
    for ef in (10, 32, 64, 128):
        print("hnsw_ef", ef, "recall@10", round(recall(search(questions, hnsw_ef=ef), truth), 3))
```

```text title="Output"
green | points 9000 | indexed 0
green | points 9000 | indexed 9000
hnsw_ef 10 recall@10 0.853
hnsw_ef 32 recall@10 0.95
hnsw_ef 64 recall@10 0.966
hnsw_ef 128 recall@10 0.983
```

**`green` does not mean "indexed".** It means "no work is waiting". In the first line, no vector is in the index, because no segment had reached the limit. Watch `indexed_vectors_count` next to `points_count`.

**`indexing_threshold` is measured in kilobytes of vectors**, not in points. The default on this version is 10,000 KB for each segment. With 1,536 numbers per vector, that is about 1,700 points.

**There is a second limit, `full_scan_threshold`.** Below it, Qdrant compares every vector even when a graph exists, because that is faster. It is also 10,000 KB by default. We lowered it here. Without that line, every `hnsw_ef` gave a recall of 1.0, because the graph was never used. If your test collection is small and every setting looks perfect, this is why.

**`exact=True` gives you the truth to compare with.** [Recall](../../ai-glossary.md#recall-and-recallk) of 0.97 means that 97 of the 100 results you should have seen were found. Run this check on real questions after each change, with your usual filters. [Page 4](./04-operations-and-benchmarks.md) does it on 100,000 real embeddings.

| Setting | What it changes | When to touch it |
|---|---|---|
| `hnsw_ef` (per search) | How far each search looks | First. No rebuild needed |
| `m` (default 16) | Links for each point. More memory | Recall is still low at a high `hnsw_ef` |
| `indexing_effort` (`low` to `xhigh`) | How carefully the graph is built | You can accept slower builds for better recall |
| `ef_construct` | The older way to say the same | See below |

> **Changed in 1.21:** for large segments, 30,000 points or more, Qdrant now builds the graph with a new method called PiPNN. It **ignores `ef_construct`** and follows `indexing_effort`. Advice such as "raise `ef_construct` to 400" may do nothing on your data. To keep the old method, set `indexing_algorithm="hnsw"`.

---

## Quantization: use less memory

*In this section*: store a small, rough copy of each vector in memory, and measure what you lose.

A vector with 1,536 numbers takes 6 KB. Ten million of them take 61 GB. **[Quantization](../../ai-glossary.md#quantisation)** stores a compressed copy. Search uses the small copy, and can then check the best candidates with the originals. That last step is called **rescoring**.

| Method | Size | Notes |
|---|---|---|
| TurboQuant, 8 or 4 bits | 4 or 8 times smaller | New since 1.18. The Qdrant documentation recommends it as the first choice |
| Scalar (`int8`) | 4 times smaller | The older safe choice |
| TurboQuant or binary, 2 to 1 bits | 16 to 32 times smaller | Needs rescoring. Works best with 1,000 numbers or more |
| Product | Up to 64 times smaller | Slowest and least exact |

```python title="quantization.py"
import time

from qdrant_client import models as m

import recall
from client import client

recall.NAME = "quantized"


def turbo(bits):
    return m.TurboQuantization(turbo=m.TurboQuantQuantizationConfig(bits=bits, memory="pinned"))


if __name__ == "__main__":
    vectors, questions = recall.make_data()
    client.delete_collection(recall.NAME)
    client.create_collection(
        recall.NAME, vectors_config=m.VectorParams(size=recall.SIZE, distance=m.Distance.COSINE),
        optimizers_config=m.OptimizersConfigDiff(default_segment_number=1, indexing_threshold=1_000),
        hnsw_config=m.HnswConfigDiff(full_scan_threshold=100))
    client.upload_collection(recall.NAME, vectors=vectors, ids=range(recall.COUNT), batch_size=500, wait=True)
    recall.wait_for_index()
    truth = recall.search(questions, exact=True)

    for bits in ("bits4", "bits1"):
        client.update_collection(recall.NAME, quantization_config=turbo(bits))
        time.sleep(1)                                        # let the rebuild start
        recall.wait_for_index()
        for rescore, oversampling in ((False, 1.0), (True, 1.0), (True, 4.0)):
            settings = m.QuantizationSearchParams(rescore=rescore, oversampling=oversampling)
            found = recall.search(questions, hnsw_ef=128, quantization=settings)
            print(bits, "rescore", rescore, "oversampling", oversampling, "->", round(recall.recall(found, truth), 2))
```

```text title="Output"
bits4 rescore False oversampling 1.0 -> 0.91
bits4 rescore True oversampling 1.0 -> 0.91
bits4 rescore True oversampling 4.0 -> 0.99
bits1 rescore False oversampling 1.0 -> 0.52
bits1 rescore True oversampling 1.0 -> 0.52
bits1 rescore True oversampling 4.0 -> 0.85
```

- **`oversampling=4`** takes 40 candidates from the rough copy to find the best 10. It repairs much of the loss. Rescoring *without* oversampling was less reliable: in our runs, 1 bit gave between 0.52 and 0.66, because there are few candidates to choose from.
- **These vectors are hard to compress**, because they are short (256 numbers) and artificial. Real, longer embeddings lose much less. This is why you must measure on your own data.
- **The default differs.** With 4 or 8 bits, TurboQuant does *not* rescore unless you ask. With 2 bits or fewer it does.
- **Memory is saved only if the originals leave memory.** Keep the small copy with `memory="pinned"`, and put the originals on disk with `VectorParams(..., memory="cold")`. Older guides write `always_ram` and `on_disk` for this. Rescoring then reads from disk, so use a fast SSD.

---

## Updates, deletes and late messages

*In this section*: change part of a point, delete by filter, and stop an old message from replacing newer data.

| Job | Method |
|---|---|
| Change some payload fields | `set_payload` |
| Replace the whole payload | `overwrite_payload` |
| Change only the vector | `update_vectors` |
| Delete by ID or by filter | `delete` |

Messages in a queue can arrive in the wrong order. Then version 1 of an article replaces version 2. The fix is to store a version, and to write only if yours is newer:

```python title="stale_writes.py"
from qdrant_client import models as m

from client import client

NAME = "versions"
client.delete_collection(NAME)
client.create_collection(NAME, vectors_config=m.VectorParams(size=2, distance=m.Distance.COSINE))
client.create_payload_index(NAME, "version", m.PayloadSchemaType.INTEGER)
client.create_payload_index(NAME, "document", m.PayloadSchemaType.KEYWORD)


def save(point_id: int, version: int, text: str) -> None:
    older = m.Filter(must=[m.FieldCondition(key="version", range=m.Range(lt=version))])
    payload = {"version": version, "text": text, "document": "doc-1"}
    client.upsert(NAME, [m.PointStruct(id=point_id, vector=[1.0, 0.0], payload=payload)],
                  update_filter=older)               # new points are inserted, older ones replaced


def text_now():
    return [point.payload["text"] for point in client.retrieve(NAME, [1])]


save(1, version=2, text="new text")
save(1, version=1, text="old text")                  # arrives late
print("after a late message:", text_now())
save(1, version=3, text="newest text")
print("after a newer one:", text_now())

client.delete(NAME, points_selector=m.Filter(
    must=[m.FieldCondition(key="document", match=m.MatchValue(value="doc-1"))]))
print("after delete:", text_now())
save(1, version=1, text="old text")                  # late again
print("a late message after the delete:", text_now())
```

```text title="Output"
after a late message: ['new text']
after a newer one: ['newest text']
after delete: []
a late message after the delete: ['old text']
```

- **You get no error when a write is skipped.** The call returns success either way.
- **The last line is a trap.** After a delete, there is no version to compare with, so a late message brings the deleted text back. For data that must stay deleted, don't remove the point at once. Save it with a higher version, an empty text and `deleted: true`, filter it out of every search, and remove it for good some days later.
- **When a document gets shorter**, its last chunks remain. After you save the new chunks, delete by filter: same document, version lower than the new one.

---

## Swap an index with no downtime

*In this section*: change the embedding model or the collection settings while users keep searching.

An **alias** is a second name for a collection. Your app uses only the alias. You build a new collection beside the old one, then move the name:

```python title="swap.py"
from qdrant_client import models as m

from client import client


def build(name: str, size: int) -> None:
    client.delete_collection(name)
    client.create_collection(name, vectors_config=m.VectorParams(size=size, distance=m.Distance.COSINE))
    client.upsert(name, [m.PointStruct(id=1, vector=[1.0] * size, payload={"built_with": f"{size} numbers"})])


def point_alias(alias: str, collection: str) -> None:
    """Both actions happen together, so no search finds the name missing."""
    actions = [m.CreateAliasOperation(create_alias=m.CreateAlias(collection_name=collection, alias_name=alias))]
    if alias in {a.alias_name for a in client.get_aliases().aliases}:
        actions.insert(0, m.DeleteAliasOperation(delete_alias=m.DeleteAlias(alias_name=alias)))
    client.update_collection_aliases(change_aliases_operations=actions)


def what_users_see() -> str:
    return client.scroll("help_live")[0][0].payload["built_with"]


build("help_v1", 4)
point_alias("help_live", "help_v1")
print("before:", what_users_see())

build("help_v2", 8)                                  # takes hours in real life. Users still see v1
print("while building:", what_users_see())
point_alias("help_live", "help_v2")
print("after:", what_users_see())
point_alias("help_live", "help_v1")                  # something is wrong? go back
print("rolled back:", what_users_see())
```

```text title="Output"
before: 4 numbers
while building: 4 numbers
after: 8 numbers
rolled back: 4 numbers
```

Three things the short example hides:

1. **Changes during the build.** Write every change to both collections until the old one is gone. If you don't, going back means losing data.
2. **The question must use the same model as the collection.** Two models can have the same vector size, and then a mix gives [much worse results](./04-operations-and-benchmarks.md#changing-the-embedding-model) with no error. Store the model's name in the collection's `metadata`, and choose the question model from it.
3. **Check before you swap**: `indexed_vectors_count`, the number of points for each tenant, and recall. [Page 4](./04-operations-and-benchmarks.md) covers the whole change.

---

## Snapshots: back up and restore

*In this section*: make a backup, delete the collection, and bring it back.

```python title="snapshot.py"
import os

import httpx
from qdrant_client import models as m

from client import client

NAME = "backup_demo"
BASE = os.environ.get("QDRANT_URL", "http://localhost:6333")

client.delete_collection(NAME)
client.create_collection(NAME, vectors_config=m.VectorParams(size=2, distance=m.Distance.COSINE))
client.create_payload_index(NAME, "topic", m.PayloadSchemaType.KEYWORD)
client.upsert(NAME, [m.PointStruct(id=i, vector=[1.0, i / 10], payload={"topic": "a"}) for i in range(100)])

snapshot = client.create_snapshot(NAME)
data = httpx.get(f"{BASE}/collections/{NAME}/snapshots/{snapshot.name}", timeout=60).raise_for_status().content
print("downloaded a snapshot:", len(data) > 0)       # now store it in another place

client.delete_collection(NAME)
print("deleted:", not client.collection_exists(NAME))

httpx.post(f"{BASE}/collections/{NAME}/snapshots/upload", params={"priority": "snapshot", "wait": "true"},
           files={"snapshot": data}, timeout=60).raise_for_status()
restored = client.get_collection(NAME)
print("restored:", restored.points_count, "points | indexes:", list(restored.payload_schema))
```

```text title="Output"
downloaded a snapshot: True
deleted: True
restored: 100 points | indexes: ['topic']
```

On a server with a key, send it as an `api-key` header in the two `httpx` calls.

- **A snapshot on the same disk is not a backup.** Copy it to object storage, and delete old ones.
- **Aliases are not included.** Create them again after a restore.
- **A snapshot covers one node.** With several nodes, take one from each.
- **The version matters.** You can restore to the same minor version or the next one, not to any later version.
- **Practise it**, and write down how long it takes. Compare that with building everything again from your main database. For small collections, rebuilding is often the better plan.

---

## Keep Qdrant in step with your database

*In this section*: the part that most tutorials skip. Two systems, and only one is the truth.

If your code writes to PostgreSQL and then to Qdrant, sooner or later the second write fails, and the two disagree for ever. Use two tools together:

1. **An outbox.** In the *same transaction* as the change, write a row that says "article 5 changed". A worker reads the rows and updates Qdrant. If Qdrant is down, the rows wait.
2. **A regular comparison.** It finds what the outbox missed: bugs, manual changes, a restored backup.

The example uses SQLite as the main database, so it runs anywhere:

```python title="sync.py"
import hashlib
import sqlite3

from qdrant_client import models as m

from client import client
from embed import SIZE, embed_documents

NAME = "synced"
db = sqlite3.connect(":memory:")
db.executescript("""
    CREATE TABLE articles (id INTEGER PRIMARY KEY, text TEXT NOT NULL);
    CREATE TABLE outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, article_id INTEGER NOT NULL);
""")


def fingerprint(text: str) -> str:
    return hashlib.sha256(text.encode()).hexdigest()


def save_article(article_id: int, text: str | None) -> None:
    with db:                                             # one transaction for both tables
        if text is None:
            db.execute("DELETE FROM articles WHERE id = ?", (article_id,))
        else:
            db.execute("INSERT OR REPLACE INTO articles VALUES (?, ?)", (article_id, text))
        db.execute("INSERT INTO outbox (article_id) VALUES (?)", (article_id,))


def copy_to_qdrant(ids: list[int]) -> None:
    """Read the truth now, not the old message. So a repeated or late message does no harm."""
    marks = ",".join("?" * len(ids))
    rows = db.execute(f"SELECT id, text FROM articles WHERE id IN ({marks})", ids).fetchall()
    if rows:
        vectors = embed_documents([text for _, text in rows])
        client.upsert(NAME, [m.PointStruct(id=i, vector=v.tolist(), payload={"text": t, "hash": fingerprint(t)})
                             for (i, t), v in zip(rows, vectors)], wait=True)
    gone = list(set(ids) - {i for i, _ in rows})
    if gone:
        client.delete(NAME, points_selector=gone, wait=True)


def run_outbox() -> int:
    rows = db.execute("SELECT seq, article_id FROM outbox ORDER BY seq LIMIT 100").fetchall()
    if rows:
        copy_to_qdrant(list({article_id for _, article_id in rows}))
        with db:                                         # only after Qdrant has confirmed
            db.executemany("DELETE FROM outbox WHERE seq = ?", [(seq,) for seq, _ in rows])
    return len(rows)


def compare() -> dict[str, list[int]]:
    truth = {i: fingerprint(text) for i, text in db.execute("SELECT id, text FROM articles")}
    copy, offset = {}, None
    while True:
        page, offset = client.scroll(NAME, limit=1000, offset=offset, with_payload=["hash"])
        copy |= {point.id: point.payload.get("hash") for point in page}
        if offset is None:
            break
    return {"missing": sorted(truth.keys() - copy.keys()), "extra": sorted(copy.keys() - truth.keys()),
            "different": sorted(i for i in truth.keys() & copy.keys() if truth[i] != copy[i])}


if __name__ == "__main__":
    client.delete_collection(NAME)
    client.create_collection(NAME, vectors_config=m.VectorParams(size=SIZE, distance=m.Distance.COSINE))
    save_article(1, "Refunds take 5 days.")
    save_article(2, "We deliver on Mondays.")
    save_article(2, None)
    print("outbox rows handled:", run_outbox(), "|", compare())

    with db:                                             # someone changes the table by hand
        db.execute("UPDATE articles SET text = 'Refunds take 10 days.' WHERE id = 1")
        db.execute("INSERT INTO articles VALUES (3, 'New shop in Turku.')")
    client.upsert(NAME, [m.PointStruct(id=9, vector=[0.1] * SIZE, payload={"text": "left over"})])
    problems = compare()
    print("found:", problems)
    copy_to_qdrant(sorted({i for ids in problems.values() for i in ids}))
    print("repaired:", compare())
```

```text title="Output"
outbox rows handled: 3 | {'missing': [], 'extra': [], 'different': []}
found: {'missing': [3], 'extra': [9], 'different': [1]}
repaired: {'missing': [], 'extra': [], 'different': []}
```

Why it works:

- **The message holds only an ID.** The worker reads the current text from the main database. So duplicates and wrong order do no harm, as long as **one worker** handles each article at a time. With several workers, add the [version check](#updates-deletes-and-late-messages).
- **The row is deleted after Qdrant confirms.** A crash in between means that the work is done twice, which is safe.
- **The hash finds changed text without calling the embedding model.** Put everything that affects the vector into it, including the model's name.
- **`compare` must ignore changes that are still in the outbox**, or it reports false problems on a busy system. Run it at a quiet time, or check the differences again after a minute.
- **An extra point is the serious one.** It may be a deleted document that people can still find. Alert on it.

For permissions, don't trust the copy alone. Before you show a private document, check the right to see it in the main database.

---

## More than one node

*In this section*: what sharding and replicas do, and the settings to understand first. This part was not tested here.

| Word | Meaning | Helps with |
|---|---|---|
| **Shard** | A part of the collection | More data than one server can hold |
| **Replica** | A full copy of a shard on another server | Surviving a failure, and more searches per second |

```python
client.create_collection(
    name, vectors_config=...,
    shard_number=6,                    # can be shared by 1, 2, 3 or 6 nodes
    replication_factor=2,              # two copies of each shard
    write_consistency_factor=2,        # a write succeeds only when both copies have it
)
```

- **The default is one confirmation for a write** (`write_consistency_factor=1`). It keeps working when a node is down, but a copy may miss the write until it is repaired.
- **A read asks one copy by default.** Two searches in a row can give different answers. Use `consistency="majority"` for the few reads that need to agree.
- **Two clients that change the same point at once** can leave the copies different. Use `ordering="strong"` for such writes, or let one worker own each document.
- **Snapshots do not replace replicas**, and replicas do not replace backups. A wrong delete reaches every replica in a second.

Stay on one node while you can. With one node, an upgrade or a crash means a short time without search. If your product can show normal keyword results from the main database during that time, you may not need a cluster at all.

---

## Watch it and upgrade it

*In this section*: what to put on your dashboard, and the upgrade rule that surprises people.

| Address | Use |
|---|---|
| `/healthz` | Is the process alive? |
| `/readyz` | Can it take traffic? Use it for the load balancer |
| `/metrics` | Numbers for Prometheus. Needs the key, if you set one |

**Alert on these:**

- Search time, for the slowest 5% of searches, measured in *your* service.
- `indexed_vectors_count` far below `points_count` for a long time. Searches get slower and slower.
- Collection status `yellow` for hours (still working), `grey` (work is waiting and has not started) or `red` (an error).
- Memory and disk. Leave free disk space, because rebuilding a segment needs room for a second copy.
- The age of the oldest row in your outbox, and the number of differences from `compare()`.

**Upgrade one minor version at a time.** To go from 1.18 to 1.21, go through 1.19 and 1.20, with the latest patch of each. Upgrade the server first, then the client, and keep them within one minor version. Read the upgrade page each time. Two recent examples:

- **1.20**: nodes in a cluster now check the API key when they talk to each other. A cluster with only a read-only key stops working.
- **1.21**: new index-building method, as described [above](#is-the-index-used-and-how-good-is-it). Collections created on 1.21 can go back only to 1.20.2 or later.

---

## Translating old tutorials

*In this section*: what to write instead of the code in older articles.

We checked the installed client. These methods are **gone**, and raise `AttributeError`:

| Old code | Now |
|---|---|
| `client.search(...)` | `client.query_points(...)`, and read `.points` |
| `client.search_batch(...)` | `client.query_batch_points(...)` |
| `client.recommend(...)` | `client.query_points(query=RecommendQuery(...))`, or an ID as `query` |
| `client.search_groups(...)` | `client.query_points_groups(...)` |
| `client.upload_records(...)` | `client.upload_points(...)` |
| `client.add(...)`, `client.query(...)` | `upsert` and `query_points` |

These still work, but there is a better way:

| Old advice | Now |
|---|---|
| Sparse vectors from a BM25 model, for keyword search | A text index with `scoring=True` and `TextQuery` |
| `recreate_collection` | `delete_collection`, then `create_collection`. Never in production |
| `on_disk=True`, `always_ram=True` | `memory="cold"`, `"cached"` or `"pinned"` |
| Scalar quantization as the first choice | TurboQuant with 4 or 8 bits |
| Raise `ef_construct` | Raise `indexing_effort` |
| "Always remember the tenant filter" | `require_tenant_filter=True` |

---

## Common mistakes

*In this section*: a list to check your code against.

| Mistake | What happens | Do this instead |
|---|---|---|
| The port is open and there is no key | Anyone can read or delete everything | A key, TLS, and a private network |
| Payload index added after loading | Filters work, but filtered search is weaker | Indexes first, then data |
| Random IDs | Each reload doubles the data | `uuid5` from your own key |
| The tenant filter in only one `prefetch` | Another tenant's data comes in through the other one | The filter on the outer query |
| `retrieve` with an ID from a user | Another tenant's data is shown | `scroll` with a tenant filter and `HasIdCondition` |
| Trusting `green` | Nothing is indexed, and search is slow | Compare `indexed_vectors_count` with `points_count` |
| Searching right after `upload_points` | Missing results | `wait=True` |
| Two list conditions without `NestedCondition` | Wrong matches | `NestedCondition` |
| A token without `access` | It has full rights | `JWT_REQUIRE_ACCESS_CLAIM=true` |
| Writing to both systems, hoping both succeed | They slowly drift apart | An outbox and a regular comparison |

---

## Interview questions

*In this section*: six questions, with short answers you can say out loud.

**Q1.** Your team has 2 million vectors in PostgreSQL. Someone proposes Qdrant. What do you ask?

<details><summary>Answer</summary>

What is failing today, in numbers. If search is fast enough and doesn't disturb other queries, I stay, because a second system means a second copy to keep right, back up and secure. I would move if search load hurts the main database, if filtered search misses results after tuning, or if we need features such as compressed vectors for much more data. Then I'd test both on our own vectors, with our real filters, and compare recall, speed and running cost.
</details>

**Q2.** How do you keep one customer from seeing another customer's data in a shared collection?

<details><summary>Answer</summary>

The tenant comes from the login, and one function adds it to every query. I turn on `require_tenant_filter`, so a forgotten filter fails instead of leaking. I know its limits: reading by ID isn't checked, and it can't tell that the tenant is the wrong one. So I read by ID through a filter, and I have tests that search as tenant A for text that only tenant B has. For customers with strict legal needs, I use a separate collection and a separate key.
</details>

**Q3.** Users search for error codes such as "E-4021" and get other errors. Would hybrid search fix it?

<details><summary>Answer</summary>

It helps, but I'd check how the text index cuts the code into words. The default splits "E-4021" into "e" and "4021", so every article with an "E-" code matches a little. Fusion works by position, so a weak match can still rank well in a short list. If the format of the codes is known, I find them in the question with a simple pattern, store them in their own payload field, and filter or search on that field first. For everything else I use hybrid search, and I measure both kinds of question separately.
</details>

**Q4.** Search became slow after a big import. The collection is green. What do you check?

<details><summary>Answer</summary>

First, `indexed_vectors_count` against `points_count`. Green only means that no work is waiting. If segments are below the indexing threshold, Qdrant compares every vector in them. Next, whether filters use fields with a payload index. Then memory: if the vectors no longer fit, each search reads the disk. After a large import I also check whether the graph was built after the payload indexes were created.
</details>

**Q5.** A deleted document still appears in search. How could that happen, and how do you prevent it?

<details><summary>Answer</summary>

The delete never reached Qdrant, or an older update arrived after it and created the point again. I'd use an outbox in the same transaction as the delete, and let the worker read the current state from the main database instead of trusting the message. A regular comparison finds extra points and raises an alert. For private documents, I also check permission in the main database just before showing them.
</details>

**Q6.** You need to change the embedding model on a live system. Describe the steps.

<details><summary>Answer</summary>

I create a second collection with the new size, with payload indexes first. I write all new changes to both, and fill the new one from the main database. Then I compare counts and measure quality on a fixed set of questions with both models. I move the alias in one operation, and switch the question model at the same moment, because mixing models gives nonsense. I keep the old collection up to date for some days, so I can go back.
</details>

---

## Navigation

**Previous:** [Vector databases 2: pgvector how-to](./02-pgvector-how-to.md)

**Next:** [Vector databases 4: operations and benchmarks](./04-operations-and-benchmarks.md)

**Related:** [Choosing and first search](./01-choosing-and-first-search.md) · [Staff project](./05-staff-project.md) · [Frameworks and tools](../index.md) · [RAG and knowledge](../../cca-f-master-guide/10-rag-and-knowledge.md) · [Document ingestion](../../ai-engineering-architecture/02-document-parsing-and-ingestion-architecture.md) · [AI glossary](../../ai-glossary.md)

---

## Further reading

*In this section*: the official pages behind this one. Qdrant changes often, so check them against your version.

- [Qdrant: indexing](https://qdrant.tech/documentation/manage-data/indexing/) and [quantization](https://qdrant.tech/documentation/manage-data/quantization/)
- [Qdrant: multitenancy](https://qdrant.tech/documentation/manage-data/multitenancy/)
- [Qdrant: hybrid queries](https://qdrant.tech/documentation/search/hybrid-queries/) and [full-text search with BM25](https://qdrant.tech/documentation/search/text-search/full-text-search/)
- [Qdrant: security](https://qdrant.tech/documentation/security/)
- [Qdrant: consistency guarantees](https://qdrant.tech/documentation/scaling/consistency-guarantees/)
- [Qdrant: production checklist](https://qdrant.tech/documentation/production-checklist/) and [upgrades](https://qdrant.tech/documentation/upgrades/)

**Practice**

- Add a `language` field to `help_centre.py`. Which index do you create, and when? Prove that a search in one language never returns another.
- Change `sync.py` so that a deleted article leaves a marker, and show that a late message can no longer bring it back.
- Run `recall.py` with `m=8` and `m=32`. Write down the recall and the build time, and choose one.
