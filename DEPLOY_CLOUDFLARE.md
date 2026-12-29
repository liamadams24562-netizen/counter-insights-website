# Deploy Counter Insights to Cloudflare Workers

This site is a static marketing website served by a Cloudflare Worker with Static Assets. It must stay private until Liam says go.

Do not merge this work to production hosting, and do not make the Worker public, until that go-ahead.

The Worker denies every request that does not carry a valid Cloudflare Access JWT for `liam@counterinsights.co.uk` or `liamadams24562@gmail.com`. Keep that check in place while the site is private.

## What you need

- The Cloudflare account that already has the `counterinsights.co.uk` zone
- Node.js 20 or later
- This repository

Access is already set up for this Worker:

- Worker name: `counter-insights-website`
- workers.dev URL: `https://counter-insights-website.liam-adams-2027.workers.dev`
- Team domain: `https://little-bush-6593.cloudflareaccess.com`
- Application AUD: `b49fa4b971b64a52e8623e443922c6aea8fc520c13ac1a62c90f0dfe33a19284`

Those values are already in `wrangler.jsonc`. Keep Access on until Liam says the site can go public.

## 1. Install and sign in

From the repository root:

```sh
npm install
npx wrangler login
npx wrangler whoami
```

Confirm `whoami` shows the correct Cloudflare account.

## 2. Confirm Cloudflare Access

Zero Trust is already enabled. Team domain: `https://little-bush-6593.cloudflareaccess.com`.

1. Open [https://dash.cloudflare.com/](https://dash.cloudflare.com/) and sign in.
2. Go to **Zero Trust → Access controls → Applications**.
3. Open **counter-insights-website**.
4. Confirm the destinations include `counter-insights-website.liam-adams-2027.workers.dev` and the preview hostname pattern `*-counter-insights-website.liam-adams-2027.workers.dev`.
5. Confirm the Allow policy includes only:
   - `liam@counterinsights.co.uk`
   - `liamadams24562@gmail.com`
6. Confirm the Application Audience (AUD) Tag is `b49fa4b971b64a52e8623e443922c6aea8fc520c13ac1a62c90f0dfe33a19284`.

Keep a one-time PIN or another login method enabled so both allowed email addresses can sign in.

## 3. Create the D1 database

```sh
npx wrangler d1 create counter-insights-contact
```

Copy the `database_id` from the command output. Paste it into `wrangler.jsonc` in place of `00000000-0000-0000-0000-000000000001`.

Apply the contact-form table:

```sh
npx wrangler d1 migrations apply counter-insights-contact --remote
```

To read stored messages later:

```sh
npx wrangler d1 execute counter-insights-contact --remote --command "SELECT created_at, name, business_name, email, message FROM contact_submissions ORDER BY created_at DESC"
```

The Worker stores submissions only. It does not send email.

## 4. Keep Access in front of every Worker URL

The Access application **counter-insights-website** already protects:

- `counter-insights-website.liam-adams-2027.workers.dev`
- preview hosts matching `*-counter-insights-website.liam-adams-2027.workers.dev`

The Allow policy **Liam only** already includes `liam@counterinsights.co.uk` and `liamadams24562@gmail.com`.

After the first deploy, open `https://counter-insights-website.liam-adams-2027.workers.dev` in a private window and confirm Access asks for sign-in. If a custom domain is added later, add that hostname to the same Access application before sharing the URL. Until Access covers a hostname, the Worker still returns **403 Access denied** to requests without a valid JWT.

## 5. Deploy

`wrangler.jsonc` already has the Worker name and Access vars:

```jsonc
"name": "counter-insights-website",
"SITE_BASE_URL": "https://counterinsights.co.uk",
"WORKERS_DEV_URL": "https://counter-insights-website.liam-adams-2027.workers.dev",
"ALLOWED_EMAILS": "liam@counterinsights.co.uk,liamadams24562@gmail.com",
"TEAM_DOMAIN": "https://little-bush-6593.cloudflareaccess.com",
"POLICY_AUD": "b49fa4b971b64a52e8623e443922c6aea8fc520c13ac1a62c90f0dfe33a19284"
```

`SITE_BASE_URL` stays `https://counterinsights.co.uk` for later. Canonical tags, `robots.txt` and `sitemap.xml` use that value. If you want those tags to match the current workers.dev host while the site is private, set `SITE_BASE_URL` to `WORKERS_DEV_URL` with no trailing slash, then change it back when `counterinsights.co.uk` is attached.

Deploy:

```sh
npx wrangler deploy
```

The Worker is served at `https://counter-insights-website.liam-adams-2027.workers.dev`.

## 6. Check that the site is private

In a private browser window, open the Worker URL. You should get the Cloudflare Access login, or **403 Access denied**. You should not see the marketing pages.

Sign in as `liam@counterinsights.co.uk` or `liamadams24562@gmail.com`. After Access succeeds, the Worker checks `Cf-Access-Jwt-Assertion` against:

- the team certs at `TEAM_DOMAIN/cdn-cgi/access/certs`
- issuer `TEAM_DOMAIN`
- audience `POLICY_AUD`
- the two allowed emails

Then click through Home, Services, Contact and the brochure. Send a test message on the contact form. You should land on the thank-you page. Confirm the row is in D1 with the query in step 3.

A request with no JWT, a bad JWT, or a different email must stay denied.

## 7. Custom domain, still private

`counterinsights.co.uk` is already an active zone on this Cloudflare account.

1. Keep Access on **All traffic** for this Worker.
2. In **Workers & Pages → counter-insights-website → Settings → Domains & Routes**, add `counterinsights.co.uk` and `www.counterinsights.co.uk` if you use www.
3. If you created a hostname-based Access app rather than Worker-level Access, add those hostnames to the Access application as well.
4. Set `SITE_BASE_URL` to `https://counterinsights.co.uk` and deploy again if you changed it.

Do not turn Access off, and do not change `robots.txt`, until Liam says the site can go public.

## Local check, without deploying

```sh
npm install
npx wrangler d1 migrations apply counter-insights-contact --local
npx wrangler dev
```

`wrangler dev` uses a local D1 database. Requests without a valid Access JWT receive **403 Access denied**. That is expected.

## Going public later

Only after Liam says go:

1. Change `robots.txt` so crawlers are allowed, and add the sitemap line back if you want it.
2. Remove or relax the Access policy.
3. Keep JWT checks only if the site should stay private; a public marketing site should not require Access.

Until then, leave Access on, leave the Worker JWT check on, and leave `robots.txt` disallowing all crawling.
