# Redis catalog (Phases 0–15)

Single-page index of **every Redis key and command** used in this project so far.

| Doc | Purpose |
|-----|---------|
| **This file** | Quick lookup — keys, commands, one-line descriptions |
| [DATA_MODEL.md](./DATA_MODEL.md) | Per-key detail (TTL, cleanup, failure behavior) |
| [REDIS_NOTES.md](./REDIS_NOTES.md) | Full command reference (syntax, examples, mistakes) |

**Last updated:** Phase 15 (ops & readiness)

---

## Keys in use

| Key pattern | Type | Phase | What it stores |
|-------------|------|-------|----------------|
| `url:{code}` | String | 1 | Original long URL for redirects |
| `url:{code}:meta` | Hash | 2 | `ownerId`, `createdAt`, `updatedAt`, `clickCount`, `isPrivate` |
| `user:{userId}:urls` | Set | 3 | Short codes owned by a user |
| `url:{code}:recent-visits` | List | 4 | Up to 100 compact JSON visit records (newest first) |
| `leaderboard:urls` | Sorted Set | 5 | Global ranking — member = code, score = click count |
| `stream:click-events` | Stream | 6 | Durable global click event log (field-value entries) |
| `rate-limit:{scope}:{hash}:{window}` | String | 8 | Per-IP request counter (fixed window) |
| `lock:url:{code}` | String | 12 | Distributed lock token (UUID) with TTL |
| `bitmap:daily-clicks:{date}` | Bitmap | 13 | Daily “active IP-hash bucket” counter (approximate uniques per day) |
| `hll:unique-visitors:{code}` | HyperLogLog | 13 | Estimated unique visitors per URL |
| `geo:url-origins` | Geo (ZSET) | 13 | Creation coordinates — member = short code |
| `cache:url-record:{code}` | String (JSON) | 14 | Cached assembled `UrlRecord` with TTL |
| `test:{uuid}:*` | various | 0 | Test isolation prefix (not a business key) |

**Pub/Sub channels (not keys):** `notifications:clicks`, `notifications:url:{code}`, `notifications:user:{userId}` — Phase 7.

---

## Commands in use

### Infrastructure (Phase 0)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`PING`](./REDIS_NOTES.md#ping) | Checks Redis is alive; returns `PONG` | `/health`, startup |
| [`SCAN`](./REDIS_NOTES.md#scan) | Iterates keys safely (unlike `KEYS *`) | Test cleanup, `script:scan-url-count` |

### Strings (Phase 1)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`SET … NX`](./REDIS_NOTES.md#set-modifiers-used-in-phase-1) | Set value **only if key does not exist** (collision-safe create) | `POST /urls` |
| [`SET … EX`](./REDIS_NOTES.md#set-modifiers-used-in-phase-1) | Set value with TTL in seconds | `POST /urls` (optional expiry) |
| [`GET`](./REDIS_NOTES.md#get) | Read string value | Redirect, URL lookup |
| [`EXISTS`](./REDIS_NOTES.md#exists) | Returns 1 if key exists, 0 otherwise | `activeOnly` user URL filter |
| [`TTL`](./REDIS_NOTES.md#ttl) | Seconds until key expires (`-1` none, `-2` missing) | API `ttlSeconds` |
| [`DEL`](./REDIS_NOTES.md#del) | Delete one or more keys | `DELETE /urls/:code` |
| [`EXPIRE`](./REDIS_NOTES.md#expire) | Set or refresh TTL on existing key | Meta + visits TTL sync |

### Hashes (Phase 2)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`HSET`](./REDIS_NOTES.md#hset) | Set one or more hash fields | Create/update meta |
| [`HGETALL`](./REDIS_NOTES.md#hgetall) | Read all fields and values | Read metadata |
| [`HMGET`](./REDIS_NOTES.md#hmget) | Read selected fields | Partial meta reads |
| [`HEXISTS`](./REDIS_NOTES.md#hexists) | Check if a field exists | Field validation |
| [`HINCRBY`](./REDIS_NOTES.md#hincrby) | Atomically increment integer field | `clickCount` on redirect |
| [`HDEL`](./REDIS_NOTES.md#hdel) | Delete hash fields | (available; field-level delete) |

### Sets (Phase 3)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`SADD`](./REDIS_NOTES.md#sadd) | Add member(s); ignores duplicates | Add code to user on create |
| [`SREM`](./REDIS_NOTES.md#srem) | Remove member(s) from set | Remove on delete |
| [`SMEMBERS`](./REDIS_NOTES.md#smembers) | Return all members (unordered) | List user URLs |
| [`SISMEMBER`](./REDIS_NOTES.md#sismember) | Test membership (O(1)) | Ownership check |
| [`SCARD`](./REDIS_NOTES.md#scard) | Count members in set | List response `count` |
| [`SINTER`](./REDIS_NOTES.md#sinter) | Members in **all** sets | Compare users (intersection) |
| [`SUNION`](./REDIS_NOTES.md#sunion) | Members in **any** set | Compare users (union) |
| [`SDIFF`](./REDIS_NOTES.md#sdiff) | Members in first set not in others | Compare users (difference) |

### Lists (Phase 4)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`LPUSH`](./REDIS_NOTES.md#lpush) | Insert at list head (newest first) | Record visit on redirect |
| [`LTRIM`](./REDIS_NOTES.md#ltrim) | Keep only index range; delete rest | Cap at 100 visits |
| [`LRANGE`](./REDIS_NOTES.md#lrange) | Read slice by index | `GET /urls/:code/visits` |
| [`LLEN`](./REDIS_NOTES.md#llen) | List length | Visits response `count` |

### Sorted Sets (Phase 5)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`ZADD`](./REDIS_NOTES.md#zadd) | Add member with score (or update score) | Register URL with score 0 |
| [`ZINCRBY`](./REDIS_NOTES.md#zincrby) | Atomically increment member score | +1 click on redirect |
| [`ZREM`](./REDIS_NOTES.md#zrem) | Remove member from sorted set | Delete URL |
| [`ZREVRANGE`](./REDIS_NOTES.md#zrevrange--zrange) | Members highest-score first | Top N leaderboard |
| [`ZREVRANK`](./REDIS_NOTES.md#zrevrank--zrank) | 0-based rank from top | URL rank (API +1) |
| [`ZSCORE`](./REDIS_NOTES.md#zscore) | Get member's score | Score/rank endpoints |
| [`ZRANGEBYSCORE`](./REDIS_NOTES.md#zrangebyscore) | Members with score in range | URLs with ≥ N clicks |

### Streams (Phase 6)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`XADD`](./REDIS_NOTES.md#xadd) | Append entry with auto ID | Click event on redirect |
| [`XLEN`](./REDIS_NOTES.md#xlen) | Count stream entries | `GET /analytics/clicks/count` |
| [`XREVRANGE`](./REDIS_NOTES.md#xrevrange) | Read newest entries first | `GET /analytics/clicks` |
| [`XGROUP CREATE`](./REDIS_NOTES.md#xgroup-create) | Create consumer group on stream | Worker setup |
| [`XREADGROUP`](./REDIS_NOTES.md#xreadgroup) | Read undelivered entries for group | `POST /analytics/clicks/consume` |
| [`XACK`](./REDIS_NOTES.md#xack) | Mark entries processed | `POST /analytics/clicks/ack` |

### Pub/Sub (Phase 7)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`PUBLISH`](./REDIS_NOTES.md#publish) | Fan-out message to subscribers (ephemeral) | Click notification on redirect |
| [`SUBSCRIBE`](./REDIS_NOTES.md#subscribe) | Listen on channel(s) | SSE `/notifications/live`, CLI script |
| [`UNSUBSCRIBE`](./REDIS_NOTES.md#unsubscribe) | Stop listening | SSE disconnect cleanup |
| [`PUBSUB NUMSUB`](./REDIS_NOTES.md#pubsub-numsub) | Count subscribers on channel(s) | `GET /notifications/subscribers` |

### Rate limiting (Phase 8)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`INCR`](./REDIS_NOTES.md#incr) | Atomically increment string counter | Rate limit on create/redirect |
| [`GET`](./REDIS_NOTES.md#get) | Read counter without incrementing | `GET /rate-limit/status` |
| [`EXPIRE`](./REDIS_NOTES.md#expire) | Set window TTL on first hit in window | After first `INCR` in window |
| [`TTL`](./REDIS_NOTES.md#ttl) | Seconds until counter resets | Status / debugging |

### Transactions (Phase 9)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`MULTI`](./REDIS_NOTES.md#multi) | Start a transaction; queue following commands | Redirect counters, delete URL |
| [`EXEC`](./REDIS_NOTES.md#exec) | Run all queued commands atomically | End of every transaction |
| [`WATCH`](./REDIS_NOTES.md#watch) | Optimistic lock — abort EXEC if key changed | Delete URL (retry on conflict) |
| [`UNWATCH`](./REDIS_NOTES.md#unwatch) | Clear watched keys without running MULTI | Early exit when URL missing |
| [`DISCARD`](./REDIS_NOTES.md#discard) | Abort queued MULTI commands | (available; not used in app) |

### Pipelining (Phase 10)

| Pattern | What it does | Used in |
|---------|--------------|---------|
| [`multi().…execAsPipeline()`](./REDIS_NOTES.md#pipelining-execaspipeline) | Batch commands in **one round trip** without transaction atomicity | URL lookup, redirect side effects, batch EXISTS, rank |

**Note:** Phase 10 does not add new Redis commands — it batches existing ones. See [REDIS_NOTES.md](./REDIS_NOTES.md#pipelining-execaspipeline).

### Lua scripts (Phase 11)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`EVAL`](./REDIS_NOTES.md#eval) | Run Lua script by source (loads then runs) | First call / fallback |
| [`EVALSHA`](./REDIS_NOTES.md#evalsha) | Run cached script by SHA1 hash | `rateLimitConsume`, `createUrlAtomic` via node-redis |
| [`SCRIPT LOAD`](./REDIS_NOTES.md#script-load) | Cache script on server, return SHA1 | node-redis at connect |

**App scripts:** `rateLimitConsume` (INCR+EXPIRE), `createUrlAtomic` (SET NX + HSET + SADD + ZADD), `releaseLock` (compare-and-del).

### Distributed locks (Phase 12)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`SET … NX EX`](./REDIS_NOTES.md#set-nx-ex-lock) | Acquire lock if absent, with TTL | PATCH meta, DELETE url |
| [`GET`](./REDIS_NOTES.md#get) | Read lock token | `GET /urls/:code/lock` |
| [`TTL`](./REDIS_NOTES.md#ttl) | Seconds until lock auto-expires | Lock status endpoint |
| [`DEL`](./REDIS_NOTES.md#del) | Remove lock (via Lua only) | Safe release in `releaseLock` script |

### Bitmap / HyperLogLog / Geo (Phase 13)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`SETBIT`](./REDIS_NOTES.md#setbit) | Set bit at offset | Redirect — daily click bitmap |
| [`BITCOUNT`](./REDIS_NOTES.md#bitcount) | Count set bits | `GET /analytics/daily-clicks` |
| [`PFADD`](./REDIS_NOTES.md#pfadd) | Add element to HyperLogLog | Redirect — per-URL unique estimate |
| [`PFCOUNT`](./REDIS_NOTES.md#pfcount) | Estimate cardinality | `GET /analytics/urls/:code/unique-visitors` |
| [`GEOADD`](./REDIS_NOTES.md#geoadd) | Add geospatial member | Optional on `POST /urls` |
| [`GEORADIUS`](./REDIS_NOTES.md#georadius) | Members within radius | `GET /analytics/geo/nearby` |
| [`ZREM`](./REDIS_NOTES.md#zrem) | Remove geo member | Delete URL |

### Cache-aside (Phase 14)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`SET … EX`](./REDIS_NOTES.md#set-ex-cache) | Store JSON with TTL | Populate `cache:url-record:{code}` |
| [`GET`](./REDIS_NOTES.md#get) | Read cached JSON | Cache hit on `GET /urls/:code` |
| [`DEL`](./REDIS_NOTES.md#del) | Invalidate cache | PATCH meta, DELETE url |
| [`TTL`](./REDIS_NOTES.md#ttl) | Cache entry TTL | `GET /cache/urls/:code/status` |

### Ops (Phase 15)

| Command | What it does | Used in |
|---------|--------------|---------|
| [`INFO`](./REDIS_NOTES.md#info) | Server/memory/client stats | `GET /ops/redis-info`, readiness |
| [`PING`](./REDIS_NOTES.md#ping) | Connectivity check | `GET /ops/readiness` |
| [`SCAN`](./REDIS_NOTES.md#scan) | Iterate keys safely | `GET /ops/keyspace` |

---

## Documented for learning only (not in app yet)

| Command | What it does | Notes |
|---------|--------------|-------|
| [`RPUSH`](./REDIS_NOTES.md#rpush) | Insert at list tail (FIFO queue) | Phase 4 uses `LPUSH` instead |
| [`LPOP` / `RPOP`](./REDIS_NOTES.md#lpop--rpop) | Pop from head/tail | Destructive — not for reliable queues |
| [`BRPOP`](./REDIS_NOTES.md#brpop) | Blocking pop from tail | Replaced by Streams for workers |
| [`XRANGE`](./REDIS_NOTES.md#xrange) | Read stream oldest-first | API uses `XREVRANGE` for recent events |
| [`XREAD`](./REDIS_NOTES.md#xread) | Blocking/non-blocking stream read | Use `XREADGROUP` for ack-based workers |
| [`PSUBSCRIBE`](./REDIS_NOTES.md#subscribe) | Pattern subscribe | Not used; explicit channel names |

---

## By phase (what each phase added)

| Phase | New key(s) / channels | New commands |
|-------|------------------------|--------------|
| 0 | — | `PING`, `SCAN` |
| 1 | `url:{code}` | `SET NX`, `SET EX`, `GET`, `EXISTS`, `TTL`, `DEL`, `EXPIRE` |
| 2 | `url:{code}:meta` | `HSET`, `HGETALL`, `HMGET`, `HEXISTS`, `HINCRBY`, `HDEL` |
| 3 | `user:{userId}:urls` | `SADD`, `SREM`, `SMEMBERS`, `SISMEMBER`, `SCARD`, `SINTER`, `SUNION`, `SDIFF` |
| 4 | `url:{code}:recent-visits` | `LPUSH`, `LTRIM`, `LRANGE`, `LLEN` |
| 5 | `leaderboard:urls` | `ZADD`, `ZINCRBY`, `ZREM`, `ZREVRANGE`, `ZREVRANK`, `ZSCORE`, `ZRANGEBYSCORE` |
| 6 | `stream:click-events` | `XADD`, `XLEN`, `XREVRANGE`, `XGROUP CREATE`, `XREADGROUP`, `XACK` |
| 7 | `notifications:*` channels | `PUBLISH`, `SUBSCRIBE`, `UNSUBSCRIBE`, `PUBSUB NUMSUB` |
| 8 | `rate-limit:{scope}:{hash}:{window}` | `INCR`, `GET`, `EXPIRE`, `TTL` |
| 9 | (no new keys) | `MULTI`, `EXEC`, `WATCH`, `UNWATCH` |
| 10 | (no new keys) | Pipelining via `execAsPipeline()` |
| 11 | (no new keys) | `EVAL`, `EVALSHA`, `SCRIPT LOAD` (Lua) |
| 12 | `lock:url:{code}` | `SET NX EX`, lock release Lua |
| 13 | `bitmap:daily-clicks:{date}`, `hll:unique-visitors:{code}`, `geo:url-origins` | `SETBIT`, `BITCOUNT`, `PFADD`, `PFCOUNT`, `GEOADD`, `GEORADIUS` |
| 14 | `cache:url-record:{code}` | `SET EX`, cache `GET`/`DEL`/`TTL` |
| 15 | (no new keys) | `INFO`, readiness `PING`, `SCAN` summary |

---

## Maintenance checklist (each new phase)

When implementing **Phase N**, update all of the following:

1. **[DATA_MODEL.md](./DATA_MODEL.md)** — add or extend key section(s)
2. **[REDIS_NOTES.md](./REDIS_NOTES.md)** — add a `## COMMAND` section per new command (syntax, example, mistake, phase note)
3. **This file** — add rows to keys table, commands table, and “By phase” row
4. **[DECISIONS.md](./DECISIONS.md)** — log trade-offs for new structure/commands
5. **[QUESTIONNAIRE.md](./QUESTIONNAIRE.md)** — add 2–3 Q&A for the phase
6. **[docs/BUILD_JOURNAL.md](./BUILD_JOURNAL.md)** — add the phase notes and update roadmap status
7. **[docs/openapi.yaml](./openapi.yaml)** — bump version, new endpoints

See [BUILD_JOURNAL.md](./BUILD_JOURNAL.md) for the full workflow.
