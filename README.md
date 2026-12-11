# IQGame 0.1.0

Українське інтелектуальне шоу для локальної гри. Перший прототип для macOS та Windows.

## Запуск

1. Завантажте index.html через Download raw file на GitHub або весь репозиторій через Code → Download ZIP.
2. Відкрийте index.html у Chrome, Edge або Safari. Встановлення залежностей не потрібне.
3. Для голосових функцій рекомендовано Chrome/Edge та локальний HTTP-сервер: у папці репозиторію виконайте `python3 -m http.server 8000` (Windows: `py -m http.server 8000`) і відкрийте http://localhost:8000. Дозвольте мікрофон. Браузерне розпізнавання може використовувати зовнішній сервіс браузера.

## Реалізовано

- 2–4 учасники, люди та боти разом.
- Швидка (26 запитань) та класична (51) гра.
- 12 загальних тематик, 180 основних і 15 фінальних запитань; окремі рівні складності запитань та ботів.
- Клавіші 1–4 для перехоплення відповіді (за порядком активних учасників), кнопки мишею, текстові відповіді.
- Голосове введення в основних раундах за підтримки браузером, підтвердження розпізнаного тексту.
- Бали, перехоплення після помилки бота, фінальні ставки й підсумок.
- Репліки ведучого, синтезовані звукові сигнали, опційне системне озвучення, анімації та конфеті.
- Ручне оцінювання неоднозначних відповідей.
- Демонстраційна нагорода.

## Обмеження

База вбудована, не перевірена редактором і недостатня для 50 ігор без повторів. Повтори між матчами можливі. Боти симулюють знання локально; неправильні відповіді підбираються з тематичного пулу. ШІ-арбітр, актуальні запитання, сервер, реальні промокоди, онлайн-кімнати, геймпади та нативні порти ще не реалізовані. Голос залежить від браузера та доступних голосів українською; фінальні відповіді вводяться текстом. Після ручного арбітражу, що показує еталон, запитання закривається. Фінал проходить послідовно на одному екрані, тому учасники мають не підглядати.

## Далі

Тестування правил, інтерфейсу, таймерів і голосу; розширення бази та перевірка відповідей; Cloudflare API та призовий фонд; порти на Switch, PS5, iOS, Android.


## Cloudflare Workers + D1 (0.1.1)

У Cloudflare Dashboard → Workers & Pages → Create application → Import a repository / Connect to Git, виберіть існуючий GitHub-репозиторій Small182/IQGame та гілку main. Назва Worker: iqgame. Root directory: /. Build command: npm run build. Deploy command: npm run deploy. Для першого запуску потрібен дозвіл Cloudflare на GitHub та створення Worker/D1. Wrangler >=4.45 підтримує автоматичне створення D1 без заздалегідь відомого database_id; якщо автоматичне створення недоступне, створіть iqgame-db у D1 та прив'яжіть до Worker через конфігурацію DB з фактичним database_id.

Команда deploy збирає статичний сайт, розгортає Worker, а потім застосовує міграції до D1. До завершення міграцій API може повертати 503; гра використовує локальну базу.

Після успішного розгортання відкрийте адресу Worker з Dashboard. Перевірте /api/health — очікується status: ok, questions: 195. /api/questions повертає банк запитань у форматі, сумісному з поточною грою. На сторінці гри з'явиться статус «База: Cloudflare D1». На GitHub Pages або без інтернету працює локальний резерв.

Для локального розгортання з Node.js та Wrangler: npm install, npm run db:local, npm run dev. Для публікації з термінала після npx wrangler login: npm run deploy.

API лише для читання, відповіді доступні клієнту. Це дружня локальна гра через вебхостинг, не захищене онлайн-змагання. Поточний формат — 15 позицій на категорію (5 на складність); генерація актуальних запитань, історія без повторів, онлайн-кімнати, призовий фонд і AI не підключені. Не вмикайте платний тариф; фактичний стан розгортання перевіряйте в Cloudflare.


## v0.2.0 — Онлайн beta + Workers AI

Звичайна локальна гра збережена. На головному екрані — кнопка «Онлайн-гра» (online.html). Створіть кімнату, скопіюйте посилання або 8-символьний код, відкрийте на іншому пристрої та приєднайтеся. Ведучий вибирає кількість ботів (до 4 учасників разом), складність, 26/51 запитання. Сервер визначає порядок сигналів, таймери, бали й фінальні ставки. Після перезавантаження тієї самої вкладки сесія відновлюється; закриті кімнати видаляються після 6 годин у лобі/після фіналу. Реванш зберігає історію в кімнаті, якщо база дозволяє скласти новий пакет; інакше показує повідомлення про можливі повтори. Нова кімната не успадковує історію.

Cloudflare: конфігурація додає SQLite Durable Object ROOMS, міграцію v1, AI binding та Cron кожні 6 годин. Перевірити після деплою /api/health (multiplayer:true, ai:true) та /api/ai/status (кількість викликів і чернеток). Перший запуск може потребувати дозволу на Durable Objects/AI та міграції. Без реального тесту Cloudflare не вважаємо деплой підтвердженим.

AI: до 100 викликів за UTC-добу на весь IQGame, а не гарантія кількості нейронів. Точний збіг відповіді не потребує AI; решту онлайн оцінює модель, при помилці/неоднозначності — ведучий. Голос браузерний, голосовий текст підтверджує гравець. Локальний режим поки використовує попередній арбітраж. Cron генерує до 5 чернеток кожні 6 годин; факти не перевірені зовнішніми джерелами, не актуальні новини, автоматично не публікуються. У D1 таблиця ai_drafts: редактор перевіряє факт та варіанти, тоді встановлює approved=1 для конкретного id. Схожість за змістом не перевіряється, лише нормалізований текст у початковій категорії та UNIQUE(question). Схвалені чернетки доступні в онлайн-матчах; бот використовує їхні неправильні варіанти. Адмінінтерфейс і призи ще не підключені.

Це дружній бета-режим: кімнати без акаунтів, токен у sessionStorage, серверна логіка балів, але старий публічний банк /api/questions містить відповіді. Не використовувати для призів із грошовою цінністю або захищених турнірів. Немає облікового захисту від створення багатьох кімнат; за потреби обмежити доступ Cloudflare Access. Не вмикати платний план, контролювати квоти в Dashboard.


## v0.2.2 — Groq, Gemini, Wikidata
Cloudflare Secrets: GROQ_API_KEY, GEMINI_API_KEY. Never commit keys. Free plans must be enabled at providers; the app does not activate billing. Hourly draft generation alternates Groq GPT-OSS 120B and Gemini 3.1 Flash-Lite, falls back to the other provider or Workers AI. Maximum 8 drafts per run; per-day app limits 24 Groq and 12 Gemini calls, stop on 429/401/403/402 until the next UTC day. AI-only drafts require approval. No independent fact-check or semantic deduplication yet. Every two hours a separate Wikidata job imports up to 12 Ukrainian facts, using deterministic templates (chemical symbols, UN-member capitals, paintings with one creator), stores a source entity URL/property and makes these available in the approved question pool. Imported statements are source-backed but not independently reviewed; Wikidata can contain errors. Exact normalized-text and stable source ID dedup only. Local mode samples 5 questions per difficulty per category from approved pool; online mode includes approved drafts already. Final questions are unchanged. Initial cron runs depend on deployment and source availability. No keys needed for Wikidata. /api/ai/status reports key presence and actual last provider status; /api/wiki/status reports import counts and last result, without credentials. /api/health counts active base + approved drafts.
