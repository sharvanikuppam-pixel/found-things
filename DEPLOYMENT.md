# Google Cloud Run Deployment Guide — Lost & Found Detective

This application deploys as a **single container service** on Google Cloud Run: Express serves both the `/api/*` + `/health` endpoints and the compiled React + Vite SPA (`client/dist`).

## Prerequisites

1. A Google Cloud project with billing enabled.
2. Firebase enabled on the project:
   - **Firebase Authentication** (Email/Password provider enabled)
   - **Cloud Firestore** (Native mode)
   - **Firebase Storage**
3. Google Cloud CLI (`gcloud`) and Firebase CLI (`firebase`) installed and authenticated.

### Local `.env` Variable Mapping (Safe Setup)

Copy [.env.example](./.env.example) to `.env` (never commit `.env` or `service-account.json` to GitHub) and match frontend and backend project IDs/buckets identically:

| Variable | Side | Source in Firebase Console |
|---|---|---|
| `FIREBASE_PROJECT_ID` | Server | Project Settings → General → Project ID |
| `FIREBASE_STORAGE_BUCKET` | Server | Build → Storage → bucket name (no `gs://`) |
| `GOOGLE_APPLICATION_CREDENTIALS` | Server (Local) | Path to downloaded Service Account JSON (e.g. `./service-account.json`); omit in Cloud Run to use ADC |
| `GEMINI_API_KEY` | Server | Google AI Studio API key (Secret Manager in Cloud Run) |
| `VITE_FIREBASE_API_KEY` | Client (Public) | Project Settings → General → Web App config `apiKey` |
| `VITE_FIREBASE_AUTH_DOMAIN` | Client (Public) | Web App config `authDomain` |
| `VITE_FIREBASE_PROJECT_ID` | Client (Public) | Must match `FIREBASE_PROJECT_ID` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Client (Public) | Must match `FIREBASE_STORAGE_BUCKET` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Client (Public) | Web App config `messagingSenderId` |
| `VITE_FIREBASE_APP_ID` | Client (Public) | Web App config `appId` |

Verify locally with `npm run verify:firebase` and `GET http://localhost:8080/health`.

## 1. Enable Required Google Cloud APIs

```bash
export PROJECT_ID="your-gcp-project-id"
export REGION="us-central1"

gcloud config set project "$PROJECT_ID"

gcloud services enable \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  firestore.googleapis.com \
  generativelanguage.googleapis.com
```

## 2. Store Sensitive Secrets in Google Secret Manager

Never bake `GEMINI_API_KEY` into the Docker image or frontend bundle. Store it in Secret Manager:

```bash
echo -n "YOUR_GEMINI_API_KEY" | gcloud secrets create GEMINI_API_KEY \
  --replication-policy="automatic" \
  --data-file=-
```

Grant the Cloud Run runtime service account access to Secret Manager, Firestore, and Storage:

```bash
# Create a dedicated least-privilege runtime service account (recommended over default Compute SA)
SERVICE_ACCOUNT_NAME="lost-found-runner"
SERVICE_ACCOUNT="${SERVICE_ACCOUNT_NAME}@${PROJECT_ID}.iam.gserviceaccount.com"

gcloud iam service-accounts create "$SERVICE_ACCOUNT_NAME" \
  --display-name="Lost & Found Detective Cloud Run Runtime" || true

gcloud secrets add-iam-policy-binding GEMINI_API_KEY \
  --member="serviceAccount:${SERVICE_ACCOUNT}" \
  --role="roles/secretmanager.secretAccessor"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SERVICE_ACCOUNT}" \
  --role="roles/datastore.user"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SERVICE_ACCOUNT}" \
  --role="roles/storage.objectAdmin"

gcloud projects add-iam-policy-binding "$PROJECT_ID" \
  --member="serviceAccount:${SERVICE_ACCOUNT}" \
  --role="roles/logging.logWriter"
```

## 3. Deploy Firestore Security Rules, Indexes, and Storage Rules

```bash
firebase deploy --only firestore:rules,firestore:indexes,storage --project "$PROJECT_ID"
```

## 4. Build & Push Container Image with Public Firebase Web Config

Public Firebase Web SDK values (`VITE_FIREBASE_*`) are embedded at Vite build time using `cloudbuild.yaml` or `gcloud builds submit`:

```bash
gcloud artifacts repositories create lost-found-repo \
  --repository-format=docker \
  --location="$REGION" || true

docker build \
  --build-arg VITE_FIREBASE_API_KEY="YOUR_WEB_API_KEY" \
  --build-arg VITE_FIREBASE_AUTH_DOMAIN="${PROJECT_ID}.firebaseapp.com" \
  --build-arg VITE_FIREBASE_PROJECT_ID="${PROJECT_ID}" \
  --build-arg VITE_FIREBASE_STORAGE_BUCKET="${PROJECT_ID}.firebasestorage.app" \
  --build-arg VITE_FIREBASE_MESSAGING_SENDER_ID="YOUR_SENDER_ID" \
  --build-arg VITE_FIREBASE_APP_ID="YOUR_APP_ID" \
  -t "${REGION}-docker.pkg.dev/${PROJECT_ID}/lost-found-repo/detective:latest" .

docker push "${REGION}-docker.pkg.dev/${PROJECT_ID}/lost-found-repo/detective:latest"
```

## 5. Deploy to Google Cloud Run

```bash
gcloud run deploy lost-found-detective \
  --image "${REGION}-docker.pkg.dev/${PROJECT_ID}/lost-found-repo/detective:latest" \
  --region "$REGION" \
  --platform managed \
  --service-account "$SERVICE_ACCOUNT" \
  --allow-unauthenticated \
  --port 8080 \
  --memory 512Mi \
  --cpu 1 \
  --min-instances 0 \
  --max-instances 5 \
  --set-env-vars "NODE_ENV=production,FIREBASE_PROJECT_ID=${PROJECT_ID},FIREBASE_STORAGE_BUCKET=${PROJECT_ID}.firebasestorage.app,GEMINI_MODEL=gemini-3.5-flash-lite,MATCH_MIN_SCORE=35,ADMIN_EMAILS=admin@yourdomain.com,ALLOWED_ORIGINS=https://lost-found-detective-HASH-uc.a.run.app" \
  --set-secrets "GEMINI_API_KEY=GEMINI_API_KEY:latest"
```

After the first deploy, copy the assigned Cloud Run HTTPS URL and update `ALLOWED_ORIGINS` if needed:

```bash
SERVICE_URL=$(gcloud run services describe lost-found-detective --region "$REGION" --format="value(status.url)")
gcloud run services update lost-found-detective \
  --region "$REGION" \
  --update-env-vars "ALLOWED_ORIGINS=${SERVICE_URL}"
```

## 6. Verify Health & Promote an Admin User

```bash
curl "${SERVICE_URL}/health"
```

To promote an existing registered user to administrator locally using Application Default Credentials:

```bash
npx tsx server/src/scripts/setAdmin.ts admin@yourdomain.com
```

## 7. Deployment Verification Checklist

1. `npm run verify:firebase` confirms Auth, Firestore read/write/delete, and Storage upload/delete.
2. `GET ${SERVICE_URL}/health` returns `200 OK` with `diagnostics.overallReady: true` and all four integrations (`firestore`, `auth`, `geminiAi`, `storage`) `true`.
3. `GET ${SERVICE_URL}/` renders the React SPA cleanly with zero console errors.
4. Register a standard user and verify `GET /api/admin/analytics` returns `403`.
5. Upload a photo in Report Lost / Found and verify WebP optimization, Storage persistence, Gemini JSON extraction, and matching notifications.
6. Approve and mark a claim recovered as admin, then confirm `auditLogs` and recovery metrics update.
