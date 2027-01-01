---
name: "Cloudflare deploy"
description: "Use when building, changing or deploying this app on Cloudflare Workers (and Cloudflare Access for private apps)."
---
# Cloudflare deploy

1. Follow Cloudflare Workers best practices and Wrangler conventions (and the Next.js-on-Cloudflare approach if the app is Next.js). Keep `wrangler.toml`/`wrangler.jsonc` the single source of deploy config.
2. Deploy as a Worker on the owner's workers.dev subdomain. Private apps stay behind a Cloudflare Access application limited to the owner.
3. Never commit secrets, passwords, API keys or tokens. Use Worker secrets / environment bindings, and keep `.dev.vars` out of git.
4. Don't merge, turn on auto-merge or continuous deploy, or deploy to production unless the task explicitly says so. Open a pull request instead.
5. Keep sensitive staff or financial data off public pages, and keep staff-level logins away from costs and margins.
6. After any deploy, load the live URL, confirm it renders without console errors, and confirm Access protects it where it should.
7. Keep the work lean: one focused change per run, no exploratory rewrites.
