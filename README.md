# VueTracker Analyzer

# Quick Setup
Install dependencies
```bash
pnpm i
```

Install the Playwright Chromium browser
```bash
pnpm exec playwright install chromium
```

Start dev
```bash
pnpm dev
```

Server will start at `http://localhost:2082/`

Scan site by going to: `http://localhost:2082/analyze?url=<URL>`

Example
``http://localhost:2082/analyze?url=https://nuxt.com``


## Credits
Based on [nuxtlabs/vue-telescope-analyzer](https://github.com/nuxtlabs/vue-telescope-analyzer)