# Using GoWilder from your phone

The app runs on your Mac mini. Tailscale gives your phone a private, encrypted link to it from anywhere, with no
ports opened on your router. Only devices signed in to your own Tailscale account can reach it.

## One-time setup (about 10 minutes)

1. **Mac mini:** install Tailscale from <https://tailscale.com/download> and sign in.
2. **iPhone:** install Tailscale from the App Store and sign in with the same account.
3. **Mac mini, in the gowilder folder:**
   ```
   npm install
   npm run serve:awake
   ```
   This builds the web app and serves everything on port 8787. `caffeinate` keeps the Mac awake while it runs.
   (Use `npm run serve` instead if you don't want that.)
4. **Mac mini, in a second terminal:**
   ```
   tailscale serve --bg 8787
   ```
   The first time, Tailscale may tell you to enable HTTPS certificates for your tailnet (it gives you a link).
   Afterwards it prints your address, something like `https://mac-mini.tail1234.ts.net`.
5. **iPhone:** open that address in Safari. Tap Share > Add to Home Screen to make it an app icon.

## Everyday use

- The Mac mini has to be on (not asleep) with `npm run serve:awake` running. Searches run on the Mac, so they use your
  home internet and the same pace limits as before.
- Check what's shared: `tailscale serve status`. Turn it off: `tailscale serve reset`.
- To make it start automatically after a reboot, ask and I'll add a launch agent.

## Notes

- The backend still only listens on `127.0.0.1`; Tailscale forwards to it. Nothing is exposed to your Wi-Fi or the internet.
- After a change to the code, run `npm run serve` again (it rebuilds the web app first).
