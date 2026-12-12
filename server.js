const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",").map(value => value.trim()).filter(Boolean);

const COMMUNITY_LINKS = {
  chat: process.env.TELEGRAM_CHAT_URL || "https://t.me/+QQQs91bsp_o0MzMy",
  besedka: process.env.TELEGRAM_BESEDKA_URL || "https://t.me/+KqwpoPPGTrs4ZGM6",
  info: process.env.TELEGRAM_INFO_URL || "https://t.me/+xaWALOWKScdhOTIy"
};

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));

// The site and API share one origin. Reject browser requests from other origins
// when ALLOWED_ORIGINS is configured.
app.use("/api", (req, res, next) => {
  const origin = req.get("origin");
  if (origin && ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) {
    return res.status(403).json({ success: false, message: "Источник запроса не разрешён." });
  }
  next();
});

const attempts = new Map();
function rateLimit(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter(time => now - time < 10 * 60 * 1000);
  if (recent.length >= 10) {
    return res.status(429).json({ success: false, message: "Слишком много попыток. Попробуйте позже." });
  }
  recent.push(now);
  attempts.set(ip, recent);
  next();
}
const cleanup = setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [ip, times] of attempts) {
    const fresh = times.filter(time => time > cutoff);
    if (fresh.length) attempts.set(ip, fresh);
    else attempts.delete(ip);
  }
  // Prevent unbounded memory growth during distributed abuse.
  if (attempts.size > 10000) attempts.clear();
}, 5 * 60 * 1000);
cleanup.unref();

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "cashflow-ecosystem" });
});

function allowedHostMatches(hostname, origins) {
  if (!origins.length) return true;
  const allowedHosts = origins.map(value => {
    try { return new URL(value).hostname.toLowerCase(); } catch (_) { return ""; }
  }).filter(Boolean);
  return allowedHosts.includes(String(hostname || "").toLowerCase());
}


function normalizePersonName(value, maxLength) {
  if (typeof value !== "string") return null;
  const name = value.normalize("NFC").trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > maxLength) return null;
  if (!/^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u.test(name)) return null;
  const latin = /\p{Script=Latin}/u.test(name);
  const cyrillic = /\p{Script=Cyrillic}/u.test(name);
  if (latin === cyrillic) return null;
  return name;
}
function validNamePair(firstName, lastName) {
  const aLatin = /\p{Script=Latin}/u.test(firstName), aCyr = /\p{Script=Cyrillic}/u.test(firstName);
  const bLatin = /\p{Script=Latin}/u.test(lastName), bCyr = /\p{Script=Cyrillic}/u.test(lastName);
  return aLatin === bLatin && aCyr === bCyr;
}
const SESSION_COOKIE = "cf_verified";
function makeSessionValue() {
  const issued = String(Date.now());
  const sig = crypto.createHmac("sha256", TURNSTILE_SECRET).update(issued).digest("hex");
  return `${issued}.${sig}`;
}
function hasVerifiedSession(req) {
  const raw = String(req.headers.cookie || "").split(";").map(v => v.trim()).find(v => v.startsWith(SESSION_COOKIE + "="));
  if (!raw || !TURNSTILE_SECRET) return false;
  const value = decodeURIComponent(raw.slice(SESSION_COOKIE.length + 1));
  const [issued, signature] = value.split(".");
  if (!/^\d{10,}$/.test(issued || "") || !signature) return false;
  const age = Date.now() - Number(issued);
  if (age < 0 || age > 30 * 60 * 1000) return false;
  const expected = crypto.createHmac("sha256", TURNSTILE_SECRET).update(issued).digest("hex");
  return signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
}

async function verifyTurnstileToken(token, ip) {
  const form = new URLSearchParams();
  form.set("secret", TURNSTILE_SECRET);
  form.set("response", token);
  if (ip) form.set("remoteip", ip);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form
  });
  if (!response.ok) throw new Error(`Turnstile HTTP ${response.status}`);
  return response.json();
}

app.post("/api/verify-action", rateLimit, async (req, res) => {
  try {
    if (!TURNSTILE_SECRET) return res.status(503).json({ success: false, message: "Защита не настроена." });
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    if (!token || token.length > 2048) return res.status(400).json({ success: false, message: "Пройдите CAPTCHA." });
    const result = await verifyTurnstileToken(token, req.ip);
    if (!result.success) return res.status(403).json({ success: false, message: "Проверка Cloudflare не пройдена." });
    if (ALLOWED_ORIGINS.length && (!result.hostname || !allowedHostMatches(result.hostname, ALLOWED_ORIGINS))) {
      return res.status(403).json({ success: false, message: "Проверка выполнена для другого сайта." });
    }
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(makeSessionValue())}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=1800`);
    return res.json({ success: true });
  } catch (error) {
    console.error("Turnstile action verification error:", error.message);
    return res.status(502).json({ success: false, message: "Сервис проверки временно недоступен." });
  }
});

app.post("/api/verify", rateLimit, async (req, res) => {
  try {
    if (!TURNSTILE_SECRET) {
      return res.status(503).json({ success: false, message: "Защита ещё не настроена на сервере." });
    }

    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const community = typeof req.body?.community === "string" ? req.body.community : "";
    const firstName = normalizePersonName(req.body?.firstName, 40);
    const lastName = normalizePersonName(req.body?.lastName, 50);
    if (!token || token.length > 2048) {
      return res.status(400).json({ success: false, message: "Пройдите проверку безопасности." });
    }
    if (!firstName || !lastName || !validNamePair(firstName, lastName)) {
      return res.status(400).json({ success: false, message: "Проверьте имя и фамилию: используйте кириллицу или латиницу, не смешивая алфавиты." });
    }
    if (!Object.prototype.hasOwnProperty.call(COMMUNITY_LINKS, community)) {
      return res.status(400).json({ success: false, message: "Не выбрано сообщество." });
    }
    const selectedLink = COMMUNITY_LINKS[community];
    if (!selectedLink || !/^https:\/\/t\.me\//i.test(selectedLink)) {
      return res.status(503).json({ success: false, message: "Ссылка Telegram не настроена на сервере." });
    }

    // Turnstile tokens are single-use and verified on the server.
    const result = await verifyTurnstileToken(token, req.ip);
    if (!result.success) {
      console.warn("Turnstile rejected:", (result["error-codes"] || []).join(","));
      return res.status(403).json({ success: false, message: "Проверка безопасности не пройдена. Попробуйте ещё раз." });
    }

    if (ALLOWED_ORIGINS.length && (!result.hostname || !allowedHostMatches(result.hostname, ALLOWED_ORIGINS))) {
      return res.status(403).json({ success: false, message: "Проверка выполнена для другого сайта." });
    }
    res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${encodeURIComponent(makeSessionValue())}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=1800`);
    return res.json({ success: true, link: selectedLink });
  } catch (error) {
    console.error("Turnstile verification error:", error.message);
    return res.status(502).json({ success: false, message: "Сервис проверки временно недоступен." });
  }
});


app.post("/api/community-link", rateLimit, (req, res) => {
  if (!hasVerifiedSession(req)) return res.status(403).json({ success: false, message: "Сначала пройдите проверку безопасности." });
  const community = typeof req.body?.community === "string" ? req.body.community : "";
  const firstName = normalizePersonName(req.body?.firstName, 40);
  const lastName = normalizePersonName(req.body?.lastName, 50);
  if (!firstName || !lastName || !validNamePair(firstName, lastName)) return res.status(400).json({ success: false, message: "Проверьте имя и фамилию: используйте один алфавит." });
  if (!Object.prototype.hasOwnProperty.call(COMMUNITY_LINKS, community)) return res.status(400).json({ success: false, message: "Не выбрано сообщество." });
  const link = COMMUNITY_LINKS[community];
  if (!link || !/^https:\/\/t\.me\//i.test(link)) return res.status(503).json({ success: false, message: "Ссылка Telegram не настроена." });
  return res.json({ success: true, link });
});

// Publish only website files, not source code or server configuration.
const publicDir = path.join(__dirname, "public");
app.use(express.static(publicDir, {
  index: "index.html",
  dotfiles: "deny",
  setHeaders(res, filePath) {
    if (filePath.endsWith(".html") || filePath.endsWith("sw.js")) {
      res.setHeader("Cache-Control", "no-cache");
    }
    if (filePath.endsWith(".webmanifest")) {
      res.setHeader("Content-Type", "application/manifest+json");
    }
  }
}));

app.get("*", (req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ success: false });
  res.sendFile(path.join(publicDir, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`CashFlow Ecosystem listening on ${PORT}`);
});
