# Backend Deployment Notes — ApplyMate AI

- **Runtime:** Node.js 22
- **PDF Rendering:** Puppeteer Chromium is required for tailored resume PDF generation. Install Chromium at build time with:
  ```bash
  npx puppeteer browsers install chrome
  ```
- **Playwright:** Not used; no Playwright installation step is required.
- **Required Environment Variables:**
  - `GOOGLE_GENAI_API_KEY` — Gemini API key
  - `JWT_SECRET` — JWT signing/verification secret
  - `MONGO_URI` — MongoDB connection string
  - `ARTIFACTS_S3_BUCKET` / `AWS_REGION` — required if S3 artifact storage is enabled
