# PvaDeals fast SMS (webhook setup)

Without a webhook, the site polls PvaDeals every ~350ms (SSE stream) and every 1.5s (fallback). That works but is slower and can miss edge cases on `localhost`.

With a webhook, PvaDeals pushes `sms_received` to your server in about **1–3 seconds**.

Official docs: [PvaDeals API — Webhooks](https://docs.pvadeals.com/)

---

## How SMS reaches your site

```mermaid
sequenceDiagram
  participant You as Your browser
  participant Site as OTP - J1BON server
  participant PVA as PvaDeals API

  You->>Site: Get number
  Site->>PVA: POST /v3/api/purchase
  PVA-->>Site: requestId + phone
  Site-->>You: Show number, start SSE poll

  Note over PVA,Site: Fast path (webhook)
  PVA->>Site: POST /api/pvadeals/webhook/pvadeals
  Site-->>You: Code via SSE / checkSms

  Note over PVA,Site: Slow path (no webhook)
  loop Every 350ms
    Site->>PVA: GET /v3/api/request/{id}
  end
```

---

## Step 1 — Deploy or expose your server

PvaDeals must reach your server over **HTTPS** on the public internet.

| Environment | Webhook URL |
|-------------|-------------|
| **Render / VPS** | `https://YOUR-DOMAIN/api/pvadeals/webhook/pvadeals` |
| **Local PC only** | Use a tunnel (see Step 2) — `http://localhost` will **not** work |

### Test the endpoint is public

Open in a browser or run:

```bash
curl https://YOUR-DOMAIN/api/pvadeals/webhook/pvadeals
```

Expected JSON:

```json
{
  "ok": true,
  "app": "otp-j1bon",
  "endpoint": "/api/pvadeals/webhook/pvadeals",
  "expects": { "method": "POST", "event": "sms_received", "fields": ["requestId", "message"] },
  "secretRequired": false
}
```

---

## Step 2 — Local development with ngrok (optional)

If you run `npm run dev` on your PC, PvaDeals cannot call `localhost` directly.

1. Install [ngrok](https://ngrok.com/) and sign in.
2. Start your site: `start.bat` or `npm run dev` (port **3000**).
3. In another terminal:

```bash
ngrok http 3000
```

4. Copy the **HTTPS** URL ngrok shows, e.g. `https://abc123.ngrok-free.app`.
5. Webhook URL for PvaDeals dashboard:

```text
https://abc123.ngrok-free.app/api/pvadeals/webhook/pvadeals
```

6. Keep **both** ngrok and `npm run dev` running while testing.

Every time ngrok restarts, update the URL in the PvaDeals dashboard.

---

## Step 3 — Configure PvaDeals dashboard

1. Log in at [app.pvadeals.com](https://app.pvadeals.com/).
2. Go to **Settings → Webhooks** (or **API / Webhooks**, depending on UI version).
3. Set **Webhook URL** to:

```text
https://YOUR-DOMAIN/api/pvadeals/webhook/pvadeals
```

Use your real domain or ngrok HTTPS URL — **not** `/api/webhook/pvadeals` (old single-app path).

4. Save.

### Webhook payload (reference)

PvaDeals sends:

```json
{
  "event": "sms_received",
  "timestamp": "2026-01-28T22:57:35.001Z",
  "requestId": "697a90d25ef1873ef44f48bc",
  "serviceId": "697139f7fe5460ddc2f27214",
  "number": "+13130001234",
  "message": "Your Airbnb verification code is 2200."
}
```

The site stores `requestId` + `message`, extracts the code, and shows it in the UI.

Other events (`number_purchased`, `number_flagged`, etc.) are logged and ignored.

---

## Step 4 — Optional webhook secret

If PvaDeals lets you set a webhook secret (or you want extra protection):

1. Generate a long random string (32+ chars).
2. Add to `.env` / host environment:

```env
PVADEALS_WEBHOOK_SECRET=your_random_secret_here
```

3. Configure the **same** secret in PvaDeals (header name varies; this app accepts):

| Header | Accepted |
|--------|----------|
| `x-webhook-secret` | Yes |
| `x-pvadeals-secret` | Yes |
| `Authorization: Bearer <secret>` | Yes |

4. Restart the server after changing `.env`.

If `PVADEALS_WEBHOOK_SECRET` is set but PvaDeals does not send a matching header, webhooks return **403** and SMS will only arrive via polling (slower).

---

## Step 5 — Verify end-to-end

1. Restart the site after env changes (`start.bat`).
2. Sign in → **PvaDeals** tab.
3. Pick a service with **USA stock > 0**.
4. **Get number**, trigger SMS on the target app.
5. Code should appear within a few seconds.

### Server logs (webhook working)

When an SMS arrives you should see:

```text
[webhook/pvadeals] sms_received requestId=...
```

### If SMS still does not show

| Check | Action |
|-------|--------|
| Wrong app on port 3000 | Use `OtpSite\start.bat`, not old `PvaDeals` folder |
| Webhook URL typo | Must end with `/api/pvadeals/webhook/pvadeals` |
| Local without ngrok | Polling only — wait up to ~20s or set up ngrok |
| Secret mismatch | Remove `PVADEALS_WEBHOOK_SECRET` or fix header in dashboard |
| No USA stock | Country must show stock; PvaDeals STR is US-only |
| API key | `PVADEALS_API_KEY` in `.env`, restart server |
| Order expired | Number is ~20 minutes STR; get a fresh number |

---

## Render deploy checklist

| Item | Value |
|------|--------|
| `PVADEALS_API_KEY` | From app.pvadeals.com |
| Webhook URL in dashboard | `https://YOUR-APP.onrender.com/api/pvadeals/webhook/pvadeals` |
| `PVADEALS_WEBHOOK_SECRET` | Optional; same on Render + dashboard |
| Health check | `/api/pvadeals/health` |

After deploy, hit the GET webhook URL once to confirm `app: otp-j1bon`.

---

## Polling-only mode (no webhook)

Still supported:

- SSE: `/api/pvadeals/sms-stream?requestId=...`
- Fallback: `/api/pvadeals/checkSms?requestId=...` every 1.5s

A bug that kept status `COMPLETED` stuck on “waiting” was fixed — the app now returns the code or a clear error when PvaDeals marks the order complete.
