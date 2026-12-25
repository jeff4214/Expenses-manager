// Bot replies in Persian, HTML formatted, with the same wording as the old bot.
// The add-expense button wizard (conversation_state) is ported in a later step.

import { loadCategories, loadPartners, partnerByChatId, insertExpense, listExpensesForMonth, budgetCents } from './adapters/d1.ts';
import { buildMonthlyReport } from './core/report.ts';
import { parseQuickEntry, normalizeText } from './core/parse.ts';
import { eurosToCents } from './core/money.ts';
import { localParts } from './core/dates.ts';
import { sendMessage } from './telegram.ts';
import type { Env } from './env.ts';
import type { Category, Expense, MonthlyReport, Partner } from './core/types.ts';

const APP_URL = 'https://family-expenses.jafari-reza70.workers.dev';
const SEP = '━━━━━━━━━━━━━━━━━━━━';
const FA_MONTHS = ['ژانویه', 'فوریه', 'مارس', 'آوریل', 'مه', 'ژوئن', 'ژوئیه', 'اوت', 'سپتامبر', 'اکتبر', 'نوامبر', 'دسامبر'];

// Reply keyboard shown with every reply. Labels are matched after normalizeText, so emoji and ZWNJ do not matter.
const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: '➕ ثبت هزینه جدید' }, { text: '📊 گزارش ماهانه' }],
    [{ text: '📜 آخرین هزینه‌ها' }, { text: '💰 وضعیت بودجه' }],
    [{ text: '👥 سهم خرج‌ها' }, { text: '📱 داشبورد آنلاین' }],
    [{ text: '❓ راهنمای ربات' }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};

type Action = 'help' | 'report' | 'history' | 'budget' | 'split' | 'dashboard' | 'new';

const ACTION_LABELS: [string, Action][] = [
  ['/start', 'help'],
  ['/help', 'help'],
  ['❓ راهنمای ربات', 'help'],
  ['/report', 'report'],
  ['📊 گزارش ماهانه', 'report'],
  ['📜 آخرین هزینه‌ها', 'history'],
  ['💰 وضعیت بودجه', 'budget'],
  ['👥 سهم خرج‌ها', 'split'],
  ['📱 داشبورد آنلاین', 'dashboard'],
  ['➕ ثبت هزینه جدید', 'new'],
];
const ACTIONS = new Map<string, Action>(ACTION_LABELS.map(([label, action]) => [normalizeText(label), action]));

export async function handleMessage(env: Env, chatId: string, text: string, nowMs: number): Promise<void> {
  const reply = await replyFor(env, chatId, text.trim(), nowMs);
  await sendMessage(env.TELEGRAM_BOT_TOKEN, chatId, reply, MAIN_KEYBOARD);
}

async function replyFor(env: Env, chatId: string, text: string, nowMs: number): Promise<string> {
  const partner = await partnerByChatId(env.DB, chatId);
  if (!partner) {
    // Unknown chats get one refusal and nothing is written.
    return 'این چت برای ربات مخارج خانواده ثبت نشده است.';
  }

  const action = ACTIONS.get(normalizeText(text));
  const { yearMonth, date, time } = localParts(nowMs, env.APP_TIMEZONE);

  switch (action) {
    case 'help':
      return helpText(partner);
    case 'report':
    case 'split':
      return formatReport(await buildReport(env, yearMonth));
    case 'budget':
      return formatBudget(await buildReport(env, yearMonth));
    case 'history': {
      const [report, categories, partners] = await Promise.all([
        buildReport(env, yearMonth),
        loadCategories(env.DB),
        loadPartners(env.DB),
      ]);
      return formatHistory(report.recent, categories, partners);
    }
    case 'dashboard':
      return `📱 <b>داشبورد آنلاین:</b>\n${APP_URL}`;
    case 'new':
      return 'برای ثبت سریع، مبلغ و توضیح را در یک پیام بفرستید:\n<code>۴۵٫۵۰ سوپرمارکت شیر و نان</code>';
  }

  // Anything else is a quick entry, e.g. "45.50 supermarket milk" or "۴۵٫۵۰ سوپرمارکت".
  const categories = await loadCategories(env.DB);
  const parsed = parseQuickEntry(text.replace(/٫/g, '.'), categories);
  if (!parsed) {
    return 'مبلغ و توضیح را بفرستید، مثلاً:\n<code>۴۵٫۵۰ سوپرمارکت</code>\nیا /help را بزنید.';
  }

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

  let msg = `✅ <b>هزینه با موفقیت در سیستم ثبت شد!</b>\n${SEP}\n`;
  msg += `💵 <b>مبلغ:</b> ${faMoney(amountCents)}\n`;
  msg += `🏷️ <b>دسته‌بندی:</b> ${category?.icon ?? '🛒'} ${esc(category?.nameFa ?? parsed.categoryId)}\n`;
  if (parsed.description) msg += `📝 <b>توضیحات:</b> ${esc(parsed.description)}\n`;
  msg += `👤 <b>پرداخت‌کننده:</b> <b>${esc(partner.name)}</b>\n`;
  msg += `📅 <b>تاریخ:</b> ${dateLabel(date)} (ساعت ${fa(time)})\n`;
  msg += `${SEP}\n🔄 در پایگاه داده ذخیره و در گزارش ماهانه لحاظ شد.`;
  return msg;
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
  let msg = `📊 <b>گزارش مخارج ماهانه خانواده (${monthLabel(r.yearMonth)})</b>\n${SEP}\n`;
  msg += `💰 <b>کل هزینه‌های این ماه:</b> ${faMoney(r.totalCents)}\n`;
  msg += `🎯 <b>سقف بودجه ماهانه:</b> ${faMoney(r.budgetCents)}\n`;
  msg += `💳 <b>باقیمانده بودجه:</b> ${faMoney(r.budgetRemainingCents)}\n`;
  msg += `📈 <b>درصد مصرف شده:</b> ${fa(r.budgetUsedPercent)}٪\n`;
  msg += `${bar(r.budgetUsedPercent)}\n`;
  msg += `🔢 <b>تعداد خریدها:</b> ${fa(r.expenseCount)} مورد\n\n`;

  msg += `📁 <b>تفکیک دسته‌بندی‌ها:</b>\n`;
  if (r.categories.length === 0) {
    msg += `هنوز هزینه‌ای در این ماه ثبت نشده است.\n`;
  } else {
    for (const c of r.categories) {
      msg += `${c.icon} <b>${esc(c.nameFa)}:</b> ${faMoney(c.totalCents)} (${fa(c.percentage)}٪)\n`;
    }
  }

  msg += `\n👥 <b>تفکیک پرداخت همسران:</b>\n`;
  if (r.partners.length === 0) {
    msg += `موردی ثبت نشده است.\n`;
  } else {
    for (const p of r.partners) {
      msg += `👤 <b>${esc(p.name)}:</b> ${faMoney(p.totalCents)} (${fa(p.percentage)}٪)\n`;
    }
  }

  msg += `${SEP}\n💡 <b>وضعیت:</b> همگام‌سازی لحظه‌ای با داشبورد برقرار است.`;
  return msg;
}

function formatBudget(r: MonthlyReport): string {
  let msg = `💰 <b>وضعیت بودجه و تراز مالی خانواده</b>\n${SEP}\n`;
  msg += `🎯 <b>بودجه ماه (${monthLabel(r.yearMonth)}):</b> ${faMoney(r.budgetCents)}\n`;
  msg += `💸 <b>هزینه شده تا الان:</b> ${faMoney(r.totalCents)}\n`;
  msg += `✅ <b>باقیمانده تا پایان ماه:</b> ${faMoney(r.budgetRemainingCents)}\n\n`;

  if (r.budgetUsedPercent >= 90) {
    msg += `⚠️ <b>هشدار:</b> شما بیش از ۹۰٪ از بودجه ماهانه را مصرف کرده‌اید!\n`;
  } else if (r.budgetUsedPercent >= 75) {
    msg += `🔔 <b>توجه:</b> ۷۵٪ بودجه ماهانه مصرف شده است.\n`;
  } else {
    msg += `👌 <b>وضعیت مطلوب:</b> بودجه در وضعیت کنترل شده است.\n`;
  }

  msg += `\n👥 <b>سهم همسران در خریدهای این ماه:</b>\n`;
  for (const p of r.partners) {
    msg += `• ${esc(p.name)}: ${faMoney(p.totalCents)} (${fa(p.percentage)}٪)\n`;
  }
  return msg;
}

function formatHistory(recent: Expense[], categories: Category[], partners: Partner[]): string {
  if (recent.length === 0) {
    return '📜 <b>هنوز هیچ هزینه‌ای در سامانه ثبت نشده است!</b>\nبرای ثبت اولین خرید، مبلغ و توضیح را بفرستید.';
  }
  const catById = new Map(categories.map((c) => [c.id, c]));
  const nameById = new Map(partners.map((p) => [p.id, p.name]));

  let msg = `📜 <b>آخرین هزینه‌های ثبت شده خانواده:</b>\n${SEP}\n\n`;
  recent.slice(0, 7).forEach((e, i) => {
    const c = catById.get(e.categoryId);
    msg += `${fa(i + 1)}. ${c?.icon ?? '🛒'} <b>${faMoney(e.amountCents)}</b>\n`;
    msg += `   🏷️ ${esc(c?.nameFa ?? e.categoryId)}\n`;
    if (e.description) msg += `   📝 ${esc(e.description)}\n`;
    msg += `   👤 پرداخت: <b>${esc(nameById.get(e.paidBy) ?? 'نامشخص')}</b> | 📅 ${dateLabel(e.date)}`;
    msg += e.time ? ` (${fa(e.time)})\n\n` : `\n\n`;
  });
  msg += `${SEP}\nبرای ثبت مورد جدید، از دکمه‌های زیر استفاده کنید:`;
  return msg;
}

function helpText(partner: Partner): string {
  return [
    `سلام <b>${esc(partner.name)}</b> عزیز! خوش آمدید 🏡💳`,
    '',
    'این ربات برای ثبت مخارج مشترک خانواده به یورو (€) است.',
    '',
    '<b>ثبت سریع:</b> مبلغ و توضیح را در یک پیام بفرستید:',
    '<code>۴۵٫۵۰ سوپرمارکت شیر و نان</code>',
    '<code>۶۰ بنزین</code>',
    '',
    'از دکمه‌های زیر هم برای گزارش، آخرین هزینه‌ها و وضعیت بودجه استفاده کنید.',
  ].join('\n');
}

// ---- Formatting helpers (Persian digits, euro amounts, dates) ----

/** Converts ASCII digits to Persian digits. */
function fa(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

/** Formats integer cents as Persian digits with the euro label, e.g. 125050 -> "۱,۲۵۰.۵۰ یورو (€)". */
function faMoney(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100).toLocaleString('en-US');
  const frac = abs % 100;
  const num = frac === 0 ? whole : `${whole}.${String(frac).padStart(2, '0')}`;
  return `${fa(sign + num)} یورو (€)`;
}

/** Month label such as "دسامبر ۲۰۲۶" from YYYY-MM. */
function monthLabel(yearMonth: string): string {
  const [year, month] = yearMonth.split('-').map(Number);
  return `${FA_MONTHS[month - 1]} ${fa(year)}`;
}

/** Short Persian date such as "۲۵ دسامبر ۲۰۲۶" from YYYY-MM-DD. */
function dateLabel(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number);
  return `${fa(day)} ${FA_MONTHS[month - 1]} ${fa(year)}`;
}

/** Ten-block progress bar, filled up to the used percentage (capped at 100). */
function bar(percent: number): string {
  const filled = Math.max(0, Math.min(10, Math.floor(Math.min(percent, 100) / 10)));
  return '█'.repeat(filled) + '░'.repeat(10 - filled);
}

/** Escapes text for Telegram HTML parse mode. */
function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
