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


## Усиленная защита входа в Telegram-сообщества (без бота)

- Посетитель на главной странице или REF выбирает одно сообщество, проходит Cloudflare Turnstile и вводит имя/фамилию (не менее двух букв в каждом поле).
- Сервер проверяет одноразовый токен Turnstile через Cloudflare Siteverify.
- API возвращает только ссылку на выбранное сообщество, а не все три ссылки сразу.
- Лимит: до 10 запросов с одного IP за 10 минут (в памяти экземпляра сервера).
- Поля имени и фамилии отсутствуют.
- Токен CAPTCHA не кешируется в браузере; для нового перехода требуется новая проверка.

Дополнительные переменные Railway не нужны сверх уже используемых:
`TURNSTILE_SECRET`, `ALLOWED_ORIGINS`, `TELEGRAM_CHAT_URL`, `TELEGRAM_BESEDKA_URL`, `TELEGRAM_INFO_URL`.

Ограничения варианта без Telegram-бота:
- Telegram-приглашения остаются постоянными ссылками, заданными в переменных окружения/сервере.
- Сайт не может достоверно определить Telegram ID посетителя, проверить фактическое вступление, автоматически отозвать ссылку после одного использования или исключить передачу ссылки третьему лицу.
- Ограничитель частоты хранится в памяти экземпляра Node.js и сбрасывается при перезапуске; для нескольких параллельных экземпляров нужен общий rate-limit store.


## Двойная проверка Telegram-сообществ (v8)

Для двух последовательных проверок используется один и тот же Cloudflare Turnstile Site Key и существующая переменная Railway `TURNSTILE_SECRET`. Дополнительные сервисы, ключи и переменные окружения не требуются. Сервер проверяет два разных одноразовых токена Turnstile.


## Защита Telegram-сообществ (v9)

Для входа используется одна проверка Cloudflare Turnstile и обязательные поля «Имя» и «Фамилия».
Оба поля проверяются и в браузере, и повторно на сервере:
- длина имени 2–40 символов, фамилии 2–50;
- разрешены буквы латиницы или кириллицы (смешивать алфавиты в одном поле нельзя);
- разрешены пробел, дефис и апостроф между частями имени;
- цифры, эмодзи, ссылки и прочие символы запрещены;
- каждая часть имени должна содержать минимум две буквы.

На Railway сохраняются прежние переменные `TURNSTILE_SECRET` и `TELEGRAM_CHAT_URL`, `TELEGRAM_BESEDKA_URL`, `TELEGRAM_INFO_URL` (если используются). Новые переменные и дополнительные CAPTCHA-ключи не нужны.

Важно: проверка формата имени не удостоверяет личность и не доказывает, что пользователь не мошенник. Имя и фамилию можно указать вымышленные; это лишь дополнительный фильтр против случайного мусора и автоматических заявок.

### Name and surname validation (v12)
- Accepts either Cyrillic or Latin letters, but never a mixture.
- Each name segment must start with an uppercase letter and continue with lowercase letters.
- Allows spaces, hyphens, and apostrophes between name segments.
- Rejects digits, emoji, symbols, segments shorter than two letters, repeated identical letters three times in a row, and segments made from only one distinct letter.
- The same validation is enforced in the browser and on the server.

These checks validate input format only. They do not prove a person's legal identity or that the entered name matches their Telegram profile.


### Heuristic random-name filtering (v13)
In addition to script, capitalization, length, and repeated-character checks, each name segment must contain vowels, have a plausible vowel ratio for longer words, and avoid unusually long consonant runs. The same rules run in the browser and on the server. This is a heuristic filter, not proof of identity or a universal name validator; some genuine uncommon names may be rejected.


### Hardened name-input filtering (v14)
- Adds per-word consonant-cluster plausibility checks for Cyrillic and Latin.
- Requires vowel presence and stronger vowel balance for longer words.
- Rejects implausible consonant clusters, long consonant runs, repeated letters, digits, mixed scripts, and malformed capitalization.
- Validation is duplicated on the server; browser checks are only for immediate feedback.
- Service-worker cache version is bumped to v14 to reduce stale-page issues.

This is a heuristic anti-random-text filter, not a dictionary or identity verification. It can reject genuine uncommon names and cannot guarantee that an accepted name is real.


### Global CAPTCHA with community name checks (v17)
- All links, buttons, role=button controls, submit buttons and forms trigger Cloudflare Turnstile once per browser session.
- The three community cards (`data-community=chat|besedka|info`) additionally require first and last name, then submit to `/api/verify`, which validates the name fields server-side and returns the selected Telegram invite URL.
- Other site controls use `/api/verify-action` and require CAPTCHA only.
- Names are not requested for calculator and ordinary site actions.


### v18 compatibility fix
Removed the leftover legacy community CAPTCHA/name modal and its event handlers from index.html and ref.html. The single global CAPTCHA gate now owns all click interception; community links request name and surname through that gate only.


### v19 CAPTCHA delivery fix
- Fixed the Docker image build: `global-captcha.js` is now copied into the served `public` directory. Without this file, every page referenced a missing script and the global Cloudflare Turnstile prompt could not initialize.
- Bumped the service-worker cache to v19 so clients request the updated assets after deployment.
