# CashFlow Community Guard API

Node.js API that validates Cloudflare Turnstile tokens server-side before returning the three Telegram invite URLs.

## Railway deployment
Create a second Railway service in the same project, connected to this repository:
- Root Directory: `/guard-server`
- Builder: `Dockerfile`
- Public domain: generate one after the first successful deployment.

Add these Railway Variables:
- `TURNSTILE_SECRET` — Cloudflare Turnstile Secret Key.
- `ALLOWED_ORIGINS` — exact public origin of the CashFlow website, e.g. `https://your-site.up.railway.app` (no trailing slash).
- `TELEGRAM_CHAT_URL`, `TELEGRAM_BESEDKA_URL`, `TELEGRAM_INFO_URL` — actual invite URLs for the three Telegram groups/channels.
Railway supplies `PORT` automatically.

## Website deployment
The main website service uses the repository root:
- Root Directory: leave empty (repository root).
- Builder: Dockerfile (root `Dockerfile`).
- Generate a public domain after deployment.

In `index.html`, find `CASHFLOW_GUARD_CONFIG` and replace:
- `YOUR_CLOUDFLARE_TURNSTILE_SITE_KEY` with the Cloudflare Site Key (public).
- `https://YOUR-RAILWAY-API-DOMAIN.up.railway.app` with the public domain of the guard API.

In Cloudflare Turnstile, register the exact hostname of the main website service (domain only, without `https://` or path).

## Security notes
- The secret key is only stored in Railway Variables, never in the browser or GitHub.
- Invite URLs are returned only after successful server-side token verification.
- A successful verification unlocks all three community links for the current browser tab session.
- The API applies a basic in-memory rate limit. For multiple replicas, use a shared rate-limit store.
