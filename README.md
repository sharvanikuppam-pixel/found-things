# Lost & Found Detective

An AI-powered Lost & Found recovery platform built with **React + Vite + Tailwind CSS**, **Node.js + Express + TypeScript**, **Firebase Authentication, Firestore & Storage**, **Google Gemini Multimodal API**, and **Google Cloud Run**.

## Architecture & Agentic Workflow

- `shared/` — Shared TypeScript interfaces, domain constants, matching weights, pagination schemas, and Zod validation + text sanitization schemas.
- `server/` — Express API server with Firebase Admin token verification, magic-byte image validation, structured JSON logging, and Cloud Run static serving.
  - `server/src/agents/` — Explicit modular workflow pipeline:
    1. `ImageAnalysisAgent` — Calls Google Gemini multimodal API (`@google/genai`) with SHA-256 deduplication cache, timeout guard, and Zod JSON validation.
    2. `ItemClassificationAgent` — Reconciles user category with AI classification and enforces privacy protection on sensitive/valuable categories.
    3. `MatchingAgent` — Pre-filters compatible opposite-type reports and executes the 7-dimension explainable matching engine (`0–100`).
    4. `OwnershipVerificationWorkflow` — Handles private claim submission, anti-duplication, admin review transitions, and immutable `auditLogs`.
    5. `NotificationAgent` — Dispatches privacy-safe alerts for matches, claims, decisions, and recoveries.
- `client/` — Accessible (WCAG 2.2 AA) React + Tailwind CSS frontend with route-level lazy loading, reduced-motion support, paginated report directory, match breakdown dashboard, private verification modal, notification center, and admin console.
- `firestore.rules`, `firestore.indexes.json`, `storage.rules` — Database security rules and composite indexes.

## Local Development

1. Copy `.env.example` to `.env` and fill in your Firebase and Gemini credentials:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run development servers (Express on `:8080`, Vite on `:5173`):
   ```bash
   npm run dev
   ```

## Testing & Production Build

- Verify Firebase & Gemini environment configuration safely:
  ```bash
  npm run verify:firebase
  ```
- Run all automated tests (Vitest + Supertest + React Testing Library) and coverage:
  ```bash
  npm test
  npm run test:coverage
  ```
- Run Playwright end-to-end & Chromium WCAG 2.2 AA (`axe-core`) tests:
  ```bash
  npm run test:e2e
  ```
- Typecheck and lint all workspaces:
  ```bash
  npm run lint
  npm run typecheck
  ```
- Build production bundles (`shared/dist`, `server/dist`, `client/dist`):
  ```bash
  npm run build
  ```

Health & readiness endpoints:
- `GET /health` — Cloud Run startup/liveness check (`200 OK`) with non-secret integration flags.
- `GET /health/ready` — Strict readiness probe (`200 OK` only when Firestore, Auth, Storage, Gemini, and env parity are all ready; `503` otherwise).

## Cloud Run Deployment

See [DEPLOYMENT.md](./DEPLOYMENT.md) for complete Google Cloud CLI, Secret Manager, Firestore rules/indexes, and Cloud Run deployment instructions.
