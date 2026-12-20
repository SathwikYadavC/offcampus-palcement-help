# AWS Integration Contract — ApplyMate AI

This document defines the exact adapter boundaries, event payloads, environment secrets, and deployment requirements between the AI/Backend layer and AWS infrastructure.

> **Scope note:** The AI layer does **not** import `@aws-sdk/*` or `aws-sdk`. External artifact storage I/O is routed through `Backend/src/adapters/artifactStorage.adapter.js`. The AWS teammate replaces the default local implementation with S3 behind these exact function signatures. (The SNS notification adapter was removed along with the workflow orchestration feature.)

---

## 1. Artifact Storage Adapter (`Backend/src/adapters/artifactStorage.adapter.js`)

Used for:
- **Tailored Resume PDFs** (`resumeOptimization.service.js`)

### Exported Interface

#### `saveArtifact(buffer, key, options)`
- **Parameters:**
  - `buffer` (`Buffer`): Raw file bytes. Must be a valid `Buffer` (throws if not).
  - `key` (`string`): Relative object key without leading `/` or `..` path traversal.
  - `options` (`object`, optional):
    - `contentType` (`string`, default `'application/octet-stream'`)
    - `uploadsRoot` (`string`, local-only override for tests)
- **Returns:** `Promise<{ key: string, bytes: number, contentType: string, storage: 'local' | 's3' }>`
- **Error semantics:** Throws `Error` on invalid buffer, path traversal (`..` / absolute key), or storage write failure.

#### `deleteArtifact(key, options)`
- **Parameters:**
  - `key` (`string`): Object key to delete.
  - `options` (`object`, optional): `{ uploadsRoot?: string }`
- **Returns:** `Promise<{ deleted: boolean }>`
- **Error semantics:** Missing object must **not** throw — return `{ deleted: false }`.

#### `getArtifactStream(key, options)`
- **Parameters:**
  - `key` (`string`): Object key to stream.
  - `options` (`object`, optional): `{ uploadsRoot?: string }`
- **Returns:** `Promise<import('node:stream').Readable | null>`
- **Error semantics:** Returns `null` if the object does not exist (never throws on 404 / `ENOENT`).

#### `getArtifactPath(key, options)`
- **Parameters:**
  - `key` (`string`)
  - `options` (`object`, optional): `{ uploadsRoot?: string }`
- **Returns:** `Promise<string | null>` — Absolute filesystem path in `local` mode (if file exists); `null` in `s3` mode.

#### `getStorageKind()`
- **Returns:** `'local' | 's3'`

### Key Conventions, Content Types & Limits

| Artifact | Key Pattern | Content-Type | Typical Size Limit |
|---|---|---|---|
| Tailored Resume PDF | `tailored-resumes/<userId>_<jobId>_<timestamp>.pdf` | `application/pdf` | `<= 10 MB` |

- **Bucket configuration:** Private S3 bucket (`BlockPublicAcls: true`, SSE-S3 or KMS). Never expose public URLs; the backend streams tailored resume PDFs through authenticated endpoints.

---

## 2. PDF Rendering Runtime

Only **Puppeteer** (Chromium for tailored resume PDF rendering) is required at runtime. Playwright and browser-automation dependencies have been removed.

---

## 3. Secrets & Runtime Environment Contract

The AI layer reads all secrets from `process.env`. Provision these in **AWS Secrets Manager** / **SSM Parameter Store** and inject them into the container runtime (ECS/EKS/App Runner).

| Environment Variable | Required | Consumer(s) | Purpose |
|---|---|---|---|
| `GOOGLE_GENAI_API_KEY` | Yes | `Backend/src/services/ai.service.js` | Gemini LLM API key |
| `MONGO_URI` | Yes | `Backend/src/config/database.js` | MongoDB connection string |
| `JWT_SECRET` | Yes | `Backend/src/middlewares/auth.middleware.js`, `auth.controller.js` | JWT signing/verification secret |
| `PORT` | No (default `3000`) | `Backend/server.js` | HTTP server port |
| `NODE_ENV` | Recommended (`production`) | Global | Environment mode |
| `FRONTEND_URL` / `CORS_ORIGIN` | Recommended | `Backend/src/app.js` | Allowed CORS origin |
| `AWS_REGION` | When S3 active | `artifactStorage.adapter.js` | AWS region |
| `ARTIFACTS_S3_BUCKET` | When S3 active | `artifactStorage.adapter.js` | Private S3 bucket for PDFs |

---

## 4. Teammate Swap Checklist

1. Install `@aws-sdk/client-s3` in the deployment build (or AWS branch).
2. Replace `Backend/src/adapters/artifactStorage.adapter.js` keeping `saveArtifact`, `deleteArtifact`, `getArtifactStream`, `getArtifactPath` (return `null`), and `getStorageKind` (return `'s3'`).
3. Run `cd Backend && npm test` — all existing unit, integration, and adapter contract tests must pass with zero changes to agents, controllers, or routes.
