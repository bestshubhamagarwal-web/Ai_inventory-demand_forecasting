# Vercel Deployment Plan — AI Inventory & Demand Forecasting Copilot (V1)

This plan covers deploying the repository [`bestshubhamagarwal-web/Ai_inventory-demand_forecasting`](https://github.com/bestshubhamagarwal-web/Ai_inventory-demand_forecasting) to **Vercel**, configuring optional AI environment variables safely, verifying the live deployment, and handling rollbacks and CI checks.

---

## 1. Project Profile & Build Target

| Setting | Value |
| --- | --- |
| **GitHub Repository** | `https://github.com/bestshubhamagarwal-web/Ai_inventory-demand_forecasting.git` |
| **Production Branch** | `main` |
| **Framework Preset** | Next.js (`16.5.1`, App Router + Turbopack) |
| **Root Directory** | `.` (repository root) |
| **Install Command** | `npm ci` (auto-detected via `package-lock.json`) |
| **Build Command** | `npm run build` (`next build`) |
| **Output Directory** | `.next` (default) |
| **Node.js Version** | `20.x` (or `22.x` LTS) |
| **External Databases / Storage** | **None required for V1** — CSV parsing, forecasting, `localStorage` persistence, and PO export run client-side. |

### Routes Deployed

| Route | Rendering | Purpose |
| --- | --- | --- |
| `/` | Static (`○`) | Operational dashboard shell (hydrates browser session client-side) |
| `/api/explain` | Dynamic Function (`ƒ`) | `GET` returns `{ "enabled": true \| false }`; `POST` generates <= 80-word explanations for up to 25 at-risk SKUs (or `503 { "fallback": true }`) |
| `/api/chat` | Dynamic Function (`ƒ`) | `POST` streams free-form Copilot replies via Vercel AI SDK (or `503 { "fallback": true }`) |

---

## 2. Pre-Deployment Checklist

Run these checks locally before deploying (on Windows PowerShell, invoke Node directly if `.ps1` shims are restricted):

```powershell
# 1. Domain, route & acceptance tests (62/62 tests, zero React imports)
node ./node_modules/vitest/vitest.mjs run

# 2. Strict TypeScript check
node ./node_modules/typescript/bin/tsc --noEmit

# 3. ESLint check
node ./node_modules/eslint/bin/eslint.js .

# 4. Production Next.js build
node ./node_modules/next/dist/bin/next build
```

Confirm:
- `package-lock.json` is committed and in sync with `package.json`.
- No `.env.local` or real API keys are tracked in Git (`.env*` is ignored by `.gitignore`; only `.env.example` with empty placeholders is committed).
- No secrets use the `NEXT_PUBLIC_` prefix.

---

## 3. Environment Variables (Optional AI Features)

The app is **100% usable with zero environment variables configured** (deterministic templates and local Copilot what-if / category-risk / single-SKU intents work offline).

To enable AI-upgraded SKU narratives (`/api/explain`) and streaming free-form chat (`/api/chat`), configure **one** provider in **Vercel Project Settings → Environment Variables**:

| Variable | Required? | Vercel Type | Scope | Notes |
| --- | --- | --- | --- | --- |
| `AI_PROVIDER` | Optional | **Config** | Production, Preview | Set to `openai` or `anthropic` |
| `OPENAI_API_KEY` | If `AI_PROVIDER=openai` | **Secret** | Production, Preview | Server-only; never exposed to client |
| `OPENAI_MODEL` | Optional | **Config** | Production, Preview | Defaults to `gpt-4o-mini` |
| `ANTHROPIC_API_KEY` | If `AI_PROVIDER=anthropic` | **Secret** | Production, Preview | Server-only; never exposed to client |
| `ANTHROPIC_MODEL` | Optional | **Config** | Production, Preview | Defaults to `claude-3-5-haiku-latest` |

### Setting Variables via Vercel CLI (Optional)

Read secrets from a local file rather than passing them inline so keys never enter shell history:

```bash
# Link the local folder to your Vercel project first
vercel link

# Add Config variable
printf "openai" > ./tmp_provider.txt
vercel env add AI_PROVIDER production,preview --type config < ./tmp_provider.txt
rm ./tmp_provider.txt

# Add Secret variable (repeat for preview if using Separate Production Secret Values)
vercel env add OPENAI_API_KEY production --type secret < ./tmp_openai_key.txt
rm ./tmp_openai_key.txt

# Verify configured variables (Secret values stay masked)
vercel env ls
```

> **Note:** After adding or changing environment variables in Vercel, trigger a redeploy so the new runtime values take effect.

---

## 4. Deployment Workflow

### Option A — Vercel Dashboard + Git Integration (Recommended)

1. Go to [vercel.com/new](https://vercel.com/new) and sign in with GitHub.
2. Select **Import Git Repository** → choose **`bestshubhamagarwal-web/Ai_inventory-demand_forecasting`**.
3. Confirm auto-detected settings:
   - **Framework Preset:** Next.js
   - **Root Directory:** `./`
   - **Build Command:** `npm run build`
4. *(Optional)* Expand **Environment Variables** and add `AI_PROVIDER` + `OPENAI_API_KEY` (or `ANTHROPIC_API_KEY`) as **Secret**. Skip this step to deploy in deterministic no-key mode.
5. Click **Deploy**.
6. Going forward:
   - Every push to a feature branch / PR creates an automatic **Preview Deployment URL**.
   - Every merge/push to `main` deploys to **Production**.

### Option B — Vercel CLI Deployment

```bash
# 1. Authenticate and link project
vercel login
vercel link

# 2. Deploy a preview build first and test it
vercel

# 3. Stage a production deployment without assigning domains (optional safety gate)
vercel deploy --prod --skip-domain

# 4. Promote the verified production deployment (instant, no rebuild)
vercel promote <staged-production-url>

# Or deploy directly to production
vercel --prod
```

---

## 5. Optional CI Gate (GitHub Actions)

Vercel Git Integration handles building and deploying automatically. Add a lightweight `.github/workflows/ci.yml` to run unit tests, typecheck, and lint on every PR and push to `main`:

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npx tsc --noEmit
      - run: npm run lint
      - run: npm run build
```

You can require this check in GitHub branch protection or Vercel **Deployment Checks** so failing tests block production releases.

---

## 6. Post-Deployment Verification

Replace `<DEPLOY_URL>` with your live Vercel URL (e.g. `https://ai-inventory-demand-forecasting.vercel.app`).

### 6.1 API & Security Boundary Smoke Checks

```bash
# 1. Home route loads
curl -s -o /dev/null -w "%{http_code}\n" https://<DEPLOY_URL>/
# Expected: 200

# 2. Check AI availability (never leaks secrets)
curl -s https://<DEPLOY_URL>/api/explain
# Expected: {"enabled":false} (without key) or {"enabled":true} (with key)

# 3. Verify offline fallback when no key is set
curl -s -i -X POST https://<DEPLOY_URL>/api/explain \
  -H "Content-Type: application/json" \
  -d '{"skus":[]}'
# Expected without key: HTTP 503 {"fallback":true}

# 4. Verify non-JSON Content-Type is rejected
curl -s -o /dev/null -w "%{http_code}\n" -X POST https://<DEPLOY_URL>/api/explain \
  -H "Content-Type: text/plain" \
  -d "raw text"
# Expected: 415
```

### 6.2 Browser V1 Acceptance Walkthrough

1. Open `https://<DEPLOY_URL>/` in a fresh/incognito tab. Confirm the empty ingest state renders.
2. Click **Load Sample Retail Data**. Confirm 4 KPI cards and all 4 risk states (`Critical`, `Reorder Soon`, `Healthy`, `Overstocked`) appear.
3. Click **Cold Brew Coffee (`SKU-104`)** to open the detail drawer. Confirm the 14-day event-adjusted chart and plain-language explanation appear immediately (and upgrade to `AI narrative` if an API key is configured).
4. Add a local event and adjust **Target coverage days** in Settings. Confirm the table and KPIs recompute while edited approvals remain intact.
5. Set one SKU's approved quantity to `0`, keep another > `0`, and click **Export Purchase Order**. Confirm `purchase_order_YYYY-MM-DD.csv` downloads locally with the `0`-qty SKU omitted.
6. Open **Ask the Copilot** and run *"What happens if supplier lead time increases by 2 days?"* and *"Which snacks are most at risk next week?"*. Confirm deterministic answers render without mutating the live plan.
7. Reload the page. Confirm rows, events, settings, and approvals persist, while chat history clears.

---

## 7. Observability, Operations & Rollback

### Inspect Logs & Deployment Status

```bash
# List recent deployments
vercel ls

# Inspect a specific deployment (routes, regions, build metadata)
vercel inspect <deployment-url>

# Scan runtime logs for errors in the last hour
vercel logs --deployment <deployment-url> -q level:error --since 1h
```

### Instant Rollback

If a production deployment shows regressions:

```bash
# Check rollback status
vercel rollback status

# Roll back instantly to the last known good deployment
vercel rollback <previous-good-deployment-url>
```

> **Important:** Rolling back pauses automatic production domain assignment for new pushes until you re-enable it via `vercel promote <deployment-url>`.

---

## 8. Security & Production Hardening Notes

- **Privacy:** Raw POS CSV files never leave the browser. `/api/explain` and `/api/chat` accept only JSON payloads `<= 100 KB` containing sanitized SKU summaries (max 25 SKUs).
- **Access Control for Shared Use:** V1 is designed as a single-store demo with no user accounts. If you share the deployment privately with a team, enable **Vercel Deployment Protection** (Vercel Authentication or Password Protection) under **Project Settings → Deployment Protection**.
- **Custom Domain (Optional):** Add a custom domain under **Project Settings → Domains** and configure the DNS records (`A` / `CNAME`) provided by Vercel; TLS certificates provision automatically.
