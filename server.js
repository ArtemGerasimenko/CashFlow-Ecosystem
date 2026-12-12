const express = require("express");
const path = require("path");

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
  if (name.length < 2 || name.length > maxLength || /\d/.test(name)) return null;
  const hasLatin = /\p{Script=Latin}/u.test(name);
  const hasCyrillic = /\p{Script=Cyrillic}/u.test(name);
  if (hasLatin === hasCyrillic) return null;
  if (!/^[\p{L}\p{M}]+(?:[ '-][\p{L}\p{M}]+)*$/u.test(name)) return null;
  const parts = name.split(/[ '-]/);
  const latinVowels = /^[aeiouyáàâäãåāăąæéèêëēĕėęěíìîïīĭįóòôöõōŏőøœúùûüūŭůűųÿ]$/iu;
  const cyrillicVowels = /^[аеёиоуыэюяіїєў]$/iu;
  const allowedCyrillicPairs = new Set("ст ск сп сл см сн св сф сх тр др гр кр пр бр фр пл бл кл гл фл хв хл хм хн мн мл мр вр зл зм зн зд зв жн жд чн чк шл шт щ".split(" "));
  const allowedLatinPairs = new Set("st sk sp sl sm sn sw sc tr dr gr kr pr br fr pl bl cl gl fl ph th ch sh wh qu".split(" "));
  for (const part of parts) {
    const letters = [...part].filter(ch => /\p{L}/u.test(ch));
    if (letters.length < 2 || !/^\p{Lu}[\p{Ll}\p{M}]*$/u.test(part)) return null;
    const folded = letters.map(ch => ch.toLocaleLowerCase());
    if (new Set(folded).size < 2 || /(.)\1{2,}/u.test(folded.join(""))) return null;
    const isLatin = /\p{Script=Latin}/u.test(part);
    const vowelRe = isLatin ? latinVowels : cyrillicVowels;
    const vowels = letters.filter(ch => vowelRe.test(ch)).length;
    if (vowels === 0 || (letters.length >= 6 && vowels < 2)) return null;
    if (letters.length >= 5 && vowels / letters.length < 0.25) return null;
    let run = "";
    for (const ch of folded) {
      if (/\p{L}/u.test(ch) && !vowelRe.test(ch) && !/[ьъ]/u.test(ch)) {
        run += ch;
      } else {
        if (run.length >= 2) {
          const allowed = isLatin ? allowedLatinPairs : allowedCyrillicPairs;
          if (run.length > 2 || !allowed.has(run)) return null;
        }
        run = "";
      }
    }
    if (run.length >= 2) {
      const allowed = isLatin ? allowedLatinPairs : allowedCyrillicPairs;
      if (run.length > 2 || !allowed.has(run)) return null;
    }
  }
  return name;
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
    if (!firstName || !lastName) {
      return res.status(400).json({ success: false, message: "Проверьте имя и фамилию. Допускаются буквы одного алфавита, пробел, дефис и апостроф." });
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
    return res.json({ success: true, link: selectedLink });
  } catch (error) {
    console.error("Turnstile verification error:", error.message);
    return res.status(502).json({ success: false, message: "Сервис проверки временно недоступен." });
  }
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
