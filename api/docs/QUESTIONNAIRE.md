# Questionnaire

Design questionnaire — questions about the system's design and Redis usage, with concise answers, organized by phase.

---

## Phase 0 — Connection and setup

### 1. Why should an application reuse one Redis connection instead of opening a new connection per HTTP request?

Each new connection pays for a TCP handshake, optional TLS, authentication, and Redis client setup. Under traffic, per-request connections waste file descriptors, add latency to every request, and can hit Redis `maxclients` limits. A long-lived client reused across requests amortizes that cost and matches how Redis is designed to be used.

### 2. Why is `127.0.0.1` often used instead of `localhost` for local Redis on macOS?

`localhost` may resolve to IPv6 (`::1`) first. If Redis listens on IPv4 only, the client can fail or retry before connecting. `127.0.0.1` forces IPv4 and avoids that ambiguity.

### 3. What does `PING` prove, and what does it **not** prove?

`PING` proves the Redis server is reachable and responding on the open connection. It does **not** prove business data is correct, memory is healthy, replication is caught up, or your application logic is working.

---

## Phase 1 — URL mapping with Strings

### 1. Why is `SET key value NX` better than `GET` followed by `SET` for short-code creation under concurrency?

`GET` then `SET` is two separate commands with a race window. Two clients can both see an empty key and both write different values — last writer wins. `SET NX` is atomic: only one client succeeds when the key is absent. Failed attempts get `(nil)` and can retry with a new code.

### 2. What does Redis return for `TTL key` when the key does not exist vs when it exists without expiration?

| `TTL` result | Meaning |
|---|---|
| `-2` | Key does not exist (or already expired) |
| `-1` | Key exists but has no expiration |
| positive integer | Seconds remaining before expiry |

### 3. When would you choose a Hash over a String for URL data, and what problem appears when they have separate TTLs?

Use a **String** when the value is one blob — here, the original URL for O(1) lookup. Use a **Hash** when one entity has multiple fields that change independently — metadata like `clickCount`.

When URL and metadata live in separate keys, **TTL is per key**. If only one key expires, you get orphaned metadata or ghost URLs. Keeping lifetimes aligned requires explicit policy — ideally atomic multi-key writes in a transaction or Lua script.

---

## Phase 2 — Metadata with Hashes

### 1. Why is a Hash better than a JSON string for click counts under concurrent redirects?

With a JSON string you must `GET`, parse, increment, serialize, and `SET` — three steps with races between them. Two concurrent redirects can read the same count and both write `N+1` instead of `N+2`. `HINCRBY` is a single atomic command on the server; Redis serializes concurrent increments correctly.

### 2. What happens if `url:{code}` expires but `url:{code}:meta` does not?

The redirect path fails: `GET url:{code}` returns `(nil)`, so users see 404. But `url:{code}:meta` may still exist with stale metadata — an **orphaned hash**. Analytics, ownership checks, or audits can report data for a URL that no longer resolves. Cleanup jobs or matched TTL policy are needed.

### 3. When would you choose `HMGET` over `HGETALL`?

Use **`HGETALL`** when you need every field — e.g. full detail for `GET /urls/:code`.

Use **`HMGET`** when you only need a subset — e.g. just `ownerId` and `clickCount` for a list view. It sends less data over the network and avoids parsing fields you do not use. For tiny hashes the difference is small; for large hashes or hot paths it matters.

---

## Bonus — from Phase 2 exercises

### 4. Does `HSET` on a Hash reset the key's TTL?

No. TTL belongs to the **key**, not individual hash fields. Updating fields with `HSET` or `HINCRBY` does not clear expiration. That differs from `SET` on a string key, which replaces the value and by default removes TTL unless you pass `KEEPTTL` or reapply `EXPIRE`.

Our `PATCH /urls/:code/meta` still reads TTL and reapplies `EXPIRE` when TTL > 0 to demonstrate the explicit sync pattern used when an operation might affect lifetime.

### 5. Why must `SCAN` loop until the cursor returns to `0`?

Each `SCAN` call returns only a **batch** of keys plus a cursor for the next batch. The cursor is Redis's progress marker over its internal hash table. A single call does not guarantee all matching keys. You keep scanning until the cursor is `0`, which means the full iteration completed.

### 6. Why is `KEYS *` unsafe in production but `SCAN` is acceptable?

`KEYS` blocks Redis while it scans the entire keyspace in one go — latency spikes for all clients on large databases. `SCAN` is incremental: each call does a small amount of work and yields, so it is suitable for admin tools, audits, and test cleanup when used with reasonable `COUNT` values.

---

## Quick command cheat sheet

| Goal | Command |
|---|---|
| Health check | `PING` |
| Create URL if absent | `SET url:{code} <url> NX` |
| Create with expiry | `SET url:{code} <url> EX 3600 NX` |
| Resolve URL | `GET url:{code}` |
| Check TTL | `TTL url:{code}` |
| Write metadata | `HSET url:{code}:meta ownerId user-1 clickCount 0` |
| Atomic click increment | `HINCRBY url:{code}:meta clickCount 1` |
| Read subset of meta | `HMGET url:{code}:meta ownerId clickCount` |
| Safe key iteration | `SCAN 0 MATCH url:{*} COUNT 100` |
| Record recent visit | `LPUSH url:{code}:recent-visits <json>` then `LTRIM 0 99` |
| Read recent visits | `LRANGE url:{code}:recent-visits 0 99` |

---

## Phase 3 — User ownership with Sets

### 1. Why is a Redis Set a good fit for `user:{userId}:urls`?

Sets store unique members with O(1) add/remove/test operations. Each short code should appear at most once per user. `SADD` ignores duplicates; `SISMEMBER` checks ownership in constant time. A List would allow duplicates and require O(n) scans for membership.

### 2. Why are Sets a poor choice when you need insertion order or ranking?

Sets are unordered. Redis does not guarantee SMEMBERS order across calls. For chronological lists use Lists; for ranked data use Sorted Sets.

### 3. What stale data problem appears when URL keys expire but ownership Sets do not?

When `url:{code}` expires by TTL, the code may remain in `user:{userId}:urls`. Listing user URLs can return codes that 404 on redirect. Fixes include SREM on expiry events, lazy filtering at read time, or a background cleanup worker.

---

## Phase 4 — Recent visits with Lists

### 1. Why use LPUSH + LTRIM instead of an unbounded list?

`LPUSH` alone grows forever on a viral URL — Redis memory blows up. `LTRIM 0 99` immediately after push keeps only the latest 100 entries. Bounded memory, predictable cost per URL.

### 2. Why is a List a bad choice for a reliable job queue?

`LPOP`/`BRPOP` removes the item destructively. If the worker crashes after pop, the job is gone with no retry or acknowledgement. Streams + consumer groups (Phase 6) add persistence and at-least-once processing.

### 3. When would you use RPUSH + BRPOP instead of LPUSH?

When you need FIFO queue semantics — oldest task first. Phase 4 wants **recent** visits (newest first), so `LPUSH` + `LRANGE` from index 0 is the natural fit.

---

## Phase 5 — Leaderboard with Sorted Sets

### 1. Why use a Sorted Set instead of sorting Hash clickCount values in the app?

Global top-N requires every URL's score. With Hashes you'd SCAN all `url:*:meta`, read `clickCount`, sort in memory — O(N) keys and CPU per request. A Sorted Set keeps members ordered by score; `ZREVRANGE 0 9` is O(log N + 10).

### 2. What is the difference between ZRANK and ZREVRANK?

Both return a 0-based index. `ZRANK` orders lowest score first (ascending). `ZREVRANK` orders highest score first — use this for leaderboards where rank 0 is the top URL.

### 3. Why might leaderboard scores disagree with `url:{code}:meta clickCount`?

**Before Phase 9:** separate `HINCRBY` and `ZINCRBY` could drift on partial failure. **After Phase 9:** redirect uses `MULTI`/`EXEC` so both update atomically — use `GET /urls/:code/counters` to verify `inSync: true`. Stale ZSET members can still appear if a URL expires by TTL without an explicit delete.

### Quick command recap (Phase 5)

| Task | Command |
|------|---------|
| Add URL to board | `ZADD leaderboard:urls 0 {code}` |
| Increment clicks | `ZINCRBY leaderboard:urls 1 {code}` |
| Top 10 by clicks | `ZREVRANGE leaderboard:urls 0 9 WITHSCORES` |
| Rank of one URL | `ZREVRANK leaderboard:urls {code}` |
| Score of one URL | `ZSCORE leaderboard:urls {code}` |
| URLs with ≥ N clicks | `ZRANGEBYSCORE leaderboard:urls N +inf` |
| Remove on delete | `ZREM leaderboard:urls {code}` |

---

## Phase 6 — Click analytics with Streams

### 1. Why use a Stream instead of the Phase 4 recent-visits List?

The List is per-URL, capped at 100, and deleted with the URL — fine for a “recent activity” UI. Streams are append-only, globally aggregated, ID-timestamped, and support consumer groups with acknowledgements for reliable background processing.

### 2. What is the difference between XREAD and XREADGROUP?

`XREAD` reads entries by ID for any client — no delivery tracking. `XREADGROUP` assigns entries to a consumer in a group, keeps a pending list until `XACK`, and enables at-least-once processing if a worker crashes mid-job.

### 3. Why approximate MAXLEN (`~`) on XADD?

Exact maxlen trims on every add (more CPU). Approximate trim (`MAXLEN ~ 10000`) lets Redis batch trimming — slightly more than 10k entries briefly, but much cheaper under high write volume.

### Quick command recap (Phase 6)

| Task | Command |
|------|---------|
| Log click | `XADD stream:click-events * code … timestamp …` |
| Count events | `XLEN stream:click-events` |
| Latest events | `XREVRANGE stream:click-events + - COUNT 20` |
| Create worker group | `XGROUP CREATE stream:click-events click-analytics 0 MKSTREAM` |
| Worker read batch | `XREADGROUP GROUP click-analytics worker-1 COUNT 10 STREAMS stream:click-events >` |
| Ack processed | `XACK stream:click-events click-analytics {id}` |

---

## Phase 7 — Real-time notifications with Pub/Sub

### 1. Why use Pub/Sub when Phase 6 Streams already log clicks?

Streams persist and support consumer groups — great for replay and workers. Pub/Sub delivers **immediately** to online subscribers with no storage overhead. If nobody is listening, the message is gone — by design.

### 2. Why does the subscriber need a duplicate Redis connection?

`SUBSCRIBE` puts a connection into a special mode where only subscription commands work. The main app connection must keep doing `GET`, `PUBLISH`, `XADD`, etc., so listeners use `duplicate().connect()`.

### 3. What happens if no client is subscribed when a click occurs?

`PUBLISH` returns `(integer) 0` — the message is dropped. The click is still recorded in the Stream, Hash clickCount, List, and ZSET. Pub/Sub is best-effort real-time, not durable storage.

### Quick command recap (Phase 7)

| Task | Command |
|------|---------|
| Notify listeners | `PUBLISH notifications:clicks {json}` |
| Listen (CLI) | `SUBSCRIBE notifications:url:{code}` |
| Count listeners | `PUBSUB NUMSUB notifications:user:{userId}` |
| Stop listening | `UNSUBSCRIBE notifications:clicks` |

---

## Phase 8 — Rate limiting with String counters

### 1. Why use INCR instead of GET-then-SET for rate limiting?

Two requests arriving at the same time can both read count=5, both write 6, and you allowed 11 requests when limit was 10. `INCR` runs atomically on the Redis server — no lost increments.

### 2. Why set EXPIRE only when count === 1 after INCR?

The first request in a new window creates the key via `INCR` (from 0 to 1). That is the right moment to attach TTL = window length. Later requests only bump the counter; TTL keeps counting down.

### 3. What is the fixed-window boundary problem?

With a 60s / 10-request limit, a client can send 10 requests at 0:59 and 10 more at 1:00 — 20 in two seconds. Sliding windows or token buckets smooth this; fixed window is simpler to implement and explain.

### Quick command recap (Phase 8)

| Task | Command |
|------|---------|
| Count a request | `INCR rate-limit:redirect:{hash}:{window}` |
| Start window TTL | `EXPIRE key 60` (on first INCR) |
| Peek without consuming | `GET rate-limit:create:{hash}:{window}` |
| Check TTL remaining | `TTL rate-limit:redirect:{hash}:{window}` |

---

## Phase 9 — Multi-key consistency (Transactions)

### 1. What is the difference between MULTI/EXEC and a Lua script?

Both run atomically on the server during execution. **MULTI/EXEC** queues plain Redis commands — no branching, no conditionals inside the block. **Lua** (Phase 11) can read a value, decide, and write in one script — needed for `SET NX` + follow-up logic.

### 2. What does “atomic” mean in a Redis transaction?

During `EXEC`, no other client's commands interleave with yours. It does **not** mean “all-or-nothing on error” like SQL — if one command in the queue fails (e.g. wrong type), earlier commands in the same `EXEC` are **still applied**. There is no rollback.

### 3. When do you use WATCH (optimistic locking)?

When you **read** state, then **write** based on that read, and another client might change the key in between. Pattern: `WATCH` → read → `MULTI` → writes → `EXEC`. If a watched key changed, `EXEC` returns `null` — retry the whole sequence. We use it on delete so we do not run a stale multi-key cleanup after TTL expiry or a concurrent delete.

### 4. Why doesn't redirect use WATCH?

Redirect counters always increment — no “read balance, then maybe debit” decision. `MULTI` → `HINCRBY` / `HSET` / `ZINCRBY` → `EXEC` is enough. WATCH is for conditional read-modify-write, not for unconditional updates.

### 5. Does MULTI make redirect side effects fully atomic?

Only the **counter bundle** (meta hash + leaderboard ZSET). Visits list, stream, pub/sub, and rate limit still run as separate commands — acceptable for teaching; Phase 11 Lua could bundle more if required.

### Quick command recap (Phase 9)

| Task | Pattern |
|------|---------|
| Atomic increment meta + leaderboard | `MULTI` → `HINCRBY` → `HSET` → `ZINCRBY` → `EXEC` |
| Atomic delete all URL keys | `WATCH url:{code}` → read owner → `MULTI` → `DEL`×3 → `ZREM` → `SREM` → `EXEC` |
| Abort optimistic lock | `EXEC` returns `null` — retry or `DISCARD` |
| Check counter drift | `HGET` clickCount vs `ZSCORE` — or `GET /urls/:code/counters` |

---

## Phase 10 — Pipelining

### 1. What is the difference between pipelining and MULTI/EXEC?

**Pipelining** batches commands for fewer round trips — commands can interleave with other clients. **MULTI/EXEC** runs a block atomically. Use pipeline for speed; use transactions for invariants.

### 2. When would pipelining give wrong results?

If command B depends on the result of command A and another client could change keys between them — unless you use WATCH or Lua. Example: read balance then debit — pipeline alone is unsafe; transaction or script is required.

### 3. How many round trips does a redirect use after Phase 10?

Roughly three batches: (1) pipelined lookup `GET`+`TTL`+`HGETALL`, (2) transactional counter increment, (3) pipelined side effects `LPUSH`/`XADD`/`PUBLISH`×3. Rate limit `INCR` runs before the handler — separate trip.

### Quick command recap (Phase 10)

| Task | Pattern |
|------|---------|
| Batch read URL + meta | `multi().get().ttl().hGetAll().execAsPipeline()` |
| Batch side effects | `multi().lPush().lTrim().xAdd().publish()….execAsPipeline()` |
| Batch EXISTS | `multi().exists()×N.execAsPipeline()` |
| node-redis API | `.execAsPipeline()` not Redis `MULTI` on the wire |

---

## Phase 11 — Lua scripts

### 1. When do you use Lua instead of MULTI/EXEC?

When the operation needs **conditionals** or **read-then-write** in one atomic step — e.g. `if redis.call('SET', key, val, 'NX') then … else return 0 end`, or `if count == 1 then EXPIRE end`. MULTI cannot branch; WATCH + retry is clunkier for create-if-absent spanning many keys.

### 2. What is the difference between EVAL and EVALSHA?

`EVAL` sends the full script source every call. `EVALSHA` sends only the SHA1 hash after the script was cached with `SCRIPT LOAD`. Same atomicity; EVALSHA is smaller on the wire.

### 3. Are Lua scripts atomic?

Yes — Redis runs the entire script without interleaving other commands. Unlike MULTI, you can use `if/else`, loops, and return early. Still not SQL rollback: if your script calls commands that error, handle it in Lua.

### Quick command recap (Phase 11)

| Task | Approach |
|------|----------|
| Atomic create URL | `createUrlAtomic` Lua — SET NX + HSET + SADD + ZADD |
| Atomic rate limit hit | `rateLimitConsume` Lua — INCR + EXPIRE if first |
| List script hashes | `GET /lua/scripts` |
| node-redis registration | `defineScript` + `createClient({ scripts })` |

---

## Phase 12 — Distributed locks

### 1. Why not use WATCH for meta updates?

`WATCH` is optimistic — good when conflicts are rare and retry is cheap. For explicit “only one writer at a time” semantics, pessimistic `SET NX EX` fails fast with 409 instead of retry loops.

### 2. Why store a token in the lock value?

So release is safe: only the holder whose token matches can delete the key (Lua compare-and-del). Prevents deleting another process’s lock after your TTL expired.

### 3. Why must locks have TTL?

If the API crashes after acquire and before release, a lock without TTL never clears. TTL bounds worst-case exclusion to a few seconds.

### Quick command recap (Phase 12)

| Task | Command |
|------|---------|
| Acquire lock | `SET lock:url:{code} {uuid} NX EX 10` |
| Check lock | `GET lock:url:{code}` + `TTL` |
| Safe release | `releaseLock` Lua — delete if token matches |
| Contention response | HTTP 409 `resource_locked` |

---

## Phase 13 — Bitmap / HyperLogLog / Geo

### 1. When would you use a Bitmap vs HyperLogLog?

Bitmaps answer “which slots are set?” and give exact bit counts for a fixed universe (here, 65k IP-hash buckets per day). HyperLogLog estimates **cardinality** (unique count) in tiny memory — use HLL when you need “~how many uniques?” not “which ones?”.

### 2. Why not store every visitor IP in a Set?

Exact unique tracking with Sets is O(unique visitors) memory. HLL trades precision for fixed ~12 KB per URL — fine for analytics dashboards, wrong for compliance-grade audit.

### 3. How does GEOADD relate to sorted sets?

Redis Geo is stored in a ZSET with geohash-encoded scores. `GEORADIUS` queries members near a point — we store short codes as members with optional lat/lon on create.

### Quick command recap (Phase 13)

| Task | Command |
|------|---------|
| Daily activity buckets | `SETBIT bitmap:daily-clicks:{date} offset 1` |
| Count active buckets | `BITCOUNT bitmap:daily-clicks:{date}` |
| Unique visitors (est.) | `PFADD` / `PFCOUNT` on `hll:unique-visitors:{code}` |
| Nearby URLs | `GEOADD` + `GEORADIUS geo:url-origins … km` |

---

## Phase 14 — Cache-aside

### 1. What is cache-aside?

Application code owns the cache: read cache first; on miss load from DB/Redis and populate; on write update authoritative store then invalidate cache.

### 2. Why invalidate instead of updating the cache on PATCH?

Simpler correctness — one source of truth (hash + string keys). Stale JSON with wrong `isPrivate` or `clickCount` is worse than a miss.

### 3. Why cache lookups but not redirects?

Redirects are write-heavy (counters, streams, pub/sub). Lookup API is read-heavy — classic cache-aside target.

### Quick command recap (Phase 14)

| Task | Command |
|------|---------|
| Populate cache | `SET cache:url-record:{code} {json} EX 60` |
| Cache hit | `GET cache:url-record:{code}` |
| Invalidate | `DEL cache:url-record:{code}` |

---

## Phase 15 — Ops

### 1. Liveness vs readiness?

**Liveness** (`/health`): process running and Redis reachable — restart if dead. **Readiness** (`/ops/readiness`): can this instance serve traffic? (memory OK, dependencies up).

### 2. Why avoid KEYS * in production?

`KEYS` blocks Redis while scanning the entire keyspace. `SCAN` is cursor-based and incremental — safe for ops tooling.

### 3. What would you add for real production?

ACL users, TLS, replication lag checks, Prometheus exporter, slowlog monitoring, maxmemory policy tuning, alerts on evictions.

### Quick command recap (Phase 15)

| Task | Command |
|------|---------|
| Readiness ping | `PING` |
| Server stats | `INFO memory`, `INFO server` |
| Safe key browse | `SCAN` with `MATCH prefix*` |

