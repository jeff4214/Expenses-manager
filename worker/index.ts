import { Hono } from 'hono';
import type { Env } from './env.ts';
import type { TelegramUpdate } from './telegram.ts';
import { handleMessage, handleCallback } from './bot.ts';
import { markUpdateSeen } from './adapters/d1.ts';
import { localParts } from './core/dates.ts';
import { householdData, monthlyReport, createExpense, deleteExpense, setBudget, setPartnerNames } from './webapi.ts';

type Json = Record<string, unknown>;

const app = new Hono<{ Bindings: Env }>();

// ---- Telegram webhook (public, protected by the secret header) ----

app.post('/telegram/webhook', async (c) => {
  const secret = c.req.header('x-telegram-bot-api-secret-token') ?? '';
  if (!constantTimeEqual(secret, c.env.TELEGRAM_WEBHOOK_SECRET)) {
    return c.text('forbidden', 403);
  }

  let update: TelegramUpdate;
  try {
    update = await c.req.json<TelegramUpdate>();
  } catch {
    return c.text('bad request', 400);
  }

  const nowMs = Date.now();
  const text = update.message?.text;
  const chatId = update.message?.chat?.id;

  // Telegram retries on any non-2xx, so always answer 200 once the request is authentic.
  try {
    if (!(await markUpdateSeen(c.env.DB, update.update_id, nowMs))) return c.text('ok');
    if (update.callback_query) {
      await handleCallback(c.env, update.callback_query, nowMs);
    } else if (typeof text === 'string' && chatId !== undefined) {
      await handleMessage(c.env, String(chatId), text, nowMs);
    }
  } catch (err) {
    console.error('[webhook] failed to handle update', update.update_id, err instanceof Error ? err.message : err);
  }
  return c.text('ok');
});

// ---- Web API (behind Cloudflare Access; see docs/ARCHITECTURE.md §6) ----

app.get('/api/health', (c) => c.json({ ok: true }));

app.get('/api/data', async (c) => c.json(await householdData(c.env)));

app.get('/api/reports/monthly', async (c) => {
  const month = c.req.query('month') ?? localParts(Date.now(), c.env.APP_TIMEZONE).yearMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: 'month must be YYYY-MM' }, 400);
  return c.json(await monthlyReport(c.env, month));
});

app.post('/api/expenses', async (c) => {
  const body = await c.req.json<Json>().catch(() => null);
  if (!body) return c.json({ error: 'invalid JSON' }, 400);
  const result = await createExpense(c.env, body, Date.now());
  return c.json(result.body, result.status as 200 | 201 | 400);
});

app.delete('/api/expenses/:id', async (c) => {
  const ok = await deleteExpense(c.env, c.req.param('id'), Date.now());
  return ok ? c.body(null, 204) : c.json({ error: 'not found' }, 404);
});

app.post('/api/budget', async (c) => {
  const body = await c.req.json<Json>().catch(() => null);
  if (!body) return c.json({ error: 'invalid JSON' }, 400);
  const result = await setBudget(c.env, body, Date.now());
  return c.json(result.body, result.status as 200 | 400);
});

app.post('/api/partners', async (c) => {
  const body = await c.req.json<Json>().catch(() => null);
  if (!body) return c.json({ error: 'invalid JSON' }, 400);
  const result = await setPartnerNames(c.env, body, Date.now());
  return c.json(result.body, result.status as 200 | 400);
});

app.all('/api/*', (c) => c.json({ error: 'not found' }, 404));

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default app;
