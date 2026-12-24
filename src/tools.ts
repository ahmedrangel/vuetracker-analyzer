import { asArray, evaluateJavaScript, parsePatterns, vueVersionDetector } from "./utils.js";
import vue from "./detectors/technology/vue.json" with { type: "json" };
import vueMeta from "./detectors/meta/vue.meta.json" with { type: "json" };
import frameworks from "./detectors/technology/frameworks.json" with { type: "json" };
import plugins from "./detectors/technology/plugins.json" with { type: "json" };
import uis from "./detectors/technology/uis.json" with { type: "json" };
import nuxtMeta from "./detectors/meta/nuxt.meta.json" with { type: "json" };
import nuxtModules from "./detectors/technology/nuxt.modules.json" with { type: "json" };
import servers from "./detectors/technology/servers.json" with { type: "json" };
import type { Detector, DetectorContext, NuxtMeta, Technology, TechnologyDetectorData, TechnologyProps, VueMeta } from "./types/index";

const detectors = {
  vue: vue as TechnologyProps,
  meta: vueMeta as VueMeta,
  frameworks: frameworks as TechnologyDetectorData,
  plugins: plugins as TechnologyDetectorData,
  uis: uis as TechnologyDetectorData,
  nuxt: {
    meta: nuxtMeta as NuxtMeta,
    modules: nuxtModules as TechnologyDetectorData
  },
  servers: servers as TechnologyDetectorData
};

export async function getVueVersion ({ page }: DetectorContext): Promise<string | null> {
  const version = await evaluateJavaScript(page, vueVersionDetector, {
    waitForFunction: { polling: 500, timeout: 20000 }
  });
  return typeof version === "string" ? version : null;
}

export function hasVue (context: DetectorContext) {
  return isMatching(detectors.vue.detectors, context);
}

export async function getVueMeta (context: DetectorContext) {
  const meta: { ssr: boolean } = { ssr: false };
  await Promise.all(
    Object.keys(detectors.meta).map(async (key) => {
      meta[key as keyof typeof meta] = await isMatching(detectors.meta[key as keyof VueMeta], context);
    })
  );
  return meta;
}

export async function getFramework (context: DetectorContext) {
  for (const framework of Object.keys(detectors.frameworks)) {
    if (await isMatching(detectors.frameworks[framework].detectors, context)) {
      return detectors.frameworks[framework].metas;
    }
  }
  return null;
}

export async function getUI (context: DetectorContext) {
  const uis = new Set<TechnologyProps>();

  await Promise.all(
    Object.keys(detectors.uis).map(async (ui) => {
      if (await isMatching(detectors.uis[ui].detectors, context)) {
        uis.add(detectors.uis[ui]);
      }
    })
  );

  const ui = Array.from(uis).sort((a, b) => (typeof b.priority !== "undefined" ? b.priority : 1) - (typeof a.priority !== "undefined" ? a.priority : 1))[0];
  if (ui) {
    return ui.metas;
  }
  return null;
}

export async function getPlugins (context: DetectorContext) {
  const plugins = new Set<Technology>();

  await Promise.all(
    Object.keys(detectors.plugins).map(async (plugin) => {
      if (await isMatching(detectors.plugins[plugin].detectors, context)) {
        plugins.add(detectors.plugins[plugin].metas);
      }
    })
  );

  return Array.from(plugins);
}

export async function getNuxtMeta (context: DetectorContext) {
  const meta: { ssr: boolean, static: boolean, version: string } = { ssr: false, static: true, version: "" };

  await Promise.all(
    Object.keys(detectors.nuxt.meta).map(async (key) => {
      if (key === "ssr" || key === "static") {
        meta[key] = await isMatching(detectors.nuxt.meta[key], context);
      }
      if (key === "version") {
        for (const js of asArray(detectors.nuxt.meta[key].js)) {
          meta[key] = await context.page.evaluate(js) as string;
        }
      }
    })
  );

  return meta;
}

export async function getNuxtModules (context: DetectorContext) {
  const modules = new Set<Technology>();

  await Promise.all(
    Object.keys(detectors.nuxt.modules).map(async (name) => {
      if (await isMatching(detectors.nuxt.modules[name].detectors, context)) {
        modules.add(detectors.nuxt.modules[name].metas);
      }
    })
  );

  return Array.from(modules);
}

const isHeadersMatching = (headers: Record<string, string>, detectorHeaders: NonNullable<Detector["headers"]>): boolean => {
  for (const headerKey of Object.keys(headers)) {
    const key = Object.keys(detectorHeaders).find(detectorKey => detectorKey.toLowerCase() === headerKey.toLowerCase());
    if (!key) continue;

    const detectorHeader = detectorHeaders[key];
    switch (typeof detectorHeader) {
      case "boolean":
        if (detectorHeader) return true;
        break;
      case "string":
        if (detectorHeader.toLowerCase() === headers[key].toLowerCase()) return true;
        // wildcard match
        else if (detectorHeader.includes("*")) {
          const pattern = `^${detectorHeader.replace(/\*/g, ".*").toLowerCase()}$`;
          const regex = new RegExp(pattern, "i");
          if (regex.test(headers[key])) return true;
        }
        break;
      case "object":
        if (Array.isArray(detectorHeader)) {
          for (const value of detectorHeader) {
            // recursive call to handle array of strings
            const result = isHeadersMatching(headers, { [key]: value });
            if (result) return result;
          }
        }
        break;
    }
  }
  return false;
};

async function isMatching (detector: Detector, context: DetectorContext) {
  const { originalHtml, html, scripts, page, headers } = context;
  // If we can detect technology from response html
  if (detector.originalHtml) {
    for (const pattern of parsePatterns(detector.originalHtml)) {
      if (pattern.regex.test(originalHtml)) return true;
    }
  }
  // If we can detect technology from html
  if (detector.html) {
    for (const pattern of parsePatterns(detector.html)) {
      if (pattern.regex.test(html)) return true;
    }
  }
  // Check with scripts src
  if (detector.script) {
    for (const pattern of parsePatterns(detector.script)) {
      for (const uri of scripts) {
        if (pattern.regex.test(uri)) return true;
      }
    }
  }
  // Or JS evaluation
  if (detector.js) {
    for (const js of asArray(detector.js)) {
      try {
        const expression = `Boolean(${js})`;
        const evaluated = await evaluateJavaScript(page, expression);
        if (evaluated) return true;
      }
      catch (e) {}
    }
  }
  // If we can detect technology from headers
  if (headers && detector.headers && typeof detector.headers === "object" && Object.keys(detector.headers).length > 0) {
    if (isHeadersMatching(headers, detector.headers)) return true;
  }
  return false;
}

export async function getServer (context: DetectorContext) {
  for (const server of Object.keys(detectors.servers)) {
    if (await isMatching(detectors.servers[server].detectors, context)) {
      return detectors.servers[server].metas;
    }
  }
  return null;
}
