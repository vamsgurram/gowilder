# GoWilder

A personal web app for searching and comparing Frontier Airlines flights, built around getting the most out of a **GoWild! Pass**. It's read-only: it shows fares, it never books or logs in.

## What it does

- Pick up to **3 origin airports** and any number of destinations. **Leave "To" empty to search anywhere** Frontier flies from your origins (domestic only by default, with a toggle).
- One departure date per search. Results stream in route by route, ranked by cheapest GoWild! fare, with flights, stops, layovers, seats left and a colour legend for **GoWild!**, **Discount Den** and **Standard** fares.
- Dark, phone-friendly layout. Searches run in headless Chrome (Playwright) on your Mac, so nothing opens on screen and results show only in GoWilder.
- Paced to stay under Frontier's rate limit: one search start every 4-5 seconds, shared by everyone using the app. If Frontier refuses a request (HTTP 406), the search pauses instead of piling on; try again in 15-20 minutes.
- A 15-minute cache answers repeat routes instantly.

## Run it (Mac mini)

Requires Node 22+ and Google Chrome.

```bash
npm install
cp .env.example .env     # optional: the defaults work, .env just lists the settings
```

**Everyday use / sharing** (builds the app and serves everything on http://localhost:8787):

```bash
npm run serve:awake      # same as `npm run serve`, but keeps the Mac awake
```

**Development** (hot reload on http://localhost:5173, API on 8787):

```bash
npm run dev
```

If port 5173 is busy, Vite picks the next one and prints it. Quit old copies first (`pkill -f vite`) so you don't look at a stale page.

Other commands: `npm test`, `npm run typecheck`, `npm run build`. If a search fails, a snapshot is saved in `data/debug/` to help fix the parser.

## Settings (`.env`)

Copy `.env.example` to `.env`; every setting is explained there. The ones you're most likely to touch:

| Setting | Default | What it does |
| --- | --- | --- |
| `BROWSER_MODE` | `headless` | `hidden` lets a window pop up so you can solve a bot check; `visible` shows the windows |
| `MIN_DELAY_SECONDS` / `MAX_DELAY_SECONDS` | `4` / `5` | Pause between search starts. Much lower gets refused by Frontier |
| `MAX_ROUTES_PER_SEARCH` | `150` in `.env.example` (`500` if unset) | Largest Anywhere search allowed. Lower for a public link |
| `MAX_SEARCHES_PER_PERSON`, `MAX_WAITING_SEARCHES` | `2`, `8` | Sharing limits |
| `CACHE_TTL_MINUTES` | `15` | How long a route's result is reused |
| `LOG_LEVEL` | `warn` in `.env.example` | `info` logs every request |

Restart the app after editing `.env`. `.env` is git-ignored.

## Sharing

- **Your phone from anywhere (private):** [docs/phone-access.md](docs/phone-access.md), using Tailscale.
- **A public link for friends (no app needed):** [docs/share-with-friends.md](docs/share-with-friends.md), using Tailscale Funnel: `tailscale funnel --bg localhost:8787` to start, `tailscale funnel --https=443 off` to stop.

Everyone's searches go out from your Mac mini and home connection, so they all share one Frontier limit. Searches take turns (one at a time, with a waiting line and per-person limits) to protect it. The Mac must stay on and running `npm run serve:awake`.

## Not built (on purpose)

No login, no booking, no bag or seat pricing, no saved searches or alerts. Solving a bot check from your phone is deferred until Frontier ever shows a real captcha (so far every refusal has been a rate limit).

## Repository layout

```
gowilder/
├── frontend/        # React + TypeScript (Vite, Tailwind)
├── backend/         # Node + TypeScript (Fastify, Playwright); serves the built frontend
├── shared/          # Types shared by frontend and backend
├── data/fixtures/   # Sample Frontier data for offline development and tests
├── docs/            # Phone access and sharing guides
├── .env.example     # Settings template (copy to .env)
└── .editorconfig
```

## Disclaimer

Personal, non-commercial project. Not affiliated with Frontier Airlines. Any data collection must respect Frontier's terms of service.
