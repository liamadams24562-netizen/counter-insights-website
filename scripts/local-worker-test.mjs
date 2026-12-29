import { createServer } from "node:http";
import { generateKeyPair, exportJWK, SignJWT } from "jose";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const TEAM_PORT = 8799;
const WORKER_PORT = 8787;
const AUD = "b49fa4b971b64a52e8623e443922c6aea8fc520c13ac1a62c90f0dfe33a19284";
const ISSUER = `http://127.0.0.1:${TEAM_PORT}`;

const { publicKey, privateKey } = await generateKeyPair("RS256");
const jwk = await exportJWK(publicKey);
jwk.kid = "local-test-key";
jwk.alg = "RS256";
jwk.use = "sig";

const certServer = createServer((req, res) => {
  if (req.url === "/cdn-cgi/access/certs") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ keys: [jwk] }));
    return;
  }
  res.writeHead(404);
  res.end("not found");
});

await new Promise((resolve) => certServer.listen(TEAM_PORT, "127.0.0.1", resolve));

async function signToken(email) {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "RS256", kid: "local-test-key" })
    .setIssuer(ISSUER)
    .setAudience(AUD)
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

const wrangler = spawn(
  "npx",
  [
    "wrangler",
    "dev",
    "--ip",
    "127.0.0.1",
    "--port",
    String(WORKER_PORT),
    "--local",
    "--var",
    `TEAM_DOMAIN:${ISSUER}`,
  ],
  {
    cwd: new URL("..", import.meta.url).pathname,
    env: {
      ...process.env,
      TEAM_DOMAIN: ISSUER,
    },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  },
);

let wranglerOutput = "";
wrangler.stdout.on("data", (chunk) => {
  wranglerOutput += chunk.toString();
});
wrangler.stderr.on("data", (chunk) => {
  wranglerOutput += chunk.toString();
});

async function waitForWorker() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${WORKER_PORT}/`);
      if (response.status) return;
    } catch {
      await delay(500);
    }
  }
  throw new Error(`Worker did not start.\n${wranglerOutput}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

try {
  await waitForWorker();

  const denied = await fetch(`http://127.0.0.1:${WORKER_PORT}/`);
  assert(denied.status === 403, `expected 403 without JWT, got ${denied.status}`);
  assert(denied.headers.get("X-Frame-Options") === "SAMEORIGIN", "missing X-Frame-Options on deny");

  const bad = await fetch(`http://127.0.0.1:${WORKER_PORT}/`, {
    headers: { "Cf-Access-Jwt-Assertion": "not-a-jwt" },
  });
  assert(bad.status === 403, `expected 403 for bad JWT, got ${bad.status}`);

  const stranger = await signToken("someone@example.com");
  const strangerResponse = await fetch(`http://127.0.0.1:${WORKER_PORT}/`, {
    headers: { "Cf-Access-Jwt-Assertion": stranger },
  });
  assert(strangerResponse.status === 403, `expected 403 for other email, got ${strangerResponse.status}`);

  const token = await signToken("liam@counterinsights.co.uk");
  const headers = { "Cf-Access-Jwt-Assertion": token };

  const home = await fetch(`http://127.0.0.1:${WORKER_PORT}/`, { headers });
  const homeText = await home.text();
  assert(home.status === 200, `expected home 200, got ${home.status}`);
  assert(homeText.includes("Counter Insights"), "home page missing brand");
  assert(home.headers.get("X-Content-Type-Options") === "nosniff", "missing nosniff");
  assert(home.headers.get("Referrer-Policy") === "strict-origin-when-cross-origin", "missing referrer policy");
  assert(home.headers.get("X-Robots-Tag") === "noindex, nofollow", "missing robots tag");
  assert(homeText.includes("https://counterinsights.co.uk/"), "canonical default missing");

  const robots = await fetch(`http://127.0.0.1:${WORKER_PORT}/robots.txt`, { headers });
  const robotsText = await robots.text();
  assert(robots.status === 200, `robots status ${robots.status}`);
  assert(robotsText.includes("Disallow: /"), "robots.txt should disallow all");

  const sitemap = await fetch(`http://127.0.0.1:${WORKER_PORT}/sitemap.xml`, { headers });
  const sitemapText = await sitemap.text();
  assert(sitemapText.includes("https://counterinsights.co.uk/contact.html"), "sitemap base URL missing");

  const readme = await fetch(`http://127.0.0.1:${WORKER_PORT}/README.md`, { headers });
  assert(readme.status === 404, `README should not be a public asset, got ${readme.status}`);

  const font = await fetch(`http://127.0.0.1:${WORKER_PORT}/fonts/fira-sans-400.woff2`, { headers });
  assert(font.status === 200, `font status ${font.status}`);
  assert(
    (font.headers.get("Cache-Control") || "").includes("max-age=31536000"),
    `font cache header was ${font.headers.get("Cache-Control")}`,
  );

  const brochure = await fetch(`http://127.0.0.1:${WORKER_PORT}/assets/counter-insights-brochure.pdf`, { headers });
  assert(brochure.status === 200, `brochure status ${brochure.status}`);
  assert(
    (brochure.headers.get("Cache-Control") || "").includes("max-age=604800"),
    `brochure cache header was ${brochure.headers.get("Cache-Control")}`,
  );

  const contactPage = await fetch(`http://127.0.0.1:${WORKER_PORT}/contact.html`, { headers });
  const contactHtml = await contactPage.text();
  assert(contactPage.status === 200, `contact.html status ${contactPage.status}`);
  assert(contactHtml.includes('action="/contact"'), "contact form action not updated");
  assert(!contactHtml.includes("data-netlify"), "Netlify form markup still present");

  const form = new URLSearchParams({
    name: "Test Person",
    "business-name": "Test Cafe",
    "business-type": "Café",
    email: "test@example.com",
    phone: "07000000000",
    message: "Hello from the local Worker test.",
    "free-margin-check-up": "Yes",
  });
  const submit = await fetch(`http://127.0.0.1:${WORKER_PORT}/contact`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form,
    redirect: "manual",
  });
  assert(submit.status === 303, `form submit status ${submit.status}`);
  assert((submit.headers.get("Location") || "").endsWith("/thank-you.html"), "thank-you redirect missing");
  const thankYou = await fetch(`http://127.0.0.1:${WORKER_PORT}/thank-you.html`, { headers });
  const thankYouText = await thankYou.text();
  assert(thankYou.status === 200, `thank-you status ${thankYou.status}`);
  assert(thankYouText.includes("Thanks. I’ve got it."), "thank-you response missing");

  const honeypot = new URLSearchParams(form);
  honeypot.set("bot-field", "spam");
  const spam = await fetch(`http://127.0.0.1:${WORKER_PORT}/contact`, {
    method: "POST",
    headers: {
      ...headers,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: honeypot,
    redirect: "manual",
  });
  assert(spam.status === 303, `honeypot should still redirect to thank-you, got ${spam.status}`);

  console.log("local worker tests passed");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  try {
    process.kill(-wrangler.pid, "SIGKILL");
  } catch {
    wrangler.kill("SIGKILL");
  }
  certServer.close();
}
