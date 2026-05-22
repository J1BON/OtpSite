# OTP - J1BON

Combined SMS verification UI:

- **[PvaDeals](https://github.com/J1BON/PvaDeals)** — `/pvadeals`
- **[Durain SMS](https://github.com/J1BON/Durain-SMS)** — `/durain`

One site login, nav bar to switch providers.

## Documentation

| File | Contents |
|------|----------|
| **[docs/RENDER.md](./docs/RENDER.md)** | **Render deploy guide** — web service, env vars, webhook, Durain panel, cron |
| **[DEPLOY.md](./DEPLOY.md)** | Step-by-step env setup, local run, Render deploy, webhooks, cron, troubleshooting |
| **[docs/PVADEALS-WEBHOOK.md](./docs/PVADEALS-WEBHOOK.md)** | Fast SMS: PvaDeals webhook URL, ngrok, secrets, troubleshooting |
| **[.env.example](./.env.example)** | Copy-paste template with guided comments |

## Quick start

```bash
copy .env.example .env.local   # Windows
# cp .env.example .env.local   # macOS/Linux

# Edit .env.local — see DEPLOY.md Section 1

npm install
npm run dev
```

Open http://localhost:3000 → sign in → use **PvaDeals** or **Durain SMS** in the nav.

**Windows:** double-click **`start.bat`** — installs deps, runs pre-flight, syncs catalogs, opens the browser, starts `npm run dev`.

Optional checks:

```bash
npm run verify-setup      # PvaDeals API + site env
npm run sync-services     # PvaDeals catalog
npm run durian-sync:force # Durain catalog (needs panel session)
```
