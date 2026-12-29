import { createRemoteJWKSet, jwtVerify } from "jose";

const DEFAULT_SITE_BASE_URL = "https://counterinsights.co.uk";
const DEFAULT_ALLOWED_EMAILS = [
  "liam@counterinsights.co.uk",
  "liamadams24562@gmail.com",
];

const SECURITY_HEADERS = {
  "X-Frame-Options": "SAMEORIGIN",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "X-Robots-Tag": "noindex, nofollow",
};

const BUSINESS_TYPES = new Set([
  "Restaurant",
  "Café",
  "Petrol station or forecourt",
  "Shop",
  "Other",
]);

const FIELD_LIMITS = {
  name: 200,
  "business-name": 200,
  email: 320,
  phone: 50,
  message: 5000,
};

/** @type {ReturnType<typeof createRemoteJWKSet> | null} */
let cachedJwks = null;
let cachedJwksUrl = "";

export default {
  /**
   * @param {Request} request
   * @param {Env} env
   */
  async fetch(request, env) {
    const url = new URL(request.url);

    try {
      const access = await verifyAccess(request, env);
      if (!access.ok) {
        return withSiteHeaders(
          new Response("Access denied", {
            status: 403,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Cache-Control": "no-store",
            },
          }),
          url.pathname,
        );
      }

      if (url.pathname === "/index.html" && (request.method === "GET" || request.method === "HEAD")) {
        return withSiteHeaders(
          new Response(null, { status: 301, headers: { Location: "/" } }),
          url.pathname,
        );
      }

      if (
        request.method === "POST" &&
        (url.pathname === "/contact" || url.pathname === "/contact.html")
      ) {
        return withSiteHeaders(await handleContact(request, env), url.pathname);
      }

      if (request.method !== "GET" && request.method !== "HEAD") {
        return withSiteHeaders(
          new Response("Method not allowed", {
            status: 405,
            headers: {
              Allow: "GET, HEAD",
              "Content-Type": "text/plain; charset=utf-8",
            },
          }),
          url.pathname,
        );
      }

      const assetRequest =
        url.pathname === "/"
          ? new Request(new URL("/index.html", url), request)
          : request;
      const assetResponse = await env.ASSETS.fetch(assetRequest);
      const rewritten = await rewriteSiteUrls(assetResponse, env);
      return withSiteHeaders(rewritten, url.pathname);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      console.error(JSON.stringify({ message: "request failed", error: message, path: url.pathname }));
      return withSiteHeaders(
        new Response("Something went wrong. Please try again.", {
          status: 500,
          headers: { "Content-Type": "text/plain; charset=utf-8" },
        }),
        url.pathname,
      );
    }
  },
};

/**
 * @param {Request} request
 * @param {Env} env
 */
async function verifyAccess(request, env) {
  const teamDomain = normalizeTeamDomain(env.TEAM_DOMAIN);
  const audience = (env.POLICY_AUD || "").trim();

  if (!teamDomain || !audience || isPlaceholder(teamDomain) || isPlaceholder(audience)) {
    console.error(JSON.stringify({ message: "Access configuration is missing" }));
    return { ok: false };
  }

  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) {
    return { ok: false };
  }

  try {
    const { payload } = await jwtVerify(token, getJwks(teamDomain), {
      issuer: teamDomain,
      audience,
    });
    const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
    if (!email || !allowedEmails(env).includes(email)) {
      return { ok: false };
    }
    return { ok: true, email };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(JSON.stringify({ message: "Access JWT verification failed", error: message }));
    return { ok: false };
  }
}

/**
 * @param {string} teamDomain
 */
function getJwks(teamDomain) {
  const jwksUrl = `${teamDomain}/cdn-cgi/access/certs`;
  if (!cachedJwks || cachedJwksUrl !== jwksUrl) {
    cachedJwksUrl = jwksUrl;
    cachedJwks = createRemoteJWKSet(new URL(jwksUrl));
  }
  return cachedJwks;
}

/**
 * @param {string | undefined} value
 */
function normalizeTeamDomain(value) {
  return (value || "").trim().replace(/\/$/, "");
}

/**
 * @param {string} value
 */
function isPlaceholder(value) {
  return value.includes("REPLACE_WITH_");
}

/**
 * @param {Env} env
 */
function allowedEmails(env) {
  const raw = env.ALLOWED_EMAILS || DEFAULT_ALLOWED_EMAILS.join(",");
  return raw
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * @param {Env} env
 */
function siteBaseUrl(env) {
  return (env.SITE_BASE_URL || DEFAULT_SITE_BASE_URL).trim().replace(/\/$/, "");
}

/**
 * @param {Response} response
 * @param {Env} env
 */
async function rewriteSiteUrls(response, env) {
  const contentType = response.headers.get("Content-Type") || "";
  const shouldRewrite =
    contentType.includes("text/html") ||
    contentType.includes("xml") ||
    contentType.includes("text/plain") ||
    contentType.includes("application/xml");

  if (!shouldRewrite) {
    return response;
  }

  const base = siteBaseUrl(env);
  if (base === DEFAULT_SITE_BASE_URL) {
    return response;
  }

  const body = await response.text();
  const rewritten = body.replaceAll(DEFAULT_SITE_BASE_URL, base);
  return new Response(rewritten, response);
}

/**
 * @param {Request} request
 * @param {Env} env
 */
async function handleContact(request, env) {
  const contentType = request.headers.get("Content-Type") || "";
  if (
    !contentType.includes("application/x-www-form-urlencoded") &&
    !contentType.includes("multipart/form-data")
  ) {
    return new Response("Please send the contact form.", {
      status: 415,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const form = await request.formData();
  const honeypot = stringField(form, "bot-field");
  if (honeypot) {
    return thankYouResponse();
  }

  const name = stringField(form, "name");
  const businessName = stringField(form, "business-name");
  const businessType = stringField(form, "business-type");
  const email = stringField(form, "email");
  const phone = stringField(form, "phone");
  const message = stringField(form, "message");
  const wantsCheckUp = stringField(form, "free-margin-check-up") === "Yes";

  const errors = [];
  if (!name) errors.push("name");
  if (!businessName) errors.push("business name");
  if (!BUSINESS_TYPES.has(businessType)) errors.push("business type");
  if (!email || !isValidEmail(email)) errors.push("email");
  if (!message) errors.push("message");
  if (tooLong(name, FIELD_LIMITS.name)) errors.push("name");
  if (tooLong(businessName, FIELD_LIMITS["business-name"])) errors.push("business name");
  if (tooLong(email, FIELD_LIMITS.email)) errors.push("email");
  if (tooLong(phone, FIELD_LIMITS.phone)) errors.push("phone");
  if (tooLong(message, FIELD_LIMITS.message)) errors.push("message");

  if (errors.length > 0) {
    return new Response("Please check the form and try again.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  await env.DB.prepare(
    `INSERT INTO contact_submissions (
      id, created_at, name, business_name, business_type, email, phone, message, free_margin_check_up
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      crypto.randomUUID(),
      new Date().toISOString(),
      name,
      businessName,
      businessType,
      email,
      phone || null,
      message,
      wantsCheckUp ? 1 : 0,
    )
    .run();

  console.log(JSON.stringify({ message: "contact submission stored" }));
  return thankYouResponse();
}

function thankYouResponse() {
  return new Response(null, {
    status: 303,
    headers: { Location: "/thank-you.html" },
  });
}

/**
 * @param {FormData} form
 * @param {string} name
 */
function stringField(form, name) {
  const value = form.get(name);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * @param {string} value
 * @param {number} max
 */
function tooLong(value, max) {
  return value.length > max;
}

/**
 * @param {string} email
 */
function isValidEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

/**
 * @param {Response} response
 * @param {string} pathname
 */
function withSiteHeaders(response, pathname) {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
    headers.set(name, value);
  }

  if (pathname.startsWith("/fonts/")) {
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
  } else if (pathname.startsWith("/assets/")) {
    headers.set("Cache-Control", "public, max-age=604800");
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
