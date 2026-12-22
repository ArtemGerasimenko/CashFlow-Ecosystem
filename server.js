const express = require("express");
const path = require("path");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;
const TURNSTILE_SECRET = process.env.TURNSTILE_SECRET;
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || "")
  .split(",").map(value => value.trim()).filter(Boolean);

const COMMUNITY_LINKS = {
  chat: process.env.TELEGRAM_CHAT_URL || "https://t.me/+gb6rNttHtwcyZGJi",
  besedka: process.env.TELEGRAM_BESEDKA_URL || "https://t.me/+KqwpoPPGTrs4ZGM6",
  info: process.env.TELEGRAM_INFO_URL || "https://t.me/+xaWALOWKScdhOTIy"
};

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(express.json({ limit: "20kb" }));


// The site and API share one origin. Reject browser requests from other origins
// when ALLOWED_ORIGINS is configured.
app.use("/api", (req, res, next) => {
  // API data, especially shared chat messages, must never be cached by browsers.
  res.set("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.set("Pragma", "no-cache");
  res.set("Expires", "0");
  const origin = req.get("origin");
  if (origin && ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) {
    return res.status(403).json({ success: false, message: "Источник запроса не разрешён." });
  }
  next();
});

// Shared public chat. DATABASE_URL is provided by Railway PostgreSQL.
const chatPool = process.env.DATABASE_URL
  ? new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000
    })
  : null;

let chatSchemaPromise = null;
async function ensureChatSchema() {
  if (!chatPool) throw new Error("DATABASE_URL is not configured");
  if (!chatSchemaPromise) {
    chatSchemaPromise = chatPool.query(`
      CREATE TABLE IF NOT EXISTS public_site_chat (
        id BIGSERIAL PRIMARY KEY,
        author VARCHAR(32) NOT NULL,
        body VARCHAR(500) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS public_site_chat_created_idx
        ON public_site_chat (id DESC);
    `).catch(error => {
      chatSchemaPromise = null;
      throw error;
    });
  }
  await chatSchemaPromise;
}

// Chat retention: remove messages older than 90 days once per day.
async function cleanupOldChatMessages() {
  await ensureChatSchema();
  const result = await chatPool.query(
    "DELETE FROM public_site_chat WHERE created_at < NOW() - INTERVAL '90 days'"
  );
  const deleted = result.rowCount || 0;
  if (deleted) console.log(`Chat retention: deleted ${deleted} messages older than 90 days.`);
  return deleted;
}

function isValidChatAdminToken(req) {
  // Read the PIN from JSON first (more reliable across reverse proxies),
  // then fall back to the supported request headers.
  const configured = String(process.env.CHAT_ADMIN_TOKEN || process.env.CHAT_ADMIN_PASSWORD || "").trim();
  const authorization = String((req.get && req.get("authorization")) || req.headers?.authorization || "");
  const dedicated = String((req.get && req.get("x-chat-admin-token")) || req.headers?.["x-chat-admin-token"] || "");
  const bodyToken = req.body && typeof req.body.token === "string" ? req.body.token : "";
  const supplied = String(bodyToken || dedicated || authorization.replace(/^Bearer\\s+/i, "")).trim();
  if (!configured || !supplied) return false;
  const crypto = require("crypto");
  const expectedBuffer = Buffer.from(configured, "utf8");
  const suppliedBuffer = Buffer.from(supplied, "utf8");
  return expectedBuffer.length === suppliedBuffer.length &&
    crypto.timingSafeEqual(expectedBuffer, suppliedBuffer);
}

// Safe diagnostic: reports configuration status only, never the secret itself.
app.get("/api/chat/admin/status", (req, res) => {
  const configured = String(process.env.CHAT_ADMIN_TOKEN || process.env.CHAT_ADMIN_PASSWORD || "").trim();
  res.json({ success: true, adminPinConfigured: Boolean(configured), serverVersion: "chat-admin-v36" });
});
function cleanChatText(value, maxLength) {
  if (typeof value !== "string") return "";
  return value.normalize("NFC").trim().replace(/\s+/g, " ").slice(0, maxLength);
}

const chatRate = new Map();
function chatRateLimit(req, res, next) {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recent = (chatRate.get(key) || []).filter(t => now - t < 60_000);
  if (recent.length >= 30) {
    return res.status(429).json({ success: false, message: "Слишком много сообщений. Подождите минуту." });
  }
  recent.push(now);
  chatRate.set(key, recent);
  next();
}

app.get("/api/chat/messages", async (_req, res) => {
  try {
    await ensureChatSchema();
    const result = await chatPool.query(`
      SELECT id::text AS id, author, body AS text,
             (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS time
      FROM (
        SELECT id, author, body, created_at
        FROM public_site_chat
        ORDER BY id DESC
        LIMIT 200
      ) recent
      ORDER BY id ASC
    `);
    res.set("Cache-Control", "no-store");
    res.json({ success: true, messages: result.rows.map(row => ({
      id: row.id, author: row.author, text: row.text, time: Number(row.time)
    })) });
  } catch (error) {
    console.error("Chat read error:", error.message);
    res.status(503).json({ success: false, message: "Чат временно недоступен. Попробуйте позже." });
  }
});

app.post("/api/chat/messages", chatRateLimit, async (req, res) => {
  try {
    await ensureChatSchema();
    const author = cleanChatText(req.body?.author, 32);
    const body = cleanChatText(req.body?.text, 500);
    if (author.length < 2) {
      return res.status(400).json({ success: false, message: "Введите имя (не менее 2 символов)." });
    }
    if (!body) {
      return res.status(400).json({ success: false, message: "Введите сообщение." });
    }
    const result = await chatPool.query(`
      INSERT INTO public_site_chat (author, body)
      VALUES ($1, $2)
      RETURNING id::text AS id, author, body AS text,
                (EXTRACT(EPOCH FROM created_at) * 1000)::bigint AS time
    `, [author, body]);
    const row = result.rows[0];
    res.status(201).json({ success: true, message: {
      id: row.id, author: row.author, text: row.text, time: Number(row.time)
    }});
  } catch (error) {
    console.error("Chat send error:", error.message);
    res.status(503).json({ success: false, message: "Не удалось отправить сообщение. Проверьте подключение чата." });
  }
});

// Manual full chat cleanup. Requires a private CHAT_ADMIN_TOKEN configured in Railway.
const chatAdminAttempts = new Map();
app.post("/api/chat/admin/clear", async (req, res) => {
  const adminIp = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recentAttempts = (chatAdminAttempts.get(adminIp) || []).filter(t => now - t < 15 * 60 * 1000);
  if (recentAttempts.length >= 5) {
    return res.status(429).json({ success: false, message: "Слишком много попыток. Попробуйте через 15 минут." });
  }
  recentAttempts.push(now);
  chatAdminAttempts.set(adminIp, recentAttempts);
  if (!isValidChatAdminToken(req)) {
    return res.status(403).json({ success: false, message: "Неверный пароль администратора." });
  }
  chatAdminAttempts.delete(adminIp);
  try {
    await ensureChatSchema();
    const result = await chatPool.query("DELETE FROM public_site_chat");
    res.json({ success: true, deleted: result.rowCount || 0 });
  } catch (error) {
    console.error("Chat admin cleanup error:", error.message);
    res.status(503).json({ success: false, message: "Не удалось очистить переписку." });
  }
});


// Delete one selected chat message. Uses the same administrator token as full cleanup.
app.post("/api/chat/admin/messages/:id/delete", async (req, res) => {
  const adminIp = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const recentAttempts = (chatAdminAttempts.get(adminIp) || []).filter(t => now - t < 15 * 60 * 1000);
  if (recentAttempts.length >= 5) {
    return res.status(429).json({ success: false, message: "Слишком много попыток. Попробуйте через 15 минут." });
  }
  recentAttempts.push(now);
  chatAdminAttempts.set(adminIp, recentAttempts);
  if (!isValidChatAdminToken(req)) {
    return res.status(403).json({ success: false, message: "Неверный пароль администратора." });
  }
  const messageId = String(req.params.id || "");
  if (!/^\d+$/.test(messageId)) {
    return res.status(400).json({ success: false, message: "Некорректный ID сообщения." });
  }
  chatAdminAttempts.delete(adminIp);
  try {
    await ensureChatSchema();
    const result = await chatPool.query("DELETE FROM public_site_chat WHERE id = $1", [messageId]);
    if (!result.rowCount) return res.status(404).json({ success: false, message: "Сообщение уже удалено или не найдено." });
    res.json({ success: true, deleted: result.rowCount });
  } catch (error) {
    console.error("Chat admin message delete error:", error.message);
    res.status(503).json({ success: false, message: "Не удалось удалить сообщение." });
  }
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
  const latinVowels = /^[aeiouyáàâäãåāăąæéèêëēĕėęěíìîïīĭįóòôöõōŏőøœúùûüūŭůűųýÿ]$/iu;
  const cyrillicVowels = /^[аеёиоуыэюяіїєў]$/iu;
  for (const part of parts) {
    const letters = [...part].filter(ch => /\p{L}/u.test(ch));
    if (letters.length < 2 || !/^\p{Lu}[\p{Ll}\p{M}]*$/u.test(part)) return null;
    const folded = letters.map(ch => ch.toLocaleLowerCase());
    if (new Set(folded).size < 2 || /(.)\1{2,}/u.test(folded.join(""))) return null;
    const isLatin = /\p{Script=Latin}/u.test(part);
    const vowels = letters.filter(ch => (isLatin ? latinVowels : cyrillicVowels).test(ch)).length;
    if (vowels === 0) return null;
    if (letters.length >= 5 && vowels / letters.length < 0.20) return null;
    const consonantRuns = folded.join("").split(isLatin
      ? /[aeiouyáàâäãåāăąæéèêëēĕėęěíìîïīĭįóòôöõōŏőøœúùûüūŭůűųýÿ]+/i
      : /[аеёиоуыэюяіїєў]+/i);
    if (consonantRuns.some(run => [...run].length > 4)) return null;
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
  // Run once after startup, then daily. Failure is logged and retried on next interval.
  cleanupOldChatMessages().catch(error => {
    console.error("Initial chat retention cleanup failed:", error.message);
  });
  const retentionTimer = setInterval(() => {
    cleanupOldChatMessages().catch(error => {
      console.error("Scheduled chat retention cleanup failed:", error.message);
    });
  }, 24 * 60 * 60 * 1000);
  retentionTimer.unref();
});
