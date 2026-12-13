import { existsSync } from "node:fs";
import path from "node:path";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";
import { config } from "./config.js";
import { getMarkets } from "./markets.js";
import type { RouteResult } from "@gowilder/shared";
import { allCached, searchRoute } from "./search.js";
import { SearchQueue } from "./queue.js";
import { pruneBySchedule } from "./frontier/schedule.js";

const CODE = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
// Big airports first: they're the likeliest to have GoWild! seats.
const PRIORITY = ["ATL", "DEN", "MCO", "LAS", "PHL", "MIA", "TPA", "FLL", "CLE", "DFW", "ORD", "MDW", "IAH", "CLT", "DTW", "MSP", "PHX", "LAX", "SFO", "SEA", "BOS", "BWI", "EWR", "LGA", "IAD", "DCA", "CVG", "CMH", "IND", "BNA", "STL", "MCI", "MSY", "SAN", "SLC", "AUS", "SAT", "RDU", "JAX", "PIT"];

const MAX_ORIGINS = 3;

export function buildApp() {
  // trustProxy: behind Tailscale Funnel the real visitor address arrives in X-Forwarded-For.
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" }, trustProxy: true });
  const queue = new SearchQueue(config.concurrentSearches, config.maxWaitingSearches, config.maxSearchesPerPerson);

  // If the web app has been built, serve it from here too, so one port (and one Tailscale link) does it all.
  if (existsSync(path.join(config.webDir, "index.html"))) {
    void app.register(fastifyStatic, { root: config.webDir });
    app.setNotFoundHandler((req, reply) =>
      req.url.startsWith("/api") ? reply.code(404).send({ error: "Not found" }) : reply.sendFile("index.html"),
    );
  }

  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/markets", async (req) => getMarkets(req.log));

  app.get<{ Querystring: { origin?: string; destination?: string; date?: string } }>(
    "/api/route",
    async (req, reply) => {
      const origin = req.query.origin?.toUpperCase() ?? "";
      const destination = req.query.destination?.toUpperCase() ?? "";
      const date = req.query.date ?? "";
      if (!CODE.test(origin) || !CODE.test(destination) || !DATE.test(date) || origin === destination) {
        return reply.code(400).send({ error: "origin, destination (3-letter codes) and date (YYYY-MM-DD) are required" });
      }
      const result = await searchRoute(origin, destination, date);
      if (result.status === "error") req.log.warn({ route: `${origin}-${destination}`, msg: result.message }, "route failed");
      return result;
    },
  );

  /**
   * Streams results for many routes as Server-Sent Events, one route at a time.
   * GET /api/search?origins=PHL,BWI&destinations=ATL&date=2026-12-13
   * Events: plan {routes}, start {origin,destination}, route RouteResult, done {}
   * Only origin/destination pairs Frontier actually flies are searched.
   */
  app.get<{ Querystring: { origins?: string; destinations?: string; date?: string } }>(
    "/api/search",
    async (req, reply) => {
      const list = (v?: string) => [...new Set((v ?? "").toUpperCase().split(",").map((s) => s.trim()).filter(Boolean))];
      const origins = list(req.query.origins);
      const destinations = list(req.query.destinations);
      const date = req.query.date ?? "";
      if (!origins.length || !destinations.length || !DATE.test(date) || ![...origins, ...destinations].every((c) => CODE.test(c))) {
        return reply.code(400).send({ error: "origins, destinations (comma-separated codes) and date (YYYY-MM-DD) are required" });
      }

      if (origins.length > MAX_ORIGINS) {
        return reply.code(400).send({ error: `Pick at most ${MAX_ORIGINS} origins.` });
      }
      const markets = await getMarkets(req.log);
      const routes: Array<{ origin: string; destination: string }> = [];
      for (const o of origins) {
        const served = new Set(markets.routes[o] ?? []);
        for (const d of destinations) if (d !== o && served.has(d)) routes.push({ origin: o, destination: d });
      }
      if (routes.length > config.maxRoutesPerSearch) {
        return reply.code(400).send({ error: `That's ${routes.length} routes; the limit is ${config.maxRoutesPerSearch} per search.` });
      }

      reply.hijack();
      const res = reply.raw;
      res.writeHead(200, {
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
        "x-accel-buffering": "no",
      });
      let closed = false;
      const abort = new AbortController();
      res.on("close", () => {
        closed = true;
        abort.abort(); // you pressed Stop or closed the tab: skip routes that haven't started
      });
      const send = (event: string, data: unknown) => {
        if (!closed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      };
      const ping = setInterval(() => !closed && res.write(": ping\n\n"), 15_000);

      // Take a turn in line (searches already fully cached need no turn).
      let release: () => void = () => undefined;
      if (!allCached(routes, date)) {
        try {
          release = await queue.acquire(req.ip, abort.signal, (ahead) => send("queued", { ahead }));
        } catch (err) {
          send("problem", { message: (err as Error).message });
          clearInterval(ping);
          res.end();
          return;
        }
      }

      // Skip routes Frontier doesn't fly on this date (checked via its route calendar).
      try {
        const { keep, skipped } = await pruneBySchedule(routes, date);
        send("plan", { routes: keep, skipped, date });
        // Likely GoWild! destinations first (big airports), so the useful results show up early.
        const rank = (code: string) => {
          const i = PRIORITY.indexOf(code);
          return i < 0 ? PRIORITY.length : i;
        };
        const ordered = [...keep].sort((a, b) => rank(a.destination) - rank(b.destination));
        // The first time Frontier refuses a search, stop the rest instead of hammering it.
        let paused = false;
        const stopAll = new AbortController();
        abort.signal.addEventListener("abort", () => stopAll.abort());
        const pausedResult = (r: { origin: string; destination: string }): RouteResult => ({
          origin: r.origin,
          destination: r.destination,
          date,
          status: "paused",
          isInternational: false,
          flights: [],
          rateLimited: true,
          message: "Not checked: Frontier started refusing searches. Try again in a few minutes.",
          fetchedAt: new Date().toISOString(),
          cached: false,
        });
        await Promise.all(
          ordered.map((r) =>
            searchRoute(r.origin, r.destination, date, { signal: stopAll.signal, onStart: () => send("start", r) })
              .then((result) => {
                if (result.rateLimited) {
                  paused = true;
                  stopAll.abort();
                  send("route", { ...result, status: "paused" });
                } else send("route", result);
              })
              .catch(() => {
                if (paused && !abort.signal.aborted) send("route", pausedResult(r));
              }),
          ),
        );
        send("done", {});
      } finally {
        release();
        clearInterval(ping);
        res.end();
      }
    },
  );

  return app;
}
