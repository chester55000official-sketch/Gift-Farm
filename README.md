# Gift Farm — Telegram Mini App

## Как залить на GitHub Pages:
1. Распакуй все файлы из архива в корень твоего репозитория на GitHub (`index.html`, папки `public/` и `img/`).
2. Зайди в настройки репозитория: **Settings → Pages → Source: Deploy from a branch → Branch: main / (root) → Save**.
3. Скопируй полученную ссылку (`https://твой-ник.github.io/название-репозитория/`) и вставь её в **@BotFather** (`/newapp` или кнопка меню бота).

## Куда вставлять токен бота и свой ID для админки:
Открой файл **`public/config.js`**:
- **`BOT_TOKEN`** — вставь токен бота от `@BotFather` (нужен для выставления счетов Telegram Stars и уведомлений о выводе подарков).
- **`ADMIN_IDS`** — впиши свой числовой Telegram ID (узнать можно в `@userinfobot`), чтобы в разделе **Профиль** появилась золотая кнопка **«Панель администратора»**.
