# Toko Kue CS

AI-assisted customer service for a **fictional** pre-order bakery, built as a TypeScript
microservices learning project.

Live health check: <https://kue.rifqisetiawan.my.id/health/ready>

## Requirements

Node.js 24+, pnpm 12, and [gitleaks](https://github.com/gitleaks/gitleaks) on `PATH`
(used by the pre-commit hook).

## Commands

```sh
pnpm install
docker compose -f compose.dev.yml up -d --wait postgres nats   # needed by the tests
pnpm test          # unit and integration tests
pnpm lint          # ESLint (type-aware)
pnpm typecheck
pnpm lint:arch     # dependency direction rules
pnpm test:arch     # proves those rules reject violations
```
