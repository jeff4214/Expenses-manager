import { Hono } from 'hono';
import type { Env } from './env.ts';
import type { TelegramUpdate } from './telegram.ts';
import { handleMessage, buildReport, formatReport } from './bot.ts';
import { loadCategories, loadPartners, listExpensesForMonth, insertExpense, softDeleteExpense, markUpdateSeen } from './adapters/d1.ts';
import { eurosToCents, centsToEuros } from './core/money.ts';
import { localParts, isIsoDate, isHhMm, yearMonthOf } from './core/dates.ts';
import type { Expense } from './core/types.ts';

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
    if (typeof text === 'string' && chatId !== undefined) {
      await handleMessage(c.env, String(chatId), text, nowMs);
    }
  } catch (err) {
    console.error('[webhook] failed to handle update', update.update_id, err instanceof Error ? err.message : err);
  }
  return c.text('ok');
});

// TEMPORARY debug endpoint: reports only whether the secret is set and its length. Remove after debugging.
app.get('/telegram/debug', (c) => {
  const s = c.env.TELEGRAM_WEBHOOK_SECRET;
  return c.json({ secretSet: typeof s === 'string' && s.length > 0, length: typeof s === 'string' ? s.length : null });
});

// ---- Web API (behind Cloudflare Access; see docs/ARCHITECTURE.md §6) ----

app.get('/api/health', (c) => c.json({ ok: true }));

app.get('/api/report', async (c) => {
  const month = c.req.query('month') ?? localParts(Date.now(), c.env.APP_TIMEZONE).yearMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: 'month must be YYYY-MM' }, 400);
  const report = await buildReport(c.env, month);
  return c.json({ ...report, totalEuros: centsToEuros(report.totalCents), text: formatReport(report) });
});

app.get('/api/expenses', async (c) => {
  const month = c.req.query('month') ?? localParts(Date.now(), c.env.APP_TIMEZONE).yearMonth;
  if (!/^\d{4}-\d{2}$/.test(month)) return c.json({ error: 'month must be YYYY-MM' }, 400);
  const [expenses, partners] = await Promise.all([listExpensesForMonth(c.env.DB, month), loadPartners(c.env.DB)]);
  const names = new Map(partners.map((p) => [p.id, p.name]));
  const rows = [...expenses]
    .sort((a, b) => (a.date === b.date ? (b.createdAt - a.createdAt) : a.date < b.date ? 1 : -1))
    .map((e) => toApi(e, names));
  return c.json({ yearMonth: month, expenses: rows });
});

app.post('/api/expenses', async (c) => {
  const body = await c.req.json<{
    amount?: number;
    categoryId?: string;
    description?: string;
    date?: string;
    time?: string;
    paidBy?: string;
  }>().catch(() => null);
  if (!body) return c.json({ error: 'invalid JSON' }, 400);

  const tz = c.env.APP_TIMEZONE;
  const nowMs = Date.now();
  const today = localParts(nowMs, tz);

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return c.json({ error: 'amount must be a positive number' }, 400);
  }
  const categories = await loadCategories(c.env.DB);
  if (!categories.some((cat) => cat.id === body.categoryId)) {
    return c.json({ error: 'unknown categoryId' }, 400);
  }
  const partners = await loadPartners(c.env.DB);
  if (!partners.some((p) => p.id === body.paidBy)) {
    return c.json({ error: 'unknown paidBy' }, 400);
  }
  const date = body.date ?? today.date;
  if (!isIsoDate(date)) return c.json({ error: 'date must be YYYY-MM-DD' }, 400);
  const time = body.time ?? null;
  if (time !== null && !isHhMm(time)) return c.json({ error: 'time must be HH:mm' }, 400);

  const id = await insertExpense(
    c.env.DB,
    {
      amountCents: eurosToCents(amount),
      categoryId: body.categoryId!,
      description: (body.description ?? '').slice(0, 200),
      date,
      time,
      paidBy: body.paidBy!,
      createdVia: 'web',
      createdByChatId: null,
    },
    nowMs,
  );
  return c.json({ id }, 201);
});

app.delete('/api/expenses/:id', async (c) => {
  const ok = await softDeleteExpense(c.env.DB, c.req.param('id'), Date.now());
  return ok ? c.body(null, 204) : c.json({ error: 'not found' }, 404);
});

app.all('/api/*', (c) => c.json({ error: 'not found' }, 404));

function toApi(e: Expense, names: Map<string, string>) {
  return {
    id: e.id,
    amountEuros: centsToEuros(e.amountCents),
    categoryId: e.categoryId,
    description: e.description,
    date: e.date,
    time: e.time,
    paidBy: e.paidBy,
    paidByName: names.get(e.paidBy) ?? 'Unknown',
    yearMonth: yearMonthOf(e.date),
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export default app;
