# Redis Notes

Living reference for Redis commands used in this project.

**Quick index:** [docs/REDIS_CATALOG.md](./REDIS_CATALOG.md) — all keys and commands in one table (updated each phase).

**Key catalogue:** [DATA_MODEL.md](./DATA_MODEL.md)

**Build reference:** [docs/BUILD_JOURNAL.md](./BUILD_JOURNAL.md) — build log, phase notes, architecture.

---

## When adding a new phase

For every **new Redis command** introduced in application code:

1. Add a `## COMMAND_NAME` section below (copy an existing section as template).
2. Include: syntax, what it does, return value, example, time complexity, real use case, common mistake, **phase note**.
3. Update [docs/REDIS_CATALOG.md](./REDIS_CATALOG.md) — keys table, commands table, “By phase” row.
4. Update [DATA_MODEL.md](./DATA_MODEL.md) if a new key pattern is added.

Commands documented **for learning only** (not wired in app) should say so in the **Phase note**.

**Current coverage:** Phases 0–15 (through ops & readiness).

---

## PING

**Syntax**

```redis
PING [message]
```

**What it does**

Sends a lightweight request to Redis. With no argument, Redis replies with `PONG`. With an optional message, Redis echoes that message back.

**Return value**

- Simple `PING` → `PONG`
- `PING hello` → `hello`

**Example**

```redis
127.0.0.1:6379> PING
PONG
```

**Time complexity**

`O(1)`

**Real use case**

- Verify Redis is reachable during startup and health checks
- Confirm a TCP connection is still alive
- Measure baseline latency in monitoring scripts

**Common mistake**

Treating a successful `PING` as proof that your application logic is healthy. `PING` only proves the Redis server answered; it does not validate schema, memory pressure, replication lag, or business data correctness.

---

## SCAN

**Syntax**

```redis
SCAN cursor [MATCH pattern] [COUNT hint]
```

**What it does**

Incrementally iterates keys without blocking Redis the way `KEYS *` does.

**Return value**

A two-element array: the next cursor and a batch of matching keys.

**Example**

```redis
127.0.0.1:6379> SCAN 0 MATCH test:* COUNT 100
1) "0"
2) 1) "test:abc:ping-proof"
```

**Time complexity**

`O(1)` per call, but visiting all keys requires multiple calls until the cursor returns to `0`.

**Real use case**

Test cleanup, admin tooling, and safe key inspection in production.

**Common mistake**

Assuming one `SCAN` call returns every matching key. You must loop until the cursor is `0`.

---

## SET

**Syntax**

```redis
SET key value [NX|XX] [GET] [EX seconds|PX milliseconds|EXAT timestamp|PXAT milliseconds-timestamp|KEEPTTL]
```

**What it does**

Stores a string value at a key.

**Return value**

- Success → `OK` (or previous value with `GET`)
- Conditional failure (`NX`/`XX`) → `(nil)`

**Example**

```redis
127.0.0.1:6379> SET demo:key "value"
OK
```

**Time complexity**

`O(1)`

**Real use case**

Simple key/value storage. Used heavily in Phase 1 for URL mappings.

**Common mistake**

Using `SET` without an expiration policy when the data should eventually disappear.

**Phase note**

Primary storage for short-code → URL mappings in Phase 1.

---

## EXISTS

**Syntax**

```redis
EXISTS key [key ...]
```

**What it does**

Returns how many of the given keys currently exist.

**Return value**

Integer count of existing keys.

**Example**

```redis
127.0.0.1:6379> EXISTS url:{abc123}
(integer) 1
```

**Time complexity**

`O(N)` where `N` is the number of keys checked.

**Real use case**

Cheap existence checks before optional reads or conditional business logic.

**Common mistake**

Using `EXISTS` and then `GET` as two separate steps when a single `GET` already tells you whether the key is present.

**Phase note**

Available in the repository layer for explicit existence checks.

---

## EXPIRE

**Syntax**

```redis
EXPIRE key seconds
```

**What it does**

Sets a time-to-live on an existing key. When the TTL reaches zero, Redis deletes the key automatically.

**Return value**

- Key exists and timeout was set → `1`
- Key does not exist → `0`

**Example**

```redis
127.0.0.1:6379> EXPIRE url:{abc123} 3600
(integer) 1
```

**Time complexity**

`O(1)`

**Real use case**

Add expiration to a key that was created without one, or refresh a TTL policy after an update.

**Common mistake**

Calling `EXPIRE` in a separate command after `SET` when you could have used atomic `SET ... EX` at creation time.

**Phase note**

Phase 1 prefers atomic `SET key value EX seconds NX` at creation. Standalone `EXPIRE` remains useful for later phases.

---

## TTL

**Syntax**

```redis
TTL key
```

**What it does**

Returns the remaining time to live for a key, in seconds.

**Return value**

- `-2` → key does not exist
- `-1` → key exists but has no associated expiration
- positive integer → remaining seconds

**Example**

```redis
127.0.0.1:6379> TTL url:{abc123}
(integer) 3574
```

**Time complexity**

`O(1)`

**Real use case**

Inspect whether a short URL is permanent or expiring, and how much life it has left.

**Common mistake**

Treating `-1` as an error. It simply means the key is persistent.

**Phase note**

Used in tests and available through the repository for TTL inspection.

---

## SET modifiers used in Phase 1

### `NX`

Only set the key if it does **not** already exist.

Use case in this project: collision-safe short-code creation.

Return value when the key already exists: `(nil)` instead of `OK`.

### `XX`

Only set the key if it **already** exists.

Not used in Phase 1, but useful for updates where creation and modification should be separate operations.

### `EX` / `PX`

Set expiration atomically with the write:

- `EX seconds`
- `PX milliseconds`

Phase 1 uses `EX` when `expiresInSeconds` is provided.

### `KEEPTTL`

Update the value without resetting an existing TTL.

Not used in Phase 1. Important later when you must avoid accidentally making a short-lived key permanent.

**Common mistake**

Using plain `SET` after a key already exists when you meant to preserve TTL. Use `KEEPTTL` or a Lua script when updates must not extend lifetime unintentionally.

---

## GET

**Syntax**

```redis
GET key
```

**What it does**

Returns the string value stored at a key.

**Return value**

- Existing key → value
- Missing or expired key → `(nil)`

**Example**

```redis
127.0.0.1:6379> GET url:{abc123}
"https://example.com/long/path"
```

**Time complexity**

`O(1)`

**Real use case**

Resolve a short code to its original URL during redirects.

**Common mistake**

Assuming `(nil)` means Redis is down. It usually means the key does not exist or has expired.

**Phase note**

Primary read path for `GET /:code`.

---

## DEL

**Syntax**

```redis
DEL key [key ...]
```

**What it does**

Deletes one or more keys.

**Return value**

Number of keys removed.

**Example**

```redis
127.0.0.1:6379> DEL url:{abc123}
(integer) 1
```

**Time complexity**

`O(N)` where `N` is the number of keys passed to the command.

**Real use case**

Explicit URL deletion via `DELETE /urls/:code` and test cleanup.

**Common mistake**

Calling `DEL` on a very large number of keys in one command during production traffic spikes.

**Phase note**

Used by `DELETE /urls/:code` and test cleanup helpers.

---

## HSET

**Syntax**

```redis
HSET key field value [field value ...]
```

**What it does**

Sets one or more fields on a Redis Hash.

**Return value**

Number of new fields created.

**Example**

```redis
127.0.0.1:6379> HSET url:{abc123}:meta ownerId user-1 clickCount 0
(integer) 2
```

**Time complexity**

`O(N)` where `N` is the number of fields being set.

**Real use case**

Create metadata for a new short URL in one command.

**Common mistake**

Storing complex nested JSON as a single hash field when separate fields would allow partial updates.

**Phase note**

Used to create and update `url:{code}:meta`.

---

## HGET

**Syntax**

```redis
HGET key field
```

**What it does**

Returns the value of one hash field.

**Return value**

Field value, or `(nil)` if the key or field does not exist.

**Example**

```redis
127.0.0.1:6379> HGET url:{abc123}:meta ownerId
"user-1"
```

**Time complexity**

`O(1)`

**Real use case**

Read a single metadata field without loading the entire hash.

**Common mistake**

Calling `HGETALL` when you only need one field.

**Phase note**

Available in the repository; routes prefer `HGETALL` or `HMGET` for richer responses.

---

## HMGET

**Syntax**

```redis
HMGET key field [field ...]
```

**What it does**

Returns values for multiple hash fields in one command.

**Return value**

Array of values aligned with the requested fields. Missing fields return `(nil)` in their position.

**Example**

```redis
127.0.0.1:6379> HMGET url:{abc123}:meta ownerId clickCount
1) "user-1"
2) "17"
```

**Time complexity**

`O(N)` where `N` is the number of requested fields.

**Real use case**

Fetch only the fields a response needs, saving bandwidth and parsing work.

**Common mistake**

Assuming `(nil)` in the array means the whole hash is missing. It may mean only that field is absent.

**Phase note**

Used in tests and available in the metadata repository.

---

## HGETALL

**Syntax**

```redis
HGETALL key
```

**What it does**

Returns every field and value in a hash.

**Return value**

Flat array of `[field, value, field, value, ...]`, or empty result if the key does not exist.

**Example**

```redis
127.0.0.1:6379> HGETALL url:{abc123}:meta
1) "ownerId"
2) "user-1"
3) "clickCount"
4) "17"
```

**Time complexity**

`O(N)` where `N` is the number of fields in the hash.

**Real use case**

Load full metadata for `GET /urls/:code`.

**Common mistake**

Using `HGETALL` on large hashes in hot paths. Our metadata hash is tiny, so it is fine here.

**Phase note**

Primary read path for URL metadata.

---

## HINCRBY

**Syntax**

```redis
HINCRBY key field increment
```

**What it does**

Atomically increments a numeric hash field by the given amount.

**Return value**

The new value after increment.

**Example**

```redis
127.0.0.1:6379> HINCRBY url:{abc123}:meta clickCount 1
(integer) 18
```

**Time complexity**

`O(1)`

**Real use case**

Increment click counts safely under concurrent redirects.

**Common mistake**

Read-modify-write in application code (`HGET` → add 1 → `HSET`) when `HINCRBY` is atomic.

**Phase note**

Used on every successful redirect.

---

## HEXISTS

**Syntax**

```redis
HEXISTS key field
```

**What it does**

Checks whether a field exists in a hash.

**Return value**

`1` if the field exists, `0` otherwise.

**Example**

```redis
127.0.0.1:6379> HEXISTS url:{abc123}:meta ownerId
(integer) 1
```

**Time complexity**

`O(1)`

**Real use case**

Verify metadata exists before optional operations.

**Common mistake**

Using `HEXISTS` plus `HGET` when one `HMGET` would suffice.

**Phase note**

Used via `metaExists()` in the metadata repository.

---

## HDEL

**Syntax**

```redis
HDEL key field [field ...]
```

**What it does**

Deletes one or more fields from a hash.

**Return value**

Number of fields removed.

**Example**

```redis
127.0.0.1:6379> HDEL url:{abc123}:meta isPrivate
(integer) 1
```

**Time complexity**

`O(N)` where `N` is the number of fields deleted.

**Real use case**

Remove obsolete fields without deleting the entire metadata key.

**Common mistake**

Deleting fields one at a time in a loop when one `HDEL` with multiple fields would work.

**Phase note**

Not used by routes yet, but documented for upcoming metadata edits.

---

## SADD

**Syntax**

```redis
SADD key member [member ...]
```

**What it does**

Adds one or more members to a set. Duplicate members are ignored.

**Return value**

Number of members actually added (duplicates do not count).

**Example**

```redis
127.0.0.1:6379> SADD user:{user-42}:urls a1B2c3D4
(integer) 1
127.0.0.1:6379> SADD user:{user-42}:urls a1B2c3D4
(integer) 0
```

**Time complexity**

`O(N)` where `N` is the number of members being added.

**Real use case**

Register a new short code under a user's ownership set when a URL is created.

**Common mistake**

Using a List when you need uniqueness — lists allow duplicates.

**Phase note**

Called after successful URL + metadata creation.

---

## SREM

**Syntax**

```redis
SREM key member [member ...]
```

**What it does**

Removes members from a set.

**Return value**

Number of members removed.

**Example**

```redis
127.0.0.1:6379> SREM user:{user-42}:urls a1B2c3D4
(integer) 1
```

**Time complexity**

`O(N)` where `N` is the number of members removed.

**Real use case**

Remove ownership when a URL is deleted.

**Common mistake**

Forgetting to `SREM` when deleting the URL — leaves stale ownership entries.

**Phase note**

Called during `DELETE /urls/:code` after reading `ownerId` from metadata.

---

## SMEMBERS

**Syntax**

```redis
SMEMBERS key
```

**What it does**

Returns all members of a set.

**Return value**

Unordered array of members. Empty array if key does not exist.

**Example**

```redis
127.0.0.1:6379> SMEMBERS user:{user-42}:urls
1) "a1B2c3D4"
2) "x9Y8z7W6"
```

**Time complexity**

`O(N)` where `N` is the set size.

**Real use case**

List all short codes owned by a user.

**Common mistake**

Assuming results are sorted or insertion-ordered. Redis Sets are unordered.

**Phase note**

Powers `GET /users/:userId/urls` (sorted in application code for stable API output).

---

## SISMEMBER

**Syntax**

```redis
SISMEMBER key member
```

**What it does**

Checks whether a member exists in a set.

**Return value**

`1` if member exists, `0` otherwise.

**Example**

```redis
127.0.0.1:6379> SISMEMBER user:{user-42}:urls a1B2c3D4
(integer) 1
```

**Time complexity**

`O(1)`

**Real use case**

Ownership check before authorization logic in later phases.

**Common mistake**

Using `SMEMBERS` and scanning in the app when `SISMEMBER` is O(1).

**Phase note**

Powers `GET /users/:userId/urls/:code/owned`.

---

## SCARD

**Syntax**

```redis
SCARD key
```

**What it does**

Returns the number of members in a set.

**Return value**

Set size, or `0` if key does not exist.

**Example**

```redis
127.0.0.1:6379> SCARD user:{user-42}:urls
(integer) 12
```

**Time complexity**

`O(1)`

**Real use case**

Return count alongside list results without transferring every member twice.

**Common mistake**

Assuming `SCARD` stays accurate if you forget to `SREM` expired URLs — stale members inflate the count.

**Phase note**

Included in `GET /users/:userId/urls` response as `count`.

---

## SINTER

**Syntax**

```redis
SINTER key [key ...]
```

**What it does**

Returns members present in **all** given sets.

**Return value**

Array of shared members.

**Example**

```redis
127.0.0.1:6379> SINTER user:{user-a}:urls user:{user-b}:urls
1) "shared12"
```

**Time complexity**

`O(N * M)` worst case where `N` is the smallest set and `M` is the number of sets.

**Real use case**

Find URLs co-owned or shared across users, or common tags/categories.

**Common mistake**

Expecting set algebra to preserve order — results are unordered.

**Phase note**

Exposed via `GET /users/:userId/urls/compare/:otherUserId?operation=intersection`.

---

## SUNION

**Syntax**

```redis
SUNION key [key ...]
```

**What it does**

Returns the union of all given sets — every unique member from any set.

**Return value**

Array of unique members.

**Example**

```redis
127.0.0.1:6379> SUNION user:{user-a}:urls user:{user-b}:urls
```

**Time complexity**

`O(N)` where `N` is the total number of elements across all sets.

**Real use case**

Combine ownership lists for collaborative dashboards.

**Common mistake**

Using `SUNION` when you meant overlapping members only — that is `SINTER`.

**Phase note**

Exposed via compare endpoint with `operation=union`.

---

## SDIFF

**Syntax**

```redis
SDIFF key [key ...]
```

**What it does**

Returns members in the **first** set that are not in any of the other sets.

**Return value**

Array of members.

**Example**

```redis
127.0.0.1:6379> SDIFF user:{user-a}:urls user:{user-b}:urls
```

Returns codes owned by `user-a` but not `user-b`.

**Time complexity**

`O(N)` where `N` is the size of the first set.

**Real use case**

Find URLs exclusive to one user compared to another.

**Common mistake**

Reversing argument order — `SDIFF A B` is not the same as `SDIFF B A`.

**Phase note**

Exposed via compare endpoint with `operation=difference`.

---

## LPUSH

**Syntax**

```redis
LPUSH key element [element ...]
```

**What it does**

Inserts elements at the **head** (left) of a list — newest-first when you read from index 0.

**Return value**

Length of the list after push.

**Example**

```redis
127.0.0.1:6379> LPUSH url:{abc123}:recent-visits "{\"t\":\"...\"}"
(integer) 1
```

**Time complexity**

`O(N)` where `N` is the number of elements pushed.

**Real use case**

Record a visit at the front of a recent-visits feed.

**Common mistake**

Unbounded `LPUSH` without `LTRIM` — memory grows forever on popular URLs.

**Phase note**

Used on every redirect in Phase 4.

---

## RPUSH

**Syntax**

```redis
RPUSH key element [element ...]
```

**What it does**

Inserts elements at the **tail** (right) — queue / FIFO pattern.

**Phase note**

Documented for learning; Phase 4 uses `LPUSH` (stack/recent-first).

---

## LPOP / RPOP

**Syntax**

```redis
LPOP key [count]
RPOP key [count]
```

**What it does**

Removes and returns elements from the head (`LPOP`) or tail (`RPOP`).

**Common mistake**

Using Lists as a reliable job queue — pop is destructive; crashes lose work. Use Streams in Phase 6.

**Phase note**

Not used in redirect path; documented for queue vs stack contrast.

---

## LRANGE

**Syntax**

```redis
LRANGE key start stop
```

**What it does**

Returns a slice of the list inclusive of both indexes. `0 99` = first 100 elements.

**Time complexity**

`O(S+N)` where S is start offset and N is number of elements returned.

**Real use case**

`GET /urls/:code/visits` reads recent entries.

**Phase note**

After `LPUSH`, index `0` is the newest visit.

---

## LTRIM

**Syntax**

```redis
LTRIM key start stop
```

**What it does**

Keeps only the inclusive range; deletes all other elements.

**Example**

```redis
127.0.0.1:6379> LTRIM url:{abc123}:recent-visits 0 99
```

Keeps at most 100 entries after recent-first `LPUSH`.

**Common mistake**

Forgetting to trim — the most common List memory leak in production.

**Phase note**

Called immediately after every `LPUSH` in Phase 4.

---

## LLEN

**Syntax**

```redis
LLEN key
```

**What it does**

Returns list length.

**Time complexity**

`O(1)`

**Phase note**

Included in visits API response as `count`.

---

## BRPOP

**Syntax**

```redis
BRPOP key [key ...] timeout
```

**What it does**

Blocking pop from the tail — waits for an element or timeout.

**Common mistake**

Treating blocking list pop as durable messaging. No persistence, no acks.

**Phase note**

Documented only — Phase 6 Streams replace this pattern for analytics workers.

---

## ZADD

**Syntax**

```redis
ZADD key score member [score member ...]
```

**What it does**

Adds one or more members to a sorted set, or updates their scores if they already exist.

**Return value**

Number of **new** elements added (score updates on existing members do not count).

**Example**

```redis
127.0.0.1:6379> ZADD leaderboard:urls 0 a1B2c3D4
(integer) 1
```

**Time complexity**

`O(log N)` per element added.

**Real use case**

Register a new short URL on the leaderboard with score `0` when it is created.

**Common mistake**

Assuming `ZADD` fails on duplicate members — it updates the score instead.

**Phase note**

Called during `POST /urls` after successful URL creation.

---

## ZINCRBY

**Syntax**

```redis
ZINCRBY key increment member
```

**What it does**

Increments a member's score by `increment`. Creates the member with score `increment` if it does not exist.

**Return value**

The new score as a string/float.

**Example**

```redis
127.0.0.1:6379> ZINCRBY leaderboard:urls 1 a1B2c3D4
"3"
```

**Time complexity**

`O(log N)`

**Real use case**

Atomic click-count bump on redirect — same event as `HINCRBY clickCount` on the metadata hash.

**Common mistake**

Using `ZADD` with a read-modify-write in the app — race conditions under concurrent redirects. `ZINCRBY` is atomic.

**Phase note**

Called on every successful redirect in Phase 5.

---

## ZREM

**Syntax**

```redis
ZREM key member [member ...]
```

**What it does**

Removes members from a sorted set.

**Return value**

Number of members removed.

**Example**

```redis
127.0.0.1:6379> ZREM leaderboard:urls a1B2c3D4
(integer) 1
```

**Time complexity**

`O(log N)` per member removed.

**Real use case**

Remove a URL from the global leaderboard when it is deleted.

**Common mistake**

Forgetting `ZREM` when a URL expires by TTL — stale codes remain with old scores (same pattern as stale Set members in Phase 3).

**Phase note**

Called during `DELETE /urls/:code`.

---

## ZREVRANGE / ZRANGE

**Syntax**

```redis
ZREVRANGE key start stop [WITHSCORES]
ZRANGE key start stop [REV] [WITHSCORES]
```

**What it does**

Returns members in **score order**. `ZREVRANGE` (or `ZRANGE ... REV`) returns highest scores first — ideal for leaderboards.

**Return value**

Array of members, or member/score pairs with `WITHSCORES`.

**Example**

```redis
127.0.0.1:6379> ZREVRANGE leaderboard:urls 0 9 WITHSCORES
1) "x9Y8z7W6"
2) "42"
3) "a1B2c3D4"
4) "17"
```

**Time complexity**

`O(log N + M)` where M is the number of elements returned.

**Real use case**

`GET /leaderboard/urls?limit=10` — top 10 URLs by clicks.

**Common mistake**

Using `ZRANGE` without `REV` and expecting highest scores first — default order is ascending (lowest score first).

**Phase note**

Repository uses `zRangeWithScores(key, 0, limit - 1, { REV: true })`.

---

## ZREVRANK / ZRANK

**Syntax**

```redis
ZREVRANK key member
ZRANK key member
```

**What it does**

Returns the 0-based index of a member in score order. `ZREVRANK` ranks from highest score (rank 0 = #1).

**Return value**

Integer rank, or `nil` if member does not exist.

**Example**

```redis
127.0.0.1:6379> ZREVRANK leaderboard:urls a1B2c3D4
(integer) 2
```

API returns **1-based** rank (`ZREVRANK + 1`).

**Time complexity**

`O(log N)`

**Real use case**

`GET /leaderboard/urls/:code/rank` — "this URL is #3 globally."

**Common mistake**

Confusing Redis 0-based rank with user-facing 1-based rank.

**Phase note**

Powers rank endpoint; combined with `ZSCORE` for click count in the response.

---

## ZSCORE

**Syntax**

```redis
ZSCORE key member
```

**What it does**

Returns the score of a member.

**Return value**

Score as string/float, or `nil` if member does not exist.

**Example**

```redis
127.0.0.1:6379> ZSCORE leaderboard:urls a1B2c3D4
"17"
```

**Time complexity**

`O(1)`

**Real use case**

`GET /leaderboard/urls/:code/score` — click count from the leaderboard index.

**Common mistake**

Assuming `ZSCORE` validates the URL still exists — a member can outlive an expired `url:{code}` key.

**Phase note**

Exposed as `clickCount` in score/rank API responses.

---

## ZRANGEBYSCORE

**Syntax**

```redis
ZRANGEBYSCORE key min max [LIMIT offset count]
```

**What it does**

Returns members whose scores fall within `[min, max]` (inclusive by default).

**Return value**

Array of members in ascending score order.

**Example**

```redis
127.0.0.1:6379> ZRANGEBYSCORE leaderboard:urls 10 +inf
1) "a1B2c3D4"
2) "x9Y8z7W6"
```

**Time complexity**

`O(log N + M)` where M is the number of elements returned.

**Real use case**

`GET /leaderboard/urls/by-score?minScore=10` — find all URLs with at least 10 clicks.

**Common mistake**

Using `+inf` syntax incorrectly in clients — node-redis accepts `'+inf'` as the max bound.

**Phase note**

Powers the by-score filter endpoint for threshold-based discovery.

---

## XADD

**Syntax**

```redis
XADD key [MAXLEN [~] count] * field value [field value ...]
```

**What it does**

Appends one entry to a Redis Stream. Each entry gets a unique auto-generated ID (`milliseconds-sequence`). Use `*` to let Redis assign the ID.

**Return value**

The ID of the added entry (e.g. `1719234567890-0`).

**Example**

```redis
127.0.0.1:6379> XADD stream:click-events * code a1B2c3D4 timestamp 2026-07-18T18:00:00.000Z ipHash abc123 userAgent curl/8 ref https://google.com
"1719234567890-0"
```

**Time complexity**

`O(1)` for append; trimming adds amortized cost.

**Real use case**

Append-only click event log on every redirect — durable analytics separate from the bounded recent-visits List.

**Common mistake**

Treating Streams like Lists (`LPUSH`). Streams are append-only logs with IDs; use consumer groups for workers, not `LPOP`.

**Phase note**

Called on redirect in Phase 6. Optional `MAXLEN ~ 10000` caps stream size approximately.

---

## XLEN

**Syntax**

```redis
XLEN key
```

**What it does**

Returns the number of entries in a stream.

**Return value**

Integer length, or `0` if key does not exist.

**Example**

```redis
127.0.0.1:6379> XLEN stream:click-events
(integer) 42
```

**Time complexity**

`O(1)`

**Real use case**

`GET /analytics/clicks/count` — total events in the global click log.

**Phase note**

Powers stream length endpoint in Phase 6.

---

## XRANGE

**Syntax**

```redis
XRANGE key start end [COUNT count]
```

**What it does**

Returns stream entries in **ID order** (oldest first) within the given ID range. `-` = minimum ID, `+` = maximum ID.

**Return value**

Array of `[id, [field, value, field, value, ...]]` tuples.

**Example**

```redis
127.0.0.1:6379> XRANGE stream:click-events - + COUNT 2
1) 1) "1719234567890-0"
   2) 1) "code"
      2) "a1B2c3D4"
      3) "timestamp"
      4) "2026-07-18T18:00:00.000Z"
```

**Real use case**

Replay events from the beginning for batch analytics or backfill.

**Common mistake**

Expecting newest-first — use `XREVRANGE` for recent events.

**Phase note**

Documented for learning; API uses `XREVRANGE` for “latest events” UI.

---

## XREVRANGE

**Syntax**

```redis
XREVRANGE key end start [COUNT count]
```

**What it does**

Returns stream entries in **reverse ID order** (newest first).

**Example**

```redis
127.0.0.1:6379> XREVRANGE stream:click-events + - COUNT 5
```

**Real use case**

`GET /analytics/clicks?limit=20` — show latest click events.

**Phase note**

Primary read path for analytics API in Phase 6.

---

## XREAD

**Syntax**

```redis
XREAD [COUNT count] [BLOCK milliseconds] STREAMS key id [key id ...]
```

**What it does**

Read from one or more streams starting after a given ID. `BLOCK` waits for new data (blocking consumer without groups).

**Common mistake**

Using blocking `XREAD` in HTTP handlers — blocks the request thread. Prefer consumer groups or background workers.

**Phase note**

Documented for contrast; Phase 6 uses `XREADGROUP` for worker consumption.

---

## XGROUP CREATE

**Syntax**

```redis
XGROUP CREATE key group id [MKSTREAM]
```

**What it does**

Creates a **consumer group** on a stream. The group tracks which entries each consumer has read and which are pending (delivered but not acknowledged).

**Return value**

`OK` on success; `BUSYGROUP` error if group already exists.

**Example**

```redis
127.0.0.1:6379> XGROUP CREATE stream:click-events click-analytics 0 MKSTREAM
OK
```

**Real use case**

Enable multiple analytics workers to share load with at-least-once delivery.

**Common mistake**

Forgetting `MKSTREAM` when the stream does not exist yet — command fails unless stream key already exists.

**Phase note**

Repository creates group `click-analytics` idempotently (ignores `BUSYGROUP`).

---

## XREADGROUP

**Syntax**

```redis
XREADGROUP GROUP group consumer [COUNT count] [BLOCK ms] STREAMS key id
```

**What it does**

Read new entries **for this consumer group**. ID `>` means “only entries never delivered to this group yet.”

**Return value**

Stream name + messages, or nil when nothing available (non-blocking).

**Real use case**

`POST /analytics/clicks/consume` — worker pulls a batch of unprocessed click events.

**Common mistake**

Reading with `XREAD` instead of `XREADGROUP` when you need ack/retry — pending entries won't be tracked.

**Phase note**

Simulates an analytics worker in Phase 6; production workers run in a background process.

---

## XACK

**Syntax**

```redis
XACK key group id [id ...]
```

**What it does**

Marks stream entries as successfully processed for a consumer group — removes them from the **pending entries list**.

**Return value**

Number of entries acknowledged.

**Example**

```redis
127.0.0.1:6379> XACK stream:click-events click-analytics 1719234567890-0
(integer) 1
```

**Real use case**

After writing to a data warehouse or aggregate table, ack so Redis does not redeliver the event.

**Common mistake**

Never acking — pending list grows; events may be redelivered to other consumers on failure.

**Phase note**

`POST /analytics/clicks/ack` acknowledges processed event IDs.

---

## PUBLISH

**Syntax**

```redis
PUBLISH channel message
```

**What it does**

Sends a message to all clients currently **subscribed** to the channel. Fire-and-forget — no persistence, no ack.

**Return value**

Integer — number of subscribers that received the message (0 if nobody listening).

**Example**

```redis
127.0.0.1:6379> PUBLISH notifications:clicks "{\"type\":\"click\",\"code\":\"a1B2c3D4\"}"
(integer) 2
```

**Real use case**

Real-time “your link was clicked” fan-out to dashboards or SSE clients.

**Common mistake**

Using Pub/Sub as a durable queue — offline subscribers **miss** messages. Use Streams (Phase 6) for that.

**Phase note**

On redirect, publishes JSON to global, per-URL, and per-user notification channels.

---

## SUBSCRIBE

**Syntax**

```redis
SUBSCRIBE channel [channel ...]
```

**What it does**

Puts the connection into **subscriber mode**. Client receives messages pushed by publishers; cannot run normal commands on same connection until unsubscribed.

**Example**

```redis
127.0.0.1:6379> SUBSCRIBE notifications:clicks
Reading messages... (see test/script client)
```

**Real use case**

Live notification listener — `npm run script:subscribe-notifications` or SSE endpoint via duplicate connection.

**Common mistake**

Calling `GET`/`SET` on a subscribed connection — use `duplicate()` for a second connection for commands.

**Phase note**

`GET /notifications/live` uses a duplicate Redis client + `SUBSCRIBE`.

---

## UNSUBSCRIBE

**Syntax**

```redis
UNSUBSCRIBE [channel [channel ...]]
```

**What it does**

Leaves subscribed channels. No channels = unsubscribe from all.

**Phase note**

Called when SSE client disconnects to clean up the duplicate subscriber connection.

---

## PUBSUB NUMSUB

**Syntax**

```redis
PUBSUB NUMSUB [channel ...]
```

**What it does**

Returns subscriber count per channel (active `SUBSCRIBE` connections only).

**Example**

```redis
127.0.0.1:6379> PUBSUB NUMSUB notifications:url:{a1B2c3D4}
1) "notifications:url:{a1B2c3D4}"
2) (integer) 1
```

**Real use case**

`GET /notifications/subscribers` — check if anyone is listening before relying on live push.

**Phase note**

Powers subscriber count endpoint in Phase 7.

---

## INCR

**Syntax**

```redis
INCR key
```

**What it does**

Atomically increments a string counter by 1. Creates the key at `0` before incrementing if it does not exist.

**Return value**

The new integer value after increment.

**Example**

```redis
127.0.0.1:6379> INCR rate-limit:redirect:{abc123hash}:292892
(integer) 1
127.0.0.1:6379> INCR rate-limit:redirect:{abc123hash}:292892
(integer) 2
```

**Time complexity**

`O(1)`

**Real use case**

Fixed-window rate limiting — each allowed request bumps the counter for `(scope, client, window)`.

**Common mistake**

Using `GET` + `SET` in the app — two concurrent requests can both read the same count and bypass the limit. `INCR` is atomic.

**Phase note**

Called on `POST /urls` and `GET /:code` before handling the request (Phase 8).

---

## GET (rate-limit peek)

**Syntax**

```redis
GET key
```

**What it does**

Returns the string value of a key — for rate limits, the current request count in the window.

**Phase note**

`GET /rate-limit/status` uses `GET` (peek) without consuming a slot — contrast with `INCR` on actual requests.

---

## Redis transactions (overview)

Redis groups commands with **`MULTI`** … **`EXEC`**. Optional **`WATCH`** adds **optimistic locking** for read-modify-write flows.

| Concept | Meaning |
|---------|---------|
| Transaction | Commands queued after `MULTI`, executed together on `EXEC` |
| Atomic block | No other client's commands interleave **during** your `EXEC` |
| Not a SQL txn | **No rollback** — if command 3 fails, commands 1–2 already applied |
| Optimistic lock | `WATCH` detects concurrent changes; `EXEC` returns `null` → retry |
| Check-and-set | Read (outside txn) → queue writes → `EXEC`; abort if watched keys changed |

**In this repo:** redirect counters = `MULTI` only; delete URL = `WATCH` + `MULTI` + retry loop.

---

## MULTI

**Syntax**

```redis
MULTI
HINCRBY url:{code}:meta clickCount 1
HSET url:{code}:meta updatedAt 2026-07-18T20:00:00.000Z
ZINCRBY leaderboard:urls 1 {code}
EXEC
```

**Example session**

```redis
127.0.0.1:6379> MULTI
OK
127.0.0.1:6379> HINCRBY url:{abc}:meta clickCount 1
QUEUED
127.0.0.1:6379> ZINCRBY leaderboard:urls 1 abc
QUEUED
127.0.0.1:6379> EXEC
1) (integer) 5
2) "5"
```

**What it does**

Starts a transaction on the current connection. Every command after `MULTI` is **queued** (reply `QUEUED`) until **`EXEC`** runs the whole list **atomically** — no other client's commands run in the middle of that `EXEC` block.

Important: between your `MULTI` and `EXEC`, other clients **can** still modify keys. Atomicity applies only to the **execution** of your queued commands, not to “nothing changed elsewhere while I was thinking.” Use **`WATCH`** when that matters.

**Common mistake**

Assuming `MULTI` alone runs commands — you must call `EXEC`. Forgetting `EXEC` leaves an open transaction on the connection.

**Phase note**

Redirect click counters (`incrementClickCountersAtomically`) and delete URL writes (inside `deleteUrlAtomically`).

---

## EXEC

**Syntax**

```redis
EXEC
```

**Example replies**

```redis
# Success — array of results, one per queued command
127.0.0.1:6379> EXEC
1) (integer) 1
2) (integer) 1

# WATCH conflict — transaction aborted, nothing executed
127.0.0.1:6379> EXEC
(nil)
```

**What it does**

Runs all commands queued since `MULTI`. Returns an **array** of replies in order.

If **`WATCH`** was used and a watched key changed before `EXEC`, Redis **discards** the transaction and returns **`null`** / `(nil)` — not an error. Your app must **retry** the whole read → `MULTI` → `EXEC` sequence (see `deleteUrlAtomically`, max 5 retries).

**Common mistake**

Treating `null` from `EXEC` as success. Always check and retry on optimistic lock failure.

**Phase note**

End of every transaction in `url-transactions-repository.ts`.

---

## WATCH

**Syntax**

```redis
WATCH url:{abc12345}
EXISTS url:{abc12345}
HGET url:{abc12345}:meta ownerId
MULTI
DEL url:{abc12345}
...
EXEC
```

**What it does**

**Optimistic locking.** Marks one or more keys; Redis remembers their state. If **any watched key is modified** (or deleted, or expired) before your `EXEC`, the transaction is **aborted** and `EXEC` returns `null`.

Typical pattern (check-and-set):

1. `WATCH` keys you depend on  
2. **Read** current state (normal commands — not inside `MULTI`)  
3. Decide what to write  
4. `MULTI` → queue writes → `EXEC`  
5. If `EXEC` is `null`, someone else won — go back to step 1  

We use this on **delete** because we read `ownerId` from meta, then delete five keys. If the URL expired between read and `EXEC`, we must not run a stale cleanup.

**Optimistic vs pessimistic**

| | Optimistic (`WATCH`) | Pessimistic (Phase 12 lock) |
|--|---------------------|----------------------------|
| Lock timing | Check at commit | Lock before read |
| Contention | Retries on conflict | Waits or fails if locked |
| Best when | Conflicts rare | Hot keys, must serialize |

**Common mistake**

Watching too many hot keys — high contention causes retry storms. Watch the minimum key(s) that define your invariant (we watch `url:{code}` only).

**Another mistake**

Putting the **read** inside `MULTI`. Reads in the transaction see a fixed snapshot only at `EXEC` time for queued writes — conditional logic based on pre-txn reads belongs **after** `WATCH`, **before** `MULTI`.

**Phase note**

`deleteUrlAtomically` watches `url:{code}`; `UNWATCH` when URL already missing.

---

## UNWATCH

**Syntax**

```redis
UNWATCH
```

**What it does**

Clears all watched keys without running a transaction.

**Phase note**

Called when delete finds the URL key already missing.

---

## DISCARD

**Syntax**

```redis
DISCARD
```

**What it does**

Aborts a `MULTI` block — discards queued commands without running them.

**Phase note**

Documented for learning; app uses retry-on-null-EXEC instead.

---

## Pipelining (`execAsPipeline`)

**Syntax (node-redis 4.x)**

```typescript
const [url, ttl, meta] = await redis
  .multi()
  .get('url:{code}')
  .ttl('url:{code}')
  .hGetAll('url:{code}:meta')
  .execAsPipeline();
```

**What it does**

Sends multiple commands in **one network round trip**. Unlike `MULTI`/`EXEC`, commands are **not** atomic — other clients can interleave between them.

**Common mistake**

Using a pipeline when you need all-or-nothing guarantees — use `MULTI`/`EXEC` (Phase 9) or Lua (Phase 11) instead.

**Another mistake**

Assuming `Promise.all([client.get(), client.ttl()])` is always one round trip — node-redis auto-pipelines same-tick commands, but explicit `execAsPipeline()` is clearer across repository boundaries.

**Phase note**

URL lookup, redirect side effects, batch `EXISTS`, and rank reads (Phase 10).

---

## EVAL

**Syntax**

```redis
EVAL "return redis.call('GET', KEYS[1])" 1 mykey
```

**What it does**

Runs a **Lua script** on the Redis server. The entire script executes **atomically** — no other command runs in the middle. Use when you need conditionals (`if`), loops, or read-then-write logic that `MULTI`/`EXEC` cannot express.

**Arguments**

- Script source string  
- `numkeys` — how many of the following args are `KEYS[]`  
- `KEYS[1..n]` then `ARGV[1..m]`  

**Common mistake**

Passing keys in `ARGV` instead of `KEYS` — in Redis Cluster, only `KEYS` are slot-aware.

**Phase note**

Teaching / fallback; production uses `EVALSHA` after `SCRIPT LOAD`.

---

## EVALSHA

**Syntax**

```redis
EVALSHA 2b77a907692c4e240f9f9a8c8d482b6539d5e3a 1 rate-limit:create:{hash}:489234 60
```

**What it does**

Same as `EVAL`, but references a script already cached on the server by **SHA1** hash. Faster on hot paths (no script body sent every call).

**Common mistake**

`NOSCRIPT` error after `SCRIPT FLUSH` or Redis restart — client must reload (`SCRIPT LOAD` or full `EVAL` once). node-redis `defineScript` handles this at connect.

**Phase note**

`rateLimitConsume` and `createUrlAtomic` — see `GET /lua/scripts`.

---

## SCRIPT LOAD

**Syntax**

```redis
SCRIPT LOAD "local c = redis.call('INCR', KEYS[1]) ..."
```

**What it does**

Stores script on server, returns SHA1. Subsequent calls use `EVALSHA`.

**Phase note**

node-redis runs this automatically for scripts in `createClient({ scripts })`.

---

## SET NX EX (lock)

**Syntax**

```redis
SET lock:url:{abc12345} 550e8400-e29b-41d4-a716-446655440000 NX EX 10
```

**What it does**

**Acquire a distributed lock** — sets the key only if it does not exist (`NX`), with automatic expiry (`EX`). Returns `OK` if acquired, `(nil)` if another holder has the lock.

The value must be a **unique token** (UUID) so only the owner can release via compare-and-del Lua.

**Common mistake**

Releasing with plain `DEL` — if your TTL expired and another client acquired the lock, you would delete *their* lock.

**Another mistake**

Lock without TTL — a crashed process leaves the resource locked forever.

**Phase note**

`PATCH /urls/:code/meta` and `DELETE /urls/:code`; release via `releaseLock` Lua script.

---

## SETBIT

**Syntax**

```redis
SETBIT bitmap:daily-clicks:{2026-07-19} 12345 1
```

**What it does**

Sets or clears a single bit at offset in a string key (Redis treats the string as a bitmap).

**Phase note**

Redirect path — IP hash maps to offset mod 65536 in `bitmap:daily-clicks:{date}`.

---

## BITCOUNT

**Syntax**

```redis
BITCOUNT bitmap:daily-clicks:{2026-07-19}
```

**What it does**

Counts bits set to 1 — approximate “how many distinct buckets saw activity today.”

**Phase note**

`GET /analytics/daily-clicks`.

---

## PFADD

**Syntax**

```redis
PFADD hll:unique-visitors:{abc12345} deadbeef01234567
```

**What it does**

Adds an element to a HyperLogLog structure (creates key if missing).

**Phase note**

Redirect — stores hashed IP per URL for cardinality estimate.

---

## PFCOUNT

**Syntax**

```redis
PFCOUNT hll:unique-visitors:{abc12345}
```

**What it does**

Returns estimated number of unique elements (~0.81% standard error).

**Phase note**

`GET /analytics/urls/:code/unique-visitors`.

---

## GEOADD

**Syntax**

```redis
GEOADD geo:url-origins -122.4194 37.7749 abc12345
```

**What it does**

Stores a member with longitude/latitude in a geospatial sorted set.

**Phase note**

Optional on `POST /urls` when latitude and longitude are provided.

---

## GEORADIUS

**Syntax**

```redis
GEORADIUS geo:url-origins -122.4194 37.7749 50 km WITHDIST WITHCOORD COUNT 20 ASC
```

**What it does**

Returns members within radius of a point, optionally with distance and coordinates.

**Phase note**

`GET /analytics/geo/nearby`.

---

## SET EX (cache)

**Syntax**

```redis
SET cache:url-record:{abc12345} "{\"code\":\"abc12345\",...}" EX 60
```

**What it does**

Stores JSON cache entry with TTL — cache-aside populate on lookup miss.

**Phase note**

Phase 14 — default 60s TTL for assembled `UrlRecord`.

---

## INFO

**Syntax**

```redis
INFO memory
INFO server
```

**What it does**

Returns server statistics as plain text sections — memory, version, clients, keyspace.

**Phase note**

Phase 15 — parsed subset exposed at `GET /ops/redis-info` and readiness.

