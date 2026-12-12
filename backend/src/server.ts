import { buildApp } from "./app.js";
import { config } from "./config.js";
import { frontierBrowser } from "./frontier/browser.js";

const app = buildApp();
app.listen({ host: config.host, port: config.port }).catch((err) => {
  app.log.error(err);
  process.exit(1);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, async () => {
    await Promise.allSettled([frontierBrowser.close(), app.close()]);
    process.exit(0);
  });
}
