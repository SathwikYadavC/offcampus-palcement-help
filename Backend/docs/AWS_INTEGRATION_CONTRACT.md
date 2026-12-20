# AWS Integration Contract — ApplyMate AI

This document defines the exact adapter boundaries, event payloads, environment secrets, and deployment requirements between the AI/Backend layer and AWS infrastructure.

> **Scope note:** The AI layer does **not** import `@aws-sdk/*` or `aws-sdk`. All external storage and notification I/O is routed through two swappable adapter modules under `Backend/src/adapters/`. The AWS teammate replaces the default local/no-op implementations with S3 and SNS behind these exact function signatures.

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

## 2. Notification Event Adapter (`Backend/src/adapters/notification.adapter.js`)

Default implementation is a no-op (`getNotificationKind() === 'noop'`, silent during tests, logs in non-test dev). The AWS teammate swaps this module to publish to an **SNS Topic** (or EventBridge).

### Exported Interface

#### `emitEvent(eventName, payload)`
- **Parameters:**
  - `eventName` (`string`): One of the cataloged event names below.
  - `payload` (`object`): JSON-serializable event payload.
- **Returns:** `Promise<{ emitted: boolean, messageId?: string, error?: string }>`
- **Error semantics:** **Must never throw** to callers. Call sites also wrap `emitEvent` in `try/catch` after DB persistence so notification failures never abort workflows.

#### `getNotificationKind()`
- **Returns:** `'noop' | 'sns'`

### Event Catalog

| Event Name | Trigger | Payload Shape |
|---|---|---|
| `workflow.completed` | `workflowRunner.syncRunSummary` when `status === 'completed'` | `{ threadId, userId, jobId, status }` |
| `workflow.error` | `workflowRunner.syncRunSummary` when `deriveRunStatus(state) === 'error'` | `{ threadId, userId, jobId, currentStep, errors }` |

---

## 3. Secrets & Runtime Environment Contract

The AI layer reads all secrets from `process.env`. Provision these in **AWS Secrets Manager** / **SSM Parameter Store** and inject them into the container runtime (ECS/EKS/App Runner).

| Environment Variable | Required | Consumer(s) | Purpose |
|---|---|---|---|
| `GOOGLE_GENAI_API_KEY` | Yes | `Backend/src/services/ai.service.js` | Gemini LLM API key |
| `MONGO_URI` | Yes | `Backend/src/config/db.js` | MongoDB connection string |
| `JWT_SECRET` | Yes | `Backend/src/middlewares/auth.middleware.js`, `auth.controller.js` | JWT signing/verification secret |
| `PORT` | No (default `3000`) | `Backend/server.js` | HTTP server port |
| `NODE_ENV` | Recommended (`production`) | Global | Environment mode |
| `FRONTEND_URL` / `CORS_ORIGIN` | Recommended | `Backend/src/app.js` | Allowed CORS origin |
| `AWS_REGION` | When S3/SNS active | `artifactStorage.adapter.js`, `notification.adapter.js` | AWS region |
| `ARTIFACTS_S3_BUCKET` | When S3 active | `artifactStorage.adapter.js` | Private S3 bucket for PDFs |
| `SNS_TOPIC_ARN` | When SNS active | `notification.adapter.js` | SNS topic ARN for workflow events |

---

## 4. Teammate Swap Checklist

1. Install `@aws-sdk/client-s3` and `@aws-sdk/client-sns` in the deployment build (or AWS branch).
2. Replace `Backend/src/adapters/artifactStorage.adapter.js` keeping `saveArtifact`, `deleteArtifact`, `getArtifactStream`, `getArtifactPath` (return `null`), and `getStorageKind` (return `'s3'`).
3. Replace `Backend/src/adapters/notification.adapter.js` keeping `emitEvent` (never throwing) and `getNotificationKind` (return `'sns'`).
4. Run `cd Backend && npm test` — all existing unit, integration, and adapter contract tests must pass with zero changes to agents, controllers, or routes.
