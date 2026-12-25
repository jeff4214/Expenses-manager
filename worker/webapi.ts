// Web API: returns the response shapes the React dashboard already uses (see src/types.ts).
// Money goes out as euros (numbers); people are identified by name in the browser and by id in the database.

import {
  loadCategories,
  loadPartnerRows,
  loadBudgetRow,
  listLiveExpenses,
  listExpensesForMonth,
  insertExpense,
  softDeleteExpense,
  updatePartnerName,
  updateBudget,
  budgetCents,
} from './adapters/d1.ts';
import { buildMonthlyReport } from './core/report.ts';
import { eurosToCents, centsToEuros } from './core/money.ts';
import { localParts, isIsoDate, isHhMm } from './core/dates.ts';
import type { Category, Expense } from './core/types.ts';
import type { Env } from './env.ts';

const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_FA = ['ژانویه', 'فوریه', 'مارس', 'آوریل', 'مه', 'ژوئن', 'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر'];

type Json = Record<string, unknown>;

/** Everything the dashboard needs on load. The bot token is never sent to the browser. */
export async function householdData(env: Env): Promise<Json> {
  const [expenses, categories, partners, budget] = await Promise.all([
    listLiveExpenses(env.DB),
    loadCategories(env.DB),
    loadPartnerRows(env.DB),
    loadBudgetRow(env.DB),
  ]);
  const cats = new Map(categories.map((c) => [c.id, c]));
  const names = new Map(partners.map((p) => [p.id, p.name]));
  return {
    partners: partners.map(partnerDto),
    categories: categories.map(categoryDto),
    expenses: expenses.map((e) => expenseDto(e, cats, names)),
    budget: budgetDto(budget.monthlyBudgetCents, budget.notifyThresholdPercent),
    // Telegram is served by the Worker itself, so there is no bot setup to show in the dashboard.
    botConfig: { botToken: '', botUsername: '', webhookUrl: '', webhookActive: true, pollingActive: false },
  };
}

export async function monthlyReport(env: Env, yearMonth: string): Promise<Json> {
  const [expenses, categories, partners, budget] = await Promise.all([
    listExpensesForMonth(env.DB, yearMonth),
    loadCategories(env.DB),
    loadPartnerRows(env.DB),
    budgetCents(env.DB),
  ]);
  const r = buildMonthlyReport({
    yearMonth,
    expenses,
    categories,
    partners: partners.map((p) => ({ id: p.id, name: p.name, telegramChatId: null })),
    budgetCents: budget,
  });
  const cats = new Map(categories.map((c) => [c.id, c]));
  const names = new Map(partners.map((p) => [p.id, p.name]));
  const [year, month] = yearMonth.split('-').map(Number);
  return {
    year,
    month,
    monthName: MONTHS_EN[month - 1],
    monthNameFa: MONTHS_FA[month - 1],
    totalExpenses: centsToEuros(r.totalCents),
    budgetTarget: centsToEuros(r.budgetCents),
    budgetRemaining: centsToEuros(r.budgetRemainingCents),
    budgetUsedPercent: r.budgetUsedPercent,
    expenseCount: r.expenseCount,
    categoryBreakdown: r.categories.map((c) => ({
      id: c.id,
      name: c.name,
      nameFa: c.nameFa,
      icon: c.icon,
      color: c.color,
      total: centsToEuros(c.totalCents),
      percentage: c.percentage,
      count: c.count,
    })),
    partnerBreakdown: r.partners.map((p) => ({
      name: p.name,
      total: centsToEuros(p.totalCents),
      percentage: p.percentage,
      count: p.count,
    })),
    recentExpenses: r.recent.map((e) => expenseDto(e, cats, names)),
  };
}

/** Records an expense from the web form. Returns the saved expense, or an error message. */
export async function createExpense(env: Env, body: Json, nowMs: number): Promise<{ status: number; body: Json }> {
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
    return { status: 400, body: { error: 'amount must be a positive number' } };
  }
  const categories = await loadCategories(env.DB);
  const categoryId = String(body.category ?? body.categoryId ?? '');
  if (!categories.some((c) => c.id === categoryId)) {
    return { status: 400, body: { error: 'unknown category' } };
  }
  const partners = await loadPartnerRows(env.DB);
  const payer = partners.find((p) => p.name === body.paidBy || p.id === body.paidBy);
  if (!payer) return { status: 400, body: { error: 'unknown paidBy' } };

  const { date: today, time } = localParts(nowMs, env.APP_TIMEZONE);
  const date = typeof body.date === 'string' && body.date ? body.date : today;
  if (!isIsoDate(date)) return { status: 400, body: { error: 'date must be YYYY-MM-DD' } };
  const timeValue = typeof body.time === 'string' && body.time ? body.time : null;
  if (timeValue !== null && !isHhMm(timeValue)) return { status: 400, body: { error: 'time must be HH:mm' } };

  const savedTime = timeValue ?? (date === today ? time : null);
  const amountCents = eurosToCents(amount);
  const description = String(body.description ?? '').slice(0, 200);
  const id = await insertExpense(
    env.DB,
    {
      amountCents,
      categoryId,
      description,
      date,
      time: savedTime,
      paidBy: payer.id,
      createdVia: 'web',
      createdByChatId: null,
    },
    nowMs,
  );
  const cats = new Map(categories.map((c) => [c.id, c]));
  const names = new Map(partners.map((p) => [p.id, p.name]));
  return {
    status: 201,
    body: expenseDto(
      { id, amountCents, categoryId, description, date, time: savedTime, paidBy: payer.id, createdAt: nowMs, deletedAt: null },
      cats,
      names,
    ),
  };
}

export async function deleteExpense(env: Env, id: string, nowMs: number): Promise<boolean> {
  return softDeleteExpense(env.DB, id, nowMs);
}

/** Updates the monthly budget (euros) and the alert threshold. */
export async function setBudget(env: Env, body: Json, nowMs: number): Promise<{ status: number; body: Json }> {
  const patch: { monthlyBudgetCents?: number; notifyThresholdPercent?: number } = {};
  if (body.monthlyBudget !== undefined) {
    const euros = Number(body.monthlyBudget);
    if (!Number.isFinite(euros) || euros < 0 || euros > 1_000_000) {
      return { status: 400, body: { error: 'monthlyBudget must be between 0 and 1000000' } };
    }
    patch.monthlyBudgetCents = eurosToCents(euros);
  }
  if (body.notifyThresholdPercent !== undefined) {
    const pct = Number(body.notifyThresholdPercent);
    if (!Number.isInteger(pct) || pct < 1 || pct > 100) {
      return { status: 400, body: { error: 'notifyThresholdPercent must be 1 to 100' } };
    }
    patch.notifyThresholdPercent = pct;
  }
  await updateBudget(env.DB, patch, nowMs);
  const budget = await loadBudgetRow(env.DB);
  return { status: 200, body: budgetDto(budget.monthlyBudgetCents, budget.notifyThresholdPercent) };
}

/** Renames partners. Only names change; ids and roles are fixed. */
export async function setPartnerNames(env: Env, body: Json, nowMs: number): Promise<{ status: number; body: Json | Json[] }> {
  const list = Array.isArray(body.partners) ? (body.partners as Json[]) : [];
  const current = await loadPartnerRows(env.DB);
  for (const item of list) {
    const match = current.find((p) => p.id === item.id);
    if (!match) continue;
    const name = String(item.name ?? '').trim().slice(0, 40);
    if (!name) return { status: 400, body: { error: 'partner name cannot be empty' } };
    await updatePartnerName(env.DB, match.id, name, nowMs);
  }
  const updated = await loadPartnerRows(env.DB);
  return { status: 200, body: updated.map(partnerDto) };
}

// ---- DTO mapping ----

function expenseDto(e: Expense, cats: Map<string, Category>, names: Map<string, string>): Json {
  const c = cats.get(e.categoryId);
  return {
    id: e.id,
    amount: centsToEuros(e.amountCents),
    category: e.categoryId,
    categoryName: c?.name ?? e.categoryId,
    categoryNameFa: c?.nameFa,
    description: e.description,
    date: e.date,
    time: e.time ?? undefined,
    paidBy: names.get(e.paidBy) ?? 'Unknown',
    createdVia: 'web',
    createdAt: e.createdAt,
  };
}

function categoryDto(c: Category): Json {
  return { id: c.id, name: c.name, nameFa: c.nameFa, icon: c.icon, color: c.color, keywords: c.keywords };
}

function partnerDto(p: { id: string; name: string; role: string; avatarColor: string }): Json {
  return { id: p.id, name: p.name, role: p.role, avatarColor: p.avatarColor };
}

function budgetDto(cents: number, notifyThresholdPercent: number): Json {
  return { monthlyBudget: centsToEuros(cents), currency: '€', notifyThresholdPercent };
}
