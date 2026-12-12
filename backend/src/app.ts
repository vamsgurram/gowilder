import Fastify from "fastify";
import { getMarkets } from "./markets.js";
import { searchRoute } from "./search.js";

const CODE = /^[A-Z]{3}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function buildApp() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });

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

  return app;
}
