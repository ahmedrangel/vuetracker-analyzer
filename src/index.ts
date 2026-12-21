import { parseURL } from "ufo";
import { type Response } from "playwright";
import tldParser from "tld-extract";
import { consola } from "consola";
import { BrowserManager } from "./browser";
import { ERROR_CODES, isCrawlable } from "./utils";
import { getFramework, getNuxtMeta, getNuxtModules, getPlugins, getServer, getUI, getVueMeta, hasVue } from "./tools";
import type { BrowserManagerConfig, SiteInfo } from "./types";

export type { BrowserManagerConfig };

export async function analyze (originalUrl: string, config: BrowserManagerConfig = {}) {
  // Parse url
  const url = parseURL(originalUrl);
  if (!url.protocol || !url.host) {
    const error = new Error(`Invalid URL ${originalUrl}`, {
      cause: { code: ERROR_CODES.INVALID_URL }
    });
    throw error;
  }

  originalUrl = `${url.protocol}//${url.host}${url.pathname}`;
  let domain;
  if (url.host === "localhost" || url.host.match(/^((2((5[0-5])|([0-4]\d)))|([0-1]?\d{1,2}))(\.((2((5[0-5])|([0-4]\d)))|([0-1]?\d{1,2}))){3}$/)) {
    domain = url.host;
  }
  else {
    domain = tldParser(originalUrl).domain;
  }

  const browserManager = await BrowserManager.setup(config);
  const page = await browserManager.newPage();

  const infos: SiteInfo = {
    url: originalUrl,
    hostname: url.host,
    domain: domain,
    meta: {
      language: "",
      title: "",
      description: "",
      siteName: "",
      isAdultContent: false,
      icons: [], // { url, sizes },
      ogImage: null
    },
    vueVersion: "",
    hasSSR: false, // default
    isStatic: undefined, // default
    framework: null, // nuxt | gridsome | quasar | vuepress | iles
    frameworkModules: [],
    plugins: [], // vue-router, vuex, vue-apollo, etc
    ui: null, // vuetify | bootstrap-vue | element-ui | tailwindcss
    server: null // cloudflare | vercel | netlify | deno | apache
  };
  try {
    await Promise.all([
      page.addInitScript(() => {
        Object.defineProperty(navigator, "webdriver", {
          get: () => false
        });
        Object.defineProperty(navigator, "plugins", {
          get: () => [1, 2, 3, 4, 5]
        });
      }),
      page.context().addCookies([{
        name: "gtm_cookie_consent",
        value: "functional:1|analytics:1|customization:1|advertising:1",
        domain: url.host,
        path: "/"
      }])
    ]);
    let response: Response | null;
    consola.info(`Analyzing ${originalUrl}`);
    response = await page.goto(originalUrl, {
      waitUntil: "networkidle",
      timeout: 20000
    }).catch(() => null);

    if (!response) {
      response = await page.goto(originalUrl, {
        waitUntil: "domcontentloaded",
        timeout: 20000
      }).catch(() => null);
    }

    if (!response?.ok()) {
      const error = new Error(`Website responded with ${response?.status()} status code`, {
        cause: { code: ERROR_CODES.HTTP_ERROR, statusCode: response?.status(), body: await response?.text() }
      });
      throw error;
    }
    // Get headers
    const headers = response.headers();

    if (!(await isCrawlable(headers))) {
      const error = new Error(`Crawling is not allowed on ${originalUrl}`, {
        cause: { code: ERROR_CODES.NOT_CRAWLABLE }
      });
      throw error;
    }

    const [pageScripts, originalHtml, html] = await Promise.all([
      page.evaluateHandle(() => Array.from(document.getElementsByTagName("script")).map(({ src }) => src)),
      response.text().catch(() => null),
      page.content()
    ]);

    const scripts = (await pageScripts.jsonValue()).filter(script => script);

    // Use for detection
    const context = { originalHtml: originalHtml ?? html, html, scripts, page, headers };
    const contextHasVue = await hasVue(context);
    if (!contextHasVue) {
      const error = new Error(`Vue is not detected on ${originalUrl}`, {
        cause: { code: ERROR_CODES.VUE_NOT_DETECTED }
      });
      throw error;
    }

    const currentUrl = page.url();
    if (currentUrl !== originalUrl) {
      infos.url = currentUrl;
      infos.hostname = new URL(currentUrl).hostname;
      infos.domain = tldParser(currentUrl).domain;
    }
    const vueVersionDetector = "window?.Vue?.version || [...document.querySelectorAll(\"*\")].map((el) => el?.__vue__?.$root?.constructor?.version || el?.__vue__?.$root?.$options?._base?.version || el?.__vue_app__?.version).filter(Boolean)?.[0]";
    const version = await page.waitForFunction(vueVersionDetector, null, { timeout: 20000 }).then(async handle => await handle.jsonValue() as string).catch(() => null);

    if (!version) {
      const error = new Error(`Vue version could not be detected on ${originalUrl}`, {
        cause: { code: ERROR_CODES.VUE_NOT_DETECTED }
      });
      throw error;
    }

    const [title, description, siteName, icons, ogImage, rtaLabel, vueMeta, framework, plugins, ui, server] = await Promise.all([
      page.title(),
      page.$eval("head > meta:is([property=\"description\"], [name=\"description\"])", (element: HTMLMetaElement) => element.content).catch(() => null),
      page.$eval("head > meta:is([property=\"og:site_name\"], [name=\"og:site_name\"])", (element: HTMLMetaElement) => element.content).catch(() => null),
      page.$$eval("head > link:is([rel=\"icon\"], [rel=\"shortcut icon\"])", (elements: HTMLLinkElement[]) => elements.map(element => ({
        url: element.href,
        sizes: element.sizes?.value || null
      }))?.filter((icon, index, self) => (
        index === self.findIndex(i => i.url === icon.url)
      ))?.sort((a, b) => (Number(b.sizes?.split("x")[0]) || 0) - (Number(a.sizes?.split("x")[0]) || 0))).catch(() => []),
      page.$eval("head > meta:is([property=\"og:image\"], [name=\"og:image\"])", (element: HTMLMetaElement) => element.content).catch(() => null),
      page.$eval("head > meta[name=\"rating\"]", (element: HTMLMetaElement) => element.content).catch(() => null),
      getVueMeta(context),
      getFramework(context),
      getPlugins(context),
      getUI(context),
      getServer(context)
    ]);
    infos.meta.title = title;
    infos.meta.description = description;
    infos.meta.siteName = siteName;
    infos.meta.icons = icons;
    infos.meta.ogImage = ogImage;

    // Is adult website?
    if (rtaLabel && ["adult", "RTA-5042-1996-1400-1577-RTA"].includes(rtaLabel?.trim())) {
      infos.meta.isAdultContent = true;
    }

    // Get page language
    const matches = html.match(new RegExp("<html[^>]*[: ]lang=\"([a-z]{2}((-|_)[A-Z]{2})?)\"", "i"));
    if (matches && matches.length) {
      infos.meta.language = matches[1].split("-")[0];
    }

    // Get Vue version and ecosystem infos
    infos.vueVersion = version;
    infos.hasSSR = vueMeta.ssr;
    infos.framework = framework;
    infos.plugins = plugins?.sort((a, b) => a.name.localeCompare(b.name));
    infos.ui = ui;
    infos.server = server;

    // Get Nuxt modules if using Nuxt
    if (infos.framework && infos.framework.slug === "nuxtjs") {
      const [meta, modules] = await Promise.all([
        getNuxtMeta(context),
        getNuxtModules(context)
      ]);
      infos.framework.version = meta.version;
      if (!infos.framework.version && infos.vueVersion) {
        infos.framework.version = infos.vueVersion.split(".")[0];
      }
      infos.isStatic = meta.static;
      infos.hasSSR = meta.ssr;
      infos.frameworkModules = modules?.sort((a, b) => a.name.localeCompare(b.name));
    }
    // Get Astro version if using Astro
    else if (infos.framework && infos.framework.slug === "astro") {
      infos.framework.version = await page.evaluate("document.querySelector('meta[name=\"generator\"]')?.getAttribute('content')") as string;
      if (infos.framework.version && infos.framework.version.includes("Astro")) {
        infos.framework.version = infos.framework.version.replace("Astro v", "");
      }
    }

    await page.close();
    consola.success(`Done analyzing ${originalUrl}`);
    return infos;
  }
  catch (err) {
    await page.close();
    throw err;
  }
}

export async function close () {
  await BrowserManager.close();
}

export const getRedirection = async (url: string, config: BrowserManagerConfig = {}) => {
  const browserManager = await BrowserManager.setup(config);
  const page = await browserManager.newPage();
  try {
    let response = await page.goto(url, {
      waitUntil: "networkidle",
      timeout: 20000
    }).catch(() => null);
    if (!response) {
      response = await page.goto(url, {
        waitUntil: "domcontentloaded",
        timeout: 20000
      }).catch(() => null);
    }
    const redirectedUrl = response?.url() || url;
    await page.close();
    return redirectedUrl;
  }
  catch (err) {
    await page.close();
    throw err;
  }
};