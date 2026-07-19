# Data Model

This document tracks every Redis key used by the application.

**Quick index:** [docs/REDIS_CATALOG.md](./REDIS_CATALOG.md) — all keys and commands in one table.  
**Command detail:** [REDIS_NOTES.md](./REDIS_NOTES.md) — syntax, examples, and mistakes per command.  
**Build reference:** [docs/BUILD_JOURNAL.md](./BUILD_JOURNAL.md) — build log and phase notes.

---

## `url:{code}`

| Property | Value |
|---|---|
| Key format | `url:{code}` (example: `url:{a1B2c3D4}`) |
| Value format | Original URL string (example: `https://example.com/path`) |
| Redis type | String |
| Expiration policy | Optional. Set at creation time via `EX` when `expiresInSeconds` is provided. No TTL means the key lives until explicitly deleted. |
| Maximum expected size | One string per short code; typical URL length under 2 KB |
| Read operations | `GET`, `EXISTS`, `TTL` |
| Write operations | `SET ... NX`, `DEL`, `EXPIRE` (via `SET EX` at creation) |
| Cleanup strategy | Explicit `DELETE /urls/:code`, or Redis removes the key automatically when TTL reaches zero |
| Failure behavior | Missing or expired key → API returns `404`; Redis errors bubble up as `500` |

**Purpose**

Map a short code to its original long URL for redirects.

**Hash tag note**

The literal `{code}` substring is a Redis Cluster hash tag. Keys like `url:{abc}` and future `url:{abc}:meta` can live in the same slot. Clustering is not enabled in this project yet.

**Test isolation**

Integration tests prefix keys as `test:{uuid}:url:{code}` so business keys never collide across test runs.

---

## Test isolation keys

| Property | Value |
|---|---|
| Key format | `test:{uuid}:*` |
| Value format | Temporary strings created by tests |
| Expiration policy | None; deleted explicitly after each test |
| Maximum expected size | A handful of keys per test run |
| Read operations | `GET`, `SCAN` |
| Write operations | `SET`, `DEL` |
| Cleanup strategy | `SCAN` + `DEL` in `tests/helpers/test-app.ts` |
| Failure behavior | Tests fail loudly if cleanup cannot connect to Redis |

**Purpose**

Prove the shared Redis connection works without polluting business keys.

---

## `url:{code}:meta`

| Property | Value |
|---|---|
| Key format | `url:{code}:meta` (example: `url:{a1B2c3D4}:meta`) |
| Value format | Redis Hash with fields: `ownerId`, `createdAt`, `updatedAt`, `clickCount`, `isPrivate` |
| Redis type | Hash |
| Expiration policy | Mirrors `url:{code}` when `expiresInSeconds` is provided. Both keys receive the same TTL at creation via `SET EX` + `EXPIRE`. No TTL when the URL is permanent. |
| Maximum expected size | Five small fields per URL |
| Read operations | `HGETALL`, `HMGET`, `HEXISTS`, `TTL` |
| Write operations | `HSET`, `HINCRBY`, `EXPIRE`, `DEL` |
| Cleanup strategy | `MULTI`/`EXEC` on `DELETE /urls/:code` (Phase 9) — `DEL` url + meta + visits, `ZREM`, `SREM` in one transaction; or expires when TTL elapses |
| Failure behavior | Missing meta for an existing URL string → lookup returns `404` until repaired |

**Purpose**

Store mutable metadata about a short URL without bloating the primary string value or rewriting the entire object on every click.

**Field formats**

| Field | Stored as | Example |
|---|---|---|
| `ownerId` | string | `user-42` |
| `createdAt` | ISO-8601 string | `2026-07-18T18:00:00.000Z` |
| `updatedAt` | ISO-8601 string | `2026-07-18T18:05:00.000Z` |
| `clickCount` | integer string | `17` |
| `isPrivate` | `"true"` or `"false"` | `false` |

**TTL synchronization note**

Redis TTL is per key. Phase 2 applies the same expiration to both `url:{code}` and `url:{code}:meta` at creation time. Phase 11 **Lua create** sets both EXPIRE in one script when `expiresInSeconds` is provided. Delete uses Phase 9 MULTI/EXEC.

**Test isolation**

Integration tests prefix keys as `test:{uuid}:url:{code}:meta`.

---

## `user:{userId}:urls`

| Property | Value |
|---|---|
| Key format | `user:{userId}:urls` (example: `user:{user-42}:urls`) |
| Value format | Set of short code strings (example: `a1B2c3D4`, `x9Y8z7W6`) |
| Redis type | Set |
| Expiration policy | None. The set is persistent; membership is removed explicitly on delete or left stale if a URL expires by TTL |
| Maximum expected size | One member per URL owned by the user; bounded by product limits in production |
| Read operations | `SMEMBERS`, `SISMEMBER`, `SCARD`, `SINTER`, `SUNION`, `SDIFF` |
| Write operations | `SADD`, `SREM` |
| Cleanup strategy | `SREM` inside delete transaction (Phase 9); optional lazy cleanup when TTL expires |
| Failure behavior | Stale members possible after TTL expiry; list endpoint may return codes whose URL keys no longer exist |

**Purpose**

Track which short codes belong to a user for listing and ownership checks.

**Hash tag note**

`{userId}` is the cluster hash tag so future per-user keys can share a slot.

**Test isolation**

Integration tests prefix keys as `test:{uuid}:user:{userId}:urls`.

---

## `url:{code}:recent-visits`

| Property | Value |
|---|---|
| Key format | `url:{code}:recent-visits` |
| Value format | List of compact JSON strings: `{ t, ip, ua, ref }` |
| Redis type | List |
| Expiration policy | Mirrored from `url:{code}` TTL on each visit via `EXPIRE` when URL is expiring |
| Maximum expected size | 100 entries (`LTRIM 0 99` after each `LPUSH`) |
| Read operations | `LRANGE`, `LLEN` |
| Write operations | `LPUSH`, `LTRIM`, `EXPIRE`, `DEL` |
| Cleanup strategy | `DEL` on `DELETE /urls/:code`; expires when TTL elapses if mirrored |
| Failure behavior | Unbounded list if `LTRIM` omitted — prevented by repository cap |

**Purpose**

Ordered, bounded recent redirect history (timestamp, hashed IP, user agent, referrer). Newest entries at the head (`LPUSH`).

**Test isolation**

Integration tests prefix keys as `test:{uuid}:url:{code}:recent-visits`.

---

## Future business keys (not implemented yet)

| Key | Structure | Phase |
|---|---|---|
| (all planned keys through Phase 15 are implemented) | | |

---

## `bitmap:daily-clicks:{date}`

| Property | Value |
|---|---|
| Key format | `bitmap:daily-clicks:{YYYY-MM-DD}` |
| Redis type | String (bitmap) |
| Expiration policy | 8-day `EXPIRE` refreshed on redirect |
| Write operations | `SETBIT` (IP hash → offset mod 65536) |
| Read operations | `BITCOUNT` |
| Purpose | Approximate count of distinct visitor buckets per UTC day |

---

## `hll:unique-visitors:{code}`

| Property | Value |
|---|---|
| Key format | `hll:unique-visitors:{code}` |
| Redis type | HyperLogLog |
| Expiration policy | No TTL (removed when URL deleted if extended later) |
| Write operations | `PFADD` (IP hash) on redirect |
| Read operations | `PFCOUNT` |
| Purpose | Estimated unique visitors per short URL |

---

## `geo:url-origins`

| Property | Value |
|---|---|
| Key format | `geo:url-origins` |
| Redis type | Sorted Set (Geo) |
| Write operations | `GEOADD` on create (optional lat/lon), `ZREM` on delete |
| Read operations | `GEORADIUS` with `WITHDIST` / `WITHCOORD` |
| Purpose | Find URLs created near a geographic point |

---

## `cache:url-record:{code}`

| Property | Value |
|---|---|
| Key format | `cache:url-record:{code}` |
| Value format | JSON-serialized `UrlRecord` |
| Redis type | String |
| Expiration policy | 60s default TTL on populate |
| Write operations | `SET EX` on cache miss after pipeline lookup; `DEL` on invalidate |
| Read operations | `GET`, `TTL` |
| Purpose | Cache-aside for `GET /urls/:code` — reduces repeated GET+TTL+HGETALL |

---

## `lock:url:{code}`

| Property | Value |
|---|---|
| Key format | `lock:url:{code}` (example: `lock:url:{abc12345}`) |
| Value format | UUID token string — unique per lock holder |
| Redis type | String |
| Expiration policy | **Required** — `EX` on acquire (default 10s); prevents deadlocks if holder crashes |
| Read operations | `GET`, `TTL` |
| Write operations | `SET key token NX EX` (acquire), Lua `releaseLock` (safe `DEL`) |
| Cleanup strategy | TTL auto-expires; explicit release in `finally` after PATCH/DELETE |
| Failure behavior | Acquire fails → HTTP **409** `resource_locked`; never delete without token check |

**Purpose**

Pessimistic mutex for URL mutations (`PATCH /urls/:code/meta`, `DELETE /urls/:code`). Contrasts with Phase 9 optimistic `WATCH` on delete transaction.

**Test isolation**

Integration tests prefix keys as `test:{uuid}:lock:url:{code}`.

---

## `rate-limit:{scope}:{identifier}:{windowId}`

| Property | Value |
|---|---|
| Key format | `rate-limit:create:{ipHash}:{windowId}` or `rate-limit:redirect:{ipHash}:{windowId}` |
| Value format | Integer string — request count in current window |
| Redis type | String (counter) |
| Expiration policy | `EXPIRE` set to window length on first `INCR` (`count === 1`) |
| Maximum expected size | One key per scope × client × active window |
| Read operations | `GET`, `TTL` |
| Write operations | `INCR`, `EXPIRE` |
| Cleanup strategy | Redis deletes key when TTL elapses; window ID in key name rotates automatically |
| Failure behavior | Without `EXPIRE` on first hit, counters never reset — prevented in repository |

**Purpose**

Fixed-window rate limiting per client IP (hashed) for URL creation and redirects.

**Default limits**

| Scope | Limit | Window |
|-------|-------|--------|
| `create` | 20 / minute | 60s |
| `redirect` | 60 / minute | 60s |

**Endpoints**

- Consumed on `POST /urls` (`create`) and `GET /:code` (`redirect`) — returns **429** when exceeded
- `GET /rate-limit/status?scope=` — peek without incrementing

**Test isolation**

Integration tests prefix keys as `test:{uuid}:rate-limit:...`.

---

| Property | Value |
|---|---|
| Key format | `stream:click-events` |
| Value format | Stream entries — fields: `code`, `timestamp`, `ipHash`, `userAgent`, `referrer` |
| Redis type | Stream |
| Expiration policy | No TTL; approximate cap via `XADD ... MAXLEN ~ 10000` |
| Maximum expected size | ~10,000 entries (approximate trim on append) |
| Read operations | `XREVRANGE`, `XLEN`, `XREADGROUP` |
| Write operations | `XADD` |
| Consumer group | `click-analytics` — created via `XGROUP CREATE`; ack via `XACK` |
| Cleanup strategy | Approximate maxlen trim; entries **not** deleted when URL is deleted (append-only audit log) |
| Failure behavior | Unbounded growth if trim omitted; pending entries grow if workers never `XACK` |

**Purpose**

Durable, replayable click event log for analytics pipelines. Unlike Phase 4 List (bounded per-URL display cache), the Stream is global and survives URL deletion.

**Relationship to Phase 4 List**

| | Recent visits List | Click events Stream |
|--|-------------------|---------------------|
| Scope | Per URL | Global |
| Bound | 100 entries | ~10k total (approx) |
| On URL delete | Deleted | **Kept** (audit trail) |
| Workers | No | Consumer groups + XACK |

**Test isolation**

Integration tests prefix keys as `test:{uuid}:stream:click-events`.

---

## `leaderboard:urls`

| Property | Value |
|---|---|
| Key format | `leaderboard:urls` |
| Value format | Sorted Set — member = short code, score = click count |
| Redis type | Sorted Set (ZSET) |
| Expiration policy | No TTL — global index; members removed on explicit delete |
| Maximum expected size | One member per created URL (until deleted or cleaned up) |
| Read operations | `ZREVRANGE`, `ZREVRANK`, `ZSCORE`, `ZRANGEBYSCORE` |
| Write operations | `ZADD`, `ZINCRBY`, `ZREM` |
| Cleanup strategy | `ZREM` inside delete transaction (Phase 9); stale members may remain if URL expires by TTL without delete |
| Failure behavior | Score can drift from `url:{code}:meta clickCount` if one update fails without compensation |

**Purpose**

Global ranking of short URLs by total clicks. Powers top-N leaderboard, per-URL rank, and score-threshold queries.

**Relationship to Hash `clickCount`**

Both are updated on redirect (`HINCRBY` + `ZINCRBY`). The Hash is per-URL source of truth for metadata APIs; the Sorted Set enables O(log N) rank queries without scanning all URLs.

**Test isolation**

Integration tests prefix keys as `test:{uuid}:leaderboard:urls`.

---

## Pub/Sub channels (Phase 7 — not key-value storage)

Pub/Sub uses **channel names**, not persistent keys. Messages are ephemeral.

| Channel pattern | Phase | Purpose |
|-----------------|-------|---------|
| `notifications:clicks` | 7 | Global fan-out on every click |
| `notifications:url:{code}` | 7 | Per-URL live click alerts |
| `notifications:user:{userId}` | 7 | Per-owner “your link was clicked” |

| Operation | Command | When |
|-----------|---------|------|
| Publish click JSON | `PUBLISH` | Every successful redirect |
| Live listener | `SUBSCRIBE` | SSE `/notifications/live` or CLI script |
| Subscriber count | `PUBSUB NUMSUB` | `GET /notifications/subscribers` |

**Message payload (JSON):** `type`, `code`, `ownerId`, `clickCount`, `timestamp`, `ipHash`, `userAgent`, `referrer`.

**Duplicate connection rule:** Subscribers must use `duplicate()` — the main app Redis client stays in command mode.

**Test isolation:** Channels prefixed as `test:{uuid}:notifications:...`.

