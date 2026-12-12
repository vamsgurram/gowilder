# GoWilder

A personal web app for searching and comparing Frontier Airlines flights, built around getting the most out of a **GoWild! Pass**.

> **Status:** Milestone 2 (one-route search).

## Run it (Mac mini)

Requires Node 22+.

```bash
cp .env.example .env
npm install
npm run dev
```

Then open http://localhost:5173. The first search opens a Chrome window (driven by Playwright) that loads Frontier's normal search page; leave it open. If Frontier shows a bot check, solve it in that window and the search continues.

Needs Google Chrome installed. To use Playwright's own Chromium instead, set `BROWSER_CHANNEL=` and run `npx playwright install chromium`.

If a search fails, a snapshot of the page is saved in `data/debug/` (HTML + screenshot) to help fix the parser. The API runs on http://127.0.0.1:8787.

Other commands: `npm test` (backend tests), `npm run typecheck`, `npm run build`.

## Milestones

1. **Foundation** ✅ Airport dropdowns from Frontier's route list, multi-origin picker, "Anywhere" option, route preview.
2. **One route** ✅ Search one origin to one destination via Playwright; fare table with GoWild!, Discount Den, standard and bundle fares, seats left, layovers, overnight flags, GoWild! window note.
3. Many origins to one destination, streamed results.
4. Anywhere (domestic by default).
5. Polish.

## Goals (planning scope)

- **Multi-origin → multi-destination search**: one or more origin airports (or a saved group) to anywhere Frontier flies, or to a custom watchlist.
- **Side-by-side fare comparison**: GoWild! ($0.01 base + taxes/fees, peak-day / early-booking charges), Discount Den, standard and bundle fares, with add-on awareness (bags, seats).
- **GoWild! optimization**:
  - Booking-window highlighting (domestic: day before departure; international: 10 days before) vs. early-booking or peak-day charge dates.
  - Multi-leg / positioning options, return-leg risk, connection reliability.
- **Personal utilities**: saved airport groups, watchlists and alerts, trip notes, cost-per-trip tracking.

## Repository layout

```
gowilder/
├── frontend/        # React + TypeScript (Vite, Tailwind)
├── backend/         # Node + TypeScript (Fastify); Playwright from milestone 2
├── shared/          # Types shared by frontend and backend
├── data/fixtures/   # Mock/sample flight & fare data for offline development
├── docs/            # Plans, architecture notes, decisions
├── .env.example     # Environment variable template (copy to .env)
└── .editorconfig
```

## Disclaimer

Personal, non-commercial project. Not affiliated with Frontier Airlines. Any data collection must respect Frontier's terms of service.
