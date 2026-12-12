const express = require("express");
const cors = require("cors");

const app = express();
const PORT = process.env.PORT || 3000;
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "").split(",").map(x => x.trim()).filter(Boolean);

const COMMUNITY_LINKS = {
  chat: process.env.TELEGRAM_CHAT_URL,
  besedka: process.env.TELEGRAM_BESEDKA_URL,
  info: process.env.TELEGRAM_INFO_URL
};

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));
app.use(cors({
  origin(origin, callback) {
    // Requests without Origin are not browser page requests; the token is still required.
    if (!origin || ALLOWED_ORIGINS.length === 0 || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    return callback(new Error("Origin is not allowed"));
  },
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type"]
}));

// Small in-memory rate limit; use a shared store if running multiple replicas.
const attempts = new Map();
function rateLimit(req, res, next) {
  const ip = (req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").toString().split(",")[0].trim();
  const now = Date.now();
  const recent = (attempts.get(ip) || []).filter(t => now - t < 10 * 60 * 1000);
  if (recent.length >= 30) return res.status(429).json({ success: false, message: "Слишком много попыток. Попробуйте позже." });
  recent.push(now);
  attempts.set(ip, recent);
  next();
}
setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [ip, times] of attempts) {
    const fresh = times.filter(t => t > cutoff);
    if (fresh.length) attempts.set(ip, fresh); else attempts.delete(ip);
  }
}, 5 * 60 * 1000).unref();

app.get("/health", (_req, res) => res.json({ status: "ok", service: "cashflow-community-guard" }));

app.post("/api/verify", rateLimit, async (req, res) => {
  try {
    if (!TURNSTILE_SECRET) return res.status(503).json({ success: false, message: "Защита не настроена на сервере." });
    const token = typeof req.body?.token === "string" ? req.body.token : "";
    if (!token || token.length > 2048) return res.status(400).json({ success: false, message: "Отсутствует токен проверки." });
    if (Object.values(COMMUNITY_LINKS).some(url => !url || !/^https:\/\/t\.me\//i.test(url))) {
      return res.status(503).json({ success: false, message: "Ссылки Telegram не настроены на сервере." });
    }

    const form = new URLSearchParams();
    form.set("secret", TURNSTILE_SECRET);
    form.set("response", token);
    const remoteIp = (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim();
    if (remoteIp) form.set("remoteip", remoteIp);

    const verification = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form
    });
    if (!verification.ok) throw new Error("Turnstile verification service unavailable");
    const result = await verification.json();
    if (!result.success) {
      return res.status(403).json({ success: false, message: "Проверка не пройдена. Попробуйте ещё раз." });
    }

    // Only now are the private invite URLs returned to this browser session.
    return res.json({ success: true, links: COMMUNITY_LINKS });
  } catch (error) {
    console.error("Verification error:", error.message);
    return res.status(502).json({ success: false, message: "Сервис проверки временно недоступен." });
  }
});

app.use((err, _req, res, _next) => {
  if (err.message === "Origin is not allowed") return res.status(403).json({ success: false, message: "Источник запроса не разрешён." });
  console.error(err);
  res.status(500).json({ success: false, message: "Внутренняя ошибка сервера." });
});

app.listen(PORT, () => console.log(`CashFlow Community Guard listening on ${PORT}`));
