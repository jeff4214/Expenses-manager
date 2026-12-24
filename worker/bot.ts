// Bot message handling for the scaffold: /start, /help, /report, quick entry.
// The full button wizard (conversation_state) is ported in a later step.

import { loadCategories, loadPartners, partnerByChatId, insertExpense, listExpensesForMonth, budgetCents } from './adapters/d1.ts';
import { buildMonthlyReport } from './core/report.ts';
import { parseQuickEntry } from './core/parse.ts';
import { eurosToCents, formatEuro } from './core/money.ts';
import { localParts } from './core/dates.ts';
import { sendMessage } from './telegram.ts';
import type { Env } from './env.ts';
import type { MonthlyReport } from './core/types.ts';

const HELP = [
  'Family Expenses bot',
  '',
  'Send an amount and what it was for, in one message:',
  '  45.50 supermarket milk and bread',
  '  60 fuel',
  '',
  'Commands:',
  '  /report  this month so far',
  '  /help    this message',
].join('\n');

export async function handleMessage(env: Env, chatId: string, text: string, nowMs: number): Promise<void> {
  const reply = await replyFor(env, chatId, text.trim(), nowMs);
  await sendMessage(env.TELEGRAM_BOT_TOKEN, chatId, reply);
}

async function replyFor(env: Env, chatId: string, text: string, nowMs: number): Promise<string> {
  const partner = await partnerByChatId(env.DB, chatId);
  if (!partner) {
    // Unknown chats get one refusal and nothing is written.
    return 'This chat is not registered for the household expenses bot.';
  }

  if (text === '/start' || text === '/help') return HELP;

  const { yearMonth, date, time } = localParts(nowMs, env.APP_TIMEZONE);

  if (text === '/report') {
    const report = await buildReport(env, yearMonth);
    return formatReport(report);
  }

  const categories = await loadCategories(env.DB);
  const parsed = parseQuickEntry(text, categories);
  if (!parsed) return 'Send an amount and a description, for example: 45.50 supermarket. Or /help.';

  const category = categories.find((c) => c.id === parsed.categoryId);
  const amountCents = eurosToCents(parsed.amount);
  await insertExpense(
    env.DB,
    {
      amountCents,
      categoryId: parsed.categoryId,
      description: parsed.description,
      date,
      time,
      paidBy: partner.id,
      createdVia: 'telegram',
      createdByChatId: chatId,
    },
    nowMs,
  );

  return [
    `Saved ${formatEuro(amountCents)} (${category?.name ?? parsed.categoryId})`,
    `Paid by ${partner.name}, ${date} ${time}`,
    parsed.description ? `Note: ${parsed.description}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export async function buildReport(env: Env, yearMonth: string): Promise<MonthlyReport> {
  const [expenses, categories, partners, budget] = await Promise.all([
    listExpensesForMonth(env.DB, yearMonth),
    loadCategories(env.DB),
    loadPartners(env.DB),
    budgetCents(env.DB),
  ]);
  return buildMonthlyReport({ yearMonth, expenses, categories, partners, budgetCents: budget });
}

export function formatReport(r: MonthlyReport): string {
  const lines = [
    `Report ${r.yearMonth}`,
    `Total: ${formatEuro(r.totalCents)} of ${formatEuro(r.budgetCents)} (${r.budgetUsedPercent}%)`,
    `Remaining: ${formatEuro(r.budgetRemainingCents)}`,
    `Expenses: ${r.expenseCount}`,
  ];
  if (r.categories.length) {
    lines.push('', 'By category:');
    for (const c of r.categories) lines.push(`  ${c.name}: ${formatEuro(c.totalCents)} (${c.percentage}%)`);
  }
  if (r.partners.length) {
    lines.push('', 'Paid by:');
    for (const p of r.partners) lines.push(`  ${p.name}: ${formatEuro(p.totalCents)} (${p.percentage}%)`);
  }
  return lines.join('\n');
}
