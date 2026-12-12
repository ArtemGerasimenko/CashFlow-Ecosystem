# CashFlow Ecosystem

Сайт CashFlow Ecosystem для публикации на Railway.

## Развёртывание одним сервисом Railway

В репозитории используется корневой `Dockerfile`. Он запускает один Node.js/Express процесс, который:
- отдаёт все HTML-страницы, PWA-файлы и `assets/` из каталога `public`;
- обслуживает `GET /health`;
- проверяет Cloudflare Turnstile через `POST /api/verify`;
- возвращает ссылки трёх Telegram-сообществ только после успешной серверной проверки.

В Railway для сервиса `CashFlow-Ecosystem`:
- Repository: `ArtemGerasimenko/CashFlow-Ecosystem`
- Branch: `main`
- Root Directory: пустой (корень репозитория)
- Builder: Dockerfile

Не создавайте второй сервис. Сайт и API работают в одном сервисе и используют один домен.

## Переменные Railway

Добавьте в Variables:
- `TURNSTILE_SECRET` — Secret Key из Cloudflare Turnstile (не публиковать).
- `ALLOWED_ORIGINS` — `https://cashflow-ecosystem-production.up.railway.app`
- `TELEGRAM_CHAT_URL` — актуальная пригласительная ссылка группы «Вопросы и ответы».
- `TELEGRAM_BESEDKA_URL` — актуальная пригласительная ссылка «Беседки».
- `TELEGRAM_INFO_URL` — актуальная ссылка INFO-канала.

Railway автоматически задаёт `PORT`.

## Cloudflare Turnstile

Для виджета `CashFlow Protection` добавьте hostname `cashflow-ecosystem-production.up.railway.app` и используйте его Site Key в `index.html` вместо `YOUR_CLOUDFLARE_TURNSTILE_SITE_KEY`. Secret Key храните только в Railway Variables.

После изменения Site Key сделайте commit в GitHub; Railway автоматически пересоберёт сайт.

## Важно

До добавления `TURNSTILE_SECRET` и трёх действующих Telegram-ссылок API намеренно не выдаёт ссылки. Проверка токена выполняется сервером Cloudflare Siteverify. После успешной проверки доступ к ссылкам хранится только в текущей вкладке браузера.


## Актуальные Telegram-ссылки сообществ

- Вопросы и ответы (`TELEGRAM_CHAT_URL`): https://t.me/+QQQs91bsp_o0MzMy
- Беседка (`TELEGRAM_BESEDKA_URL`): https://t.me/+KqwpoPPGTrs4ZGM6
- INFO (`TELEGRAM_INFO_URL`): https://t.me/+xaWALOWKScdhOTIy

В серверном коде эти значения используются как резервные, если переменные Railway ещё не заданы. Переменные Railway при наличии имеют приоритет.
