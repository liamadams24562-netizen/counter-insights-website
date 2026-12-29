# Counter Insights website

A simple website for Counter Insights, Liam Adams’s data consulting business. The pages are ordinary HTML and CSS. A small Cloudflare Worker serves those files, checks Cloudflare Access on every request, and stores contact-form messages in D1.

The site stays private until Liam says it can go public.

## Hosting

Deploy steps, D1 setup and Cloudflare Access setup are in [DEPLOY_CLOUDFLARE.md](DEPLOY_CLOUDFLARE.md). Do not deploy or make the site public until Liam says go.

The contact form posts to the Worker at `/contact`. Messages are stored in D1. The Worker does not send email.

## Canonical address

Canonical links, Open Graph tags, `sitemap.xml` and related absolute URLs use one base address:

`https://counterinsights.co.uk`

That default lives in the HTML files and in `SITE_BASE_URL` in `wrangler.jsonc`. If the live address is different, change `SITE_BASE_URL`. The Worker rewrites the default address in HTML, `robots.txt` and `sitemap.xml` to match.

While the site is private, `robots.txt` disallows all crawling.

## Changing the words

Each page is an `.html` file in the root of the project. The shared look is in `css/styles.css`. The phone number and email appear on every page (header is the same, and the footer repeats them), so if either changes, update every page.

There are no prices on the site on purpose. Packages describe what is included, then invite people to ask for a quote.

The brochure file is `assets/counter-insights-brochure.pdf`. Replace that file if you update the brochure, and keep the same name so the download links still work.

Fonts are Fira Sans (the same typeface as the brochure), self-hosted under `fonts/`. The licence is `fonts/OFL.txt`.
