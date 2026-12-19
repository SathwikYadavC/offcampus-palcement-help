# Playwright & Chromium Container Deployment Guide

ApplyMate AI uses **Playwright** (`applicationAutomation.agent.js`) for permitted external form automation and **Puppeteer** (`ai.service.js` / `resumeOptimization.agent.js`) for deterministic HTML-to-PDF rendering.

---

## 1. Reference Dockerfile (`node:22-slim`)

```dockerfile
FROM node:22-slim

# Install system dependencies required by Chromium (Playwright & Puppeteer)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libx11-xcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxfixes3 \
    libxrandr2 \
    libxss1 \
    xdg-utils \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY Backend/package*.json ./

# Skip Puppeteer's redundant browser download if using Playwright's Chromium or system binary
ENV PUPPETEER_SKIP_DOWNLOAD=true
RUN npm ci --omit=dev

# Install Playwright Chromium binary and OS deps
RUN npx playwright install chromium --with-deps

COPY Backend/ ./

# Run as non-root user
RUN chown -R node:node /app
USER node

ENV NODE_ENV=production
EXPOSE 3000

CMD ["node", "server.js"]
```

---

## 2. Container Runtime Recommendations (ECS / Kubernetes)

- **Shared Memory (`/dev/shm`):** Chromium crashes on large pages if `/dev/shm` is limited to the default 64 MB. Mount `/dev/shm` with at least **512 MB** (or pass `--disable-dev-shm-usage` in browser launch args).
- **Memory & CPU:** Allocate at least **1024 MB RAM** and **0.5–1.0 vCPU** per task when running concurrent Playwright browser sessions.
- **No-Sandbox Flag:** If running inside an unprivileged container without `SYS_ADMIN`, ensure Chromium launch args include `--no-sandbox` and `--disable-setuid-sandbox` (or configure seccomp profile).
- **Ephemeral Storage:** When `artifactStorage.adapter.js` is backed by S3, local disk only needs temporary space for `/tmp` during PDF/screenshot generation.
