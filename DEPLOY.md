# OTP - J1BON — Environment & deploy guide

Combined app for **[PvaDeals](https://github.com/J1BON/PvaDeals)** (`/pvadeals`) and **[Durain SMS](https://github.com/J1BON/Durain-SMS)** (`/durain`). One site login, top nav to switch providers.

| Guide section | What you will do |
|---------------|------------------|
| [1. Environment setup](#1-environment-setup-step-by-step) | Create `.env.local` and fill secrets |
| [2. Run locally](#2-run-locally) | Dev server + first login |
| [3. Deploy to Render](#3-deploy-to-render-recommended) | Production hosting |
| [4. After deploy](#4-after-deploy-checklist) | Webhooks, cron, panel session |
| [5. Vercel](#5-vercel-alternative) | Optional, with limits |
| [6. Troubleshooting](#6-troubleshooting) | Common fixes |

---

## 1. Environment setup (step-by-step)

### 1.1 Create your local env file

From the project folder:

**Windows (PowerShell / CMD)**

```bat
copy .env.example .env.local
```

**macOS / Linux**

```bash
cp .env.example .env.local
```

Next.js loads `.env.local` automatically in development. **Do not commit** `.env.local`.

---

### 1.2 Section 1 — Site login (always required)

Open `.env.local` and set:

| Variable | What to put |
|----------|-------------|
| `SITE_AUTH_USERNAME` | Username **you** choose for the website gate |
| `SITE_AUTH_PASSWORD` | Strong password for that gate |
| `SITE_AUTH_SECRET` | Random secret, **32+ characters** (signs session cookies) |

**Generate a secret (pick one):**

```bash
openssl rand -hex 32
```

Or use a password manager’s random string generator.

Anyone who knows `SITE_AUTH_USERNAME` + `SITE_AUTH_PASSWORD` can use **both** PvaDeals and Durain tabs after signing in.

---

### 1.3 Section 2 — PvaDeals (for `/pvadeals`)

Skip this block if you only use Durain.

1. Log in at [app.pvadeals.com](https://app.pvadeals.com/).
2. Go to **Settings → API Keys** and create a key.
3. In `.env.local`:

```env
PVADEALS_API_KEY=API-xxxxxxxx
```

**Verify PvaDeals (optional):**

```bash
npm run verify-setup
```

You should see balance and service count. Fix the key if it fails.

**Prefetch services locally (optional):**

```bash
npm run sync-services
```

---

### 1.4 Section 3 — Durain (for `/durain`)

Skip this block if you only use PvaDeals.

Set API credentials (from your DurianRCS account):

```env
DURIAN_USERNAME=your_username
DURIAN_API_KEY=your_api_key
DURIAN_WEB_PASSWORD=your_web_panel_password
```

The **web panel password** is what you use at the DurianRCS admin site, not the site login from Section 1.

#### Panel session (required for the full service list)

The API alone does not provide ~2,600 named services; the app reads them from the Durian **web panel**. Choose **one** path:

| Approach | Steps | Best for |
|----------|--------|----------|
| **A — PC once** | `npm run panel-login` → `npm run export-panel-cookie` → paste into `DURIAN_SESSION_COOKIE` | First deploy, Render env var |
| **B — Browser only** | Deploy → sign in → open **`/durain/panel-refresh`** → captcha → **Link panel** → set `DURIAN_USE_DISK_PANEL_COOKIE=1` on host | Phone / no local terminal |

**Option A (local):**

```bash
npm run panel-login
npm run export-panel-cookie
```

Copy the line it prints into `.env.local`:

```env
DURIAN_SESSION_COOKIE=PHPSESSID=...
```

**Option B:** Leave `DURIAN_SESSION_COOKIE` empty until after you use `/durain/panel-refresh` on the live URL.

**Prefetch Durain catalog locally (optional):**

```bash
npm run durian-sync:force
```

---

### 1.5 Section 4 — Optional tuning

Leave commented until you deploy or need tuning. See `.env.example` for:

- `PVADEALS_WEBHOOK_SECRET` — faster SMS on PvaDeals when deployed
- `CRON_SECRET` — scheduled wake + catalog sync
- Cache / auto-sync intervals

---

### 1.6 What you need by scenario

| You want | Required env |
|----------|----------------|
| PvaDeals tab only | Section 1 + `PVADEALS_API_KEY` |
| Durain tab only | Section 1 + `DURIAN_*` + panel session (A or B) |
| Both tabs | All of the above |

---

## 2. Run locally

```bash
npm install
npm run dev
```

1. Open [http://localhost:3000](http://localhost:3000) (redirects to `/pvadeals`).
2. Sign in with `SITE_AUTH_USERNAME` / `SITE_AUTH_PASSWORD`.
3. Use the top nav: **PvaDeals** | **Durain SMS**.

**First-time UI checks**

| Tab | If the service list is empty |
|-----|------------------------------|
| PvaDeals | Tap **Sync services from PvaDeals** |
| Durain | Complete panel session (Section 1.4) → tap **Sync services from Durian** |

**Useful commands**

| Command | Purpose |
|---------|---------|
| `npm run verify-setup` | Check site env + PvaDeals API |
| `npm run sync-services` | PvaDeals catalog → `.cache/pvadeals-services.json` |
| `npm run durian-sync:force` | Durain catalog → `.cache/durain-services.json` |
| `npm run panel-login` | Renew Durain panel cookie (local) |
| `npm run build` | Production build test |

Windows shortcut: `start.bat` or `FIX-AND-START.bat` if present in your copy.

---

## 3. Deploy to Render (recommended)

**Full Render walkthrough:** [docs/RENDER.md](./docs/RENDER.md) (copy-paste env checklist, webhook, Durain panel, cron, troubleshooting).

Render runs a **long-lived Node server** — best fit for service caches, PvaDeals SMS stream, webhooks, and Durain panel sync.

### 3.1 Before deploy

- [ ] App works locally (`npm run dev`, sign in, one provider tested).
- [ ] Project pushed to **GitHub** (private repo recommended).
- [ ] `.env.local` is **not** in the repo (check `.gitignore`).
- [ ] You have values ready to paste into Render’s **Environment** tab.

### 3.2 Create the web service

1. [render.com](https://render.com) → **New +** → **Web Service** → connect repo.
2. Settings:

| Field | Value |
|--------|--------|
| **Name** | `otp-j1bon` (or your choice) |
| **Runtime** | Node |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm start` |
| **Health Check Path** | `/api/pvadeals/health` |
| **Plan** | Free (or paid to avoid sleep) |

Or import `render.yaml` as a Blueprint (still add secrets in the dashboard).

### 3.3 Environment variables on Render

Add every variable you use locally. Minimum sets:

**Always (site gate)**

| Key | Required |
|-----|----------|
| `SITE_AUTH_USERNAME` | Yes |
| `SITE_AUTH_PASSWORD` | Yes |
| `SITE_AUTH_SECRET` | Yes |

**PvaDeals tab**

| Key | Required |
|-----|----------|
| `PVADEALS_API_KEY` | Yes if using PvaDeals |

**Durain tab**

| Key | Required |
|-----|----------|
| `DURIAN_USERNAME` | Yes if using Durain |
| `DURIAN_API_KEY` | Yes |
| `DURIAN_WEB_PASSWORD` | Yes (for `/durain/panel-refresh`) |
| `DURIAN_SESSION_COOKIE` | Recommended* |
| `DURIAN_USE_DISK_PANEL_COOKIE` | Set `1` if you rely on `/durain/panel-refresh` |

\* On first deploy you can leave `DURIAN_SESSION_COOKIE` empty, complete **`/durain/panel-refresh`**, then set `DURIAN_USE_DISK_PANEL_COOKIE=1`.

**Optional (production)**

| Key | Purpose |
|-----|---------|
| `CRON_SECRET` | Auth for cron sync URLs (Section 4) |
| `PVADEALS_WEBHOOK_SECRET` | Match PvaDeals webhook secret |
| `PVADEALS_AUTO_SYNC_MINUTES` | Default `30` |
| `DURIAN_AUTO_SYNC_MINUTES` | Default `30` |

3. **Create Web Service** and wait for the first deploy (~3–5 minutes).

---

## 4. After deploy checklist

Replace `YOUR-APP.onrender.com` with your real URL.

### 4.1 Site login

- [ ] Open `https://YOUR-APP.onrender.com`
- [ ] Sign in with `SITE_AUTH_*`
- [ ] Switch tabs in the nav

### 4.2 PvaDeals

- [ ] Open **PvaDeals** tab → sync services if empty
- [ ] **Webhook (faster SMS):** [app.pvadeals.com](https://app.pvadeals.com/) → Settings → Webhooks:

```text
https://YOUR-APP.onrender.com/api/pvadeals/webhook/pvadeals
```

If you configure a webhook secret on PvaDeals, set the same value as `PVADEALS_WEBHOOK_SECRET` on Render.

### 4.3 Durain

- [ ] Open **Durain SMS** tab
- [ ] If no services: **`https://YOUR-APP.onrender.com/durain/panel-refresh`** → captcha → **Link Durian panel**
- [ ] Set `DURIAN_USE_DISK_PANEL_COOKIE=1` on Render if using disk session
- [ ] Tap **Sync services from Durian** (first sync can take 1–2 minutes)

**Note:** Render free tier **sleeps** after ~15 min idle; first request may take 30–60s. Cron pings (below) help.

### 4.4 Cron (optional — wake + refresh catalogs)

1. Set `CRON_SECRET` on Render (long random string).
2. Schedule **two** jobs (or one job that hits both URLs), e.g. every 6 hours:

```text
https://YOUR-APP.onrender.com/api/pvadeals/cron/sync?secret=YOUR_CRON_SECRET
https://YOUR-APP.onrender.com/api/durain/cron/sync?secret=YOUR_CRON_SECRET
```

Or use header: `Authorization: Bearer YOUR_CRON_SECRET`

Free schedulers: [cron-job.org](https://cron-job.org), [UptimeRobot](https://uptimerobot.com).

Bare URLs without `secret` or Bearer return **401** — that is expected.

---

## 5. Vercel (alternative)

Possible but **not ideal** for this app:

| Feature | Render | Vercel serverless |
|---------|--------|-------------------|
| Persistent `.cache/` | Yes | No / limited |
| PvaDeals SMS stream | Reliable | Timeout risk |
| Large Durain panel sync | Reliable | Timeout risk |
| Webhooks | Works | Works |

If you still use Vercel:

1. Import the GitHub repo at [vercel.com](https://vercel.com).
2. Add the **same env vars** as Render.
3. Update cron paths in project settings (legacy `vercel.json` may still point at old `/api/cron/sync` — use `/api/pvadeals/cron/sync` and `/api/durain/cron/sync` instead).

---

## 6. Troubleshooting

### Site / login

| Problem | Fix |
|---------|-----|
| Redirected to `/login` constantly | Check `SITE_AUTH_USERNAME`, `SITE_AUTH_PASSWORD`, `SITE_AUTH_SECRET` on the host |
| 401 on API routes | Sign in again; session cookie `otp_j1bon_session` may have expired after env change |
| Wrong credentials | Env vars on host must match what you type in the login form |

### PvaDeals tab

| Problem | Fix |
|---------|-----|
| Empty service list | Tap **Sync services from PvaDeals**; verify `PVADEALS_API_KEY` |
| Balance / API errors | Regenerate key at app.pvadeals.com; redeploy |
| SMS slow | Set webhook URL (Section 4.2) |
| `verify-setup` fails | Fix Section 2 vars locally first |

### Durain tab

| Problem | Fix |
|---------|-----|
| Empty / “Project N” names | Panel session missing — `/durain/panel-refresh` or refresh `DURIAN_SESSION_COOKIE` |
| HTML instead of JSON / session errors | Cookie expired — renew via panel refresh or `npm run panel-login` |
| Countries work but no services | API OK; panel catalog not synced — run sync + panel session |
| 503 on sync | Wait 1 minute, retry; set `DURIAN_PANEL_FETCH_MODE=sequential` on host |

### Deploy / hosting

| Problem | Fix |
|---------|-----|
| Build fails on Render | Check build logs; run `npm run build` locally |
| Health check fails | Path must be `/api/pvadeals/health` |
| First load very slow | Render cold start — wait or use cron ping |
| Cron returns 401 | Add `?secret=CRON_SECRET` or Bearer header |
| Durain session lost after redeploy | Free disk may reset — run `/durain/panel-refresh` again |

---

## Security

- Use a **private** GitHub repository when possible.
- Never commit `.env`, `.env.local`, or API keys.
- Rotate `PVADEALS_API_KEY` / `DURIAN_API_KEY` if exposed.
- Use strong, unique `SITE_AUTH_PASSWORD` and `SITE_AUTH_SECRET`.

---

## Quick reference

| URL (local) | URL (deployed) |
|-------------|----------------|
| `/login` | `https://YOUR-DOMAIN/login` |
| `/pvadeals` | `https://YOUR-DOMAIN/pvadeals` |
| `/durain` | `https://YOUR-DOMAIN/durain` |
| `/durain/panel-refresh` | `https://YOUR-DOMAIN/durain/panel-refresh` |
| PvaDeals health | `/api/pvadeals/health` |
| PvaDeals webhook | `/api/pvadeals/webhook/pvadeals` |
| PvaDeals cron sync | `/api/pvadeals/cron/sync` |
| Durain cron sync | `/api/durain/cron/sync` |
