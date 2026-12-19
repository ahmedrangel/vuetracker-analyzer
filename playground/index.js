import { createServer } from "http";
import { platform } from "node:process";
import { createServerAdapter } from "@whatwg-node/server";
import { AutoRouter, json } from "itty-router";
import { analyze } from "vuetracker-analyzer";
import consola from "consola";
import pkg from "../package.json" with { type: "json" };

const router = AutoRouter();

const userAgent = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36 VueTracker/${pkg.version} (Debian GNU/Linux 12; arm64; +vuetracker.pages.dev)`;

router.get("/analyze?", async (req) => {
  const { url } = req.query;
  return await analyze(url, {
    userAgent,
    ...platform === "linux" && { executablePath: "/usr/bin/chromium" }
  }).catch((e) => {
    return json({ success: false, error: { message: e.message, cause: e.cause } }, { status: 500 });
  });
});

router.all("*", () => json({ success: false, error: "Route not found" }, { status: 404 }));

const ittyServer = createServerAdapter(router.fetch);
const httpServer = createServer(ittyServer);
httpServer.listen(2082);
consola.info("Server running at http://localhost:2082/");