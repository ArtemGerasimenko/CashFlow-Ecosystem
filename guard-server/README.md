# Legacy standalone Guard API

The current deployment combines the website and CAPTCHA verification API in one Railway service due to the Railway service limit.

Do not deploy this folder as a separate Railway service. The active integrated API is in the repository-root `server.js`, and the root `Dockerfile` builds the complete site and API together.

Keep the environment variables documented in the repository-root README and configure them on the existing `CashFlow-Ecosystem` Railway service.
