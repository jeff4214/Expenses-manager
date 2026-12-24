# Family Expenses on Cloudflare: Architecture (DRAFT, needs sign-off)

Status: proposal only. No routes ported yet. Schema is in `migrations/0001_init.sql`.

## 1. Security findings in the current app (fix first)

Verified by reading `server.ts` and `server/db.ts` at commit `8a6ffd1`:

| # | Finding | Impact |
|---|---------|--------|
| S1 | `GET /api/data` and `GET /api/data/export` return the whole DB, including `botConfig.botToken`, with no auth. | Anyone on the internet can read the bot token. The token must be treated as public. |
| S2 | `POST /api/data/import` is unauthenticated and replaces all data. | Anyone can wipe or rewrite expenses and partners. |
| S3 | `PUT/DELETE /api/expenses`, `POST /api/budget`, `POST /api/partners` have no auth. | Anyone can edit or delete the household's data. |
| S4 | `POST /api/telegram/config`, `/start-polling`, `/reconnect`, `/test-message` have no auth. | Anyone can change the bot token and webhook, or send messages as the bot. |
| S5 | `POST /api/telegram/webhook` does not verify Telegram's secret header. | Anyone can forge bot updates and write expenses. |
| S6 | `GET /api/download-zip` and `/api/events` (SSE) are unauthenticated. | Source and live data leak. |

**Consequence:** the bot token must be rotated, and the new app must not return secrets over HTTP at all.

## 2. Secrets and rotation (before any code change)

Only you can do these. I cannot rotate them from here.

1. In Telegram, open @BotFather, run `/revoke` on the bot, and copy the new token. The old token stops working immediately.
2. Upstash: rotate the REST token in the Upstash console (the app will be decommissioned anyway, so this only closes the old door).
3. Render: remove `TELEGRAM_BOT_TOKEN`, `UPSTASH_*` and any other secrets from the service env once the Worker is live.
4. Cloudflare: store the new token with `wrangler secret put TELEGRAM_BOT_TOKEN`. Also store `TELEGRAM_WEBHOOK_SECRET` (random 32+ chars) and `APP_PASSCODE` or use Cloudflare Access (see section 6).

Tokens are never stored in D1 and never returned by any route.

## 3. Target shape

```
            Telegram ──webhook (POST /telegram/webhook, secret header)──┐
                                                                         ▼
Browser (React/Vite build) ──static assets──► Cloudflare Worker (Hono)
            │                                   │        │
            └──── /api/* (auth required) ───────┘        └── D1 (SQLite): all data + conversation state
```

Single Worker serves both `/api/*` and the built `dist/` assets (Workers static assets binding, SPA fallback to `index.html`).

## 4. Code layout (pure core is separate)

```
src/                      # existing React app (unchanged except API client base path)
worker/
  index.ts                # Hono app: mounts routes, auth middleware, static assets
  env.ts                  # typed Env bindings (DB, secrets)
  core/                   # PURE: no imports from hono, d1, fetch, or env
    parse.ts              # natural-language expense parser (EN + Persian digits)
    report.ts             # monthly report math (totals, category/partner breakdown, budget %)
    money.ts              # cents <-> display, rounding rules
    categories.ts         # keyword -> category matching
    bot-flow.ts           # conversation state machine: (state, input) -> (newState, actions[])
    types.ts              # Expense, Partner, MonthlyReport, BotState, Action
  ports/                  # interfaces the core/app depends on
    expense-repo.ts       # ExpenseRepo, ConversationStore, ProcessedUpdates
  adapters/
    d1-expense-repo.ts    # D1 implementation of ports
    d1-conversation.ts    # D1 implementation of ConversationStore
    telegram-api.ts       # sendMessage, editMessageText, answerCallbackQuery (fetch)
  http/
    routes/expenses.ts    # thin: parse request -> call core/service -> JSON
    routes/reports.ts
    routes/telegram.ts    # webhook handler: verify secret, dedupe update_id, run bot-flow
    middleware/auth.ts
test/
  core/*.test.ts          # pure unit tests, no Workers runtime needed (vitest, node)
  integration/*.test.ts   # @cloudflare/vitest-pool-workers against a local D1
```

Rule: `core/` never imports from `adapters/` or `http/`. Routes only call services; they never touch SQL.

## 5. Behavior changes (intentional)

| Today | New | Why |
|-------|-----|-----|
| Long polling (`getUpdates`) with a watchdog | Webhook (`setWebhook` with secret token) | Workers cannot hold a long poll. Also removes the 409 conflict problem during deploys. |
| In-memory `userStates` Map (30 min idle cleanup) | `conversation_state` table in D1 | Workers are stateless between requests. Idle cleanup becomes a `last_interaction` check on read. |
| Full JSON file rewritten on every change | Row-level SQL writes | Atomic, no whole-file race. |
| SSE `/api/events` live sync | Polling every 5 s with `?since=<updated_at>` (default), or Durable Object WebSocket (optional) | SSE does not fit Workers' request model cleanly. Decision needed, see section 9. |
| Amounts as floats in euros | Integer cents in DB, decimal at the edge | Avoids float sums drifting in monthly totals. |
| Partner paid-by as a name string | `paid_by` = partner id | Renaming a partner no longer breaks history. |
| Redis `household:data` blob | Gone. Fresh D1 database, no import | You chose a new database. |

## 6. Auth

- **Telegram:** every webhook request must carry `X-Telegram-Bot-Api-Secret-Token` matching `TELEGRAM_WEBHOOK_SECRET`. Only chat ids present in `partners.telegram_chat_id` may use the bot; others get a single "not authorized" reply and nothing is written.
- **Web API:** Option A (recommended): Cloudflare Access in front of the Worker, allowing only your two emails. Option B: a passcode cookie (`APP_PASSCODE`, HMAC session). Either way, every `/api/*` route except the webhook is protected by default.
- No route returns secrets. The bot token lives only in Worker secrets.

## 7. Monthly report

`core/report.ts` takes `(expenses, budget, categories, partners, year, month)` and returns the same `MonthlyReport` shape the frontend already uses. It does no I/O, so it is unit-tested with plain arrays. Month boundaries use the configured timezone (see open questions).

## 8. Migration steps (after sign-off)

1. Rotate the token (section 2). Confirm old token returns 401 from `getMe`.
2. Create D1: `wrangler d1 create family-expenses`. Apply `migrations/0001_init.sql`.
3. Seed partners, categories and budget from env or a seed file (no secrets in seed).
4. Port `core/` with tests first, then adapters, then routes, then the bot flow.
5. Build the React app with Vite; deploy Worker with static assets.
6. Point the webhook with `setWebhook` (secret token, `allowed_updates: ["message","callback_query"]`), stop Render polling, then delete the Render service.
7. Smoke test: add expense via Telegram, see it on the web, run `/report`, confirm unauthorized chat gets refused.

## 9. Open questions (answers needed)

See the chat message that accompanies this file.
