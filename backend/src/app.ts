import Fastify from "fastify";
import { getMarkets } from "./markets.js";

export function buildApp() {
  const app = Fastify({ logger: { level: process.env.LOG_LEVEL ?? "info" } });

  app.get("/api/health", async () => ({ ok: true }));

  app.get("/api/markets", async (req) => getMarkets(req.log));

  return app;
}
