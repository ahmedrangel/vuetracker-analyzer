import type { Page } from "playwright";

export interface SiteIcons {
  url: string;
  sizes: string | null;
}

export interface Technology {
  slug: string;
  name: string;
  icon: string | null;
  version?: string | null;
}

export interface SiteInfo {
  url: string;
  hostname: string;
  domain: string;
  meta: {
    language: string;
    title: string;
    description: string | null;
    siteName: string | null;
    isAdultContent: boolean;
    icons: SiteIcons[];
    ogImage: string | null;
  };
  vueVersion: string;
  hasSSR: boolean;
  isStatic?: boolean;
  framework: Technology | null;
  frameworkModules: Technology[];
  plugins: Technology[];
  ui: Technology | null;
  server: Technology | null;
}

export interface Detector {
  html?: string | string[];
  js?: string | string[];
  script?: string[];
  headers?: Record<string, string | boolean | string[]>;
  originalHtml?: string;
}

export interface DetectorContext {
  originalHtml: string;
  html: string;
  scripts: string[];
  page: Page | { evaluate: (value: string) => Promise<unknown> };
  headers?: Record<string, string>;
}

export interface TechnologyProps {
  metas: Technology;
  detectors: Detector;
  priority?: number;
}

export interface TechnologyDetectorData {
  [key: string]: TechnologyProps;
}

export interface NuxtMeta {
  ssr: {
    js: string;
  };
  static: {
    js: string;
  };
  version: {
    js: string | string[];
  };
}

export interface VueMeta {
  ssr: {
    originalHtml?: string;
    html?: string[];
  };
}

export interface BrowserManagerConfig {
  browserWSEndpoint?: string;
  executablePath?: string;
  userAgent?: string;
  headers?: Record<string, string>;
}