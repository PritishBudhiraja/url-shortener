# Build Journal

This is the development log for the project. It was built incrementally — one Redis
capability per phase (0–15) — and this document consolidates the original per-phase
design notes into a single place.

It records the reasoning behind each step: the problem being solved, why a particular
Redis structure was chosen, what was built, and the trade-offs. It is historical by
nature. For the current architecture, API, and usage, see the
[root README](../README.md), [REDIS_CATALOG.md](./REDIS_CATALOG.md), and
[openapi.yaml](./openapi.yaml).

> These notes describe the state at the time each phase was built. Some implementation
> details have since evolved — for example, the service layer was later split into
> per-domain services and the Redis client was upgraded to v6. Read them as design
> rationale, not as a current API reference.

## Phases

| # | Phase | Redis structure |
|---|-------|-----------------|
| 0 | [Connection & health](#phase-0--connection--health) | infrastructure |
| 1 | [URL mapping](#phase-1--url-mapping-redis-strings) | String `url:{code}` |
| 2 | [URL metadata](#phase-2--url-metadata-redis-hashes) | Hash `url:{code}:meta` |
| 3 | [User URL ownership](#phase-3--user-url-ownership-redis-sets) | Set `user:{userId}:urls` |
| 4 | [Recent visits](#phase-4--recent-visits-redis-lists) | List `url:{code}:recent-visits` |
| 5 | [Global leaderboard](#phase-5--global-leaderboard-redis-sorted-sets) | Sorted Set `leaderboard:urls` |
| 6 | [Click analytics](#phase-6--click-analytics-redis-streams) | Stream `stream:click-events` |
| 7 | [Real-time notifications](#phase-7--real-time-notifications-redis-pubsub) | Pub/Sub channels |
| 8 | [Rate limiting](#phase-8--rate-limiting-redis-string-counters) | String counters |
| 9 | [Multi-key consistency](#phase-9--multi-key-consistency-multi--watch--exec) | MULTI / WATCH / EXEC |
| 10 | [Pipelining](#phase-10--pipelining-batch-round-trips) | batched round-trips |
| 11 | [Atomic Lua scripts](#phase-11--atomic-lua-scripts-eval--evalsha) | EVAL / EVALSHA |
| 12 | [Distributed locks](#phase-12--distributed-locks-set-nx-ex) | String `lock:url:{code}` |
| 13 | [Specialized types](#phase-13--specialized-types-bitmap--hyperloglog--geo) | Bitmap / HyperLogLog / Geo |
| 14 | [Cache-aside](#phase-14--cache-aside-url-record) | cache-aside pattern |
| 15 | [Production readiness](#phase-15--production-readiness-ops--tuning) | ops & tuning |

Each phase below follows the same shape: the problem the previous phase left open, why a
particular Redis structure was chosen, what was built, the multi-key consistency impact,
open questions, mistakes to avoid, and manual verification steps.

---

# Phase 0 — Connection & health

**Status:** Implemented  
**Redis structure:** None (infrastructure only)

---

## Goal

Prove the app can connect to Redis reliably before any business features.

---

## What came before

Greenfield project — no Redis usage yet.

---

## Problem we needed to solve

- How does a Node app talk to Redis in dev (host) vs Docker (service name)?
- How do we know Redis is up?
- How do we avoid opening a new connection per HTTP request?

---

## Why we did it this way

| Decision | Why |
|----------|-----|
| One shared client at startup | TCP + AUTH handshake is expensive per request |
| Redis in Docker, app on host (early) | Fast edit/run cycle; Redis still feels like an external dependency |
| `127.0.0.1` not `localhost` in `REDIS_URL` | macOS may resolve `localhost` to IPv6 first |
| `/health` calls `PING` | Lightweight proof Redis answers on this connection |
| Graceful shutdown closes client | Clean `QUIT`, no leaked connections |

We did **not** introduce business keys yet — learn connection lifecycle first.

---

## What we built

| Piece | Purpose |
|-------|---------|
| `src/redis/client.ts` | Connect, reuse, disconnect |
| `src/config/env.ts` | Zod validation for `REDIS_URL`, `PORT`, etc. |
| `GET /health` | Returns 200 if `PING` → `PONG` |
| `docker-compose.yml` | Redis + RedisInsight, pinned images, healthchecks |

**Commands:** `PING`, `SCAN` (test cleanup only)

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| How do we store URL mappings? | Phase 1 (Strings) |
| What if Redis is down at startup? | Retry/reconnect behavior; health hangs without timeout |
| How do we safely inspect keys in tests? | `SCAN` not `KEYS *` |

---

## Mistakes & real bugs

| Mistake | What happened | Lesson |
|---------|---------------|--------|
| Redis container not running | `ECONNREFUSED`, `/health` hung | Start `docker compose up -d redis` before `npm run dev` |
| No `.env` loaded | `REDIS_URL: Required` | Use `node --env-file=.env` in dev script |
| Thinking each request opens Redis | Confusion about client lifecycle | One process → one client → many commands |

---

## Mental model

```
Process boot → connectRedis() → listen() → [requests share client] → shutdown → quit()
```

---

## What's next

**Phase 1** — store `url:{code}` → long URL using a Redis **String**.

See [Phase 1 — URL mapping](#phase-1--url-mapping-redis-strings).


---

# Phase 1 — URL mapping (Redis Strings)

**Status:** Implemented  
**Redis structure:** String — `url:{code}`

---

## Goal

Map a short code to a long URL with O(1) lookup and optional expiration.

---

## What came before (Phase 0)

- Working Redis connection and health check  
- No business data

---

## Problems Phase 0 left open

- No way to create or resolve short URLs  
- No data model for URLs  
- No TTL / expiration story

---

## Problem we needed to solve

**Core product question:** Given `abc123`, what is the original URL?

That is a pure **key → value** lookup. No fields, no ranking, no list order.

---

## Why Redis Strings (and not something else)

| Structure | Verdict |
|-----------|---------|
| **String** | ✅ One key, one URL, `GET` in O(1) |
| Hash | Overkill for a single value (Phase 2 uses Hash for *many* fields) |
| JSON in String | Works but no benefit yet |
| Set / List | Wrong model — not key/value lookup |

---

## What we built

| Endpoint | Redis |
|----------|-------|
| `POST /urls` | `SET url:{code} <url> NX` (+ `EX` if TTL) |
| `GET /:code` | `GET` → 302 redirect |
| `DELETE /urls/:code` | `DEL` |
| `GET /urls/:code` *(exercise)* | `GET` + `TTL` |

**Key:** `url:{code}` → original URL string  
**Hash tag `{code}`:** future Cluster slot alignment with `url:{code}:meta`

**Commands:** `SET`, `GET`, `DEL`, `EXISTS`, `EXPIRE`, `TTL`, modifiers `NX`, `EX`

---

## How we tackled Phase 0 gaps

| Phase 0 gap | Phase 1 fix |
|-------------|-------------|
| No business keys | `url:{code}` string mapping |
| Unclear iteration | SCAN script exercise (not `KEYS *`) |

---

## Important design choices

### `SET NX` — collision-safe create

Generate random code → `SET NX`. If `(nil)`, retry.  
**Avoids:** `GET` then `SET` race when two writers pick the same code.

### `SET EX` — atomic TTL

Attach expiration in the **same** command as the write.  
**Avoids:** `SET` then crash before `EXPIRE` → permanent key.

---

## Open questions this phase opened

| Question | Why it hurts | Addressed in |
|----------|--------------|--------------|
| Where do owner, clicks, timestamps live? | String holds only URL | Phase 2 (Hash) |
| How do we update one field without rewriting URL? | String is all-or-nothing | Phase 2 |
| One key per URL — how to list by user? | No reverse index | Phase 3 (Set) |
| Are create/delete multi-key safe? | N/A yet — only one key | Phase 9 |

---

## Mistakes to avoid

| Mistake | Consequence |
|---------|-------------|
| `SET` without `NX` on create | Overwrite existing mapping |
| `SET` + separate `EXPIRE` | Non-atomic TTL |
| `KEYS *` to count URLs | Blocks Redis in production |
| Assuming `(nil)` from `GET` means Redis is down | Usually key missing or expired |

---

## Exercises done

- `GET /urls/:code` — JSON lookup with `ttlSeconds`  
- `npm run script:scan-url-count` — seed 1000 keys, SCAN until cursor `0`

---

## Keys after Phase 1

```
url:{abc123}  →  "https://example.com/long/path"
```

One logical URL = **one** Redis key.

---

## What's next

**Phase 2** adds `url:{code}:meta` (Hash) — multiple fields, atomic click counts, **second key per URL**.

See [Phase 2 — URL metadata](#phase-2--url-metadata-redis-hashes).


---

# Phase 2 — URL metadata (Redis Hashes)

**Status:** Implemented  
**Redis structure:** Hash — `url:{code}:meta`

---

## Goal

Store mutable metadata (owner, clicks, timestamps, privacy) without rewriting the whole URL on every change.

---

## What came before (Phase 1)

```
url:{code}  →  "https://long-url.com"   (String only)
```

Redirect worked. No owner listing, no click counts, no timestamps.

---

## Problems Phase 1 left open

| Problem | Example |
|---------|---------|
| Single blob | Can't store `ownerId` + `clickCount` cleanly |
| Click counting on redirect | Read-modify-write on String would race |
| No metadata on lookup | Only the raw URL string |

---

## Problem we needed to solve

One URL entity needs **several named fields** that change independently — especially `clickCount` on every redirect.

---

## Why Redis Hash (and not something else)

| Approach | Problem |
|----------|---------|
| **Hash** | ✅ `HSET` one field, `HINCRBY` clicks atomically |
| JSON in String | Every click = parse + serialize whole blob; races |
| Separate String per field | Too many keys (`url:{code}:clicks`, `url:{code}:owner`, …) |
| Set / List | Not field-oriented |

Keep **URL string** in Phase 1 key; put **fields** in Hash.

---

## What we built

**Key:** `url:{code}:meta`

| Field | Example |
|-------|---------|
| `ownerId` | `user-42` |
| `createdAt` | ISO timestamp |
| `updatedAt` | ISO timestamp |
| `clickCount` | `0`, `1`, `2`, … |
| `isPrivate` | `"true"` / `"false"` |

| Endpoint / event | Redis |
|------------------|-------|
| Create URL | `HSET` all fields; `EXPIRE` meta if URL has TTL |
| Redirect | `HINCRBY clickCount 1`, `HSET updatedAt` |
| `GET /urls/:code` | `HGETALL` + `GET` + `TTL` |
| `PATCH /urls/:code/meta` | `HSET isPrivate`; re-`EXPIRE` to preserve TTL |
| Delete | `DEL` meta key |

**Commands:** `HSET`, `HGET`, `HMGET`, `HGETALL`, `HINCRBY`, `HEXISTS`, `HDEL`, `EXPIRE`, `TTL`

---

## How we tackled Phase 1 gaps

| Phase 1 gap | Phase 2 fix |
|-------------|-------------|
| No metadata | Hash per URL |
| Unsafe click increment | `HINCRBY` |
| Need partial reads | `HMGET` vs `HGETALL` |

---

## TTL synchronization (new pain)

TTL is **per key**, not per logical URL.

```
url:{code}       →  SET EX 3600     (atomic)
url:{code}:meta  →  HSET then EXPIRE (two steps)
```

| Failure mode | Result |
|--------------|--------|
| URL expires, meta survives | Orphan hash |
| Meta expires, URL survives | Redirect works, lookup meta fails |
| Crash between HSET and EXPIRE | Meta without TTL |

**Mitigations added (exercises):**

- `npm run script:find-ttl-mismatches` — audit drift  
- `PATCH` reads TTL before/after meta update  

**Full fix:** Phase 9 (transactions) / Phase 11 (Lua).

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Meta has `ownerId`, but how to **list all URLs for a user**? | Phase 3 (Set index) |
| Create/delete touch 2 keys — atomic? | Phase 9 |
| Who clicked, from where, when? | Phase 4 (List), Phase 6 (Stream) |
| Global ranking by clicks? | Phase 5 (Sorted Set) |

---

## Mistakes to avoid

| Mistake | Consequence |
|---------|-------------|
| `HGET` + `HSET` for counters | Lost updates under concurrency — use `HINCRBY` |
| Forgetting meta TTL when URL has TTL | Orphan metadata |
| `HGETALL` on huge hashes | Our meta is tiny; bad pattern on large hashes |

---

## Exercises done

- `PATCH /urls/:code/meta` — update privacy, preserve TTL  
- `npm run script:find-ttl-mismatches` — compare URL vs meta TTL

---

## Keys after Phase 2

```
url:{abc123}       →  "https://example.com/path"
url:{abc123}:meta  →  { ownerId, createdAt, updatedAt, clickCount, isPrivate }
```

One logical URL = **two** Redis keys.

---

## What's next

**Phase 3** adds `user:{userId}:urls` (Set) — reverse index: “all codes for this user.”

See [Phase 3 — User URL ownership](#phase-3--user-url-ownership-redis-sets).


---

# Phase 3 — User URL ownership (Redis Sets)

**Status:** Implemented  
**Redis structure:** Set — `user:{userId}:urls`

---

## Goal

Answer **user → codes** efficiently: list a user's URLs and check ownership in O(1) per check.

---

## What came before (Phases 1–2)

```
url:{code}       →  long URL
url:{code}:meta  →  { ownerId: "user-42", clickCount, ... }
```

**Code → info** worked: given `abc123`, read meta and get `ownerId`.

**User → codes** did **not** work without scanning every meta hash in Redis.

---

## Problems Phase 2 left open

| Question | With Phase 2 only |
|----------|-------------------|
| List all URLs for `user-42`? | Scan all `url:*:meta` — O(keyspace) ❌ |
| Does `user-42` own `abc123`? | `HGET url:{abc123}:meta ownerId` — needs the code first |
| URLs shared between two users? | No set algebra | 

Phase 2 stores ownership **on the URL**. Phase 3 adds an **index on the user**.

---

## Problem we needed to solve

> “Show me every short code owned by this user.”

That requires a **collection of unique codes per user** — not a single hash field.

---

## Why Redis Set (and not something else)

| Structure | Verdict |
|-----------|---------|
| **Set** | ✅ Unique members, O(1) `SISMEMBER`, O(1) `SADD`/`SREM` |
| List | Duplicates allowed; membership is O(n) |
| Hash | Field names ≠ “bag of codes” |
| Sorted Set | Scores/order not needed for ownership (Phase 5 uses ZSET for ranking) |
| Scan meta hashes | Correct logically, wrong for scale |

---

## Library analogy

| | Phase 2 (meta) | Phase 3 (set) |
|--|----------------|---------------|
| | Sticky note **inside** each book: “Owner: Alice” | Alice’s **account page**: list of book IDs |
| Find owner of book #123 | Open book ✅ | — |
| List all Alice’s books | Walk every shelf ❌ | Open account page ✅ |

**Both** are needed for different questions.

---

## What we built

**Key:** `user:{userId}:urls` → Set of short codes (e.g. `{ "abc123", "xyz789" }`)

| Event / endpoint | Redis |
|------------------|-------|
| `POST /urls` | `SADD user:{ownerId}:urls {code}` after URL + meta created |
| `DELETE /urls/:code` | Read `ownerId` from meta → `SREM user:{ownerId}:urls {code}` |
| `GET /users/:userId/urls` | `SMEMBERS`, `SCARD` |
| `GET /users/:userId/urls/:code/owned` | `SISMEMBER` |
| Compare users | `SINTER`, `SUNION`, `SDIFF` |

**Commands:** `SADD`, `SREM`, `SMEMBERS`, `SISMEMBER`, `SCARD`, `SINTER`, `SUNION`, `SDIFF`

---

## How we tackled Phase 2 gaps

| Phase 2 gap | Phase 3 fix |
|-------------|-------------|
| Can't list by user | Set index per user |
| Ownership check needs meta fetch | `SISMEMBER` |
| No cross-user queries | Compare endpoint with set algebra |

---

## Multi-key consistency (the big new topic)

One logical URL is now **three** keys:

```
┌─────────────────────────────────────────┐
│  Logical "URL record"                     │
│  ├─ url:{code}           source of truth │
│  ├─ url:{code}:meta      details         │
│  └─ user:{ownerId}:urls  index (can lie) │
└─────────────────────────────────────────┘
```

Redis does **not** auto-sync them.

### Failure modes you asked about

| Scenario | What breaks |
|----------|-------------|
| Delete URL + meta, **forget** `SREM` | Set still lists code → stale index |
| Crash mid-delete | Some keys gone, others remain |
| URL **TTL expires** | Redis deletes string; Set unchanged |
| Manual `DEL` one key in CLI | Drift |

This is **inconsistency** (and can look like a **race** if another request reads between steps).

Our delete path tries all three:

```
1. HGETALL meta → ownerId
2. DEL url:{code}
3. DEL url:{code}:meta
4. SREM user:{ownerId}:urls {code}
```

Still not atomic — Phase 9 / 11 fix that properly.

### Mitigations we added

| Mitigation | Type |
|------------|------|
| `GET /users/:userId/urls?activeOnly=true` | Lazy filter — `EXISTS url:{code}` per member |
| `npm run script:cleanup-stale-user-urls` | Repair — SCAN sets, `SREM` dead codes |

These **compensate**; they don't **prevent** drift.

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Atomic create/delete across 3 keys? | Phase 9 (MULTI), Phase 11 (Lua) |
| Ordered visit history per URL? | Phase 4 (List) |
| Leaderboard by clicks? | Phase 5 (Sorted Set) |
| Reliable click analytics? | Phase 6 (Stream) |
| Stale Set members on TTL | Cleanup script + lazy filter; optional worker later |

---

## Mistakes to avoid

| Mistake | Consequence |
|---------|-------------|
| Using List for ownership | Duplicates, slow membership |
| Trusting Set as source of truth | Index can be stale — trust `url:{code}` |
| Assuming `SMEMBERS` order = creation order | Sets are unordered |
| No cleanup after TTL expiry | User's URL count wrong (`SCARD` inflated) |

---

## Exercises done

1. **`?activeOnly=true`** — filter list to codes where URL key exists; return `staleCount`  
2. **`npm run script:cleanup-stale-user-urls`** — SCAN all user sets, remove orphaned members

---

## Keys after Phase 3

```
url:{abc123}              →  "https://example.com/path"
url:{abc123}:meta         →  { ownerId, clickCount, ... }
user:{user-42}:urls       →  { "abc123", "xyz789", ... }
```

One logical URL = **three** Redis keys (+ index on user).

---

## Try it yourself

```bash
# Create
curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/x","ownerId":"user-42"}'

# List (may include stale after TTL)
curl -s http://127.0.0.1:3000/users/user-42/urls

# List live URLs only
curl -s "http://127.0.0.1:3000/users/user-42/urls?activeOnly=true"

# Repair index
npm run script:cleanup-stale-user-urls
```

---

## What's next

**Phase 4** adds `url:{code}:recent-visits` (List) — **ordered** recent click history, capped at 100 entries.  
Another key, another trade-off (unbounded lists are dangerous).

See [Phase 4 — Recent visits](#phase-4--recent-visits-redis-lists).


---

# Phase 4 — Recent visits (Redis Lists)

**Status:** Implemented  
**Redis structure:** List — `url:{code}:recent-visits`

---

## Goal

Store an **ordered**, **bounded** history of recent redirects for each short URL.

---

## What came before (Phases 1–3)

- `clickCount` in meta gives a **total** — not **who/when/how**
- Set index lists **codes per user** — not **visit history per code**

---

## Problems Phase 3 left open

| Question | Phase 3 answer |
|----------|----------------|
| How many total clicks? | `HINCRBY clickCount` ✅ |
| Last 10 referrers / timestamps? | ❌ Hash has no ordered log |
| Per-visit detail for analytics? | ❌ Need event log (Phase 6 Stream) |

Phase 4 adds a **time-ordered feed** per URL — not reliable job queue, not global analytics.

---

## Problem we needed to solve

> “Show the **latest N visits** to this short link, newest first.”

That needs **order** + **append** + **cap size**. Sets are unordered. Hashes are not a timeline.

---

## Why Redis List (and not something else)

| Structure | Verdict |
|-----------|---------|
| **List** | ✅ Ordered; `LPUSH` + `LTRIM` = bounded recent feed |
| Set | Unordered — no timeline |
| Sorted Set | Could use timestamp as score — Phase 5 pattern; heavier for simple recent feed |
| Stream | Durable, consumer groups — Phase 6; overkill for “last 100 in memory” |
| Unbounded List | ❌ Memory disaster on viral URL |

### Stack vs queue

| Pattern | Commands | Order consumed |
|---------|----------|----------------|
| **Stack** (what we use) | `LPUSH` + read from head | Newest first |
| Queue | `RPUSH` + `LPOP` / `BRPOP` | Oldest first (FIFO) |

We want **recent** visits → stack behavior (`LPUSH`, `LRANGE 0 N`).

### Why Lists are weak for job processing

- No acknowledgements — pop = gone  
- Crash after pop = lost work  
- No consumer groups  

**Phase 6 Streams** fix that for analytics pipelines. Phase 4 List is **display cache**, not a queue.

---

## What we built

**Key:** `url:{code}:recent-visits`  
**Value:** List of compact JSON strings:

```json
{ "t": "ISO-timestamp", "ip": "hash", "ua": "user-agent", "ref": "referrer" }
```

| Event / endpoint | Redis |
|------------------|-------|
| Redirect `GET /:code` | `LPUSH` visit, `LTRIM 0 99`, mirror `EXPIRE` if URL has TTL |
| `GET /urls/:code/visits` | `LRANGE 0 limit-1`, `LLEN` |
| `DELETE /urls/:code` | `DEL` list key |

**Commands:** `LPUSH`, `RPUSH`, `LRANGE`, `LTRIM`, `LLEN`, `LPOP`, `RPOP`, `BRPOP` (last three documented; production path uses LPUSH/LTRIM/LRANGE)

**Cap:** 100 visits per URL (`MAX_RECENT_VISITS`)

---

## How we tackled Phase 3 gaps

| Gap | Phase 4 fix |
|-----|-------------|
| Only aggregate click count | Per-visit JSON entries |
| No referer / UA / time | Captured from HTTP headers on redirect |
| Raw IP in Redis | SHA-256 truncated hash (`ipHash`) |

---

## Multi-key consistency (now 4 keys)

```
url:{code}
url:{code}:meta
user:{userId}:urls
url:{code}:recent-visits   ← new
```

Delete path now removes all four. TTL on visits list refreshed from URL TTL on each visit. Same drift risks as Phase 3.

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Durable analytics / replay? | Phase 6 (Stream) |
| Global top URLs by clicks? | Phase 5 (Sorted Set) |
| Atomic 4-key delete? | Phase 9 / 11 |
| Blocking workers? | Phase 6, not List `BRPOP` |

---

## Mistakes to avoid

| Mistake | Consequence |
|---------|-------------|
| Unbounded `LPUSH` | Redis memory exhaustion on viral link |
| Using List as job queue | Lost jobs on crash |
| Storing raw IP | Privacy / compliance risk |
| Forgetting `DEL` on recent-visits | Orphan list keys |

---

## Manual verification

```bash
# Create + redirect twice
curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/demo"}'

curl -i http://127.0.0.1:3000/CODE -H 'referer: https://google.com'
curl -i http://127.0.0.1:3000/CODE -H 'referer: https://twitter.com'

curl -s http://127.0.0.1:3000/urls/CODE/visits
```

```bash
redis-cli LRANGE url:{CODE}:recent-visits 0 4
redis-cli LLEN url:{CODE}:recent-visits
```

---

## What's next

**Phase 5** — `leaderboard:urls` (Sorted Set) for global ranking by click count.

See [README.md](../README.md).


---

# Phase 5 — Global leaderboard (Redis Sorted Sets)

**Status:** Implemented  
**Redis structure:** Sorted Set — `leaderboard:urls`

---

## Goal

Answer **global ranking** questions: top URLs by clicks, a URL's rank, and threshold filters — without scanning every URL in the database.

---

## What came before (Phases 1–4)

- Hash `clickCount` gives **per-URL** totals ✅
- List `recent-visits` gives **per-URL timeline** ✅
- No way to ask: **"What are the top 10 URLs site-wide?"** ❌

---

## Problems Phase 4 left open

| Question | Phase 4 answer |
|----------|----------------|
| Global top URLs by clicks? | ❌ Need cross-URL ranking |
| Rank of one URL vs all others? | ❌ Hash has no rank |
| URLs with ≥ N clicks? | ❌ Would require full scan |

Phase 5 adds a **single global index** ordered by click count.

---

## Problem we needed to solve

> “Show the **top N short links** by total clicks, and tell me **where one link ranks**.”

That needs **sortable scores** + **efficient range/rank** queries. Sets are unordered. Lists are positional, not score-indexed.

---

## Why Redis Sorted Set (and not something else)

| Structure | Verdict |
|-----------|---------|
| **Sorted Set** | ✅ Score = clicks; O(log N) rank/range |
| Hash per URL | ✅ Per-URL stats only; no global order |
| List of codes | ❌ Re-sort on every click is O(N) |
| SCAN all meta hashes | ❌ Does not scale; no Redis-side ordering |

### Mental model

Think of a Sorted Set as a **leaderboard table** in one key:

```
member (code)  →  score (clicks)
x9Y8z7W6       →  42
a1B2c3D4       →  17
...
```

Redis keeps members sorted by score internally (skip list + hash table).

---

## What we built

**Key:** `leaderboard:urls`  
**Member:** short code  
**Score:** click count (mirrors meta `clickCount` on happy path)

| Event / endpoint | Redis |
|------------------|-------|
| `POST /urls` | `ZADD leaderboard:urls 0 {code}` |
| `GET /{code}` redirect | `ZINCRBY leaderboard:urls 1 {code}` (+ existing `HINCRBY`) |
| `DELETE /urls/:code` | `ZREM leaderboard:urls {code}` |
| `GET /leaderboard/urls?limit=` | `ZREVRANGE 0 limit-1 WITHSCORES` |
| `GET /leaderboard/urls/:code/rank` | `ZREVRANK` + `ZSCORE` |
| `GET /leaderboard/urls/:code/score` | `ZSCORE` |
| `GET /leaderboard/urls/by-score?minScore=` | `ZRANGEBYSCORE min +inf` |

**Repository:** `src/repositories/leaderboard-repository.ts`  
**Routes:** `src/routes/leaderboard.ts`

---

## Multi-key consistency (now 5 keys per URL)

```
url:{code}
url:{code}:meta
user:{userId}:urls
url:{code}:recent-visits
leaderboard:urls          ← one global ZSET (member = code)
```

Note: the leaderboard is **one shared key**, not per-URL. Delete removes the member; TTL expiry does **not** auto-remove it.

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Atomic meta + leaderboard increment? | Phase 9 (MULTI) / Phase 11 (Lua) |
| Stale ZSET members after URL TTL? | Cleanup script / read-time filter |
| Durable click event log? | Phase 6 (Stream) |
| Pipelining duplicate writes? | Phase 10 |

---

## Mistakes to avoid

| Mistake | Consequence |
|---------|-------------|
| Using `ZRANGE` without `REV` for top-N | Returns **lowest** scores first |
| Forgetting `ZREM` on delete | Ghost entries on leaderboard |
| Assuming ZSET score proves URL exists | Expired `url:{code}` may 404 while member remains |
| Read-modify-write with `ZADD` for increments | Race under concurrent redirects — use `ZINCRBY` |

---

## Manual verification

```bash
# Create two URLs and drive different click counts
curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/a"}'

curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/b"}'

# Redirect CODE_B three times, CODE_A once
curl -i http://127.0.0.1:3000/CODE_B
curl -i http://127.0.0.1:3000/CODE_B
curl -i http://127.0.0.1:3000/CODE_B
curl -i http://127.0.0.1:3000/CODE_A

curl -s 'http://127.0.0.1:3000/leaderboard/urls?limit=5'
curl -s http://127.0.0.1:3000/leaderboard/urls/CODE_A/rank
curl -s 'http://127.0.0.1:3000/leaderboard/urls/by-score?minScore=2'
```

```bash
redis-cli ZREVRANGE leaderboard:urls 0 4 WITHSCORES
redis-cli ZREVRANK leaderboard:urls CODE_A
redis-cli ZSCORE leaderboard:urls CODE_B
```

---

## Exercises (optional)

1. **Active-only leaderboard** — extend `GET /leaderboard/urls` to skip codes where `EXISTS url:{code}` is 0.
2. **Cleanup script** — `npm run script:cleanup-stale-leaderboard` using `SCAN` + `ZSCORE` + `EXISTS` + `ZREM`.

---

## What's next

**Phase 6** — `stream:click-events` (Redis Stream) for durable, replayable click analytics.

See [README.md](../README.md).


---

# Phase 6 — Click analytics (Redis Streams)

**Status:** Implemented  
**Redis structure:** Stream — `stream:click-events`

---

## Goal

Build a **durable, replayable** log of every click for analytics workers — not just a bounded UI feed.

---

## What came before (Phases 1–5)

- Hash `clickCount` → total per URL ✅
- List `recent-visits` → last 100 per URL for display ✅
- Sorted Set leaderboard → global ranking ✅
- No **append-only event log** with worker delivery guarantees ❌

---

## Problems Phase 5 left open

| Question | Phase 5 answer |
|----------|----------------|
| Replay all clicks from time T? | ❌ ZSET only has totals |
| Reliable background processing? | ❌ No ack/retry |
| Global event history after URL deleted? | ❌ List deleted with URL |

Phase 6 adds a **Stream** — Redis’s log / message bus data type.

---

## Why Redis Stream (and not List or Pub/Sub)

| Structure | Verdict |
|-----------|---------|
| **Stream** | ✅ Append-only, IDs, consumer groups, XACK |
| List + BRPOP | ❌ Destructive pop; no pending/ack |
| Pub/Sub | ❌ Fire-and-forget; no persistence (Phase 7) |
| Recent-visits List | ✅ UI cache only; keep both |

---

## What we built

**Key:** `stream:click-events`  
**Consumer group:** `click-analytics`

| Event / endpoint | Redis |
|------------------|-------|
| Redirect | `XADD stream:click-events * code … timestamp … ipHash … userAgent … referrer …` (+ `MAXLEN ~ 10000`) |
| `GET /analytics/clicks` | `XREVRANGE + - COUNT n` |
| `GET /analytics/clicks/count` | `XLEN` |
| `POST /analytics/clicks/consume` | `XGROUP CREATE` (once) + `XREADGROUP … >` |
| `POST /analytics/clicks/ack` | `XACK` |

**Repository:** `src/repositories/click-events-repository.ts`  
**Routes:** `src/routes/analytics.ts`

Stream entries **are not deleted** when a URL is deleted — intentional audit/analytics trail.

---

## Stream vs List (Phase 4)

| | Recent visits (List) | Click events (Stream) |
|--|---------------------|----------------------|
| Key | Per URL | One global stream |
| Max size | 100 per URL | ~10k total (approx) |
| ID | List index | `1719234567890-0` |
| Workers | No | Consumer groups |
| On URL delete | Removed | **Retained** |

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Real-time push to browsers? | Phase 7 (Pub/Sub) |
| Atomic redirect + all side effects? | Phase 9 / 11 |
| Idempotent workers / dedup by event ID? | Production pattern |
| GDPR delete from stream? | Custom trim/XDEL by code |

---

## Manual verification

```bash
# Create + click
curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/analytics"}'

curl -i http://127.0.0.1:3000/CODE -H 'referer: https://google.com'

curl -s 'http://127.0.0.1:3000/analytics/clicks?limit=5'
curl -s http://127.0.0.1:3000/analytics/clicks/count

curl -s -X POST http://127.0.0.1:3000/analytics/clicks/consume \
  -H 'content-type: application/json' \
  -d '{"consumer":"worker-1","count":10}'

curl -s -X POST http://127.0.0.1:3000/analytics/clicks/ack \
  -H 'content-type: application/json' \
  -d '{"ids":["EVENT_ID_FROM_CONSUME"]}'
```

```bash
redis-cli XLEN stream:click-events
redis-cli XREVRANGE stream:click-events + - COUNT 3
redis-cli XINFO GROUPS stream:click-events
```

---

## What's next

**Phase 7** — Pub/Sub for real-time notifications (ephemeral fan-out, not durable log).

See [README.md](../README.md).


---

# Phase 7 — Real-time notifications (Redis Pub/Sub)

**Status:** Implemented  
**Redis feature:** Pub/Sub channels (not persistent keys)

---

## Goal

Push **instant** “your link was clicked” notifications to live clients — without polling the Stream or database.

---

## What came before (Phases 1–6)

- Stream `stream:click-events` → durable log + workers ✅
- No **real-time push** to browsers/dashboards ❌

Phase 6 answered “what happened?” for replay. Phase 7 answers “tell me **now**.”

---

## Problems Phase 6 left open

| Question | Phase 6 answer |
|----------|----------------|
| Live dashboard without polling? | ❌ Stream requires read/consume |
| Notify URL owner in real time? | ❌ Need push fan-out |
| Message if nobody listening? | Stream keeps it; need ephemeral channel |

---

## Why Pub/Sub (and not Stream or List)

| Mechanism | Verdict |
|-----------|---------|
| **Pub/Sub** | ✅ Instant fan-out to online subscribers |
| Stream | Durable, not instant push to UI |
| List + poll | Latency + complexity |
| HTTP polling | Wasteful; Pub/Sub is native pattern |

**Critical rule:** Pub/Sub messages are **not stored**. Offline clients **miss** messages.

---

## Why `getRedisClient().duplicate()`?

Redis has a rule: **one connection = one mode**.

| Connection | Mode | Can run |
|------------|------|---------|
| Main app client (`getRedisClient()`) | **Command mode** | `GET`, `SET`, `PUBLISH`, `XADD`, `INCR`, … |
| After `SUBSCRIBE` on same connection | **Subscriber mode** | Only `SUBSCRIBE`, `UNSUBSCRIBE`, `PING`, `QUIT` |

Our server does **both**:

- **Publish** clicks on redirect → main connection (`PUBLISH`)
- **Listen** for SSE clients → needs `SUBSCRIBE`

You **cannot** `SUBSCRIBE` on the main connection — the next `PUBLISH` or `GET` would fail or behave wrongly.

### What `duplicate()` does

```typescript
const subscriber = getRedisClient().duplicate();
await subscriber.connect();
await subscriber.subscribe(channel, (message) => { ... });
```

- Opens a **second TCP connection** to Redis (same URL, shared config)
- Main client stays in command mode for normal API traffic
- Subscriber client lives in subscriber mode for that SSE/script listener
- On disconnect: `UNSUBSCRIBE` + `quit()` the duplicate — main client unchanged

### Mental model

```
┌─────────────────┐     PUBLISH      ┌───────────────┐
│  Main client    │ ───────────────► │    Redis      │
│  (commands)     │                  │               │
└─────────────────┘                  │  channels     │
                                     │               │
┌─────────────────┐     SUBSCRIBE    │               │
│  duplicate()    │ ◄─────────────── │               │
│  (listener)     │                  └───────────────┘
└─────────────────┘
```

One connection publishes; another listens. Same process, two sockets.

### Where in code

| File | Role |
|------|------|
| `src/redis/subscriber-client.ts` | `createRedisSubscriber()` → `duplicate()` + `connect()` |
| `src/routes/notifications.ts` | SSE `/notifications/live` uses subscriber |
| `src/scripts/subscribe-notifications.ts` | CLI listener uses same helper |

**Publisher path** (`notifications-repository.ts`) uses the **main** client — only `PUBLISH`, never `SUBSCRIBE`.

See also: [DECISIONS.md](./DECISIONS.md) (Phase 7), [QUESTIONNAIRE.md](./QUESTIONNAIRE.md) (Phase 7 Q2).

---

## Channels we use

| Channel | Who listens |
|---------|-------------|
| `notifications:clicks` | Global analytics dashboard |
| `notifications:url:{code}` | Per-URL live view |
| `notifications:user:{userId}` | Owner’s “my links” dashboard |

**Payload (JSON):** `{ type: "click", code, ownerId, clickCount, timestamp, ipHash, userAgent, referrer }`

---

## What we built

| Event / endpoint | Redis |
|------------------|-------|
| Redirect | `PUBLISH` × 3 channels |
| `GET /notifications/live?scope=` | `SUBSCRIBE` on duplicate connection (SSE) |
| `GET /notifications/subscribers?scope=` | `PUBSUB NUMSUB` |
| CLI | `npm run script:subscribe-notifications -- url CODE` |

**Repository:** `src/repositories/notifications-repository.ts`  
**Subscriber helper:** `src/redis/subscriber-client.ts`  
**Routes:** `src/routes/notifications.ts`

---

## Stream vs Pub/Sub (both on redirect)

| | Stream (Phase 6) | Pub/Sub (Phase 7) |
|--|------------------|-------------------|
| Persists? | Yes | No |
| Offline client | Can catch up later | Misses message |
| Use case | Analytics workers | Live UI |
| Command | `XADD` | `PUBLISH` |

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Batch Stream + Pub/Sub writes? | Phase 10 (pipelining) |
| Cross-instance fan-out at scale? | Redis Pub/Sub already broadcasts to all subscribers on all nodes |
| Rate limit notification spam? | Phase 8 |

---

## Manual verification

**Terminal 1 — subscribe:**

```bash
npm run script:subscribe-notifications -- url YOUR_CODE
# or: global | user user-42
```

**Terminal 2 — click:**

```bash
curl -i http://127.0.0.1:3000/YOUR_CODE -H 'referer: https://google.com'
```

**SSE in browser/curl:**

```bash
curl -N 'http://127.0.0.1:3000/notifications/live?scope=url&code=YOUR_CODE'
```

```bash
redis-cli SUBSCRIBE notifications:clicks
# in another terminal, trigger redirect
```

---

## What's next

**Phase 8** — Rate limiting with String counters (`rate-limit:{ip}:{window}`).

See [README.md](../README.md).


---

# Phase 8 — Rate limiting (Redis String counters)

**Status:** Implemented  
**Redis structure:** String — `rate-limit:{scope}:{ipHash}:{windowId}`

---

## Goal

Protect `POST /urls` and `GET /:code` from abuse using **per-IP request limits** with automatic window reset.

---

## What came before (Phases 1–7)

- Full redirect side effects (meta, list, stream, pub/sub, leaderboard) on every hit ✅
- No throttle if someone spams creates or redirects ❌

Phase 8 adds a **gate** before expensive work.

---

## Why String + INCR (and not Hash or Stream)

| Approach | Verdict |
|----------|---------|
| **String + INCR** | ✅ O(1) atomic counter per window |
| Hash field per IP | Works but no simpler than a dedicated key |
| Stream length | Wrong tool — not a counter |
| GET + SET in app | ❌ Race under concurrency |

---

## Fixed-window algorithm

```
windowId = floor(nowSeconds / windowSeconds)
key      = rate-limit:{scope}:{ipHash}:{windowId}

count = INCR key
if count == 1:
    EXPIRE key windowSeconds

if count > limit:
    return 429 Too Many Requests
```

**Window rotates** when `windowId` changes — old keys expire via TTL.

---

## Scopes & defaults

| Scope | Endpoint | Default limit |
|-------|----------|---------------|
| `create` | `POST /urls` | 20 / 60s |
| `redirect` | `GET /:code` | 60 / 60s |

---

## What we built

| Endpoint | Behavior |
|----------|----------|
| `POST /urls` | `INCR` create scope → 429 if over limit |
| `GET /:code` | `INCR` redirect scope → 429 if over limit |
| `GET /rate-limit/status?scope=` | `GET` counter (peek, no increment) |

**429 response** includes `Retry-After`, `X-RateLimit-*` headers.

**Repository:** `src/repositories/rate-limit-repository.ts`

---

## Example

```bash
# 21st create in one minute from same IP → 429
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/spam"}'

curl -s 'http://127.0.0.1:3000/rate-limit/status?scope=create'
```

```redis
127.0.0.1:6379> GET rate-limit:create:{abc123hash}:489234
"15"
127.0.0.1:6379> TTL rate-limit:create:{abc123hash}:489234
(integer) 42
```

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Atomic INCR+EXPIRE in one step? | Phase 11 (Lua) |
| Sliding window accuracy? | Production pattern / Phase 15 |
| Rate limit + multi-key redirect atomically? | Phase 9 |

---

## What's next

**Phase 10** — Pipelining for throughput (batch commands without full transaction semantics).

See [README.md](../README.md).


---

# Phase 9 — Multi-key consistency (MULTI / WATCH / EXEC)

**Status:** Implemented  
**Redis structures:** No new keys — atomic operations across existing keys

---

## Goal

Keep **related keys in sync** when one user action touches several of them. Before Phase 9, delete and redirect each ran many separate commands; a crash or race could leave orphans (meta without URL, leaderboard ahead of hash, stale Set members).

---

## What came before (Phases 1–8)

- **Delete** ran `DEL` → `DEL` → `DEL` → `ZREM` → `SREM` as separate round-trips ❌  
- **Redirect** ran `HINCRBY` + `HSET` + `ZINCRBY` separately — counters could drift ❌  
- Rate limit, stream, pub/sub still run outside the transaction (by design)

Phase 9 bundles the **core multi-key paths** into Redis transactions.

---

## Understanding `MULTI` and `EXEC`

Redis **transactions** are not like SQL transactions. There is **no rollback** if a command inside `EXEC` fails — Redis still runs every queued command. What you get is **isolation**: once `EXEC` starts, no other client's commands run in the middle of your block.

### Step by step

```
Client A                          Redis
   |                                |
   |  MULTI                         |
   |------------------------------->|  "OK, I'll queue what follows"
   |  HINCRBY ... clickCount 1      |
   |------------------------------->|  QUEUED
   |  HSET ... updatedAt            |
   |------------------------------->|  QUEUED
   |  ZINCRBY leaderboard ... 1     |
   |------------------------------->|  QUEUED
   |  EXEC                          |
   |------------------------------->|  Runs all 3 atomically
   |<-------------------------------|  [3, 0, "3"]  (array of replies)
```

| Step | What happens |
|------|----------------|
| `MULTI` | Opens a transaction on **this connection**. Following commands are queued, not executed yet. Each reply is `QUEUED`. |
| Queued commands | Redis remembers them in order. Other clients' commands may still run on the server **until** you call `EXEC`. |
| `EXEC` | Runs the whole queue as one atomic unit. Returns an **array** of results — one entry per queued command, same order. |
| No `EXEC` | Transaction stays open on the connection — a common bug. Always finish with `EXEC` or `DISCARD`. |

### What “atomic” means here

For redirect counters, either **all three** updates land together (`HINCRBY` meta, `HSET` updatedAt, `ZINCRBY` leaderboard), or none of them are part of an incomplete `EXEC` block from this client. That prevents the Phase 5 drift problem where meta incremented but leaderboard did not.

### Why redirect uses `MULTI` only (no `WATCH`)

We are not **reading a value and deciding** whether to write — we always increment. No conditional logic, no “if balance &gt; 0 then debit”. Plain `MULTI` → queue → `EXEC` is enough.

**Code:** `incrementClickCountersAtomically()` in `src/repositories/url-transactions-repository.ts`.

---

## Optimistic locking with `WATCH`

`WATCH` implements **optimistic locking** (Redis docs call it *check-and-set*). You assume conflicts are rare; you detect them at commit time instead of locking up front.

### Optimistic vs pessimistic

| Style | How it works | Redis in this project |
|-------|----------------|------------------------|
| **Optimistic** | Read → prepare writes → commit; abort if someone else changed data | `WATCH` + `MULTI` + `EXEC` (Phase 9 delete) |
| **Pessimistic** | Lock first, then read/write, then unlock | Phase 12 — `SET lock:… NX EX` |

Optimistic = “hope nobody else touched it”; if they did, `EXEC` returns `null` and you **retry**. Pessimistic = “nobody else can touch it until I'm done.”

### Delete flow (with a race)

We must **read** meta (for `ownerId` → `SREM`) and **write** deletes. Another client could delete the URL or let TTL expire between our read and our `EXEC`.

```
Client A (delete)                 Client B (TTL expiry)
   |                                |
   |  WATCH url:{code}              |
   |------------------------------->|  watching...
   |  EXISTS url:{code}  → 1        |
   |  HGET meta ownerId → "alice"   |
   |  MULTI / DEL ... / EXEC ...    |
   |                                |  (key expires — url deleted)
   |  EXEC                          |
   |------------------------------->|  WATCH triggered → EXEC aborted
   |<-------------------------------|  (nil) / null
   |  retry loop (up to 5×)         |
```

Without `WATCH`, Client A might `SREM user:{alice}:urls` for a URL that no longer exists, or delete keys while B already removed the URL — leaving inconsistent secondary indexes.

### `WATCH` rules

1. Call **`WATCH key`** (or multiple keys) **before** `MULTI`.
2. You may run **ordinary reads** after `WATCH` (we use `EXISTS`, `HGET`) — they are **not** part of the transaction.
3. Call **`MULTI`**, queue writes, **`EXEC`**.
4. If any **watched key changed** since `WATCH`, `EXEC` returns **`null`** (transaction discarded — nothing from that `MULTI` runs).
5. On `null`, **retry** from step 1 (we cap at 5 attempts).
6. If URL is already gone: `UNWATCH` and return `{ deleted: false }` — no point starting `MULTI`.

**Code:** `deleteUrlAtomically()` in `src/repositories/url-transactions-repository.ts`.

### Why we watch `url:{code}` only

It is the **existence sentinel**. If the URL string key is deleted or expires, we should not proceed with a full cleanup as if nothing changed. We do not need to watch every key — one key that defines “this URL is live” is enough.

---

## Why MULTI / EXEC (and WATCH on delete)

| Approach | Verdict |
|----------|---------|
| **MULTI + EXEC** | ✅ All queued commands run atomically as one block |
| **WATCH + MULTI + EXEC** | ✅ Optimistic lock — abort if watched key changed before EXEC |
| App-level “try all DELs” | ❌ Not atomic; partial failure leaves garbage |
| Lua script | ✅ Also atomic — Phase 11 for scripts that need logic inside |

**MULTI** queues commands; **EXEC** runs them with no other client's commands in between.  
**WATCH** marks keys; if any watched key changes before **EXEC**, Redis returns `null` (transaction aborted) — we retry.

---

## What we built

| Path | Transaction | Commands in one EXEC |
|------|-------------|---------------------|
| Redirect counters | `MULTI` only | `HINCRBY` meta.clickCount, `HSET` updatedAt, `ZINCRBY` leaderboard |
| Delete URL | `WATCH` url key → `MULTI` | `DEL` url, `DEL` meta, `DEL` visits, `ZREM` leaderboard, `SREM` user set |
| Consistency check | (read-only) | `HGET` clickCount + `ZSCORE` — compare for drift detection |

**Repository:** `src/repositories/url-transactions-repository.ts`

**New endpoint:** `GET /urls/:code/counters` — returns `metaClickCount`, `leaderboardScore`, `inSync`.

**Still outside the transaction (Phase 9):**

- Recent visits (`LPUSH` / `LTRIM`)
- Click stream (`XADD`)
- Pub/Sub (`PUBLISH`)
- Rate limit (`INCR`)

Those are separate concerns; full redirect atomicity would need Lua (Phase 11) or accepting best-effort side effects.

---

## Example

```bash
# Create and click a few times
CODE=$(curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/atomic"}' | jq -r .code)

curl -s "http://127.0.0.1:3000/$CODE" -o /dev/null -w "%{http_code}\n"
curl -s "http://127.0.0.1:3000/$CODE" -o /dev/null -w "%{http_code}\n"

curl -s "http://127.0.0.1:3000/urls/$CODE/counters" | jq
# { "code": "...", "metaClickCount": 2, "leaderboardScore": 2, "inSync": true }

curl -s -X DELETE "http://127.0.0.1:3000/urls/$CODE" -w "%{http_code}\n"
```

```redis
# What MULTI looks like on the wire (redirect counters)
127.0.0.1:6379> MULTI
OK
127.0.0.1:6379> HINCRBY url:{abc12345}:meta clickCount 1
QUEUED
127.0.0.1:6379> HSET url:{abc12345}:meta updatedAt 2026-07-18T20:00:00.000Z
QUEUED
127.0.0.1:6379> ZINCRBY leaderboard:urls 1 abc12345
QUEUED
127.0.0.1:6379> EXEC
1) (integer) 3
2) (integer) 0
3) "3"

# Delete with WATCH (simplified)
127.0.0.1:6379> WATCH url:{abc12345}
OK
127.0.0.1:6379> MULTI
OK
127.0.0.1:6379> DEL url:{abc12345}
QUEUED
127.0.0.1:6379> DEL url:{abc12345}:meta
QUEUED
127.0.0.1:6379> DEL url:{abc12345}:recent-visits
QUEUED
127.0.0.1:6379> ZREM leaderboard:urls abc12345
QUEUED
127.0.0.1:6379> SREM user:{alice}:urls abc12345
QUEUED
127.0.0.1:6379> EXEC
1) (integer) 1
2) (integer) 1
3) (integer) 1
4) (integer) 1
5) (integer) 1
```

---

## Why duplicate() is not needed here

Unlike Pub/Sub (Phase 7), transactions use the **main command connection**. `MULTI`/`EXEC` are normal commands on the same client — no blocking mode switch.

---

## Mistakes to avoid

| Mistake | Why it hurts | Fix |
|---------|--------------|-----|
| Using `MULTI` without `EXEC` | Commands never run; connection stuck in txn state | Always `EXEC` or `DISCARD` |
| Expecting SQL-style rollback | Failed command inside `EXEC` still leaves earlier commands applied | Use Lua for conditional logic; design idempotent ops |
| Using `MULTI` when you need read-then-write conditionals | Reads outside txn can be stale | Add `WATCH` or use Lua (Phase 11) |
| `WATCH`ing hot keys under heavy write load | Frequent `EXEC` → `null` → retry storms | Watch minimal keys; consider pessimistic lock (Phase 12) |
| Confusing pipeline with transaction | Phase 10 `execAsPipeline()` is **not** atomic | Use `MULTI`/`EXEC` when invariants matter |

See also: [REDIS_NOTES.md](./REDIS_NOTES.md) (`MULTI`, `EXEC`, `WATCH`), [QUESTIONNAIRE.md](./QUESTIONNAIRE.md) (Phase 9).

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Atomic create (SET NX + HSET + SADD + ZADD)? | Phase 11 (Lua) — conditional logic inside script |
| Bundle rate limit INCR with redirect counters? | Phase 11 (Lua) |
| Reduce round-trips for many keys? | Phase 10 (Pipelining) |
| Pessimistic lock for hot URLs? | Phase 12 (Distributed locks) |

---

## What's next

**Phase 11** — Atomic scripts with Lua (`EVAL` / `EVALSHA`).

See [README.md](../README.md).


---

# Phase 10 — Pipelining (batch round-trips)

**Status:** Implemented  
**Redis structures:** No new keys — batches existing commands into fewer network round-trips

---

## Goal

Cut **latency** by sending many Redis commands in **one round trip** without requiring full transaction atomicity.

Phase 9 made critical updates atomic. Phase 10 optimizes everything else that still issued commands one-by-one (or many sequential awaits).

---

## What came before (Phases 1–9)

- Redirect lookup: `GET` + `TTL` + `HGETALL` → **3 round trips** ❌  
- Redirect side effects: `LPUSH`, `LTRIM`, `EXPIRE`, `XADD`, `PUBLISH`×3 → **up to 7 round trips** ❌  
- `activeOnly` user list: `EXISTS` per code in a loop → **N round trips** ❌  
- Rank endpoint: `ZREVRANK` + `ZSCORE` → **2 round trips** ❌  

Phase 10 batches these with **pipelining**.

---

## Pipeline vs MULTI/EXEC (Phase 9)

| Feature | Pipeline (`execAsPipeline`) | Transaction (`MULTI`/`EXEC`) |
|---------|------------------------------|------------------------------|
| Round trips | ✅ Fewer (one batch) | One batch |
| Atomicity | ❌ Other clients can interleave | ✅ All-or-nothing block |
| Conditional logic | ❌ | ❌ (use Lua in Phase 11) |
| Best for | Reads, fire-and-forget side effects | Counter sync, delete |

**Rule of thumb:** Pipeline for **speed**; transactions for **invariants**.

In **node-redis 4.x**, call `.multi().…commands….execAsPipeline()` — sends commands without wrapping in Redis `MULTI`/`EXEC`.

Node-redis also **auto-pipelines** commands started in the same event-loop tick (`Promise.all`), but explicit pipelines are clearer in repositories and work across awaits.

---

## What we built

| Operation | Pipelined commands | Round trips |
|-----------|-------------------|-------------|
| URL lookup | `GET`, `TTL`, `HGETALL` | 1 |
| Redirect side effects | `LPUSH`, `LTRIM`, `EXPIRE?`, `XADD`, `PUBLISH`×3 | 1 |
| Batch exists | `EXISTS` × N | 1 |
| Rank lookup | `ZREVRANK`, `ZSCORE` | 1 |

**Repository:** `src/repositories/url-pipeline-repository.ts`

**New endpoint:** `POST /pipeline/batch-exists` — `{ codes: [...] }` → `{ exists: [...], commandCount, roundTrips: 1 }`

**Still transactional (Phase 9):** meta + leaderboard increment on redirect.

---

## Example

```bash
# Batch-check which codes still exist (one pipeline, one round trip)
curl -s -X POST http://127.0.0.1:3000/pipeline/batch-exists \
  -H 'content-type: application/json' \
  -d '{"codes":["abc12345","00000000"]}' | jq
# → commandCount: 2, roundTrips: 1, exists: [true, false]

# Redirect side effects are pipelined internally — no API change
curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:3000/abc12345
```

```typescript
// node-redis explicit pipeline
const [url, ttl, meta] = await redis
  .multi()
  .get('url:{code}')
  .ttl('url:{code}')
  .hGetAll('url:{code}:meta')
  .execAsPipeline();
```

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Atomic create (SET NX + HSET + SADD + ZADD)? | Phase 11 (Lua) |
| Atomic INCR + EXPIRE for rate limits? | Phase 11 (Lua) |
| Pessimistic lock on hot URLs? | Phase 12 (locks) |

---

## What's next

**Phase 12** — Distributed locks (`SET lock:… NX EX`).

See [README.md](../README.md).


---

# Phase 11 — Atomic Lua scripts (`EVAL` / `EVALSHA`)

**Status:** Implemented  
**Redis feature:** Server-side Lua via `EVAL` / `EVALSHA` (registered with `defineScript`)

---

## Goal

Run **conditional multi-step logic atomically** on the Redis server — something `MULTI`/`EXEC` cannot do (no `if` branches inside a transaction queue).

Phase 9–10 left two gaps:

1. **Create URL** — `SET NX` then HSET/SADD/ZADD as separate commands (partial create on crash)  
2. **Rate limit** — `INCR` then `EXPIRE` as two commands (TTL race on first hit)

Phase 11 fixes both with **one Lua script each**.

---

## Why Lua (and not only MULTI)

| Need | MULTI/EXEC | Lua |
|------|------------|-----|
| Unconditional batch writes | ✅ | ✅ |
| `if count == 1 then EXPIRE` | ❌ | ✅ |
| `SET NX` — abort rest if taken | ❌ | ✅ |
| Read + branch + write | Needs WATCH + retry | ✅ Single round trip |

Lua scripts run **atomically** on Redis — no other command interleaves during execution.

---

## Scripts we added

### 1. `rateLimitConsume`

**Keys:** `KEYS[1]` = rate-limit counter  
**Args:** `ARGV[1]` = window TTL seconds  

```lua
local count = redis.call('INCR', KEYS[1])
if count == 1 then
  redis.call('EXPIRE', KEYS[1], tonumber(ARGV[1]))
end
return count
```

Replaces separate `INCR` + `EXPIRE` in `rate-limit-repository.ts`.

### 2. `createUrlAtomic`

**Keys:** url, meta hash, user set, leaderboard  
**Args:** originalUrl, ownerId, isPrivate, createdAt, expiresInSeconds, code  

```lua
-- SET NX on url key; return {0} if collision
-- HSET meta, optional EXPIRE on url+meta
-- SADD user set, ZADD leaderboard score 0
-- return {1, createdAt}
```

Replaces 4+ separate commands in `createUrl` service flow.

---

## node-redis `defineScript`

Scripts live in `src/redis/lua/` and register at connect:

```typescript
createClient({ url, scripts: redisScripts })
```

node-redis:

1. Computes **SHA1** of each script  
2. Sends **`SCRIPT LOAD`** on connect  
3. Calls via **`EVALSHA`** automatically (`client.rateLimitConsume(...)`)

**Repository:** `src/repositories/url-lua-repository.ts`  
**Endpoint:** `GET /lua/scripts` — lists script names + SHA1 hashes  

---

## Example

```bash
curl -s http://127.0.0.1:3000/lua/scripts | jq

curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/lua","ownerId":"dev"}' | jq
# All four keys created in one script — url, meta, user set, leaderboard
```

```redis
# After SCRIPT LOAD (node-redis does this at connect)
127.0.0.1:6379> EVALSHA <sha1> 1 rate-limit:create:{hash}:489234 60
(integer) 1
127.0.0.1:6379> TTL rate-limit:create:{hash}:489234
(integer) 60
```

---

## What is still not in Lua

| Path | Why |
|------|-----|
| Redirect side effects | Pipeline (Phase 10) is enough for throughput |
| Delete URL | WATCH + MULTI works; Lua optional |
| Full redirect in one script | Pub/Sub + Stream + List — possible but heavy; kept separate for teaching |

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Pessimistic lock on hot URL edits? | Phase 12 |
| Script cache flush (`SCRIPT FLUSH`)? | Production ops / Phase 15 |
| Cluster key slot constraints? | Hash tags already in keys |

---

## What's next

**Phase 13** — Specialized Redis types (Bitmap / HyperLogLog / Geo).

See [README.md](../README.md).


---

# Phase 12 — Distributed locks (`SET NX EX`)

**Status:** Implemented  
**Redis structure:** String — `lock:url:{code}` (unique token value + TTL)

---

## Goal

Serialize **mutating operations** on the same URL when conflicts are likely — **pessimistic locking** vs Phase 9’s optimistic `WATCH`.

Phase 11 opened: “Pessimistic lock on hot URL edits?” Phase 12 adds it for **PATCH meta** and **DELETE**.

---

## Optimistic vs pessimistic (recap)

| | Phase 9 `WATCH` | Phase 12 lock |
|--|-----------------|---------------|
| Strategy | Hope no conflict; retry on `EXEC` null | Block until lock acquired or fail fast |
| Acquire | No lock key | `SET lock:… token NX EX` |
| Hot key cost | Retry storms | 409 Conflict if held |
| Best for | Delete cleanup (rare conflict) | Meta update / explicit serialization |

---

## Lock pattern

### Acquire

```redis
SET lock:url:{code} <uuid-token> NX EX 10
```

- **NX** — only if not already locked  
- **EX 10** — auto-expire if holder crashes (avoid deadlocks)  
- **Token** — unique per holder (UUID)

### Release (safe)

Never `DEL` blindly — another client may have acquired after your TTL expired.

**Lua `releaseLock`:**

```lua
if redis.call('GET', KEYS[1]) == ARGV[1] then
  return redis.call('DEL', KEYS[1])
else
  return 0
end
```

Only the token owner deletes the lock.

---

## What we built

| Operation | Flow |
|-----------|------|
| `PATCH /urls/:code/meta` | acquire → update hash → release (`finally`) |
| `DELETE /urls/:code` | acquire → Phase 9 delete txn → release |
| `GET /urls/:code/lock` | `GET` + `TTL` on lock key (status only) |

**409 Conflict** when lock cannot be acquired (`resource_locked`).

**Repository:** `src/repositories/url-lock-repository.ts`  
**Lua:** `src/redis/lua/release-lock.ts`

---

## Example

```bash
CODE=...  # from POST /urls

curl -s "http://127.0.0.1:3000/urls/$CODE/lock" | jq
# → { "locked": false, "ttlSeconds": -2 }

curl -s -X PATCH "http://127.0.0.1:3000/urls/$CODE/meta" \
  -H 'content-type: application/json' \
  -d '{"isPrivate":true}' | jq
```

```redis
127.0.0.1:6379> SET lock:url:{abc12345} 550e8400-e29b-41d4-a716-446655440000 NX EX 10
OK
127.0.0.1:6379> GET lock:url:{abc12345}
"550e8400-e29b-41d4-a716-446655440000"
127.0.0.1:6379> TTL lock:url:{abc12345}
(integer) 8
```

Simulate contention — hold lock in redis-cli, then PATCH → **409**.

---

## Mistakes to avoid

| Mistake | Fix |
|---------|-----|
| `DEL` without checking token | Lua compare-and-del |
| Lock with no TTL | Always `EX` — crashed process must not lock forever |
| Same lock for entire app | Scope per resource (`lock:url:{code}`) |
| Lock for every read | Only mutations that must serialize |

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Redlock / multi-master locks? | Advanced pattern — out of scope |
| Lock + redirect hot path? | Usually unnecessary; rate limit + atomic counters suffice |
| Bitmap / HLL analytics? | Phase 13 |

---

## What's next

**Phase 13** — Specialized Redis types (Bitmap / HyperLogLog / Geo).

See [README.md](../README.md).


---

# Phase 13 — Specialized types (Bitmap / HyperLogLog / Geo)

**Status:** Implemented  
**Redis structures:** Bitmap `bitmap:daily-clicks:{date}`, HyperLogLog `hll:unique-visitors:{code}`, Geo `geo:url-origins`

---

## Goal

Use Redis structures optimized for **approximate analytics** and **location queries** — not every metric needs a full Hash or Stream row.

Phase 12 opened: “Bitmap / HLL analytics?” Phase 13 adds them on the redirect path.

---

## Why these structures?

| Structure | Question it answers | Trade-off |
|-----------|---------------------|-----------|
| **Bitmap** | How many distinct IP-hash buckets clicked today? | Fixed slots (65k); hash collisions possible |
| **HyperLogLog** | ~How many unique visitors per URL? | Probabilistic (~0.81% error); tiny memory |
| **Geo** | Which URLs were created near this point? | Requires lat/lon on create; stored in sorted set |

---

## What we built

| Key | Commands | When |
|-----|----------|------|
| `bitmap:daily-clicks:{YYYY-MM-DD}` | `SETBIT`, `BITCOUNT`, `EXPIRE` | Each redirect (IP hash → bit offset) |
| `hll:unique-visitors:{code}` | `PFADD`, `PFCOUNT` | Each redirect (IP hash as element) |
| `geo:url-origins` | `GEOADD`, `GEORADIUS`, `ZREM` | Optional on `POST /urls`; removed on delete |

**Repository:** `src/repositories/specialized-analytics-repository.ts`

**Endpoints:**

- `GET /analytics/daily-clicks?date=YYYY-MM-DD`
- `GET /analytics/urls/:code/unique-visitors`
- `GET /analytics/geo/nearby?longitude=&latitude=&radiusKm=`

**Create URL extension:** optional `latitude` + `longitude` (both required together).

---

## Example

```bash
curl -s -X POST http://127.0.0.1:3000/urls \
  -H 'content-type: application/json' \
  -d '{"url":"https://example.com/sf","latitude":37.7749,"longitude":-122.4194}' | jq

CODE=...  # from response

curl -s "http://127.0.0.1:3000/$CODE" -H 'x-forwarded-for: 203.0.113.1' -o /dev/null -w '%{http_code}\n'

curl -s "http://127.0.0.1:3000/analytics/daily-clicks" | jq
curl -s "http://127.0.0.1:3000/analytics/urls/$CODE/unique-visitors" | jq
curl -s "http://127.0.0.1:3000/analytics/geo/nearby?latitude=37.77&longitude=-122.42&radiusKm=50" | jq
```

```redis
127.0.0.1:6379> BITCOUNT bitmap:daily-clicks:{2026-07-19}
(integer) 1
127.0.0.1:6379> PFCOUNT hll:unique-visitors:{abc12345}
(integer) 1
127.0.0.1:6379> GEORADIUS geo:url-origins -122.4194 37.7749 50 km WITHDIST WITHCOORD
```

---

## Mistakes to avoid

| Mistake | Fix |
|---------|-----|
| Using Bitmap for exact unique counts | Use HyperLogLog for cardinality |
| Expecting HLL to be exact | Document as estimate; use Sets only if you need precision |
| GEOADD without removing on delete | `ZREM` in delete flow |
| Huge bitmap with no TTL | 8-day `EXPIRE` on daily bitmap keys |

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| Cache hot URL lookups? | Phase 14 |
| Production INFO / readiness? | Phase 15 |

---

## What's next

**Phase 14** — Cache-aside for `GET /urls/:code`.

See [README.md](../README.md).


---

# Phase 14 — Cache-aside (URL record)

**Status:** Implemented  
**Redis structure:** String `cache:url-record:{code}` (JSON + TTL)

---

## Goal

Reduce repeated **read amplification** on hot codes: `GET url` + `TTL` + `HGETALL` on every lookup becomes one `GET` when cached.

Phase 13 opened: “Cache hot URL lookups?” Phase 14 adds cache-aside for the assembled `UrlRecord`.

---

## Cache-aside pattern

```
read:
  1. GET cache:key
  2. on miss → load from Redis (pipeline) → SET cache:key EX 60
  3. return record

write (update/delete):
  invalidate cache:key (DEL)
```

**Why invalidate on write, not update?** Simpler correctness — meta PATCH and DELETE already touch authoritative keys; stale JSON is worse than a cache miss.

---

## What we built

| Operation | Cache behavior |
|-----------|----------------|
| `GET /urls/:code` | Read-through: miss → pipeline lookup → `SET` with 60s TTL |
| `PATCH /urls/:code/meta` | `DEL` cache after successful update |
| `DELETE /urls/:code` | `DEL` cache after successful delete |

**Repository:** `src/repositories/url-cache-repository.ts`  
**Default TTL:** 60 seconds (`DEFAULT_URL_RECORD_CACHE_TTL_SECONDS`)

**Endpoint:** `GET /cache/urls/:code/status` — `{ cached, ttlSeconds }` for teaching/debug.

**Not cached:** Redirect path (`GET /:code`) — still uses pipeline directly for lowest latency on write-heavy hot links.

---

## Example

```bash
CODE=...  # from POST /urls

curl -s "http://127.0.0.1:3000/cache/urls/$CODE/status" | jq
# → { "cached": false, "ttlSeconds": -2 }

curl -s "http://127.0.0.1:3000/urls/$CODE" | jq

curl -s "http://127.0.0.1:3000/cache/urls/$CODE/status" | jq
# → { "cached": true, "ttlSeconds": 58 }
```

```redis
127.0.0.1:6379> GET cache:url-record:{abc12345}
"{\"code\":\"abc12345\",\"originalUrl\":\"...\", ...}"
127.0.0.1:6379> TTL cache:url-record:{abc12345}
(integer) 54
```

---

## Mistakes to avoid

| Mistake | Fix |
|---------|-----|
| Caching without TTL | Always `EX` — bounded staleness |
| Updating cache on every redirect | Redirect changes `clickCount`; lookup cache is short-TTL read path only |
| Caching 404s | Only cache successful records |
| Invalidating before write completes | Invalidate after authoritative update succeeds |

---

## Open questions this phase opened

| Question | Addressed in |
|----------|--------------|
| How do we observe Redis in production? | Phase 15 |

---

## What's next

**Phase 15** — Ops readiness, `INFO`, keyspace scan summary.

See [README.md](../README.md).


---

# Phase 15 — Production readiness (ops & tuning)

**Status:** Implemented  
**Redis commands:** `INFO`, `PING`, `SCAN` (via existing helper)

---

## Goal

Expose **operational visibility** beyond `/health`: readiness probes, memory/server stats, and safe keyspace inspection for debugging.

Phase 14 opened: “How do we observe Redis in production?” Phase 15 adds ops endpoints without turning the API into an admin console.

---

## Readiness vs liveness

| Endpoint | Purpose |
|----------|---------|
| `/health` | Liveness — is the process up and can it reach Redis? |
| `/ops/readiness` | Readiness — ping OK **and** memory under a soft limit (512 MB) |

Kubernetes pattern: liveness restarts the pod; readiness removes it from load balancing when degraded.

---

## What we built

| Endpoint | Returns |
|----------|---------|
| `GET /ops/readiness` | `status`, `redis`, `checks.ping`, `checks.memoryUnderLimit`, optional `info` |
| `GET /ops/redis-info` | Version, uptime, clients, `used_memory_human`, `db0` key estimate |
| `GET /ops/keyspace?prefix=` | `SCAN` summary — key count + top pattern buckets |

**Repository:** `src/repositories/ops-repository.ts`

**Keyspace scan:** Uses project `scanKeys` helper (never `KEYS *` in production paths).

---

## Example

```bash
curl -s http://127.0.0.1:3000/ops/readiness | jq
curl -s http://127.0.0.1:3000/ops/redis-info | jq
curl -s 'http://127.0.0.1:3000/ops/keyspace?prefix=url:' | jq
```

```redis
127.0.0.1:6379> INFO memory
used_memory_human:1.02M
127.0.0.1:6379> INFO server
redis_version:7.2.4
uptime_in_seconds:86400
```

---

## Mistakes to avoid

| Mistake | Fix |
|---------|-----|
| `KEYS *` in production | `SCAN` with cursor + match |
| Exposing raw full `INFO` publicly | Summarize fields; gate behind auth in real deployments |
| Readiness = only ping | Add dependency checks (memory, replication lag in real systems) |
| Unbounded keyspace scan | Cap pattern buckets; use prefix filter |

---

## Project complete

Phases **0–15** are implemented. The service now covers:

- Core CRUD + analytics + notifications + rate limits  
- Consistency (MULTI/WATCH, Lua, locks)  
- Throughput (pipelining)  
- Specialized structures + caching + ops  

Use [QUESTIONNAIRE.md](./QUESTIONNAIRE.md) and [DECISIONS.md](./DECISIONS.md) for design review.

---

## What's next

Extend on your own: Redis Cluster, Redlock, TLS, ACL users, Prometheus exporter, or a real frontend.

See [README.md](../README.md).
