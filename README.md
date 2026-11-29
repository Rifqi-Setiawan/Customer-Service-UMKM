# Toko Kue CS

AI customer service for **Dapur Manis**, a fictional pre-order bakery. Buyers chat to ask about
products, check stock and daily capacity, and place pre-orders; the seller manages orders, stock and
conversations from a dashboard. Built end to end in TypeScript as a microservices learning project.

Live demo: <https://kue.rifqisetiawan.my.id> · health: <https://kue.rifqisetiawan.my.id/health/ready>

> Everything here is fictional. Payments are simulated. Do not enter real personal data in the demo.

## What it does

- Chat that answers from real data: prices, stock and capacity come from tools, never from the model.
- The assistant can only create a **draft** order. Confirming and paying are buttons that call the
  order service directly, so a prompt cannot place an order.
- Hands the chat to a human on complaints, haggling, uncertainty, or when the model is unavailable.
- Pre-order rules: lead time per product, daily production capacity, 50% deposit, payment deadline.
- Seller dashboard with a public **demo seller** that only sees data from the visitor's own browser.

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|HTTPS| G[gateway<br/>auth · rate limit · web]
  G --> C[chat]
  G --> O[order]
  G --> K[catalog]
  C -->|stream| A[ai<br/>tools · RAG · budget]
  A --> K
  A --> O
  O -->|reserve| K
  O -. events .-> N[(NATS JetStream)]
  K -. events .-> N
  C -. events .-> N
  N -.-> K
  N -.-> C
  N -.-> A
  G & C & O & K & A --> P[(PostgreSQL + pgvector<br/>one database per service)]
```

| Service   | Owns                                    | Notable techniques                                                 |
| --------- | --------------------------------------- | ------------------------------------------------------------------ |
| `gateway` | sessions, sellers                       | signed buyer cookie, argon2id, CSRF header, rate limit, CSP, SPA   |
| `catalog` | products, stock, capacity, reservations | conditional updates, idempotent reservations, tombstones           |
| `order`   | orders                                  | state machine, saga orchestration, optimistic locking, expiry jobs |
| `chat`    | conversations, messages                 | handoff, rate limit, SSE live updates, inbox de-duplication        |
| `ai`      | knowledge, token usage                  | tool calling, streaming, pgvector search, circuit breaker, eval    |

Each service is layered `domain → application → infrastructure/interface` with manual dependency
injection in `main.ts`; the direction is enforced by `dependency-cruiser` and proven by `pnpm test:arch`.
Events use a transactional outbox and at-least-once delivery with a dead-letter stream.
Traces follow a request across all services, including over events (OpenTelemetry).

Decisions: [`docs/adr`](docs/adr). Learning notes per phase (Indonesian): [`docs/belajar`](docs/belajar).
Operations: [`docs/runbook`](docs/runbook), [`deploy/README.md`](deploy/README.md).

## Running locally

Requirements: Node.js 24+, pnpm 12, Docker, and [gitleaks](https://github.com/gitleaks/gitleaks).

```sh
pnpm install
docker compose -f compose.dev.yml up -d --build --wait       # whole stack on http://127.0.0.1:3181
docker compose -f compose.dev.yml -f compose.e2e.yml up -d --build --wait   # same, with a fake LLM
```

Without `LLM_*` variables the assistant runs in degraded mode and hands every chat to the seller.
The dev seller login is `pemilik` / `local-dev-owner-password`.

## Quality

```sh
pnpm test          # unit + integration (needs the dev postgres and nats containers)
pnpm lint && pnpm typecheck && pnpm lint:arch && pnpm test:arch
bash deploy/deploy.test.sh
pnpm --filter @toko/e2e e2e                         # Playwright, against a running stack
pnpm --filter @toko/ai build && pnpm --filter @toko/ai eval eval-results.md   # needs a real LLM
node scripts/load-test.mjs http://127.0.0.1:3181
```

CI runs formatting, lint, architecture rules, type checks, tests against real Postgres and NATS,
secret scanning, dependency audit, image builds and Playwright, then publishes images and deploys
`main` with automatic rollback.

## License

MIT
