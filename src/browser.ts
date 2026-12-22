import { type Browser, type Page, chromium } from "playwright";
import pkg from "../package.json" with { type: "json" };
import { chromiumArgs, chromiumViewport } from "./utils";
import type { BrowserManagerConfig } from "./types";

const defaultUserAgent = `VueTracker/${pkg.version}`;

export class BrowserManager {
  private static browsers = new Map<string, Promise<Browser>>();
  private readonly browser: Browser;
  private readonly userAgent: string;
  private readonly headers: Record<string, string>;

  private constructor (browser: Browser, options: {
    userAgent: string;
    headers: Record<string, string>;
  }) {
    const { userAgent, headers } = options;
    this.browser = browser;
    this.userAgent = userAgent;
    this.headers = headers;
  }

  static async setup (config: BrowserManagerConfig = {}): Promise<BrowserManager> {
    const browser = await this.getBrowser(config);
    return new BrowserManager(browser, {
      userAgent: config.userAgent || defaultUserAgent,
      headers: config.headers || {}
    });
  }

  private static getBrowser (config: BrowserManagerConfig): Promise<Browser> {
    const key = JSON.stringify({
      browserWSEndpoint: config.browserWSEndpoint ?? null,
      executablePath: config.executablePath ?? null
    });
    const cachedBrowser = this.browsers.get(key);
    if (cachedBrowser) return cachedBrowser;

    let browserPromise: Promise<Browser>;
    if (config.browserWSEndpoint) {
      browserPromise = chromium.connectOverCDP(config.browserWSEndpoint);
    }
    else {
      browserPromise = chromium.launch({
        ...config.executablePath && { executablePath: config.executablePath },
        args: chromiumArgs,
        channel: "chromium"
      });
    }
    this.browsers.set(key, browserPromise);
    browserPromise.then(
      browser => browser.on("disconnected", () => {
        if (this.browsers.get(key) === browserPromise) this.browsers.delete(key);
      }),
      () => {
        if (this.browsers.get(key) === browserPromise) this.browsers.delete(key);
      }
    );
    return browserPromise;
  }

  async newPage (): Promise<Page> {
    return this.browser.newPage({
      deviceScaleFactor: chromiumViewport.deviceScaleFactor,
      hasTouch: chromiumViewport.hasTouch,
      ignoreHTTPSErrors: true,
      isMobile: chromiumViewport.isMobile,
      userAgent: this.userAgent,
      viewport: { width: chromiumViewport.width, height: chromiumViewport.height },
      extraHTTPHeaders: {
        ...this.headers
      }
    });
  }

  static async close () {
    const browsers = [...this.browsers.values()];
    this.browsers.clear();
    await Promise.all(browsers.map(async (browserPromise) => {
      const browser = await browserPromise.catch(() => null);
      await browser?.close();
    }));
  }
}
