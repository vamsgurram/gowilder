# Backend

Node + TypeScript (Fastify).

- `GET /api/markets`: Frontier airports and route map from `Resource/GetMarkets`, cached in memory for 24 hours. Falls back to `data/fixtures/markets.sample.json` if Frontier cannot be reached.
- `GET /api/health`
