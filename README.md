# URL Shortener

A production-style URL shortener and click-analytics service built on **Fastify**,
**TypeScript**, and **Redis**. It focuses on correct, atomic Redis usage — Lua scripts,
transactions, pipelines, HyperLogLog, streams, geospatial queries, and per-IP rate
limiting — behind a clean, layered API.

## Features

- Short-code creation with collision-safe, atomic writes (Lua `EVALSHA`)
- Fast redirects with click counting and recent-visit history
- Per-IP rate limiting (create + redirect) via a reusable preHandler
- Leaderboard of top URLs (sorted sets) and per-user URL sets
- Analytics: unique visitors (HyperLogLog), daily-active bitmaps, click event stream
- Geospatial "nearby URLs" queries
- Cache-aside record lookups with explicit invalidation
- Live click notifications over Server-Sent Events (pub/sub)
- OpenAPI/Swagger docs, health/readiness probes, graceful shutdown

## Tech stack

Node.js 20+ · Fastify 5 · TypeScript · Redis 6 (node-redis) · Zod · Pino · Vitest · Biome

## Quick start

```bash
docker compose up -d redis
npm install
npm run dev
```

- API: http://127.0.0.1:3000
- Swagger UI: http://127.0.0.1:3000/docs
- Health: http://127.0.0.1:3000/health

Configuration is read from environment variables (see [.env.example](./.env.example)).

## Scripts

```bash
npm run dev         # watch-mode dev server
npm run build       # compile to dist/
npm start           # run compiled server
npm test            # run the test suite (needs Redis)
npm run typecheck   # type-check without emitting
npm run check       # Biome lint + format check
```

## Architecture

Requests flow through a thin routing layer into cohesive domain services, which depend
on focused repositories that own their Redis access:

```
routes/  ->  services/  ->  repositories/  ->  redis (client + lua)
```

Validation happens at the HTTP boundary with Zod, errors are handled centrally, and
every repository is namespaced by a key prefix so tests run in full isolation.

## Documentation

| Doc | Purpose |
|-----|---------|
| [docs/openapi.yaml](./docs/openapi.yaml) | OpenAPI specification (served at `/docs`) |
| [docs/REDIS_CATALOG.md](./docs/REDIS_CATALOG.md) | Every Redis key and command used, by feature |
| [docs/DATA_MODEL.md](./docs/DATA_MODEL.md) | Data model, TTLs, cleanup, and failure modes |
| [docs/DECISIONS.md](./docs/DECISIONS.md) | Design decisions and trade-off log |
| [docs/REDIS_NOTES.md](./docs/REDIS_NOTES.md) | Redis command reference (syntax, examples) |
| [docs/QUESTIONNAIRE.md](./docs/QUESTIONNAIRE.md) | Design Q&A about the system and its Redis usage |
| [docs/BUILD_JOURNAL.md](./docs/BUILD_JOURNAL.md) | Development log — how the service was built, phase by phase |

## License

[MIT](./LICENSE)
