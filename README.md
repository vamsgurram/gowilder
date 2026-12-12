# GoWilder

A personal web app for searching and comparing Frontier Airlines flights, built around getting the most out of a **GoWild! Pass**.

> **Status:** Project skeleton only. No features yet. Architecture and stack are pending the planning step.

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
├── frontend/        # Web UI (stack TBD)
├── backend/         # API, data fetching, scheduling (stack TBD)
├── data/fixtures/   # Mock/sample flight & fare data for offline development
├── docs/            # Plans, architecture notes, decisions
├── .env.example     # Environment variable template (copy to .env)
└── .editorconfig
```

## Getting started

1. Copy `.env.example` to `.env` and fill in values once the data source is chosen.
2. Setup instructions for `frontend/` and `backend/` will be added after the stack is confirmed.

## Workflow

1. Skeleton ✅
2. Clarifying questions (in progress)
3. Concrete plan: architecture, data flow, UI/UX, roadmap
4. Explicit approval
5. Build in milestones

## Disclaimer

Personal, non-commercial project. Not affiliated with Frontier Airlines. Any data collection must respect Frontier's terms of service.
