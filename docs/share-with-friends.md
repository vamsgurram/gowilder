# Sharing GoWilder with friends (public link)

Tailscale Funnel gives your Mac mini a public HTTPS address. Friends just open the link in any browser: no app,
no account. You only need Tailscale on the Mac mini.

## Set it up

1. Install Tailscale on the Mac mini and sign in (<https://tailscale.com/download>).
2. In the gowilder folder:
   ```
   npm install
   npm run serve:awake
   ```
3. In a second terminal:
   ```
   tailscale funnel --bg localhost:8787
   ```
   Tailscale may ask you to enable HTTPS and Funnel for your tailnet the first time (it prints a link; one click).
   It then prints your public address, like `https://mac-mini.tail1234.ts.net`. That's the link to share.
4. Check it: `tailscale funnel status`. Turn it off any time: `tailscale funnel reset`.

The Mac mini must stay on, awake and running `npm run serve:awake`.

## How sharing is kept safe for your Frontier allowance

Frontier only tolerates about one search every 4-5 seconds from your home connection, however many people ask. So:

- **Searches take turns.** One search runs at a time. Everyone else sees "Waiting in line: N searches ahead of yours".
- **Limits per person:** at most 2 searches (running or waiting) per visitor, at most 8 people waiting overall, then
  "GoWilder is busy, try again in a few minutes".
- **Cached results are shared.** If someone already searched the same routes and date in the last 15 minutes, the
  answer is instant for everyone and uses no Frontier requests.
- **Size cap:** `MAX_ROUTES_PER_SEARCH` (default 500; 150 is a good value for a public link) in `.env`.
- Other `.env` settings: `CONCURRENT_SEARCHES` (1), `MAX_WAITING_SEARCHES` (8), `MAX_SEARCHES_PER_PERSON` (2).

## Worth knowing

- Anyone with the link can use it, and every search comes from your home IP. If Frontier ever blocks that IP, it
  blocks it for you too. Share the link only with people you trust, and turn it off (`tailscale funnel reset`) when
  you don't need it.
- This scrapes Frontier's public website; check you're comfortable with that before sharing widely.
