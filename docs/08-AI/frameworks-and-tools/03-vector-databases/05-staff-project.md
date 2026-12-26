# Vector Databases 5: Staff Project — Tenant Search

> **Before You Start**: this page is an outline for a project that you build. It assumes the pages before it: [choosing a database](./01-choosing-and-first-search.md), [pgvector](./02-pgvector-how-to.md), [Qdrant](./03-qdrant-how-to.md), and [operations and benchmarks](./04-operations-and-benchmarks.md). You need basic SQL and Python.

**What you will be able to do after this page**

- Design a search service that thousands of customers share, and prove that none of them sees another's data.
- Apply permissions inside the search, and make a removed permission work on the next request.
- Change the embedding model while people keep searching, one customer at a time, with a way back.
- Defend the design, its cost and its limits in a staff-level review.

**How to read this page**: read [the brief](#the-brief), [the architecture](#architecture) and [the core code](#the-core-code) first. Then build milestone by milestone. Volumes and targets are invented examples. Replace them with your own.

**Tested with** (December 2026): PostgreSQL 17, `pgvector` 1.0.0, `psycopg` 3.3.10 and Python 3.13. The database is real. The embedding model in the tests is a small **fake** that counts words, so the tests need no key and no download. They check permissions and correctness, not search quality.

---

## Table of Contents

1. [The brief](#the-brief)
2. [What makes it staff-level](#what-makes-it-staff-level)
3. [Architecture](#architecture)
4. [Building blocks](#building-blocks)
5. [The data model](#the-data-model)
6. [The core code](#the-core-code)
7. [Permissions: two walls](#permissions-two-walls)
8. [Ingestion: late, repeated and deleted](#ingestion-late-repeated-and-deleted)
9. [Changing the embedding model](#changing-the-embedding-model)
10. [The tests](#the-tests)
11. [Decisions to write down](#decisions-to-write-down)
12. [Targets and evals](#targets-and-evals)
13. [Size and cost](#size-and-cost)
14. [Security review](#security-review)
15. [Milestones](#milestones)
16. [Failure drills](#failure-drills)
17. [Presenting it](#presenting-it)
18. [Interview questions](#interview-questions)

---

## The brief

*In this section*: the problem, the numbers and the limits. Everything later refers back to these.

Your company sells a document product to businesses. Each business is a **tenant**: one customer whose data must stay separate. A new AI assistant answers questions from each tenant's own documents. You build the search behind it.

| Requirement | Value |
|---|---|
| Tenants | 2,000. The largest 20 hold 60% of the text |
| Text | 20 million chunks of about 400 [tokens](../../ai-glossary.md#token) |
| Changes | 1% of chunks each day |
| Freshness | A changed document can be found within 60 seconds |
| Removed access | Works within 5 seconds, everywhere |
| Speed | 95% of searches under 300 ms, including the question's [embedding](../../ai-glossary.md#embedding) |
| Leaks | None between tenants, and none between groups inside a tenant |
| Change of model | A new embedding model within a month, with no downtime and a way back |

**Out of scope:** the assistant's prompts, reading PDF files, and the user interface. See [document parsing](../../ai-engineering-architecture/02-document-parsing-and-ingestion-architecture.md) for the second one.

---

## What makes it staff-level

*In this section*: the difference between a demo and this project. Use it to check your own work.

| A demo | This project |
|---|---|
| Finds similar text | Finds similar text **that this person may read** |
| Filters the results in Python | Filters inside the query, with a second wall in the database |
| Copies permissions onto every vector | Stores them once, so a change is one row |
| Loads the documents one time | Handles events that are late, repeated or in the wrong order |
| "We will re-index one weekend" | Two models live side by side, and each tenant moves alone |
| Has an index | Proves that the index is used, and knows what it misses |

---

## Architecture

*In this section*: the parts and the two paths through them. Writing and reading never wait for each other.

```mermaid
flowchart TB
    SRC["Document system"] --> OUT[("Outbox")]
    IDP["Identity provider"] --> Q
    OUT --> Q["Queues"]
    Q --> AP["Apply worker"]
    AP --> DB[("PostgreSQL with pgvector")]
    FW["Fill worker"] --> DB
    FW --> EM["Embedding model"]
    AS["Assistant"] --> S["Search service"]
    S --> EM
    S --> DB
```

**Diagram label mapping**

| Label | Meaning |
|---|---|
| Outbox | A table in the document system. The change and its event are saved in one transaction, so neither is lost |
| Identity provider | Knows the users and their groups |
| Queues | One fast queue for permission changes and deletes, one for text. A large import must not delay a removed permission |
| Apply worker | Writes text and permissions. It never calls a model, so it is fast |
| Fill worker | Finds chunks without a vector, and makes one. It serves new text and the backfill |
| Search service | Read-only. It logs in with a role that cannot skip the security rules |

---

## Building blocks

*In this section*: what the database gives you, and what you must write yourself.

| Block | From the database | Your own code |
|---|---|---|
| Nearest vectors | `<=>`, an [HNSW](../../ai-glossary.md#hnsw-hierarchical-navigable-small-world) index | Choosing which tenants need an index |
| Tenant separation | Row-level security, partitions | Setting the tenant from the login |
| Permissions | A join in the same query | Copying groups from the identity provider |
| Freshness | Transactions | Version numbers, the queues |
| No repeated embedding cost | A primary key | The content hash |
| Change of model | A second table | Backfill, comparison, switch, way back |
| Quality | — | Judged questions, and a check of [recall](../../ai-glossary.md#recall-and-recallk) |

---

## The data model

*In this section*: six tables. Three choices here prevent most of the bugs in this kind of system.

```sql title="schema.sql"
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE tenants (
    id              text PRIMARY KEY,
    active_version  int NOT NULL DEFAULT 1,      -- which embedding model answers this tenant's searches
    large           boolean NOT NULL DEFAULT false    -- has its own partitions and vector indexes
);

CREATE TABLE users (                              -- a copy of what the identity provider says
    tenant_id       text NOT NULL REFERENCES tenants ON DELETE CASCADE,
    id              text NOT NULL,
    groups          text[] NOT NULL,              -- all groups of this user, always sent together
    source_version  bigint NOT NULL,
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE documents (
    tenant_id       text NOT NULL REFERENCES tenants ON DELETE CASCADE,
    id              text NOT NULL,
    source_version  bigint NOT NULL,              -- goes up with every change in the source system
    deleted         boolean NOT NULL,             -- the row stays after a delete, to stop late events
    allowed_groups  text[] NOT NULL,              -- the ONLY place where permissions are stored
    PRIMARY KEY (tenant_id, id)
);

CREATE TABLE chunks (                             -- a chunk never changes: new text is a new row
    tenant_id       text NOT NULL,
    document_id     text NOT NULL,
    content_hash    text NOT NULL,
    position        int NOT NULL,
    content         text NOT NULL,
    PRIMARY KEY (tenant_id, document_id, content_hash),
    FOREIGN KEY (tenant_id, document_id) REFERENCES documents ON DELETE CASCADE
);

-- One table for each model version. (8 and 12 suit the test embedder. Real sizes are 1024 or so.)
-- STORAGE PLAIN keeps the vector inside its row. Otherwise PostgreSQL moves values over 2 KB elsewhere.
CREATE TABLE embeddings_v1 (
    tenant_id text NOT NULL, document_id text NOT NULL, content_hash text NOT NULL,
    embedding halfvec(8) STORAGE PLAIN NOT NULL,
    PRIMARY KEY (tenant_id, document_id, content_hash),
    FOREIGN KEY (tenant_id, document_id, content_hash) REFERENCES chunks ON DELETE CASCADE
) PARTITION BY LIST (tenant_id);

CREATE TABLE embeddings_v2 (
    tenant_id text NOT NULL, document_id text NOT NULL, content_hash text NOT NULL,
    embedding halfvec(12) STORAGE PLAIN NOT NULL,
    PRIMARY KEY (tenant_id, document_id, content_hash),
    FOREIGN KEY (tenant_id, document_id, content_hash) REFERENCES chunks ON DELETE CASCADE
) PARTITION BY LIST (tenant_id);

-- Small tenants share a partition with no vector index: their searches are exact.
-- A large tenant gets its own partition, with an HNSW index that holds nobody else's data.
CREATE TABLE embeddings_v1_small PARTITION OF embeddings_v1 DEFAULT;
CREATE TABLE embeddings_v2_small PARTITION OF embeddings_v2 DEFAULT;
CREATE TABLE embeddings_v1_globex PARTITION OF embeddings_v1 FOR VALUES IN ('globex');
CREATE TABLE embeddings_v2_globex PARTITION OF embeddings_v2 FOR VALUES IN ('globex');
CREATE INDEX ON embeddings_v1_globex USING hnsw (embedding halfvec_cosine_ops);
CREATE INDEX ON embeddings_v2_globex USING hnsw (embedding halfvec_cosine_ops);

-- The second wall: row-level security (RLS). With no tenant set, nothing is visible.
ALTER TABLE tenants       ENABLE ROW LEVEL SECURITY;
ALTER TABLE users         ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents     ENABLE ROW LEVEL SECURITY;
ALTER TABLE chunks        ENABLE ROW LEVEL SECURITY;
ALTER TABLE embeddings_v1 ENABLE ROW LEVEL SECURITY;
ALTER TABLE embeddings_v2 ENABLE ROW LEVEL SECURITY;

CREATE POLICY own ON tenants USING (id = current_setting('app.tenant_id', true));
CREATE POLICY own ON users USING (
    tenant_id = current_setting('app.tenant_id', true) AND id = current_setting('app.user_id', true));
CREATE POLICY own ON documents USING (
    tenant_id = current_setting('app.tenant_id', true) AND NOT deleted
    AND allowed_groups && (SELECT u.groups FROM users u));       -- the users policy leaves one row
CREATE POLICY own ON chunks USING (
    tenant_id = current_setting('app.tenant_id', true)
    AND EXISTS (SELECT 1 FROM documents d WHERE d.tenant_id = chunks.tenant_id AND d.id = document_id));
CREATE POLICY own ON embeddings_v1 USING (tenant_id = current_setting('app.tenant_id', true));
CREATE POLICY own ON embeddings_v2 USING (tenant_id = current_setting('app.tenant_id', true));

-- The search service logs in as this role. It owns nothing, and it can only read.
CREATE ROLE search_app LOGIN PASSWORD 'local-only';
GRANT SELECT ON tenants, users, documents, chunks, embeddings_v1, embeddings_v2 TO search_app;
```

**The three choices:**

1. **Permissions live only on the document.** Many designs copy the allowed groups onto every chunk or vector. Then one permission change means thousands of updates, and a slow backfill can write back an old copy. Here there is no copy to forget.
2. **A chunk is named by a hash of its text.** New text is a new row, so a vector can never belong to different text than the one beside it. If a paragraph moves down the page, its hash stays the same, and no new embedding is paid for.
3. **Each model has its own table.** The foreign key removes vectors when the chunk goes. When a model retires, you drop its table.

---

## The core code

*In this section*: writing, filling, switching and searching, in one file. It is short because the tables do much of the work.

```python title="tenant_search.py"
import hashlib
from dataclasses import dataclass

# model version -> its table and vector size
VERSIONS = {1: ("embeddings_v1", 8), 2: ("embeddings_v2", 12)}


def embed(version: int, texts: list[str]) -> list[list[float]]:
    """A FAKE embedder for the tests: it counts words in buckets. Replace it with your real model."""
    _, size = VERSIONS[version]
    vectors = []
    for text in texts:
        vector = [0.01] * size
        for word in text.lower().split():
            digest = hashlib.sha256(f"{version}:{word.strip('.,?!')}".encode()).digest()
            vector[digest[0] % size] += 1
        vectors.append(vector)
    return vectors


@dataclass(frozen=True)
class Document:
    """One event from the source system: the whole document, never only the part that changed."""
    tenant_id: str
    id: str
    source_version: int
    text: str = ""
    allowed_groups: tuple[str, ...] = ()
    deleted: bool = False


# ---------- writing: the ingestion worker ----------

def split(text: str) -> dict[str, tuple[int, str]]:
    """content hash -> (position, text). One paragraph is one chunk here."""
    pieces = {}
    for position, piece in enumerate(p.strip() for p in text.split("\n\n") if p.strip()):
        pieces.setdefault(hashlib.sha256(piece.encode()).hexdigest(), (position, piece))
    return pieces


def apply_document(conn, event: Document) -> bool:
    """Store one event. Returns False if we already have this version or a newer one."""
    pieces = {} if event.deleted else split(event.text)
    groups = [] if event.deleted else list(event.allowed_groups)
    with conn.transaction():
        newer = conn.execute("""
            INSERT INTO documents (tenant_id, id, source_version, deleted, allowed_groups)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (tenant_id, id) DO UPDATE SET source_version = excluded.source_version,
                deleted = excluded.deleted, allowed_groups = excluded.allowed_groups
            WHERE documents.source_version < excluded.source_version
            RETURNING true""",
            (event.tenant_id, event.id, event.source_version, event.deleted, groups)).fetchone()
        if not newer:
            return False
        conn.execute("""DELETE FROM chunks WHERE tenant_id = %s AND document_id = %s
                        AND content_hash <> ALL(%s::text[])""", (event.tenant_id, event.id, list(pieces)))
        for content_hash, (position, content) in pieces.items():
            conn.execute("""INSERT INTO chunks VALUES (%s, %s, %s, %s, %s)
                ON CONFLICT (tenant_id, document_id, content_hash) DO UPDATE SET position = excluded.position""",
                (event.tenant_id, event.id, content_hash, position, content))
    return True


def apply_user(conn, tenant_id: str, user_id: str, groups: list[str], source_version: int) -> None:
    conn.execute("""
        INSERT INTO users VALUES (%s, %s, %s, %s)
        ON CONFLICT (tenant_id, id) DO UPDATE SET groups = excluded.groups, source_version = excluded.source_version
        WHERE users.source_version < excluded.source_version""", (tenant_id, user_id, groups, source_version))


MISSING = """FROM chunks c WHERE c.tenant_id = %s AND NOT EXISTS (SELECT 1 FROM {table} e WHERE
    (e.tenant_id, e.document_id, e.content_hash) = (c.tenant_id, c.document_id, c.content_hash))"""


def fill(conn, version: int, tenant_id: str, limit: int = 100, embed=embed) -> int:
    """Embed chunks that have no vector yet. New documents and the backfill both use this."""
    table, _ = VERSIONS[version]
    missing = conn.execute(f"SELECT c.document_id, c.content_hash, c.content {MISSING.format(table=table)} LIMIT %s",
                           (tenant_id, limit)).fetchall()
    if not missing:
        return 0
    vectors = embed(version, [content for _, _, content in missing])        # slow: no transaction is open
    for (document_id, content_hash, _), vector in zip(missing, vectors, strict=True):
        # The chunk may have gone while we waited. Then this SELECT finds nothing, and nothing is stored.
        conn.execute(f"""
            INSERT INTO {table} SELECT tenant_id, document_id, content_hash, %s::halfvec FROM chunks
            WHERE (tenant_id, document_id, content_hash) = (%s, %s, %s) FOR KEY SHARE
            ON CONFLICT DO NOTHING""", (str(vector), tenant_id, document_id, content_hash))
    return len(missing)


def switch(conn, tenant_id: str, version: int) -> None:
    """Move one tenant to a model version. A rollback is the same call with the old number."""
    table, _ = VERSIONS[version]
    left = conn.execute(f"SELECT count(*) {MISSING.format(table=table)}", (tenant_id,)).fetchone()[0]
    if left:
        raise RuntimeError(f"{tenant_id}: {left} chunks have no vector in version {version}")
    conn.execute("UPDATE tenants SET active_version = %s WHERE id = %s", (version, tenant_id))


# ---------- reading: the search service ----------

def check_role(conn) -> None:
    """Call this when the service starts. Owners and superusers skip row-level security."""
    tables = ["tenants", "users", "documents", "chunks", *(table for table, _ in VERSIONS.values())]
    if not conn.execute("SELECT bool_and(row_security_active(t)) FROM unnest(%s::text[]) t", (tables,)).fetchone()[0]:
        raise RuntimeError("Row-level security is off for this login. Do not use an owner or a superuser")


def become(conn, tenant_id: str, user_id: str) -> None:
    """Both values come from the login. 'true' means: only until this transaction ends."""
    conn.execute("SELECT set_config('app.tenant_id', %s, true), set_config('app.user_id', %s, true)",
                 (tenant_id, user_id))


QUERY = """
    SELECT c.document_id, c.content
    FROM {table} e
    JOIN chunks c ON (c.tenant_id, c.document_id, c.content_hash) = (e.tenant_id, e.document_id, e.content_hash)
    JOIN documents d ON (d.tenant_id, d.id) = (c.tenant_id, c.document_id)
    JOIN users u ON (u.tenant_id, u.id) = (d.tenant_id, %(user)s)
    WHERE e.tenant_id = %(tenant)s AND NOT d.deleted AND d.allowed_groups && u.groups
    ORDER BY (e.embedding <=> %(vector)s::halfvec) {exact}
    LIMIT %(limit)s"""


def search(pool, tenant_id: str, user_id: str, question: str, limit: int = 5,
           version: int | None = None, exact: bool = False):
    with pool.connection() as conn, conn.transaction():
        become(conn, tenant_id, user_id)
        active, large = conn.execute(
            "SELECT active_version, large FROM tenants WHERE id = %s", (tenant_id,)).fetchone()
    version = version or active
    table, _ = VERSIONS[version]
    values = {"tenant": tenant_id, "user": user_id, "limit": limit,
              "vector": str(embed(version, [question])[0])}     # the version picks the model AND the table
    with pool.connection() as conn, conn.transaction():
        become(conn, tenant_id, user_id)
        if large and not exact:
            conn.execute("SET LOCAL enable_sort = off")         # makes PostgreSQL use the vector index
            conn.execute("SET LOCAL hnsw.ef_search = 200")
            rows = conn.execute(QUERY.format(table=table, exact=""), values).fetchall()
            if len(rows) == limit:
                return rows
            conn.execute("SET LOCAL enable_sort = on")          # this user can see little: search all of it
        return conn.execute(QUERY.format(table=table, exact="+ 0"), values).fetchall()    # + 0: no index
```

**Why the search has two paths.** Our first version had one query, and its tests passed. Then we measured it on 30,000 chunks. PostgreSQL **never used the vector index**. It guessed that the permission filter would leave one row, so it read everything: 640 ms for a typical search. The index path, together with `STORAGE PLAIN` for the vectors, brought that down to 16 ms.

- **Small tenants** have no index. The search reads all chunks that the user may see, and the result is exact. In our test, 5,000 chunks took 44 ms and 20,000 took 170 ms.
- **Large tenants** use the index. `enable_sort = off` pushes PostgreSQL towards it, for this one transaction only.
- **If the index path returns too few rows**, the user can probably see very little of the text. The exact search then answers, and it is fast because there is little to read.

These times come from a laptop with other work running, and a small database cache. Use them to compare the paths, not as a promise.

---

## Permissions: two walls

*In this section*: where the rules are checked, and why one place is not enough.

**Never filter after the search.** If you take the best 10 chunks and then remove those the user may not see, a person with few permissions gets an empty answer. The number of removed results also tells them that hidden documents exist.

| | Wall 1: the query | Wall 2: row-level security |
|---|---|---|
| Where | The `WHERE` and `JOIN` in `QUERY` | The policies in `schema.sql` |
| Protects against | Normal requests for hidden text | A developer who forgets wall 1 in a new query |
| Fails when | Someone writes a new query | The service logs in as the owner of the tables |

**Four details that decide whether wall 2 is real:**

- **Owners and superusers skip it, silently.** `check_role` stops the service at start-up if that is the case.
- **The setting must end with the transaction.** The `true` in `set_config` does that. With `false`, the next request on the same pooled connection would still be the last user.
- **No setting means no rows.** Forgetting `become` gives an empty result, not everyone's data.
- **A partition has its own rules.** Policies on the parent table do not protect a partition that you read by its own name. So the role gets no rights on partitions.

**Removed access** needs one row: the user's groups, or the document's allowed groups. The next search reads that row. The 5-second target is therefore about the queue, not the index.

**An empty list means nobody.** A user with no groups sees nothing, and a document with no groups is visible to no one. For text that a whole tenant may read, use a real group such as `everyone`, and remove people from it when they leave.

Wall 2 is not free: it added about 10 ms to an index search and half again to an exact one. We think that is a fair price.

---

## Ingestion: late, repeated and deleted

*In this section*: queues deliver events twice and in the wrong order. These rules make that harmless.

| Problem | What stops it |
|---|---|
| The same event arrives twice | The version is not newer, so nothing happens |
| An old edit arrives after a new one | The same check |
| An old edit arrives after a **delete** | The document row stays, marked as deleted, with its version |
| Two workers take two events for one document | The database lets one wait for the other |
| Only one sentence changed | Only its paragraph gets a new hash and a new embedding |

**Send the whole document in each event, never only the change.** Suppose version 6 carries only new permissions, and version 5 carries new text. If 6 arrives first, 5 is ignored as old, and its text is lost. With the whole document each time, skipping version 5 loses nothing.

**Text first, vector second.** A changed paragraph cannot be found until its new vector is ready, normally a few seconds later. We prefer that to an answer built on text that was corrected. If your users would rather have old text than none, that is a different design.

**What you still need to add:** retries, and a place for chunks that the model refuses again and again. Otherwise one bad chunk blocks its batch. The [production runbook](../../ai-engineering-architecture/22-production-runbook-for-ai-systems.md) shows the worker.

---

## Changing the embedding model

*In this section*: how to move 20 million chunks to a new model while people search. The rule behind it: vectors from two models can never be compared.

| Step | What you do | How you know it worked |
|---|---|---|
| 1. Prepare | Create `embeddings_v2`, with partitions and indexes for the large tenants | Tables exist, and nothing reads them |
| 2. Write both | The fill worker now fills versions 1 **and** 2 | New text has two vectors |
| 3. Backfill | The same `fill`, for every tenant, smallest first | No chunk is missing a vector |
| 4. Compare | Send real questions to both, and show users only version 1 | Better on your judged questions, and no slower |
| 5. Switch | `switch(tenant, 2)`: your own company first, then 1%, then all | Complaints and metrics for each group |
| 6. Wait | Two weeks. Version 1 is still being filled | `switch(tenant, 1)` still works |
| 7. Clean up | Stop filling version 1, wait for running searches, drop the table | Disk space comes back |

**Why the backfill is safe:**

- **It can stop at any time.** It asks "which chunks have no vector?", so there is no position to lose.
- **Edits and deletes during the backfill are harmless.** The model may take seconds. If the chunk disappears meanwhile, the final `INSERT … SELECT` finds nothing and stores nothing.
- **It cannot bring back old permissions**, because it never touches them.

For a large tenant, build the HNSW index after its backfill. Inserting 30,000 vectors into an existing index took 193 seconds in our test. Loading them first and then building the index took 28. (The second run also had `STORAGE PLAIN`, so not all of the gain comes from the order.)

**How to compare two models.** Do not compare distances: a 0.3 in one model means nothing in the other. Compare which documents come back. A low overlap only says that the models differ. Judged questions say which one is better.

**The way back is the part people forget.** If you stop filling version 1 on the day you switch, a rollback one week later loses a week of documents. `switch` checks for missing vectors in **both** directions, so it refuses.

---

## The tests

*In this section*: eleven tests that try to break the design. Copy the ideas even if you use another database.

**These tests delete everything in their database**, and they create a login role. So they refuse to run unless the database name ends in `_test`. Give them a container of their own:

```bash
pip install "psycopg[binary,pool]" pytest
docker run -d --rm --name search-test -p 5433:5432 -e POSTGRES_PASSWORD=local -e POSTGRES_DB=search_test pgvector/pgvector:pg17
export DATABASE_URL=postgresql://postgres:local@localhost:5433/search_test
pytest -q test_tenant_search.py
```

```python title="test_tenant_search.py"
import os
import random
from pathlib import Path

import psycopg
import pytest
from psycopg.conninfo import conninfo_to_dict, make_conninfo
from psycopg_pool import ConnectionPool

import tenant_search as ts
from tenant_search import Document

OWNER = os.environ["DATABASE_URL"]
if not conninfo_to_dict(OWNER).get("dbname", "").endswith("_test"):
    pytest.exit("These tests delete everything. Use a database whose name ends in _test")


@pytest.fixture
def db():
    """The worker's connection, on an empty database."""
    with psycopg.connect(OWNER, autocommit=True) as conn:
        conn.execute("DROP SCHEMA public CASCADE; CREATE SCHEMA public; GRANT USAGE ON SCHEMA public TO public;"
                     "DROP ROLE IF EXISTS search_app;")
        conn.execute(Path("schema.sql").read_text())
        conn.execute("INSERT INTO tenants (id, large) VALUES ('acme', false), ('globex', true)")
        yield conn


@pytest.fixture
def pool(db):
    """The search service. One connection, so every request reuses it: the worst case for leaks."""
    app = make_conninfo(OWNER, user="search_app", password="local-only")
    with ConnectionPool(app, min_size=1, max_size=1) as pool:
        yield pool


def fill_all(db, version, tenant_id):
    while ts.fill(db, version, tenant_id):
        pass


def found(pool, tenant_id, user_id, **options):
    return {document_id for document_id, _ in ts.search(pool, tenant_id, user_id, "refund rules", 1000, **options)}


# ---------- who may see what ----------

def test_no_leak_in_random_data(db, pool):
    """Compare every search with the truth. Both tenants use the SAME user IDs, groups and document IDs."""
    dice, groups, documents, users = random.Random(7), ["hr", "sales", "it"], {}, {}
    for tenant in ("acme", "globex"):
        for n in range(4):
            users[tenant, f"u{n}"] = set(dice.sample(groups, n % 3))             # u0 and u3 have no groups
            ts.apply_user(db, tenant, f"u{n}", sorted(users[tenant, f"u{n}"]), 1)
        for n in range(30):
            allowed, deleted = tuple(dice.sample(groups, dice.randint(0, 2))), dice.random() < 0.2
            documents[tenant, f"d{n}"] = set() if deleted else set(allowed)
            ts.apply_document(db, Document(tenant, f"d{n}", 1, f"refund rules {tenant} {n}", allowed))
            if deleted:
                ts.apply_document(db, Document(tenant, f"d{n}", 2, deleted=True))
        for version in ts.VERSIONS:
            fill_all(db, version, tenant)

    with ConnectionPool(OWNER, min_size=1) as owner_pool:
        for (tenant, user), mine in users.items():
            truth = {d for (t, d), allowed in documents.items() if t == tenant and allowed & mine}
            for version in ts.VERSIONS:
                assert found(pool, tenant, user, version=version) == truth
                assert {d for d, _ in ts.search(pool, tenant, user, "refund", 2, version)} <= truth    # index path
                assert found(owner_pool, tenant, user, version=version) == truth     # wall 1 alone: no RLS
            with pool.connection() as conn, conn.transaction():
                ts.become(conn, tenant, user)
                rows = conn.execute("SELECT document_id, content FROM chunks").fetchall()   # wall 2 alone
                assert {d for d, _ in rows} == truth and all(tenant in text for _, text in rows)


def test_reused_connection_forgets_the_last_user(db, pool):
    ts.apply_user(db, "acme", "ana", ["hr"], 1)
    ts.apply_document(db, Document("acme", "d", 1, "refund rules", ("hr",)))
    fill_all(db, 1, "acme")
    assert found(pool, "acme", "ana") == {"d"}
    with pool.connection() as conn:                                  # same connection, and nobody called become()
        for table in ("tenants", "users", "documents", "chunks", "embeddings_v1", "embeddings_v2"):
            assert conn.execute(f"SELECT count(*) FROM {table}").fetchone()[0] == 0
        with pytest.raises(psycopg.errors.InsufficientPrivilege):
            conn.execute("SELECT * FROM embeddings_v1_globex")       # a partition does not use its parent's rules


def test_a_large_tenant_uses_its_index(db, pool):
    for n in range(20):
        ts.apply_document(db, Document("globex", f"d{n}", 1, f"refund rules {n}", ("hr",)))
    ts.apply_user(db, "globex", "ana", ["hr"], 1)
    fill_all(db, 1, "globex")
    values = {"tenant": "globex", "user": "ana", "limit": 5, "vector": str(ts.embed(1, ["refund"])[0])}
    with pool.connection() as conn, conn.transaction():
        ts.become(conn, "globex", "ana")
        conn.execute("SET LOCAL enable_sort = off")
        plan = str(conn.execute("EXPLAIN " + ts.QUERY.format(table="embeddings_v1", exact=""), values).fetchall())
    assert "embeddings_v1_globex_embedding_idx" in plan


def test_the_service_refuses_a_role_that_skips_rls(db, pool):
    with pool.connection() as conn:
        ts.check_role(conn)
    with pytest.raises(RuntimeError):
        ts.check_role(db)


def test_revoked_access_works_on_the_next_search(db, pool):
    ts.apply_user(db, "acme", "ana", ["hr"], 1)
    ts.apply_document(db, Document("acme", "d", 1, "refund rules", ("hr",)))
    fill_all(db, 1, "acme")
    assert found(pool, "acme", "ana") == {"d"}
    ts.apply_user(db, "acme", "ana", [], 3)                          # Ana leaves the group
    assert found(pool, "acme", "ana") == set()
    ts.apply_user(db, "acme", "ana", ["hr"], 2)                      # an older event arrives late
    assert found(pool, "acme", "ana") == set()
    ts.apply_user(db, "acme", "ana", ["hr"], 4)
    ts.apply_document(db, Document("acme", "d", 2, "refund rules", ("legal",)))      # the document moves
    assert found(pool, "acme", "ana") == set()


# ---------- events: late, repeated, out of order ----------

def test_old_events_change_nothing(db):
    assert ts.apply_document(db, Document("acme", "d", 5, "new text", ("hr",)))
    assert not ts.apply_document(db, Document("acme", "d", 5, "new text", ("hr",)))      # delivered twice
    assert not ts.apply_document(db, Document("acme", "d", 4, "old text", ("everyone",)))
    assert ts.apply_document(db, Document("acme", "d", 6, deleted=True))
    assert not ts.apply_document(db, Document("acme", "d", 5, "new text", ("hr",)))      # must stay deleted
    assert db.execute("SELECT count(*) FROM chunks").fetchone()[0] == 0


def test_only_new_text_is_embedded(db):
    sent = []

    def counting(version, texts):
        sent.extend(texts)
        return ts.embed(version, texts)

    ts.apply_document(db, Document("acme", "d", 1, "one\n\ntwo\n\nthree", ("hr",)))
    assert ts.fill(db, 1, "acme", embed=counting) == 3
    sent.clear()
    ts.apply_document(db, Document("acme", "d", 2, "zero\n\none\n\ntwo\n\nthree", ("legal",)))
    assert ts.fill(db, 1, "acme", embed=counting) == 1
    assert sent == ["zero"]                                          # every other chunk moved down, for free


# ---------- changing the embedding model ----------

def test_changes_during_a_slow_backfill(db, pool):
    ts.apply_user(db, "acme", "ana", ["hr"], 1)
    for name in ("edited", "deleted", "hidden", "same"):
        ts.apply_document(db, Document("acme", name, 1, f"refund rules {name}", ("hr",)))

    def slow(version, texts):                                        # all this happens while the model works
        with psycopg.connect(OWNER, autocommit=True) as other:
            ts.apply_document(other, Document("acme", "edited", 2, "refund rules corrected", ("hr",)))
            ts.apply_document(other, Document("acme", "deleted", 2, deleted=True))
            ts.apply_document(other, Document("acme", "hidden", 2, "refund rules hidden", ("legal",)))
        return ts.embed(version, texts)

    ts.fill(db, 2, "acme", embed=slow)
    with pytest.raises(RuntimeError):                                # the corrected text has no vector yet
        ts.switch(db, "acme", 2)
    fill_all(db, 2, "acme")
    ts.switch(db, "acme", 2)
    results = dict(ts.search(pool, "acme", "ana", "refund rules", 10))
    assert results == {"edited": "refund rules corrected", "same": "refund rules same"}


def test_backfill_continues_after_a_crash(db):
    for n in range(10):
        ts.apply_document(db, Document("acme", f"d{n}", 1, f"text {n}", ("hr",)))
    ts.fill(db, 2, "acme", limit=4)

    def crash(version, texts):
        raise ConnectionError("the model API is down")

    with pytest.raises(ConnectionError):
        ts.fill(db, 2, "acme", limit=4, embed=crash)
    counts = []
    while done := ts.fill(db, 2, "acme", limit=4):
        counts.append(done)
    assert counts == [4, 2]                                          # the first four were not paid for again


def test_switch_one_tenant_and_roll_back(db, pool):
    for tenant in ("acme", "globex"):
        ts.apply_user(db, tenant, "ana", ["hr"], 1)
        ts.apply_document(db, Document(tenant, "old", 1, "refund rules", ("hr",)))
        fill_all(db, 1, tenant)
    fill_all(db, 2, "acme")
    ts.switch(db, "acme", 2)
    assert dict(db.execute("SELECT id, active_version FROM tenants").fetchall()) == {"acme": 2, "globex": 1}
    with pytest.raises(RuntimeError):                                # globex has no version 2 vectors
        ts.switch(db, "globex", 2)

    ts.apply_document(db, Document("acme", "new", 1, "refund rules changed", ("hr",)))
    fill_all(db, 2, "acme")
    assert found(pool, "acme", "ana") == {"old", "new"}
    with pytest.raises(RuntimeError):                                # somebody stopped filling version 1
        ts.switch(db, "acme", 1)
    fill_all(db, 1, "acme")
    ts.switch(db, "acme", 1)
    assert found(pool, "acme", "ana") == {"old", "new"}


def test_vectors_of_two_models_never_meet(db):
    question = str(ts.embed(1, ["refund rules"])[0])
    ts.apply_document(db, Document("acme", "d", 1, "refund rules", ("hr",)))
    fill_all(db, 2, "acme")
    with pytest.raises(psycopg.errors.DataException):                # only because the sizes differ!
        db.execute("SELECT embedding <=> %s::halfvec FROM embeddings_v2", (question,)).fetchall()
```

**The first test is the most important.** It builds random tenants, users and documents, works out in plain Python who may see what, and compares. Both tenants use the same user names, group names and document IDs, because that is where real leaks hide. It also tests each wall with the other one switched off.

**Then test your tests.** We removed eight protections one at a time, such as the version check, the tenant in the `users` join, and the `true` in `set_config`. Each time, at least one test failed. A leak test that has never failed proves nothing.

**The last test is a warning.** PostgreSQL refuses to compare vectors of different *sizes*. If your old and new models both use 1,024 numbers, there is no error, only bad results. That is why one version number chooses both the model and the table.

---

## Decisions to write down

*In this section*: choices a reviewer will question. Write one page for each: the options, your choice, and what would change your mind.

| # | Decision | Suggested choice | Main alternative | Change it when |
|---|---|---|---|---|
| 1 | Database | PostgreSQL with pgvector: permissions and vectors in one transaction | Qdrant, with groups in each point's payload | Search load hurts your other queries, or the indexes no longer fit in memory |
| 2 | Tenants | One set of tables. Large tenants get their own partition | A database or a collection for each tenant | A contract demands separate storage, or keys for each customer |
| 3 | When to add an index | Above about 20,000 chunks | An index for everyone | Your own measurements say so |
| 4 | Permissions | Groups on the document | Rules based on folders and relations, in a permission service | One folder change would touch 100,000 documents |
| 5 | A changed paragraph | Hidden until its vector is ready | Keep the old text until then | Missing results hurt more than old ones |
| 6 | New model | A second table, tenant by tenant | A second database | The database has no room for both |

**Be ready for "why not Qdrant?"** It has good filters, and is built to search. But the permissions would then be a copy in a second system. Each removed permission must reach every point of the document, and you must prove that it did. That can be done. It is more work, so it needs a reason.

**Is one index for all tenants really a problem?** Yes. For a tenant with 0.02% of the rows, an index over everyone finds mostly other people's chunks, and throws them away. A partition avoids that search completely.

---

## Targets and evals

*In this section*: what "good" means here. Security targets are zero, and quality has two separate parts.

| What | Target | How it is measured |
|---|---|---|
| Text shown without permission | **0** | The random test on each release, plus a daily job that repeats real searches with the exact rules |
| Removed access still working after 5 seconds | **0** | A test user in production who loses and gets access every hour |
| Index recall, compared with exact search | 95% | `search(..., exact=True)` on 200 real questions for each large tenant |
| Useful document in the first 5 results | 85% | Questions judged by people, for at least 10 tenants |
| Searches under 300 ms | 95% | At the search service, by tenant size |
| Text searchable within 60 seconds | 99% | Time from the event to the vector |

**Recall and relevance are different questions.** Recall asks: did the index find the same chunks as an exact search? Relevance asks: were those chunks useful? An index can have perfect recall with a model that understands nothing.

**Measure recall for people with few permissions too.** In our test on 30,000 chunks:

| `hnsw.ef_search` | User who sees everything | User who sees 10% |
|---|---|---|
| 40 (the default) | 96% | 88% |
| 100 | 98% | 93% |
| 200 | 99% | 97% |

An average over all users would have hidden the 88%. That is why the code uses 200.

---

## Size and cost

*In this section*: arithmetic that you can redo with your own numbers.

A vector of 1,024 numbers stored as `halfvec` needs about 2 KB. With its row, keys and index pages we measured more:

| Part | Calculation | Size |
|---|---|---|
| Vectors, with their primary key | 20M × 2,963 bytes | 59 GB |
| HNSW indexes, large tenants only | 12M × 2,730 bytes | 33 GB |
| Text | 20M × 400 tokens × about 4 bytes | 32 GB |
| **During a change of model** | Vectors and indexes twice | **+92 GB** |

The indexes should fit in memory. So plan for 33 GB of index on normal days, and 66 GB while two models are live. Indexing all tenants would add 22 GB and gain nothing for the small ones.

Embedding prices are for `voyage-4` at the time of writing: $0.06 per million tokens, and 33% less through the [Batch API](https://docs.voyageai.com/docs/pricing).

| Work | Calculation | Cost |
|---|---|---|
| Embed everything once | 20M × 400 = 8 billion tokens | $480, or $322 in batch |
| Daily changes, for a month | 1% × 8 billion × 30 = 2.4 billion tokens | $144 |
| Time for a full backfill | 8 billion ÷ 8 million tokens a minute | About 17 hours |

**Look at what is cheap.** A new model costs $480 in embeddings. The expensive parts are the second set of indexes, and the weeks of careful work. So don't stay on a weak model to save on embeddings. And note that 17 hours uses your whole rate limit. Run the backfill slower, or new documents will wait behind it.

---

## Security review

*In this section*: how someone could attack this system, and what stops them.

| Attack or accident | What stops it | How to test it |
|---|---|---|
| A user changes the tenant ID in the request | Tenant and user come from the login, never from the request | API test with two tenants |
| A new query forgets the filter | Wall 2 | `SELECT content FROM chunks` as the service role |
| The service logs in as the owner | `check_role` at start-up | Start it with the wrong login |
| Hidden instructions in a document | Search results are data in the prompt, never commands. See [prompt injection](../../ai-glossary.md#prompt-injection) | Documents with planted text |
| Someone reads the vectors | Vectors can reveal text. Protect them like the text | The service role reads only its own tenant's |
| A tenant leaves | Delete the tenant row. Everything else follows, but backups need their own plan | Count rows in every table after the delete |

**Two leaks outside the database.** A cache of finished answers can show text to someone who lost access. Put the user's groups in the cache key, and keep entries for a short time. And a conversation still holds text that was found yesterday, so decide with your security team whether old chats must be checked again.

---

## Milestones

*In this section*: six steps, each with something to prove. Don't start one until the last has passed.

| # | Build | It is done when |
|---|---|---|
| 1 | **Tables, both walls, exact search** with the fake model | The random leak test passes, and fails when you remove a wall |
| 2 | **Ingestion**: versions, hashes, deletes, two queues | You shuffle and repeat 10,000 events, and the final tables are the same |
| 3 | **A real model** and judged questions | 85% on the first 5 results, for 10 tenants |
| 4 | **Large tenants**: partitions, indexes | 95% recall for users with many **and** few permissions |
| 5 | **Change of model** | A tenant moves to version 2 and back during writes, and loses nothing |
| 6 | **Gradual release** | Two weeks with no leak, and with the speed target met |

**If you are building this to learn,** use public text, 5 tenants and 50,000 chunks. Do milestones 1, 2, 4 and 5.

---

## Failure drills

*In this section*: things to break on purpose. Write down what you expect first, then compare.

| Break this | Expected result |
|---|---|
| Stop the embedding model for an hour | Search for new questions fails with a clear message. New text waits, and catches up |
| Send one tenant's import of 2 million chunks | Other tenants stay fresh. Removed access still takes seconds |
| Kill the fill worker in the middle | The next run continues. At most one batch is paid for twice |
| Deliver a delete, then the edit before it | The document stays deleted |
| Drop the index of a large tenant | Searches are slow but correct. An alert fires |
| Switch a tenant while one chunk is missing | The switch is refused |
| Roll back after a week | It works, because version 1 was still being filled |
| Restore last night's backup | Replay events since then **before** opening search. Otherwise removed permissions come back |

The last one is easy to miss. A backup also restores old permissions.

---

## Presenting it

*In this section*: how to explain the project in a review, a CV or an interview. Lead with the permissions, because that is where the damage would be.

**One paragraph:**

> I built a search service that 2,000 customers share. Permissions are checked inside the query, and again by the database, so one forgotten filter does not leak data. Access is stored in one place, so removing it works on the next search. I moved the system to a new embedding model one customer at a time, while documents were changing, and any customer could go back.

Say "designed for 2,000" if you tested with five. Be exact about what you measured.

**Bring these five things:** the architecture diagram, the random leak test and a run where it fails, the plan before and after the index fix, the recall table for people with few permissions, and your page on "why not Qdrant".

**Ways to extend it:** add [hybrid search](../../ai-glossary.md#hybrid-search) with exact words, build the same service on Qdrant and compare removed access, or add permissions by folder.

---

## Interview questions

*In this section*: questions a reviewer is likely to ask, with short model answers.

**Q1.** Why not search first and remove the forbidden results afterwards?

<details><summary>Answer</summary>

Because the user gets too few results, or none, even when good permitted ones exist further down. It also means that forbidden text has already reached my application, where a log or a bug can show it. I filter inside the query, so the database keeps looking until it has enough permitted rows. I add row-level security as a second wall, for the day someone writes a query without the filter.
</details>

**Q2.** Someone loses access to a document. How long can they still find it?

<details><summary>Answer</summary>

Until the event reaches our database, normally a second or two. Permissions are stored once, on the document and on the user, and each search reads them. So nothing must be re-indexed. I send permission events through their own queue, so an import can't delay them. I would also look at answer caches and old conversations, because those are outside the database.
</details>

**Q3.** How do you change the embedding model without downtime?

<details><summary>Answer</summary>

I keep a second table for the new model, and fill both for new text. A backfill adds the missing vectors for old text. It can stop and continue, because it only looks for what is missing. Then I compare both models on judged questions, and switch one tenant at a time. I keep filling the old table for two weeks, because otherwise a rollback would lose everything written since the switch.
</details>

**Q4.** You added an HNSW index, and searches are still slow. What do you check?

<details><summary>Answer</summary>

First, whether the index is used, with `EXPLAIN` as the real role, because security rules change the plan. In this project PostgreSQL believed that the permission filter would leave one row, so it read everything. The query must also order by exactly the indexed expression, with a limit. Then I check that the index fits in memory. Finally I ask whether this tenant needs an index: for a few thousand chunks, exact search is fast enough.
</details>

**Q5.** When would you move this from PostgreSQL to a dedicated vector database?

<details><summary>Answer</summary>

When a measurement says so: the indexes no longer fit in memory at a reasonable price, or search slows down our normal queries even on a separate replica. I would expect to pay for it with a second system to run and a copy of the permissions to keep correct. Before that, I would try smaller vectors and a separate PostgreSQL server for search.
</details>

---

## Navigation

**Previous:** [Vector databases 4: Operations and benchmarks](./04-operations-and-benchmarks.md)

**Next:** [Agent SDKs 1: One task, four SDKs](../05-agent-sdks/01-one-task-four-sdks.md)

**Up:** [Frameworks & Tools](../index.md)

**Related:** [LangGraph staff project](../02-langgraph/04-staff-project.md) · [LangChain staff project](../01-langchain/04-staff-project.md) · [RAG and knowledge](../../cca-f-master-guide/10-rag-and-knowledge.md) · [Portfolio projects](../../ai-engineering-architecture/19-portfolio-projects-and-staying-current.md)

---

## Further reading

*In this section*: sources for the harder parts of the project.

- [pgvector: filtering, partitions and iterative scans](https://github.com/pgvector/pgvector#filtering)
- [PostgreSQL: row security policies](https://www.postgresql.org/docs/17/ddl-rowsecurity.html)
- [Qdrant: multitenancy](https://qdrant.tech/documentation/manage-data/multitenancy/)
- [Transactional outbox pattern](https://microservices.io/patterns/data/transactional-outbox.html)
- [Voyage AI: embedding prices](https://docs.voyageai.com/docs/pricing)
- [Zanzibar: Google's permission system](https://research.google/pubs/zanzibar-googles-consistent-global-authorization-system/), for decision 4
