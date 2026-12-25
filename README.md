# CashFlow Ecosystem

Основной сайт CashFlow Ecosystem для публикации на Railway.

## Структура

- `index.html` — главная страница.
- `fast-flow.html` — симулятор Быстрого и Супербыстрого потоков (БП / СБП).
- `growing-flow.html` — симулятор Растущего потока.
- `stable-flow.html` — симулятор Стабильного потока.
- `year-flow.html` — симулятор Годового потока.
- `cumulative-flow.html` — симулятор Накопительного потока.
- `assets/` — используемые изображения и PWA-иконки.
- `manifest.webmanifest`, `sw.js` — PWA-манифест и Service Worker.
- `server.js` — Express-сервер и API проверки входа в Telegram.
- `Dockerfile`, `package.json` — сборка и запуск на Railway.

## Развёртывание на Railway

Используется один сервис Railway с корневым `Dockerfile`.

- Repository: `ArtemGerasimenko/CashFlow-Ecosystem`
- Branch: `main`
- Root Directory: пустой (корень репозитория)
- Builder: Dockerfile

Сайт и API обслуживаются одним процессом и одним доменом. Railway автоматически задаёт `PORT`.

## Переменные Railway

Обязательная переменная для работы проверки Cloudflare:

- `TURNSTILE_SECRET` — Secret Key из Cloudflare Turnstile. Хранить только в Railway Variables.
- `DATABASE_URL` — ссылка Railway Reference на `Postgres.DATABASE_URL`. Нужна для общего чата; таблица `public_site_chat` создаётся сервером автоматически при первом запросе.

Рекомендуемые переменные:

- `ALLOWED_ORIGINS` — полный origin сайта, например `https://cashflow-ecosystem-production.up.railway.app`
- `TELEGRAM_CHAT_URL` — пригласительная ссылка «Вопросы и ответы».
- `TELEGRAM_BESEDKA_URL` — пригласительная ссылка «Беседка».
- `TELEGRAM_INFO_URL` — ссылка INFO-канала.

Если Telegram-переменные не заданы, сервер использует резервные ссылки, указанные в `server.js`.

## Cloudflare Turnstile

В `index.html` уже указан публичный Site Key. В Cloudflare Turnstile должен быть разрешён hostname production-сайта. Secret Key задаётся только через `TURNSTILE_SECRET` в Railway.

API `POST /api/verify` проверяет одноразовый токен на стороне Cloudflare, проверяет имя и фамилию и возвращает ссылку только на выбранное сообщество. Если `TURNSTILE_SECRET` не задан, API возвращает ошибку конфигурации и не выдаёт ссылку.

## Проверка

- `GET /health` — проверка доступности сервера.
- `POST /api/verify` — серверная проверка Turnstile и данных формы.
- Лимит API: не более 10 попыток с одного IP за 10 минут на экземпляр сервера.

Проверка имени и фамилии — это фильтр формата, а не подтверждение личности. Ограничитель частоты хранится в памяти процесса и сбрасывается при перезапуске; для нескольких экземпляров нужен общий хранилище лимитов.


## Общий чат

- `GET /api/chat/messages` — последние 200 сообщений.
- `POST /api/chat/messages` — отправка сообщения (`author`, `text`).
- Сообщения хранятся в PostgreSQL в таблице `public_site_chat`.
- Клиент обновляет переписку каждые 3 секунды.
- Если `DATABASE_URL` не настроен или база недоступна, API возвращает ошибку, а не переключается на локальное хранение.
