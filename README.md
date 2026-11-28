# Gift Farm

Telegram Mini App starter: responsive frontend + Node.js backend for Telegram Stars invoices.

## 1. GitHub Pages (frontend demo)
- Upload the contents of `public/` to a GitHub repository.
- Enable Settings → Pages → Deploy from branch → `main` / root.
- Demo UI works without backend; payments and server-side verification remain disabled.

## 2. Real Telegram Mini App
A static GitHub Pages site cannot securely create Telegram Stars invoices, validate Telegram identity, store balances, or protect admin actions. Deploy the project root (including `server.js`) to a Node host such as Render/Railway/Fly, then set:
- `BOT_TOKEN` — token from @BotFather (ONLY on server; never put it in frontend)
- `ADMIN_ID=7526478947`
- `BOT_USERNAME=GiftFarmDep_bot`
- `PORT` — provided by host

Run locally: `npm install && npm start`.
Set `window.GIFT_FARM_API = "https://YOUR-BACKEND-DOMAIN"` and `window.GIFT_FARM_BOT_USERNAME = "GiftFarmDep_bot"` in `public/config.js` (create from `config.example.js`) before deploying frontend.
Configure the Telegram bot's Mini App URL to your GitHub Pages URL (or custom domain). Set webhook to `https://YOUR-BACKEND-DOMAIN/telegram-webhook` using Telegram Bot API `setWebhook`.

## Important implementation notes
- Telegram Stars invoices use currency `XTR`. Telegram Stars are credited to the bot's Telegram balance, not directly to a personal user account. The bot owner controls that balance through Telegram.
- Never share your bot token in chat or commit it to GitHub.
- The admin UI is shown only to Telegram ID `7526478947`; backend admin endpoints independently validate Telegram `initData` and the ID.
- Current case outcomes and inventory in the frontend are a visual/demo prototype stored in browser localStorage. For production, move all case rolls, inventory, balances, referral rewards, withdrawal processing and live-drop feed to the backend/database. Do not treat client-side random rolls as secure or cash-equivalent.
- The free case checks the Telegram display name returned by Mini App initData. Telegram username and display name are different fields; this starter checks first + last name.
- No real withdrawal/transfer of Telegram gifts is implemented in this starter.
