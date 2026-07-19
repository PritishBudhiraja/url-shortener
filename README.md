# URL Shortener

A production-style URL shortener and click-analytics platform with a **React** frontend
and **Fastify** API backend, powered by **Redis**. Features atomic Lua scripts, real-time
analytics, rate limiting, and a modern UI built with TanStack and shadcn/ui.

## Monorepo Structure

```
url-shortener/
├── api/              # Fastify backend (TypeScript, Redis)
├── web/              # React frontend (TanStack, Tailwind, shadcn/ui)
├── packages/shared/  # Shared Zod schemas and validation helpers
├── docker-compose.yml
└── package.json      # npm workspaces root
```

## Features

### API
- Short-code creation with collision-safe, atomic writes (Lua `EVALSHA`)
- Fast redirects with click counting and recent-visit history
- Per-IP rate limiting (create + redirect) via a reusable preHandler
- Leaderboard of top URLs (sorted sets) and per-user URL sets
- Analytics: unique visitors (HyperLogLog), daily-active bitmaps, click event stream
- Geospatial "nearby URLs" queries
- Cache-aside record lookups with explicit invalidation
- Live click notifications over Server-Sent Events (pub/sub)
- OpenAPI/Swagger docs, health/readiness probes, graceful shutdown

### Web UI
- Create and manage short URLs
- Real-time click notifications
- Analytics dashboard with charts
- Leaderboard of top URLs
- Demo data seeding for testing

## Tech Stack

| Layer | Technologies |
|-------|-------------|
| **API** | Node.js 22+, Fastify 5, TypeScript, Redis 6, Zod, Vitest |
| **Web** | React 19, TanStack (Router, Query, Table, Form), Tailwind CSS, shadcn/ui |
| **Tooling** | Biome (lint + format), npm workspaces, Docker |

## Quick Start

```bash
# Start Redis
docker compose up -d redis

# Install all dependencies
npm install

# Start both API and Web in dev mode
npm run dev

# Or start individually
npm run dev:api    # API on http://127.0.0.1:3000
npm run dev:web    # Web on http://127.0.0.1:5173
```

## Scripts

```bash
npm run dev          # Start both API and Web
npm run dev:api      # Start API only
npm run dev:web      # Start Web only
npm run build        # Build all workspaces
npm test             # Run API tests
npm run typecheck    # Type-check all workspaces
npm run check        # Lint + format check all workspaces
```

## Configuration

API configuration via environment variables (see [api/.env.example](./api/.env.example)).

## Documentation

| Doc | Purpose |
|-----|---------|
| [api/docs/openapi.yaml](./api/docs/openapi.yaml) | OpenAPI specification (served at `/docs`) |
| [api/docs/REDIS_CATALOG.md](./api/docs/REDIS_CATALOG.md) | Every Redis key and command used |
| [api/docs/DATA_MODEL.md](./api/docs/DATA_MODEL.md) | Data model, TTLs, cleanup |
| [api/docs/DECISIONS.md](./api/docs/DECISIONS.md) | Design decisions and trade-offs |
| [api/docs/REDIS_NOTES.md](./api/docs/REDIS_NOTES.md) | Redis command reference |
| [api/docs/BUILD_JOURNAL.md](./api/docs/BUILD_JOURNAL.md) | Development log |

## License

[MIT](./LICENSE)
