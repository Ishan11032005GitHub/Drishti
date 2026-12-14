const http = require("http");
const fs = require("fs");
const path = require("path");
const {
  calculateChart,
  calculateTransit,
  calculateTransitTimeline,
} = require("./src/astrology/chart-engine");
const { ValidationError } = require("./src/contracts/chart-contract");
const { FEATURES } = require("./src/config/features");
const { loadConfig } = require("./src/platform/config");
const { createDatabase } = require("./src/platform/database");
const { createCache } = require("./src/platform/cache");
const { createStorage } = require("./src/platform/storage");
const { createRepository } = require("./src/platform/repository");
const { createPlatformApi } = require("./src/platform/api");
const { createSemanticConsultation } = require("./src/ai/consultation-engine");
const { catalogForPrompt } = require("./src/config/jeevaniti-catalog");

const ROOT = __dirname;
function loadLocalEnv(file = path.join(ROOT, ".env.local")) {
  if (!fs.existsSync(file)) return;
  for (const raw of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const split = line.indexOf("=");
    if (split < 1) continue;
    const key = line.slice(0, split).trim(),
      value = line
        .slice(split + 1)
        .trim()
        .replace(/^['"]|['"]$/g, "");
    if (!(key in process.env)) process.env[key] = value;
  }
}
loadLocalEnv();
const PORT = Number(process.env.PORT || 8081);
const MAX_BODY_BYTES = 512 * 1024;
const config = loadConfig(),
  db = createDatabase(config),
  cache = createCache(config),
  storage = createStorage(config);
const locationCache = new Map();
let lastLocationRequest = 0,
  locationQueue = Promise.resolve();
function searchLocations(query) {
  const key = query.trim().toLowerCase();
  if (locationCache.has(key)) return Promise.resolve(locationCache.get(key));
  locationQueue = locationQueue.catch(() => {}).then(async () => {
    const delay = Math.max(0, 1000 - (Date.now() - lastLocationRequest));
    if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
    lastLocationRequest = Date.now();
    const endpoint = new URL("https://geocoding-api.open-meteo.com/v1/search");
    endpoint.searchParams.set("name", query);
    endpoint.searchParams.set("count", "20");
    endpoint.searchParams.set("language", "en");
    endpoint.searchParams.set("format", "json");
    const response = await fetch(endpoint, {
      signal: AbortSignal.timeout(8000),
      headers: {
        "User-Agent":
          "Drishti-Astrology/1.0 (https://github.com/Ishan11032005GitHub/Drishti)",
        "Accept-Language": "en",
      },
    });
    if (!response.ok)
      throw Object.assign(
        new Error("City search is temporarily unavailable."),
        { statusCode: 502 },
      );
    const data = await response.json(),
      seen = new Set(),
      results = (data.results || [])
        .map((item) => {
          const latitude = Number(item.latitude),
            longitude = Number(item.longitude),
            primary = item.name,
            region = item.admin1 || item.admin2 || "",
            country = item.country || "",
            label = [primary, region, country]
              .filter(
                (part, index, list) => part && list.indexOf(part) === index,
              )
              .join(", ");
          if (
            !label ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            seen.has(label)
          )
            return null;
          seen.add(label);
          return {
            label,
            latitude,
            longitude,
            timeZone: item.timezone || "",
            countryCode: String(item.country_code || "").toUpperCase(),
          };
        })
        .filter(Boolean)
        .sort((a, b) => {
          const aIndia = a.countryCode === "IN" ? 1 : 0,
            bIndia = b.countryCode === "IN" ? 1 : 0;
          if (aIndia !== bIndia) return bIndia - aIndia;
          const normalizedQuery = key,
            aPrimary = a.label.split(",")[0].trim().toLowerCase(),
            bPrimary = b.label.split(",")[0].trim().toLowerCase(),
            aExact = aPrimary === normalizedQuery ? 1 : 0,
            bExact = bPrimary === normalizedQuery ? 1 : 0;
          if (aExact !== bExact) return bExact - aExact;
          const aPrefix = aPrimary.startsWith(normalizedQuery) ? 1 : 0,
            bPrefix = bPrimary.startsWith(normalizedQuery) ? 1 : 0;
          if (aPrefix !== bPrefix) return bPrefix - aPrefix;
          return a.label.localeCompare(b.label);
        })
        .slice(0, 8);
    locationCache.set(key, results);
    if (locationCache.size > 200)
      locationCache.delete(locationCache.keys().next().value);
    return results;
  });
  return locationQueue;
}
function offsetForTimeZone(dob, time, timeZone) {
  if (!dob || !time || !timeZone) return null;
  try {
    const [y, m, d] = String(dob).split("-").map(Number),
      [hour, minute] = String(time).split(":").map(Number),
      anchor = Date.UTC(y, m - 1, d, hour, minute),
      parts = new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(anchor)),
      values = Object.fromEntries(parts.map((part) => [part.type, part.value])),
      shown = Date.UTC(
        +values.year,
        +values.month - 1,
        +values.day,
        +values.hour,
        +values.minute,
      );
    const offset = (shown - anchor) / 3600000;
    return Number.isFinite(offset) ? offset : null;
  } catch {
    return null;
  }
}
const hasCoordinate = (value) =>
  value !== "" && value !== undefined && value !== null && Number.isFinite(+value);
// Birthplaces typed without picking a suggestion (e.g. "Gonda, Uttar Pradesh")
// used to fail because the engine only knows a short built-in city list.
// Geocode them server-side so the Kundli is always calculated.
async function resolveBirthPlace(input) {
  if (!input || typeof input !== "object") return { input, resolvedPlace: null };
  if (hasCoordinate(input.latitude) && hasCoordinate(input.longitude))
    return { input, resolvedPlace: null };
  const place = String(input.place || "").trim();
  if (place.length < 2) return { input, resolvedPlace: null };
  let match = null;
  for (const query of [
    place,
    place.split(",")[0],
    place.split(/\s+/)[0],
  ].map((q) => q.trim()).filter((q, i, all) => q.length >= 2 && all.indexOf(q) === i)) {
    try {
      const results = await searchLocations(query);
      if (results?.length) {
        const words = place.toLowerCase().split(/[\s,]+/).filter(Boolean);
        match =
          results.find((item) =>
            words.slice(1).some((word) => item.label.toLowerCase().includes(word)),
          ) || results[0];
        break;
      }
    } catch {
      break;
    }
  }
  if (!match) return { input, resolvedPlace: null };
  const tzOffset = input.timeZone
    ? null
    : offsetForTimeZone(input.dob || input.date, input.time, match.timeZone);
  const next = {
    ...input,
    latitude: match.latitude,
    longitude: match.longitude,
    ...(tzOffset !== null ? { utcOffset: tzOffset } : {}),
  };
  return {
    input: next,
    resolvedPlace: {
      label: match.label,
      latitude: match.latitude,
      longitude: match.longitude,
      timeZone: match.timeZone,
      utcOffset: next.utcOffset ?? 5.5,
    },
  };
}
// Cross-origin access for the landing page and the Western bot, which use this
// service for sign-in and chat history. Bearer tokens only, no cookies.
const DEFAULT_ALLOWED_ORIGINS = [
  "https://drishti-western.onrender.com",
  "https://drishti-landing-page.onrender.com",
  "http://localhost:8080",
  "http://localhost:8082",
  "http://127.0.0.1:8080",
  "http://127.0.0.1:8082",
];
const ALLOWED_ORIGINS = new Set(
  [
    ...DEFAULT_ALLOWED_ORIGINS,
    ...String(process.env.ALLOWED_ORIGINS || "")
      .split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter(Boolean),
  ],
);
function applyCors(req, res) {
  const origin = String(req.headers.origin || "").replace(/\/+$/, "");
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return false;
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Vary", "Origin");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,DELETE,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Access-Control-Max-Age", "600");
  return true;
}
const LANDING_URL = String(
  process.env.LANDING_URL || "https://drishti-landing-page.onrender.com",
).replace(/\/+$/, "");
async function initializePlatform() {
  if (!db) return null;
  await db.migrate();
  if (cache) await cache.connect();
  if (storage) await storage.ensureBucket();
  return createPlatformApi({
    config,
    repo: createRepository(db, config),
    cache,
    storage,
    readJson,
    json,
  });
}
const platformReady = initializePlatform();

function send(res, status, type, body) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
    "Content-Security-Policy":
      "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; script-src 'self'; connect-src 'self' wss://generativelanguage.googleapis.com",
  });
  res.end(body);
}
function json(res, status, payload) {
  send(res, status, "application/json; charset=utf-8", JSON.stringify(payload));
  return true;
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = "",
      bytes = 0,
      tooLarge = false;
    req.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > MAX_BODY_BYTES) {
        tooLarge = true;
        body = "";
        return;
      }
      if (!tooLarge) body += chunk;
    });
    req.on("end", () => {
      if (tooLarge) {
        reject(
          Object.assign(new Error("Request body exceeds 512 KB"), {
            statusCode: 413,
          }),
        );
        return;
      }
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(
          Object.assign(new Error("Request body must contain valid JSON"), {
            statusCode: 400,
          }),
        );
      }
    });
    req.on("error", reject);
  });
}
async function handleApi(req, res, url) {
  if (url.pathname.startsWith("/api/")) {
    const corsAllowed = applyCors(req, res);
    if (req.method === "OPTIONS") {
      res.writeHead(corsAllowed ? 204 : 403);
      res.end();
      return true;
    }
  }
  if (req.method === "POST" && url.pathname === "/api/realtime/token") {
    const result = await require("./src/ai/live-token").mintLiveToken(
      config.geminiApiKey,
      req.socket.remoteAddress
    );
    return json(res, result.status, result.body);
  }
  if (req.method === "GET" && url.pathname === "/api/client-config")
    return json(res, 200, {
      ok: true,
      loginUrl: `${LANDING_URL}/login.html`,
      landingUrl: LANDING_URL,
      accountsEnabled: Boolean(db),
      modes: {
        vedic: "",
        western: String(
          process.env.WESTERN_URL || "https://drishti-western.onrender.com",
        ),
      },
      requireLogin:
        Boolean(db) && !/^(0|false|no)$/i.test(String(process.env.REQUIRE_LOGIN || "")),
    });
  if (
    !db &&
    /^\/api\/(?:auth|me|profiles|consultations)(?:\/|$)/.test(url.pathname)
  ) {
    return json(res, 503, {
      ok: false,
      code: "ACCOUNT_STORAGE_NOT_CONFIGURED",
      error:
        "Account sign-in and cross-device chat history are unavailable because production database storage is not configured. This browser can still save chats locally.",
    });
  }
  if (req.method === "GET" && url.pathname === "/api/locations") {
    const query = String(url.searchParams.get("q") || "").trim();
    if (query.length < 2) return json(res, 200, { ok: true, locations: [] });
    if (query.length > 100)
      return json(res, 422, { ok: false, error: "City search is too long." });
    try {
      return json(res, 200, {
        ok: true,
        locations: await searchLocations(query),
      });
    } catch (error) {
      return json(res, error.statusCode || 502, {
        ok: false,
        error: error.message || "City search failed.",
      });
    }
  }
  if (req.method === "GET" && url.pathname === "/api/health") {
    const dependencies = {
      postgres: false,
      redis: false,
      objectStorage: false,
      semanticReasoning: Boolean(config.geminiApiKey),
      semanticProvider: "gemini",
    };
    try {
      dependencies.postgres = db ? await db.health() : false;
      dependencies.redis = cache ? await cache.health() : false;
      dependencies.objectStorage = storage ? await storage.health() : false;
    } catch (error) {
      if (config.production)
        return json(res, 503, {
          ok: false,
          service: "drishti-astrology",
          mode: "production",
          dependencies,
          error: "Dependency health check failed",
        });
    }
    json(res, 200, {
      ok: true,
      service: "drishti-astrology",
      schemaVersion: "1.2.0",
      mode: config.production ? "production" : "local",
      dependencies,
    });
    return true;
  }
  if (req.method === "GET" && url.pathname === "/api/features") {
    json(res, 200, {
      ok: true,
      features: {
        ...FEATURES,
        semanticReasoning: Boolean(config.geminiApiKey),
        semanticProvider: "gemini",
        authentication: Boolean(db),
        ragV2: Boolean(db),
        productionPersistence: Boolean(db),
        redisSessions: Boolean(cache),
        encryptedObjectStorage: Boolean(storage),
      },
    });
    return true;
  }
  if (req.method === "POST" && url.pathname === "/api/consult") {
    try {
      if (!config.geminiApiKey)
        return json(res, 503, {
          ok: false,
          code: "SEMANTIC_REASONING_NOT_CONFIGURED",
          error: "Semantic consultation requires a server-side GEMINI_API_KEY.",
        });
      const input = await readJson(req);
      if (typeof input.message !== "string" || !input.message.trim())
        return json(res, 422, {
          ok: false,
          error: "A consultation message is required.",
        });
      input.jeevaniti = catalogForPrompt();
      const plan = await createSemanticConsultation(config, input);
      json(res, 200, { ok: true, provider: "gemini", plan });
    } catch (error) {
      if (error.code !== "GEMINI_BILLING_REQUIRED")
        console.error("/api/consult", error.message);
      json(res, error.statusCode || 500, {
        ok: false,
        code: error.code || "SEMANTIC_CONSULTATION_FAILED",
        error: error.statusCode
          ? error.message
          : "Semantic consultation failed safely.",
      });
    }
    return true;
  }
  if (
    req.method === "POST" &&
    url.pathname === "/api/transit-timeline"
  ) {
    try {
      const { input } = await resolveBirthPlace(await readJson(req)),
        timeline = await calculateTransitTimeline(input, { rootDir: ROOT });
      json(res, 200, { ok: true, timeline });
    } catch (error) {
      const status =
        error.statusCode || (error instanceof ValidationError ? 422 : 400);
      console.error(url.pathname, error.message);
      json(res, status, {
        ok: false,
        error: error.message,
        details: error.details || [],
      });
    }
    return true;
  }
  if (
    req.method === "POST" &&
    (url.pathname === "/api/chart" || url.pathname === "/api/transits")
  ) {
    try {
      const { input, resolvedPlace } = await resolveBirthPlace(
          await readJson(req),
        ),
        result =
          url.pathname === "/api/chart"
            ? await calculateChart(input, { rootDir: ROOT })
            : await calculateTransit(input, { rootDir: ROOT });
      json(
        res,
        200,
        url.pathname === "/api/chart"
          ? { ok: true, chart: result, resolvedPlace }
          : { ok: true, transit: result, resolvedPlace },
      );
    } catch (error) {
      const status =
        error.statusCode || (error instanceof ValidationError ? 422 : 400);
      console.error(url.pathname, error.message);
      json(res, status, {
        ok: false,
        error: error.message,
        details: error.details || [],
      });
    }
    return true;
  }
  const platform = await platformReady;
  return platform ? platform(req, res, url) : false;
}

const server = http.createServer(async (req, res) => {
  const parsed = new URL(req.url, "http://localhost");
  if (await handleApi(req, res, parsed)) return;
  let url = parsed.pathname;
  if (url === "/") url = "/index.html";
  let decoded;
  try {
    decoded = decodeURIComponent(url);
  } catch {
    return send(res, 400, "text/plain; charset=utf-8", "Bad request");
  }
  const file = path.normalize(path.join(ROOT, decoded));
  if (
    !file.startsWith(ROOT + path.sep) ||
    file.includes(`${path.sep}node_modules${path.sep}`) ||
    file.includes(`${path.sep}vendor${path.sep}`) ||
    file.includes(`${path.sep}src${path.sep}`) ||
    file.includes(`${path.sep}tests${path.sep}`) ||
    file.includes(`${path.sep}migrations${path.sep}`)
  )
    return send(res, 403, "text/plain; charset=utf-8", "Forbidden");
  fs.readFile(file, (error, data) => {
    if (error) return send(res, 404, "text/plain; charset=utf-8", "Not found");
    const types = {
      ".html": "text/html; charset=utf-8",
      ".js": "text/javascript; charset=utf-8",
      ".css": "text/css; charset=utf-8",
      ".json": "application/json; charset=utf-8",
      ".svg": "image/svg+xml",
    };
    send(
      res,
      200,
      types[path.extname(file)] || "application/octet-stream",
      data,
    );
  });
});

if (require.main === module) {
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(
        `Drishti is already running on http://localhost:${PORT}. Close the existing server before restarting it.`,
      );
      process.exitCode = 1;
      return;
    }
    console.error("Server error:", error.message);
    process.exitCode = 1;
  });
  platformReady
    .then(() =>
      server.listen(PORT, () =>
        console.log(
          `Drishti server (${config.production ? "production" : "local"}): http://localhost:${PORT}`,
        ),
      ),
    )
    .catch((error) => {
      console.error("Startup failed:", error.message);
      process.exit(1);
    });
}
module.exports = { server, platformReady };
