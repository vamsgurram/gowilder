# Backend

Node + TypeScript (Fastify).

- `GET /api/markets`: Frontier airports and route map from `Resource/GetMarkets`, cached in memory for 24 hours. Falls back to `data/fixtures/markets.sample.json` if Frontier cannot be reached.
- `GET /api/health`
- `GET /api/route?origin=PHL&destination=ATL&date=2026-12-13`: opens Frontier's search page in a persistent Chrome (Playwright), captures the `GetLowFareAvailability` response (or the page's embedded flight data), and returns normalized flights. Up to `SEARCH_CONCURRENCY` (default 3) workers load routes in parallel. Each worker is a separate browser context so it has its own Frontier session (a shared session makes parallel searches overwrite each other); non-session cookies such as the bot-check pass are shared via `.browser-profile/shared-cookies.json`. Flights that don't match the requested route are rejected, with starts spaced 1-3 s apart; results cached 15 minutes. Status is `ok`, `no-flights`, `blocked` (bot check) or `error`.
- `GET /api/search?origins=PHL,BWI&destinations=MCO&date=2026-12-13`: Server-Sent Events. Plans only routes Frontier flies, then streams `plan`, `start`, `route` (a RouteResult) per route and `done`. Routes run in parallel and each result is sent as soon as it finishes; routes not yet started are skipped if the client disconnects. Max 250 routes.
- Before searching, routes are checked against Frontier's route calendar (`/Flight/RetrieveSchedule`, ~0.1 s each, fetched in parallel from inside the browser) and routes with no flights that date are skipped (sent as `skipped` in the `plan` event). If the calendar can't be read, nothing is skipped.
- Worker pages skip images, fonts, media and analytics (`LIGHT_PAGES=true`).
- Frontier refuses a session with HTTP 406 after about 5 searches. Each worker retires its session after `SEARCHES_PER_SESSION` (default 4) searches, and a refused route is retried once in a fresh session. Calendar lookups use a throwaway session.
