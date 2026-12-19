import { type Browser, chromium } from "playwright";
import { chromiumArgs } from "./utils";
import type { AnalyzeOptions } from "./types";

export class BrowserManager {
  private static browser: Browser | null = null;

  static async get (options: AnalyzeOptions = {}): Promise<Browser> {
    if (this.browser) return this.browser;

    if (options.browserWSEndpoint) {
      this.browser = await chromium.connectOverCDP(options.browserWSEndpoint);
    }
    else {
      this.browser = await chromium.launch({
        ...options.executablePath && { executablePath: options.executablePath },
        args: chromiumArgs,
        channel: "chromium"
      });
    }
    this.browser.on("disconnected", () => this.browser = null);
    return this.browser;
  }

  static async close () {
    if (!this.browser) return;
    await this.browser.close();
    this.browser = null;
  }

  private constructor () {}
}