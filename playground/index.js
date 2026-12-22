import { createServer } from "http";
import { platform } from "node:process";
import { createServerAdapter } from "@whatwg-node/server";
import { AutoRouter, json } from "itty-router";
import { analyze, getRedirection } from "vuetracker-analyzer";
import consola from "consola";
import pkg from "../package.json" with { type: "json" };

const router = AutoRouter();

const config = {
  userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 VueTracker/${pkg.version}`,
  ...platform === "linux" && { executablePath: "/usr/bin/chromium" },
  headers: {
    "Accept-Language": "en-US,en;q=0.9",
    "X-Forwarded-For": "8.8.8.8"
  }
};

router.get("/analyze?", async (req) => {
  const { url } = req.query;
  return await analyze(url, config).catch((e) => {
    return json({ success: false, error: { message: e.message, cause: e.cause } }, { status: 500 });
  });
});

router.get("/redirection?", async (req) => {
  const { url } = req.query;
  const redirectedURL = await getRedirection(url, config).catch((e) => {
    return json({ success: false, error: { message: e.message, cause: e.cause } }, { status: 500 });
  });
  return json({ success: true, url: redirectedURL });
});

router.all("*", () => json({ success: false, error: "Route not found" }, { status: 404 }));

const ittyServer = createServerAdapter(router.fetch);
const httpServer = createServer(ittyServer);
httpServer.listen(2082);
consola.info("Server running at http://localhost:2082/");