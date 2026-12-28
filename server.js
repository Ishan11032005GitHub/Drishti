const http = require("http");
const fs = require("fs");
const path = require("path");
const {
  calculateChart,
  calculateTransit,
  calculateTransitTimeline,
} = require("./src/astrology/chart-engine");
const { ValidationError } = require("./src/contracts/chart-contract");
const { CITIES } = require("./src/astrology/constants");
const { match: matchKundli } = require("./src/astrology/matching");
const { searchOffline } = require("./src/astrology/offline-cities");
const { fallbackSearch } = require("./src/astrology/geo-fallback");
const { stateCapital } = require("./src/astrology/state-capitals");
const { FEATURES } = require("./src/config/features");
const { loadConfig } = require("./src/platform/config");
const { createDatabase } = require("./src/platform/database");
const { createCache } = require("./src/platform/cache");
const { createStorage } = require("./src/platform/storage");
const { createRepository } = require("./src/platform/repository");
const { createPlatformApi } = require("./src/platform/api");
const { createSemanticConsultation, isFineDashaQuery } = require("./src/ai/consultation-engine");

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
function searchLocationsRemote(query) {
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
function builtInLocations(query) {
  const key = query.trim().toLowerCase(),
    seen = new Set();
  if (key.length < 3) return [];
  return Object.entries(CITIES)
    .filter(([name]) => name === key || name.startsWith(key) || key.startsWith(name))
    .filter(([, [latitude, longitude]]) => !seen.has(`${latitude},${longitude}`) && seen.add(`${latitude},${longitude}`))
    .map(([name, [latitude, longitude]]) => ({
      label: `${name.charAt(0).toUpperCase()}${name.slice(1)}, India`,
      latitude,
      longitude,
      timeZone: "Asia/Kolkata",
      countryCode: "IN",
    }));
}
async function searchLocations(query) {
  const capital = stateCapital(query);
  if (capital) return [capital];
  let failure = null;
  for (let attempt = 0; attempt < 1; attempt += 1) {
    try {
      const found = await Promise.race([
        searchLocationsRemote(query),
        new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("Location lookup timed out"), { statusCode: 504 })), 3000)),
      ]);
      if (found.length) return found;
      failure = null;
      break;
    } catch (error) {
      failure = error;
      await new Promise((resolve) => setTimeout(resolve, 400));
    }
  }
  const local = builtInLocations(query);
  if (local.length) return local;
  const offline = searchOffline(query);
  if (offline.length) return offline;
  const worldwide = await fallbackSearch(query);
  if (worldwide.length) return worldwide;
  if (!failure) return [];
  throw Object.assign(
    new Error("City search is temporarily unavailable. Please try again in a moment."),
    { statusCode: failure?.statusCode || 502 },
  );
}

function zoneOffset(dob, time, timeZone) {
  try {
    const [y, m, d] = dob.split("-").map(Number), [h, mi] = time.split(":").map(Number), anchor = Date.UTC(y, m - 1, d, h, mi);
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(anchor)).map((p) => [p.type, p.value]));
    return (Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute) - anchor) / 3600000;
  } catch { return 5.5; }
}
async function chartForPerson(person, label) {
  const name = String(person?.name || label).slice(0, 80), dob = String(person?.dob || ""), time = String(person?.time || ""), place = String(person?.place || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dob) || !/^\d{2}:\d{2}$/.test(time) || !place)
    throw Object.assign(new Error(`${label}: name, date, time and place are all needed.`), { statusCode: 422 });
  let found = null;
  for (const part of place.split(",").map((x) => x.trim()).filter(Boolean)) {
    try { found = (await searchLocations(part))[0]; } catch { /* try next part */ }
    if (found) break;
  }
  if (!found) throw Object.assign(new Error(`${label}: I couldn't find the birthplace "${place}".`), { statusCode: 422 });
  return calculateChart({ name, dob, time, place: found.label, latitude: found.latitude, longitude: found.longitude, utcOffset: zoneOffset(dob, time, found.timeZone || "Asia/Kolkata") }, { rootDir: ROOT });
}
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

function send(res, status, type, body, portraitWorker = false) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(self \"https://drishti-western.onrender.com\"), geolocation=()",
    "Content-Security-Policy": portraitWorker ?
      "default-src 'none'; script-src https://cdn.jsdelivr.net 'wasm-unsafe-eval' blob:; connect-src https://cdn.jsdelivr.net https://huggingface.co https://*.huggingface.co https://*.hf.co blob:; worker-src 'none'; base-uri 'none'" :
      "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; script-src 'self'; connect-src 'self' wss://generativelanguage.googleapis.com; frame-src 'self' https://drishti-western.onrender.com; frame-ancestors 'self' https://drishti-western.onrender.com https://drishti-2oe9.onrender.com https://jeevaniti.com https://www.jeevaniti.com https://*.myshopify.com https://*.shopifypreview.com",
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
let deviceVault = null;
let whatsapp = null, kundliPhoto = null, journeys = null, ops = null, social = null;
function getSocial() {
  social = social || require("./src/social").createSocial({ config, db, calculateTransit, rootDir: ROOT });
  return social;
}
function getOps() {
  ops = ops || require("./src/ops").createOps({ config, db, social: getSocial() });
  return ops;
}
function getJourneys() {
  if (!journeys) {
    journeys = require("./src/automation/journeys").createJourneys({ db, extraTick: async () => {
      const out = {};
      try { out.report = await getOps().reportIfDue(); } catch (e) { out.reportError = e.message; }
      try { out.social = await getSocial().tickIfDue(); } catch (e) { out.socialError = e.message; }
      return out;
    } });
    setInterval(() => journeys.tick().catch((e) => console.warn("[journeys] tick", e.message)), 60000).unref();
  }
  return journeys;
}
// Backend kill switch. When disabled, the static frontend still serves normally but every
// API/backend endpoint returns 503. The Render health check (/api/health) is exempt so the
// deploy stays healthy and keeps serving the frontend. Re-enable without a code change by
// setting BACKEND_ENABLED=1 in the environment.
const BACKEND_DISABLED = process.env.BACKEND_ENABLED !== "1";

async function handleApi(req, res, url) {
  const p = url.pathname;
  if (
    BACKEND_DISABLED &&
    p !== "/api/health" &&
    (p === "/ops" || p.startsWith("/ops/") || p.startsWith("/social/media/") || p.startsWith("/api/"))
  ) {
    json(res, 503, { ok: false, error: "Backend disabled." });
    return true;
  }
  if (url.pathname === "/ops" || url.pathname.startsWith("/ops/")) return getOps().handle(req, res, url);
  if (req.method === "GET" && url.pathname.startsWith("/social/media/")) return getSocial().media(req, res, url);
  if (url.pathname.startsWith("/api/automation/")) return getJourneys().handle(req, res, url);
  if (url.pathname === "/api/kundli-photo") {
    kundliPhoto = kundliPhoto || require("./src/channels/kundli-photo").createKundliPhoto({ config });
    return kundliPhoto(req, res, url);
  }
  if (url.pathname === "/api/whatsapp/webhook") {
    if (!whatsapp) {
      const { createConversationEngine } = require("./src/channels/conversation");
      const engine = createConversationEngine({ config, searchLocations, calculateChart, calculateTransit, calculateTransitTimeline, createSemanticConsultation, isFineDashaQuery, rootDir: ROOT });
      const { transcribe } = require("./src/channels/transcribe");
      whatsapp = require("./src/channels/whatsapp").createWhatsApp({ engine, db, journeys: getJourneys(), transcribe: (audio, mimeType) => transcribe(config, audio, mimeType) });
    }
    return whatsapp(req, res, url);
  }
  if (url.pathname.startsWith("/api/vault/")) {
    deviceVault = deviceVault || require("./src/platform/device-vault").createDeviceVault({ db, readJson, json });
    return deviceVault(req, res, url);
  }
  if (req.method === "GET" && url.pathname === "/api/jeevaniti/astrologer") {
    try { const a = await require("./src/ai/jeevaniti-catalog").findAstrologer(String(url.searchParams.get("name") || "").slice(0, 120)); return json(res, 200, { ok: true, astrologer: a ? { name: a.name, url: a.url, specialities: a.specialities } : null }); }
    catch { return json(res, 502, { ok: false, error: "Directory unavailable." }); }
  }
  if (req.method === "GET" && url.pathname === "/api/jeevaniti/recommend") {
    try { const result = await require("./src/ai/jeevaniti-catalog").recommend({ topic: String(url.searchParams.get("topic") || "").slice(0, 200), kind: "astrologer", limit: 2 }); return json(res, 200, { ok: true, astrologers: result.astrologers, source: result.source, astrologersPage: result.astrologersPage }); }
    catch { return json(res, 502, { ok: false, error: "List unavailable." }); }
  }
  if (req.method === "POST" && url.pathname === "/api/realtime/token") {
    const body = await readJson(req).catch(() => ({}));
    const result = await require("./src/ai/live-token").mintLiveToken(config.geminiApiKey, req.socket.remoteAddress, body && body.voice, body && body.setup);
    return json(res, result.status, result.body);
  }
  if (
    !db &&
    /^\/api\/(?:auth|profiles|consultations)(?:\/|$)/.test(url.pathname)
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
      const input = await readJson(req);
      if (typeof input.message !== "string" || !input.message.trim())
        return json(res, 422, {
          ok: false,
          error: "A consultation message is required.",
        });
      const directoryIntent = require("./astrologer-intent").isRecommendation(input.message);
      if (!config.geminiApiKey && !directoryIntent && !isFineDashaQuery(input))
        return json(res, 503, { ok: false, code: "SEMANTIC_REASONING_NOT_CONFIGURED", error: "Semantic consultation requires a server-side GEMINI_API_KEY." });
      const plan = await createSemanticConsultation(config, input);
      json(res, 200, { ok: true, provider: directoryIntent ? "jeevaniti-directory" : plan?.intent === "descriptive-vimshottari" ? "vimshottari-calculation" : "gemini", plan });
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
      const input = await readJson(req),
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
  if (req.method === "POST" && url.pathname === "/api/matching") {
    try {
      const input = await readJson(req);
      const [boy, girl] = await Promise.all([chartForPerson(input.boy, "Boy"), chartForPerson(input.girl, "Girl")]);
      json(res, 200, { ok: true, result: matchKundli(boy, girl), boy: { name: input.boy.name || "Boy", lagna: boy.ascendant?.sign }, girl: { name: input.girl.name || "Girl", lagna: girl.ascendant?.sign } });
    } catch (error) {
      console.error("/api/matching", error.message);
      json(res, error.statusCode || 400, { ok: false, error: error.message });
    }
    return true;
  }
  if (
    req.method === "POST" &&
    (url.pathname === "/api/chart" || url.pathname === "/api/transits")
  ) {
    try {
      const input = await readJson(req);
      if (url.pathname === "/api/transits" && input.astrologyMode && input.astrologyMode !== "vedic") {
        throw Object.assign(new Error("This endpoint calculates Vedic transits only; use the Western service for tropical calculations."), { statusCode: 409 });
      }
      const result =
          url.pathname === "/api/chart"
            ? await calculateChart(input, { rootDir: ROOT })
            : await calculateTransit(input, { rootDir: ROOT });
      json(
        res,
        200,
        url.pathname === "/api/chart"
          ? { ok: true, chart: result }
          : { ok: true, astrologyMode: "vedic", calculatedAtUtc: new Date().toISOString(), transit: result },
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
      ".webp": "image/webp",
      ".jpg": "image/jpeg",
      ".jpeg": "image/jpeg",
      ".png": "image/png",
    };
    send(
      res,
      200,
      types[path.extname(file)] || "application/octet-stream",
      data,
      file === path.join(ROOT, "faces", "neural-worker.js"),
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
        {
          console.log(
            `Drishti server (${config.production ? "production" : "local"}): http://localhost:${PORT}`,
          );
          // Delayed WhatsApp messages (cart reminders, follow-ups) run while the server is awake.
          if (process.env.WHATSAPP_TOKEN || process.env.OPS_REPORT_WHATSAPP || process.env.SOCIAL_ENABLED === "true" || process.env.IG_USER_ID || process.env.X_API_KEY || process.env.LINKEDIN_ACCESS_TOKEN || process.env.YOUTUBE_REFRESH_TOKEN) getJourneys();
          // Warm the offline city index well after startup so it never blocks the DB connection.
          setTimeout(() => {
            try {
              searchOffline("delhi");
            } catch {}
          }, 30000).unref();
        },
      ),
    )
    .catch((error) => {
      console.error("Startup failed:", error.message);
      process.exit(1);
    });
}
module.exports = { server, platformReady };

