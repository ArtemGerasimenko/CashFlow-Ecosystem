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

app.post("/api/verify", rateLimit, async (req, res) => {
  try {
    if (!TURNSTILE_SECRET) {
      return res.status(503).json({ success: false, message: "Защита ещё не настроена на сервере." });
    }

    const token = typeof req.body?.token === "string" ? req.body.token : "";
    const firstName = typeof req.body?.firstName === "string" ? req.body.firstName.trim() : "";
    const lastName = typeof req.body?.lastName === "string" ? req.body.lastName.trim() : "";
    const community = typeof req.body?.community === "string" ? req.body.community : "";

    if (!token || token.length > 2048) {
      return res.status(400).json({ success: false, message: "Отсутствует токен проверки." });
    }
    const normalizePersonName = value => value.replace(/\s+/gu, " ").trim();
    const normalizedFirstName = normalizePersonName(firstName);
    const normalizedLastName = normalizePersonName(lastName);
    const isValidPersonName = (value, maxLength) => {
      if (!value || value.length > maxLength) return false;
      // Only Latin OR Cyrillic letters in each field; separators are allowed
      // only between letter groups. Digits, emoji, symbols and mixed scripts fail.
      const format = /^[\p{L}\p{M}]+(?:[ '\u2019-][\p{L}\p{M}]+)*$/u;
      if (!format.test(value)) return false;
      const letters = value.match(/\p{L}/gu) || [];
      if (letters.length < 2) return false;
      const lettersOnly = value.replace(/[^\p{L}]/gu, "");
      return /^\p{Script=Latin}+$/u.test(lettersOnly) ||
             /^\p{Script=Cyrillic}+$/u.test(lettersOnly);
    };
    if (!isValidPersonName(normalizedFirstName, 40) ||
        !isValidPersonName(normalizedLastName, 60)) {
      return res.status(400).json({
        success: false,
        message: "Имя и фамилия: минимум 2 буквы, только латиница или кириллица. Цифры и смешение алфавитов запрещены."
      });
    }
    if (!Object.prototype.hasOwnProperty.call(COMMUNITY_LINKS, community)) {
      return res.status(400).json({ success: false, message: "Не выбрано сообщество." });
    }
    const selectedLink = COMMUNITY_LINKS[community];
    if (!selectedLink || !/^https:\/\/t\.me\//i.test(selectedLink)) {
      return res.status(503).json({ success: false, message: "Ссылка Telegram не настроена на сервере." });
    }

    const form = new URLSearchParams();
    form.set("secret", TURNSTILE_SECRET);
    form.set("response", token);
    if (req.ip) form.set("remoteip", req.ip);

    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form
    });
    if (!verification.ok) {
      console.error("Turnstile HTTP error:", verification.status, verification.statusText);
      return res.status(502).json({ success: false, message: "Сервис проверки временно недоступен." });
    }

    const result = await verification.json();
    if (!result.success) {
      console.warn("Turnstile rejected request:", (result["error-codes"] || []).join(","));
      return res.status(403).json({ success: false, message: "Проверка не пройдена или срок её действия истёк. Попробуйте ещё раз." });
    }

    // When the allowed hostnames are configured, reject tokens verified for another hostname.
    const allowedHosts = ALLOWED_ORIGINS.map(value => {
      try { return new URL(value).hostname.toLowerCase(); } catch (_) { return ""; }
    }).filter(Boolean);
    if (allowedHosts.length && (!result.hostname || !allowedHosts.includes(String(result.hostname).toLowerCase()))) {
      console.warn("Turnstile hostname mismatch:", result.hostname || "missing");
      return res.status(403).json({ success: false, message: "Проверка выполнена для другого сайта." });
    }

    // Only the requested community link is returned; links to other groups are never exposed by this API response.
    // Cloudflare Turnstile response tokens are single-use and expire after a short period.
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
