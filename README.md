# GoWilder

A personal web app for searching and comparing Frontier Airlines flights, built around getting the most out of a **GoWild! Pass**.

> **Status:** Milestone 4 (Anywhere).

## Run it (Mac mini)

Requires Node 22+.

```bash
cp .env.example .env
npm install
npm run dev
```

Then open http://localhost:5173. Searches run in headless Chrome (driven by Playwright): no windows or tabs, results show only in GoWilder. If Frontier starts showing bot checks, set `BROWSER_MODE=hidden` in `.env` so a window can pop up for you to solve it (or `visible` to watch searches).

Needs Google Chrome installed. To use Playwright's own Chromium instead, set `BROWSER_CHANNEL=` and run `npx playwright install chromium`.

If a search fails, a snapshot of the page is saved in `data/debug/` (HTML + screenshot) to help fix the parser. The API runs on http://127.0.0.1:8787.

Other commands: `npm test` (backend tests), `npm run typecheck`, `npm run build`.

## Milestones

1. **Foundation** ✅ Airport dropdowns from Frontier's route list, multi-origin picker, "Anywhere" option, route preview.
2. **One route** ✅ Search one origin to one destination via Playwright; fare table with GoWild!, Discount Den and standard fares, seats left, layovers, overnight flags, GoWild! window note.
3. **Many origins to one destination** ✅ Results stream in route by route with a progress bar, per-route chips (click to filter), combined table with a route column, sort by GoWild! price / departure / duration, Stop button.
4. **Anywhere** ✅ Leave "To" as Anywhere to search every destination your origins fly to (domestic only by default). Destination cards ranked by cheapest GoWild!, tap one to see its flights.
5. Polish and UI redesign.
6. Phone access (Tailscale, mobile layout) and solving bot checks from your phone.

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

## Phone access

See [docs/phone-access.md](docs/phone-access.md): `npm run serve:awake` on the Mac mini plus Tailscale gives you the app on your phone from anywhere.

To share a public link with friends (no app needed on their side), see [docs/share-with-friends.md](docs/share-with-friends.md).
