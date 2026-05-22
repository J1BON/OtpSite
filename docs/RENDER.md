# Deploy OTP - J1BON on Render

Step-by-step guide to host the combined **PvaDeals** + **Durain SMS** app on [Render](https://render.com).

| Before you start | |
|------------------|--|
| App runs locally | `npm run dev` + sign in works |
| Code on GitHub | Private repo recommended |
| Secrets ready | Copy from `.env.local` (never commit that file) |

Related docs:

- [DEPLOY.md](../DEPLOY.md) — full env reference + troubleshooting
- [PVADEALS-WEBHOOK.md](./PVADEALS-WEBHOOK.md) — fast PvaDeals SMS after deploy
- [.env.example](../.env.example) — all variable names

---

## 1. Push to GitHub

1. Create a repo (e.g. `OtpSite`).
2. Push this project. Confirm `.env` and `.env.local` are **not** tracked (`.gitignore`).

```bash
git init
git add .
git commit -m "Initial OTP - J1BON"
git remote add origin https://github.com/YOUR_USER/OtpSite.git
git push -u origin main
```

---

## 2. Create the Render web service

### Option A — Dashboard (recommended first time)

1. Go to [dashboard.render.com](https://dashboard.render.com) → **New +** → **Web Service**.
2. Connect your GitHub account and select the repo.
3. Use these settings:

| Setting | Value |
|---------|--------|
| **Name** | `otp-j1bon` (any name) |
| **Region** | Closest to you / your users |
| **Branch** | `main` |
| **Runtime** | **Node** |
| **Build Command** | `npm install && npm run build` |
| **Start Command** | `npm start` |
| **Instance type** | Free (or Starter to avoid sleep) |

4. Expand **Advanced** → set **Health Check Path**:

```text
/api/pvadeals/health
```

5. Do **not** deploy yet — add environment variables first (Section 3).

### Option B — Blueprint (`render.yaml`)

1. **New +** → **Blueprint** → connect repo.
2. Render reads [`render.yaml`](../render.yaml) and creates the web service.
3. You still must add **secret** env vars in the dashboard (Blueprint only sets non-secret defaults).

---

## 3. Environment variables

In the service → **Environment** → add keys. Use the same values as local `.env.local`.

### 3.1 Always required (site login)

| Key | Example | Notes |
|-----|---------|--------|
| `SITE_AUTH_USERNAME` | `admin` | Your choice — gate for the whole site |
| `SITE_AUTH_PASSWORD` | long password | Not the PvaDeals/Durain API password |
| `SITE_AUTH_SECRET` | 64-char hex | `openssl rand -hex 32` |

### 3.2 PvaDeals tab (`/pvadeals`)

| Key | Required? | Notes |
|-----|-----------|--------|
| `PVADEALS_API_KEY` | Yes (if using PvaDeals) | [app.pvadeals.com](https://app.pvadeals.com/) → Settings → API Keys |

Optional:

| Key | Purpose |
|-----|---------|
| `PVADEALS_WEBHOOK_SECRET` | Only if you set a secret in PvaDeals webhook settings |
| `PVADEALS_AUTO_SYNC_MINUTES` | Default `30` — background catalog refresh |

### 3.3 Durain tab (`/durain`)

| Key | Required? | Notes |
|-----|-----------|--------|
| `DURIAN_USERNAME` | Yes (if using Durain) | DurianRCS API user |
| `DURIAN_API_KEY` | Yes | API key from DurianRCS |
| `DURIAN_WEB_PASSWORD` | Yes | Password for [mm.durianrcs.com](https://mm.durianrcs.com/admin) panel |

Panel session (pick one path):

| Approach | Env vars | When |
|----------|----------|------|
| **A — Paste cookie** | `DURIAN_SESSION_COOKIE=PHPSESSID=...` | Run `npm run panel-login` + `npm run export-panel-cookie` on your PC, paste on Render |
| **B — Browser on live site** | Leave cookie empty → after deploy use `/durain/panel-refresh` → then set `DURIAN_USE_DISK_PANEL_COOKIE=1` | No local terminal |

Optional:

| Key | Purpose |
|-----|---------|
| `DURIAN_AUTO_SYNC_MINUTES` | Default `30` |
| `DURIAN_PANEL_FETCH_MODE` | Set `sequential` if sync returns 503 on free tier |

### 3.4 Optional — cron wake + catalog sync

| Key | Purpose |
|-----|---------|
| `CRON_SECRET` | Long random string; required for cron URLs |

Generate:

```bash
openssl rand -hex 32
```

### 3.5 Copy-paste checklist

**PvaDeals only:**

```text
SITE_AUTH_USERNAME=
SITE_AUTH_PASSWORD=
SITE_AUTH_SECRET=
PVADEALS_API_KEY=
```

**Both providers:**

```text
SITE_AUTH_USERNAME=
SITE_AUTH_PASSWORD=
SITE_AUTH_SECRET=
PVADEALS_API_KEY=
DURIAN_USERNAME=
DURIAN_API_KEY=
DURIAN_WEB_PASSWORD=
DURIAN_SESSION_COOKIE=          # or use panel-refresh + DURIAN_USE_DISK_PANEL_COOKIE=1
```

Click **Save Changes** → **Manual Deploy** if the first deploy already ran without env.

---

## 4. Deploy and verify

1. Wait for build (~3–5 min). Logs should end with `Build successful` and service **Live**.
2. Open your URL: `https://otp-j1bon.onrender.com` (name varies).
3. Sign in with `SITE_AUTH_USERNAME` / `SITE_AUTH_PASSWORD`.
4. Top nav should show **OTP - J1BON** and tabs **PvaDeals** | **Durain SMS**.

**Health check**

```text
https://YOUR-SERVICE.onrender.com/api/pvadeals/health
```

Should return JSON with `"ok": true` (or similar).

---

## 5. After deploy — PvaDeals

### 5.1 Sync services

1. Open **PvaDeals** tab.
2. If the list is empty → **Sync services from PvaDeals**.

### 5.2 Webhook (recommended — fast SMS)

PvaDeals cannot call `localhost`. On Render use your public URL.

1. Test endpoint in a browser:

```text
https://YOUR-SERVICE.onrender.com/api/pvadeals/webhook/pvadeals
```

Expect: `"ok": true`, `"app": "otp-j1bon"`.

2. [app.pvadeals.com](https://app.pvadeals.com/) → **Settings → Webhooks** → URL:

```text
https://YOUR-SERVICE.onrender.com/api/pvadeals/webhook/pvadeals
```

3. If PvaDeals asks for a secret, set the same value as `PVADEALS_WEBHOOK_SECRET` on Render and redeploy.

Full details: [PVADEALS-WEBHOOK.md](./PVADEALS-WEBHOOK.md).

### 5.3 SMS behavior on Render

- Without webhook: app polls PvaDeals (works, slower).
- With webhook: code usually appears in **1–3 seconds** after PvaDeals receives SMS.
- A code on your site should only appear when PvaDeals dashboard also shows the SMS (parser was fixed to avoid fake codes).

---

## 6. After deploy — Durain

1. Open **Durain SMS** tab.
2. If services are empty or show generic names:

```text
https://YOUR-SERVICE.onrender.com/durain/panel-refresh
```

3. Sign in → solve captcha → **Link Durian panel**.
4. On Render, add:

```text
DURIAN_USE_DISK_PANEL_COOKIE=1
```

5. Back on **Durain** tab → **Sync services from Durian** (first run can take 1–2 minutes).

**Note:** On Render **free** tier, the disk may reset on redeploy — run `/durain/panel-refresh` again if the catalog breaks.

---

## 7. Cron jobs (optional)

Free Render services **sleep** after ~15 minutes idle. External cron pings wake the app and refresh catalogs.

1. Set `CRON_SECRET` on Render.
2. Create two jobs on [cron-job.org](https://cron-job.org) or [UptimeRobot](https://uptimerobot.com), e.g. every **6 hours**:

```text
GET https://YOUR-SERVICE.onrender.com/api/pvadeals/cron/sync?secret=YOUR_CRON_SECRET
GET https://YOUR-SERVICE.onrender.com/api/durain/cron/sync?secret=YOUR_CRON_SECRET
```

Or use header:

```text
Authorization: Bearer YOUR_CRON_SECRET
```

Without `secret` or Bearer → **401** (expected).

---

## 8. Render free vs paid

| Topic | Free | Paid (Starter+) |
|-------|------|------------------|
| Cold start | ~30–60s after sleep | Usually none |
| Sleep | After ~15 min idle | Always on |
| Disk | Ephemeral — Durain panel cookie may reset | More stable |
| SMS stream / webhooks | Works when awake | More reliable |

For production OTP use, **Starter** + webhook + cron is a good setup.

---

## 9. Custom domain (optional)

1. Render service → **Settings** → **Custom Domains**.
2. Add `otp.yourdomain.com` (example).
3. Add the DNS records Render shows (CNAME).
4. Update PvaDeals webhook URL to `https://otp.yourdomain.com/api/pvadeals/webhook/pvadeals`.

---

## 10. Troubleshooting on Render

| Problem | Fix |
|---------|-----|
| Build failed | Open **Logs** → run `npm run build` locally with same Node (20+) |
| Health check failed | Path must be `/api/pvadeals/health` |
| 502 / service unavailable | Wait for cold start; upgrade plan or use cron ping |
| Login loop | `SITE_AUTH_*` on Render must match what you type at `/login` |
| PvaDeals empty list | Sync in UI; check `PVADEALS_API_KEY` |
| SMS slow | Set webhook (Section 5.2) |
| Fake / wrong OTP | Update to latest code; restart service; only trust code when PvaDeals dashboard shows SMS |
| Durain no service names | `/durain/panel-refresh` + `DURIAN_USE_DISK_PANEL_COOKIE=1` |
| Durain sync 503 | `DURIAN_PANEL_FETCH_MODE=sequential` on Render |
| Webhook 403 | `PVADEALS_WEBHOOK_SECRET` must match PvaDeals dashboard |
| Cron 401 | Add `?secret=` or Bearer header |
| Env change ignored | **Save** env → **Manual Deploy** |

---

## 11. Quick URL reference

Replace `YOUR-SERVICE.onrender.com` with your Render hostname.

| What | URL |
|------|-----|
| Home | `https://YOUR-SERVICE.onrender.com` |
| Login | `https://YOUR-SERVICE.onrender.com/login` |
| PvaDeals | `https://YOUR-SERVICE.onrender.com/pvadeals` |
| Durain | `https://YOUR-SERVICE.onrender.com/durain` |
| Durain panel link | `https://YOUR-SERVICE.onrender.com/durain/panel-refresh` |
| Health | `https://YOUR-SERVICE.onrender.com/api/pvadeals/health` |
| PvaDeals webhook | `https://YOUR-SERVICE.onrender.com/api/pvadeals/webhook/pvadeals` |
| PvaDeals cron | `https://YOUR-SERVICE.onrender.com/api/pvadeals/cron/sync?secret=...` |
| Durain cron | `https://YOUR-SERVICE.onrender.com/api/durain/cron/sync?secret=...` |

---

## 12. Redeploy / updates

1. Push to GitHub `main`.
2. Render auto-deploys if **Auto-Deploy** is on.
3. Or **Manual Deploy** from the dashboard.
4. After redeploy: re-check webhook URL, Durain panel session if disk was cleared, and cron jobs still use the same `CRON_SECRET`.
