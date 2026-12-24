// D1 adapter: the only place SQL lives. Converts rows to core types.

import type { Category, Expense, Partner } from '../core/types.ts';

export async function loadCategories(db: D1Database): Promise<Category[]> {
  const { results } = await db
    .prepare(
      'SELECT id, name, name_fa, icon, color, keywords FROM categories WHERE archived = 0 ORDER BY sort_order',
    )
    .all<{ id: string; name: string; name_fa: string; icon: string; color: string; keywords: string }>();
  return results.map((r) => ({
    id: r.id,
    name: r.name,
    nameFa: r.name_fa,
    icon: r.icon,
    color: r.color,
    keywords: JSON.parse(r.keywords) as string[],
  }));
}

export async function loadPartners(db: D1Database): Promise<Partner[]> {
  const { results } = await db
    .prepare('SELECT id, name, telegram_chat_id FROM partners')
    .all<{ id: string; name: string; telegram_chat_id: string | null }>();
  return results.map((r) => ({ id: r.id, name: r.name, telegramChatId: r.telegram_chat_id }));
}

export async function partnerByChatId(db: D1Database, chatId: string): Promise<Partner | null> {
  const row = await db
    .prepare('SELECT id, name, telegram_chat_id FROM partners WHERE telegram_chat_id = ?')
    .bind(chatId)
    .first<{ id: string; name: string; telegram_chat_id: string }>();
  return row ? { id: row.id, name: row.name, telegramChatId: row.telegram_chat_id } : null;
}

export async function budgetCents(db: D1Database): Promise<number> {
  const row = await db
    .prepare('SELECT monthly_budget_cents FROM budget WHERE id = 1')
    .first<{ monthly_budget_cents: number }>();
  return row?.monthly_budget_cents ?? 0;
}

/** Expenses for one month (YYYY-MM), excluding soft-deleted rows. */
export async function listExpensesForMonth(db: D1Database, yearMonth: string): Promise<Expense[]> {
  const { results } = await db
    .prepare(
      `SELECT id, amount_cents, category_id, description, date, time, paid_by, created_at, deleted_at
         FROM expenses
        WHERE deleted_at IS NULL AND substr(date, 1, 7) = ?`,
    )
    .bind(yearMonth)
    .all<ExpenseRow>();
  return results.map(toExpense);
}

export interface NewExpense {
  amountCents: number;
  categoryId: string;
  description: string;
  date: string;
  time: string | null;
  paidBy: string;
  createdVia: 'telegram' | 'web';
  createdByChatId: string | null;
}

export async function insertExpense(db: D1Database, e: NewExpense, nowMs: number): Promise<string> {
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO expenses
         (id, amount_cents, category_id, description, date, time, paid_by,
          created_via, created_by_chat_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      id,
      e.amountCents,
      e.categoryId,
      e.description,
      e.date,
      e.time,
      e.paidBy,
      e.createdVia,
      e.createdByChatId,
      nowMs,
      nowMs,
    )
    .run();
  return id;
}

/** Soft-deletes an expense. Returns false if no live row matched. */
export async function softDeleteExpense(db: D1Database, id: string, nowMs: number): Promise<boolean> {
  const res = await db
    .prepare('UPDATE expenses SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL')
    .bind(nowMs, nowMs, id)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

/** Records a Telegram update id. Returns false if it was already seen (a retry). */
export async function markUpdateSeen(db: D1Database, updateId: number, nowMs: number): Promise<boolean> {
  const res = await db
    .prepare('INSERT OR IGNORE INTO processed_updates (update_id, received_at) VALUES (?, ?)')
    .bind(updateId, nowMs)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

interface ExpenseRow {
  id: string;
  amount_cents: number;
  category_id: string;
  description: string;
  date: string;
  time: string | null;
  paid_by: string;
  created_at: number;
  deleted_at: number | null;
}

function toExpense(r: ExpenseRow): Expense {
  return {
    id: r.id,
    amountCents: r.amount_cents,
    categoryId: r.category_id,
    description: r.description,
    date: r.date,
    time: r.time,
    paidBy: r.paid_by,
    createdAt: r.created_at,
    deletedAt: r.deleted_at,
  };
}
