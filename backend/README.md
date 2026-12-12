# Backend

Node + TypeScript (Fastify).

- `GET /api/markets`: Frontier airports and route map from `Resource/GetMarkets`, cached in memory for 24 hours. Falls back to `data/fixtures/markets.sample.json` if Frontier cannot be reached.
- `GET /api/health`
- `GET /api/route?origin=PHL&destination=ATL&date=2026-12-13`: opens Frontier's search page in a persistent Chrome (Playwright), captures the `GetLowFareAvailability` response (or the page's embedded flight data), and returns normalized flights. Up to `SEARCH_CONCURRENCY` (default 3) hidden tabs load routes in parallel, with starts spaced 1-3 s apart; results cached 15 minutes. Status is `ok`, `no-flights`, `blocked` (bot check) or `error`.
- `GET /api/search?origins=PHL,BWI&destinations=MCO&date=2026-12-13`: Server-Sent Events. Plans only routes Frontier flies, then streams `plan`, `start`, `route` (a RouteResult) per route and `done`. Routes run in parallel and each result is sent as soon as it finishes; routes not yet started are skipped if the client disconnects. Max 250 routes.
