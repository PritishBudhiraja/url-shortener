# Decisions

Important trade-offs recorded as the project evolves.

---

## Phase 0

### One shared Redis connection per process

**Decision**

Create a single Redis client at startup and reuse it for all requests.

**Why**

Opening a TCP connection and performing the Redis handshake on every HTTP request adds latency, wastes file descriptors, and increases failure modes under load.

**Alternatives considered**

- One connection per request → simple but expensive and slow
- Connection pool → useful at very high concurrency, but unnecessary for this learning project in early phases

**Trade-off**

A single connection can become a throughput bottleneck in extreme cases. For this API, clarity beats premature pooling.

---

### Host app locally, run Redis in Docker

**Decision**

Phase 0 runs the Node.js app on the host and Redis/RedisInsight in Docker Compose.

**Why**

Fast edit/test cycles are easier when the app is not containerized yet. Redis still behaves like a real external dependency.

**Important networking rule**

- From your laptop: `redis://localhost:6379`
- From another Docker service: `redis://redis:6379`

`127.0.0.1` inside a container refers to that container itself, not your host and not the Redis container.

---

### Strict environment validation with Zod

**Decision**

Fail fast at startup if `REDIS_URL`, `PORT`, or log settings are invalid.

**Why**

Misconfigured Redis URLs are easier to diagnose before the server starts accepting traffic.

---

### Health endpoint checks Redis with PING

**Decision**

`/health` returns `200` only when Redis responds with `PONG`.

**Why**

This project is Redis-first. A healthy HTTP process with an unreachable Redis is not useful for later phases.

**Trade-off**

The endpoint becomes a dependency check, not a pure liveness probe. In production you often split `/health/live` and `/health/ready`.

---

### Test cleanup uses SCAN, not KEYS

**Decision**

Integration tests delete their own prefixed keys using `SCAN`.

**Why**

`KEYS *` blocks Redis and is unsafe in production. Learning good habits early matters.

---

### Use 127.0.0.1 instead of localhost in REDIS_URL

**Decision**

Default `REDIS_URL` uses `redis://127.0.0.1:6379`.

**Why**

On macOS, `localhost` can resolve to IPv6 (`::1`) first. If Redis is listening on IPv4 only, Node clients may fail or retry before connecting.

**Trade-off**

Hard-coding `127.0.0.1` is less portable in exotic network setups, but clearer for local development.

---

**Decision**

Use explicit image tags in `docker-compose.yml`.

**Why**

Reproducible environments beat surprise upgrades during a learning project.

---

## Phase 1

### Redis String for URL mapping

**Decision**

Store each short URL as `url:{code}` → original URL using a Redis String.

**Why**

This is a direct key/value lookup. Resolving a short code is one `GET` with `O(1)` time complexity.

**Alternatives considered**

- **Hash** → better when one key has many fields; overkill for a single URL string
- **JSON string** → adds parse/serialize cost with no benefit here
- **Set** → good for membership, not key/value lookup
- **Sorted Set** → good for ranking, not simple mapping

**Trade-off**

Strings are perfect for lookup, but they do not give you metadata fields without either extra keys or encoding everything into the value.

---

### Collision detection with `SET NX`

**Decision**

Generate a random code, then write with `SET key value NX`. Retry with a new code if Redis returns `(nil)`.

**Why**

Two app instances can generate the same code at the same time. `NX` makes creation atomic and prevents overwriting an existing mapping.

**Alternatives considered**

- `GET` then `SET` → race condition under concurrency
- Database unique index → valid in production, but this phase focuses on Redis primitives

**Trade-off**

Extremely unlikely collisions still require retry logic and a maximum attempt count.

---

### Attach expiration at write time with `SET EX`

**Decision**

When `expiresInSeconds` is provided, use `SET url:{code} <url> EX <seconds> NX`.

**Why**

Expiration belongs to the key itself in Redis. Combining `EX` with `SET` is atomic, so you never create a key and fail to attach TTL in a second command.

**Alternatives considered**

- `SET` followed by `EXPIRE` → non-atomic; the key could live forever if the app crashes between commands

**Trade-off**

TTL is per key. Later phases will need a strategy to keep related keys in sync.

---

### Repository module owns raw Redis commands

**Decision**

Keep `SET`, `GET`, `DEL`, `EXISTS`, and `TTL` inside `src/repositories/url-repository.ts`.

**Why**

Routes should stay thin. The repository makes the Redis learning visible without hiding commands behind generic abstractions.

**Trade-off**

More files than a single handler with inline Redis calls, but easier to test and reason about.

---

### Test key prefix injection

**Decision**

`buildApp({ keyPrefix })` prepends `test:{uuid}:` during integration tests.

**Why**

Tests must not pollute real dev keys or collide with each other, while production continues to use plain `url:{code}`.

**Trade-off**

Tests exercise slightly different key names than production, but the suffix structure stays identical.

---

## Phase 2

### Separate Hash for metadata instead of JSON string

**Decision**

Store metadata in `url:{code}:meta` as a Redis Hash, while keeping the original URL in `url:{code}` as a String.

**Why**

Hashes allow partial field updates such as `HINCRBY clickCount 1` without deserializing and rewriting a JSON blob.

**Alternatives considered**

- JSON string in one key → simple to read, expensive to update one field
- Single Hash containing both URL and metadata → couples lookup and metadata lifecycle awkwardly

**Trade-off**

Two keys must be managed together, especially around TTL and deletion.

---

### Mirror TTL onto metadata with EXPIRE

**Decision**

When a URL is created with `expiresInSeconds`, apply the same TTL to `url:{code}:meta` using `EXPIRE`.

**Why**

Redis TTL is per key. Without mirroring, the string could expire while metadata lives forever, or the reverse.

**Alternatives considered**

- Store everything in one key → avoids sync problem but weakens partial updates
- Transaction/Lua script → stronger atomicity, deferred to Phase 9

**Trade-off**

Creation is two steps (`HSET` then `EXPIRE`). A crash between them can leave metadata without TTL. Acceptable for this learning phase.

---

### Increment clicks on redirect with HINCRBY

**Decision**

Successful redirects atomically increment `clickCount` and update `updatedAt`.

**Why**

Concurrent redirects must not lose counts. `HINCRBY` is atomic; manual read-modify-write is not.

**Trade-off**

Redirect path now performs multiple Redis commands. Pipelining or scripting can optimize later.

---

## Phase 3

### Redis Set for per-user URL ownership

**Decision**

Track owned short codes in `user:{userId}:urls` using a Redis Set.

**Why**

Sets guarantee uniqueness, support O(1) membership checks with `SISMEMBER`, and allow listing with `SMEMBERS`. Adding/removing ownership maps directly to `SADD`/`SREM`.

**Alternatives considered**

- **List** → allows duplicates; membership checks are O(n)
- **Sorted Set** → useful when ordering by score matters; unnecessary here
- **Store only in hash meta** → can read `ownerId` per URL but cannot list all URLs for a user without scanning the keyspace

**Trade-off**

Sets are unordered. API sorts codes alphabetically for stable JSON responses.

---

### No TTL on ownership sets

**Decision**

Do not expire `user:{userId}:urls` keys automatically.

**Why**

The set is an index, not the source of truth for URL data. URL TTL still lives on `url:{code}`.

**Trade-off**

If a URL expires by TTL, its code may remain in the user's set until explicit cleanup. Phase 3 removes members on delete; lazy cleanup can come later.

---

### Set algebra via compare endpoint

**Decision**

Expose `SINTER`, `SUNION`, and `SDIFF` through `GET /users/:userId/urls/compare/:otherUserId`.

**Why**

Provides a manual way to learn set relationships without building a full collaboration feature.

**Trade-off**

Educational endpoint, not a production requirement for most URL shorteners.

---

## Phase 4

### List for bounded recent visits

**Decision**

Store recent redirects in `url:{code}:recent-visits` using `LPUSH` + `LTRIM 0 99`.

**Why**

Lists preserve order. `LPUSH` gives newest-first feed; `LTRIM` caps memory per viral URL.

**Alternatives considered**

- Stream → durable analytics (Phase 6), heavier for a simple “last 100” UI
- Sorted Set with timestamp scores → ranking pattern (Phase 5)
- Append to Hash → no natural timeline ordering

**Trade-off**

List entries are not a reliable event log. Crash after pop (if used as queue) loses data.

---

### Hash IP addresses before storage

**Decision**

Store `ipHash` (SHA-256 truncated) instead of raw IP in visit JSON.

**Why**

Reduces PII in Redis while keeping enough signal for rough duplicate detection.

**Trade-off**

Cannot recover original IP from hash.

---

### Mirror URL TTL on visit list after each redirect

**Decision**

When URL has TTL > 0, `EXPIRE` the recent-visits key to match remaining URL TTL on each visit.

**Why**

Avoid orphan list keys living forever after URL expires.

**Trade-off**

Another per-key TTL to keep aligned; Phase 9/Lua can bundle updates.

---

## Phase 5

### Sorted Set for global click leaderboard

**Decision**

Maintain `leaderboard:urls` as a single global Sorted Set: member = short code, score = click count.

**Why**

Sorted Sets give O(log N) rank and range queries. A Hash per URL cannot answer "top 10 globally" without scanning every URL key.

**Alternatives considered**

- Sort in app after reading all `clickCount` fields → O(N) SCAN + sort; does not scale
- Redis List of top URLs → wrong tool; no efficient rank-by-member
- Only Hash `clickCount` → fine for per-URL stats, not global ranking

**Trade-off**

Duplicate counter: `clickCount` in meta Hash and score in ZSET must stay in sync. Partial failure can drift until reconciliation.

---

### ZADD score 0 on create, ZINCRBY on redirect

**Decision**

`ZADD leaderboard:urls 0 {code}` at creation; `ZINCRBY` by 1 on each redirect (parallel to `HINCRBY`).

**Why**

New URLs appear on the leaderboard immediately (score 0). `ZINCRBY` is atomic under concurrent traffic.

**Trade-off**

Two Redis writes per redirect (meta + leaderboard). Phase 10 pipelining / Phase 11 Lua can batch.

---

### ZREM on delete, no TTL on leaderboard key

**Decision**

Remove member on explicit delete; do not set TTL on the global ZSET.

**Why**

One global key cannot inherit per-URL TTL. Expired URLs may leave stale ZSET members (same class of problem as stale Set entries).

**Trade-off**

Leaderboard may list codes that 404 — filter with `EXISTS url:{code}` at read time or run cleanup (Phase 9+).

---

### 1-based rank in API

**Decision**

Return `rank = ZREVRANK + 1` so rank 1 means highest score.

**Why**

Matches human-facing "第1名" / "#1" expectations.

**Trade-off**

Document clearly; Redis CLI returns 0-based ranks.

---

## Phase 6

### Stream for durable click analytics

**Decision**

Append every redirect to global `stream:click-events` via `XADD`, with approximate `MAXLEN ~ 10000`.

**Why**

Phase 4 List is bounded per-URL display cache — not durable, not global, deleted with URL. Streams provide append-only IDs, replay, and consumer groups for workers.

**Alternatives considered**

- Only List recent-visits → no cross-URL analytics, no ack/retry
- Pub/Sub (Phase 7) → fire-and-forget, no persistence
- Write to Postgres → out of scope for Redis learning path

**Trade-off**

Stream entries survive URL delete (audit vs GDPR). Approximate trim may briefly exceed cap.

---

### Consumer group `click-analytics`

**Decision**

Create group on first consume; workers use `XREADGROUP` + `XACK`.

**Why**

At-least-once delivery with pending tracking — Lists/`BRPOP` cannot ack or redeliver safely.

**Trade-off**

Must ack or pending list grows; duplicate processing possible without idempotent workers.

---

### Do not delete stream entries on URL delete

**Decision**

`DELETE /urls/:code` does not trim stream history for that code.

**Why**

Analytics/audit trail often outlives the short link. Filtering by `code` field at read time is enough for MVP.

**Trade-off**

Deleted URLs still appear in analytics queries unless filtered.

---

## Phase 7

### Pub/Sub for real-time click notifications

**Decision**

On redirect, `PUBLISH` JSON to three channels: global `notifications:clicks`, per-URL `notifications:url:{code}`, per-owner `notifications:user:{userId}`.

**Why**

Dashboards and owner UIs need **instant** push when a link is clicked. Streams are durable but require poll/consume — Pub/Sub is true fan-out to online listeners.

**Alternatives considered**

- Stream only → higher latency for live UI; better for workers
- WebSocket without Redis → doesn't scale across app instances without Pub/Sub backbone

**Trade-off**

Ephemeral — offline subscribers miss messages. Stream (Phase 6) remains source of truth for replay.

---

### Duplicate Redis connection for subscribers

**Decision**

SSE `/notifications/live` and CLI script use `getRedisClient().duplicate()` + `SUBSCRIBE`.

**Why**

A connection in subscriber mode cannot run normal commands (`GET`, `PUBLISH`, etc.).

**Trade-off**

Extra TCP connection per live listener — acceptable for teaching; pool/limit in production.

---

### Stream + Pub/Sub on same redirect

**Decision**

Keep both `XADD` (Phase 6) and `PUBLISH` (Phase 7) on redirect.

**Why**

Different jobs: Stream = durable analytics pipeline; Pub/Sub = ephemeral real-time UI.

**Trade-off**

Two writes per click; Phase 10 pipelining can batch.

---

## Phase 8

### String counter with INCR + EXPIRE for fixed-window limits

**Decision**

Key pattern `rate-limit:{scope}:{ipHash}:{windowId}`; `INCR` on each request; `EXPIRE` on first hit in window.

**Why**

Strings with `INCR` are O(1) atomic counters. Fixed window is simple to teach before sliding window or token bucket.

**Alternatives considered**

- Sorted Set sliding window — more accurate, heavier
- Lua single script — Phase 11; INCR+EXPIRE is two commands (minor race on EXPIRE if crash between)

**Trade-off**

Fixed-window burst at window boundaries (2× limit at edge). Sliding window fixes that at higher cost.

---

### Hash IP in rate-limit key

**Decision**

Use truncated SHA-256 of client IP as `{identifier}` in key (same helper as visit logs).

**Why**

Avoids storing raw IP in Redis key names; consistent with privacy approach in Phase 4.

**Trade-off**

Cannot reverse IP from key; sufficient for per-client throttling.

---

### Separate scopes for create vs redirect

**Decision**

Independent limits: `create` (20/min) and `redirect` (60/min) per IP.

**Why**

Redirect traffic dominates; creation is more abuse-sensitive but lower volume.

**Trade-off**

Two keys per client per window when both endpoints are used.

---

## Phase 9 — Multi-key transactions

### Atomic redirect counters (MULTI only)

**Decision**

Bundle `HINCRBY` meta.clickCount, `HSET` updatedAt, and `ZINCRBY` leaderboard in one `MULTI`/`EXEC`.

**Why**

Phases 2 and 5 updated counters in separate round-trips — a failure between them caused drift. MULTI is the simplest fix without Lua.

**Trade-off**

Stream, list, pub/sub, and rate limit remain outside the transaction.

---

### Atomic delete with WATCH

**Decision**

`WATCH url:{code}`, read owner from meta, then `MULTI` with `DEL` (url, meta, visits), `ZREM`, `SREM`. Retry up to 5 times if `EXEC` returns null.

**Why**

Prevents partial delete (URL gone but leaderboard entry remains) and aborts if the URL expires or is deleted concurrently.

**Trade-off**

Not a pessimistic lock — high churn on the same code could retry; rare for deletes.

---

### Consistency inspection endpoint

**Decision**

`GET /urls/:code/counters` compares hash clickCount vs ZSET score for teaching and debugging.

**Why**

Makes Phase 9 behavior observable without redis-cli.

**Trade-off**

Extra read endpoint; production might use metrics instead.

---

## Phase 10 — Pipelining

### Explicit pipelines in repository layer

**Decision**

Add `url-pipeline-repository.ts` using `multi().…execAsPipeline()` for batched reads and redirect side effects.

**Why**

Phase 9 fixed atomicity for counters/delete; latency still suffered from sequential round trips (lookup 3×, side effects up to 7×, activeOnly N×).

**Trade-off**

Side effects are faster but not atomic with each other — acceptable since stream/pub/sub/list are best-effort.

---

### Teaching endpoint `POST /pipeline/batch-exists`

**Decision**

Expose batch `EXISTS` as a dedicated endpoint returning `commandCount` and `roundTrips: 1`.

**Why**

Makes pipelining observable without a network sniffer.

**Trade-off**

Not needed in production; could be dev-only in a larger app.

---

### Keep Phase 9 transaction for counters

**Decision**

Redirect still uses `MULTI`/`EXEC` for meta + leaderboard; pipeline handles everything else.

**Why**

Separation of concerns — atomic where invariants matter, pipelined where throughput matters.

**Trade-off**

Two round trips minimum per redirect (lookup pipeline + counter transaction + side-effect pipeline).

---

## Phase 11 — Lua scripts

### Atomic URL create script

**Decision**

Single `createUrlAtomic` Lua: `SET NX` url → on success HSET meta, SADD user, ZADD leaderboard (with optional EXPIRE).

**Why**

Phases 1–3 + 5 created across 4+ commands; crash mid-way left orphan keys. Lua gives conditional abort on code collision and atomic multi-key create on success.

**Trade-off**

Script must be maintained as string; cluster requires all KEYS in same slot (hash tags help).

---

### Atomic rate limit INCR + EXPIRE

**Decision**

`rateLimitConsume` Lua script replaces separate `INCR` + `EXPIRE`.

**Why**

Phase 8 race: two first-hit requests could both `INCR` to 1 and only one `EXPIRE` — or key live without TTL.

**Trade-off**

Peek still uses plain `GET`; only consume path is scripted.

---

### defineScript at client connect

**Decision**

Register scripts via node-redis `defineScript` in `src/redis/lua/`; expose SHA1 via `GET /lua/scripts`.

**Why**

Teaching visibility + automatic EVALSHA; no manual SHA management in repositories.

**Trade-off**

Scripts tied to client lifecycle — reconnect after `SCRIPT FLUSH`.

---

## Phase 12 — Distributed locks

### Per-URL lock key

**Decision**

`lock:url:{code}` string holding UUID token; `SET NX EX 10` to acquire.

**Why**

Phase 9 WATCH is optimistic; meta updates on hot URLs benefit from fail-fast 409 when another mutation is in progress.

**Trade-off**

Extra key per in-flight mutation; redirect path unchanged (no lock — counters already atomic).

---

### Lua compare-and-del release

**Decision**

`releaseLock` script — delete only if `GET key == token`.

**Why**

Prevents deleting another client's lock after TTL expiry + re-acquire.

**Trade-off**

Requires Lua (Phase 11 pattern reused).

---

### 409 on lock contention

**Decision**

Return `resource_locked` for PATCH/DELETE when acquire fails.

**Why**

Clearer than blocking/retry for HTTP API; client backs off and retries.

**Trade-off**

Caller must handle 409; no queue/wait.

---

## Phase 13 — Bitmap / HyperLogLog / Geo

### Daily click bitmap

**Decision**

`bitmap:daily-clicks:{date}` with IP-hash-derived bit offset (65536 slots).

**Why**

O(1) `SETBIT` on redirect; `BITCOUNT` answers “how busy was today?” without storing every IP.

**Trade-off**

Approximate — hash collisions; not per-URL.

---

### Per-URL HyperLogLog

**Decision**

`hll:unique-visitors:{code}` updated with `PFADD` on each redirect.

**Why**

Cardinality in ~12 KB with ~0.81% error vs storing a Set of all IP hashes.

**Trade-off**

Estimate only; exact uniques need a Set (memory heavy).

---

### Geo origins on create

**Decision**

Optional `latitude`/`longitude` on `POST /urls` → single `geo:url-origins` key.

**Why**

Teaching `GEORADIUS`; “URLs created near me” demo without a separate DB.

**Trade-off**

Not every URL has coordinates; geo member removed on delete via `ZREM`.

---

## Phase 14 — Cache-aside

### JSON cache key for UrlRecord

**Decision**

`cache:url-record:{code}` — 60s TTL, invalidate on PATCH/DELETE.

**Why**

Hot lookup path does 3 commands via pipeline; cache hit is 1 `GET`.

**Trade-off**

Short TTL accepts brief staleness on clickCount; redirect path bypasses cache intentionally.

---

## Phase 15 — Ops

### Readiness beyond /health

**Decision**

`/ops/readiness` checks PING + soft memory limit (512 MB).

**Why**

Kubernetes readiness should fail when dependencies are unhealthy, not just when process is up.

**Trade-off**

Memory threshold is arbitrary; production needs env-specific limits.

---

### SCAN-based keyspace summary

**Decision**

`/ops/keyspace` uses existing `scanKeys` helper with optional prefix.

**Why**

Never expose `KEYS *`; safe debugging for “what keys exist?”

**Trade-off**

Scan is O(N) over keyspace — fine for teaching, not for huge clusters without sampling.

