// Bot replies in Persian, HTML formatted, with the same wording as the old bot.
// Add-expense wizard: amount, category, description, payer, then save. State lives in conversation_state.

import {
  loadCategories,
  loadPartners,
  partnerByChatId,
  insertExpense,
  listExpensesForMonth,
  budgetCents,
  updateExpensePayer,
  softDeleteExpense,
  getConversation,
  setConversation,
  clearConversation,
  type Conversation,
  type WizardDraft,
} from './adapters/d1.ts';
import { buildMonthlyReport } from './core/report.ts';
import { parseQuickEntry, parseAmount, normalizeText } from './core/parse.ts';
import { eurosToCents } from './core/money.ts';
import { localParts } from './core/dates.ts';
import { sendMessage, answerCallbackQuery, type TelegramCallbackQuery } from './telegram.ts';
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

const AMOUNT_PRESETS = [10, 20, 50, 100];

interface Reply {
  text: string;
  markup?: unknown;
}

interface Button {
  text: string;
  data: string;
}

export async function handleMessage(env: Env, chatId: string, text: string, nowMs: number): Promise<void> {
  const reply = await replyFor(env, chatId, text.trim(), nowMs);
  await sendMessage(env.TELEGRAM_BOT_TOKEN, chatId, reply.text, reply.markup ?? MAIN_KEYBOARD);
}

/** Handles a tap on an inline button. Only registered household chats are served. */
export async function handleCallback(env: Env, query: TelegramCallbackQuery, nowMs: number): Promise<void> {
  const token = env.TELEGRAM_BOT_TOKEN;
  const chatId = query.message ? String(query.message.chat.id) : null;
  const partner = chatId ? await partnerByChatId(env.DB, chatId) : null;
  // Always answer, or Telegram keeps the button spinning.
  await answerCallbackQuery(token, query.id);
  if (!chatId || !partner) return;

  const reply = await callbackReply(env, chatId, partner, query.data ?? '', nowMs);
  if (reply) await sendMessage(token, chatId, reply.text, reply.markup ?? MAIN_KEYBOARD);
}

async function replyFor(env: Env, chatId: string, text: string, nowMs: number): Promise<Reply> {
  const partner = await partnerByChatId(env.DB, chatId);
  if (!partner) {
    // Unknown chats get one refusal and nothing is written.
    return { text: 'این چت برای ربات مخارج خانواده ثبت نشده است.' };
  }

  // A menu button always cancels a wizard in progress, then runs its action.
  const action = ACTIONS.get(normalizeText(text));
  if (action) {
    await clearConversation(env.DB, chatId);
    return runAction(env, chatId, action, nowMs);
  }

  const conv = await getConversation(env.DB, chatId);
  if (conv) return wizardText(env, chatId, conv, text, nowMs);

  return quickEntry(env, chatId, partner, text, nowMs);
}

async function runAction(env: Env, chatId: string, action: Action, nowMs: number): Promise<Reply> {
  const { yearMonth } = localParts(nowMs, env.APP_TIMEZONE);
  switch (action) {
    case 'help': {
      const partner = await partnerByChatId(env.DB, chatId);
      return { text: helpText(partner?.name ?? '') };
    }
    case 'report':
    case 'split':
      return { text: formatReport(await buildReport(env, yearMonth)) };
    case 'budget':
      return { text: formatBudget(await buildReport(env, yearMonth)) };
    case 'history': {
      const [report, categories, partners] = await Promise.all([
        buildReport(env, yearMonth),
        loadCategories(env.DB),
        loadPartners(env.DB),
      ]);
      return { text: formatHistory(report.recent, categories, partners) };
    }
    case 'dashboard':
      return { text: `📱 <b>داشبورد آنلاین:</b>\n${APP_URL}` };
    case 'new':
      await setConversation(env.DB, chatId, 'awaiting_amount', {}, nowMs);
      return { text: AMOUNT_PROMPT, markup: inline(amountRows()) };
  }
}

// ---- Wizard steps ----

const AMOUNT_PROMPT =
  `➕ <b>ثبت هزینه جدید (واحد پول: یورو €)</b>\n\n` +
  `لطفاً مبلغ هزینه را به عدد وارد کنید:\n(مثال: 45.50 یا 25 یا ۱۲۰.۵۰)\n` +
  `یا یکی از مبالغ متداول زیر را انتخاب کنید:`;

/** Routes free text to the wizard step the chat is on. */
async function wizardText(env: Env, chatId: string, conv: Conversation, text: string, nowMs: number): Promise<Reply> {
  switch (conv.step) {
    case 'awaiting_amount': {
      const euros = parseAmount(text);
      if (euros === null) {
        return { text: 'مبلغ معتبر نیست. یک عدد مثل ۴۵٫۵۰ بفرستید یا از دکمه‌ها استفاده کنید.', markup: inline(amountRows()) };
      }
      return setAmount(env, chatId, conv, euros, nowMs);
    }
    case 'awaiting_category':
      return { text: 'لطفاً دسته‌بندی را از دکمه‌ها انتخاب کنید:', markup: await categoryMarkup(env) };
    case 'awaiting_description':
      return setDescription(env, chatId, conv, text.slice(0, 200), nowMs);
    case 'awaiting_spender':
      return { text: 'لطفاً پرداخت‌کننده را از دکمه‌ها انتخاب کنید:', markup: await spenderMarkup(env) };
  }
}

/** Handles a tap on an inline button. Returns null when there is nothing to say back. */
async function callbackReply(env: Env, chatId: string, partner: Partner, data: string, nowMs: number): Promise<Reply | null> {
  if (data === 'cancel') {
    await clearConversation(env.DB, chatId);
    return { text: '❌ ثبت هزینه لغو شد.' };
  }

  const [kind, a, b] = data.split(':');
  const conv = await getConversation(env.DB, chatId);

  if (kind === 'flip' && a && b) {
    const ok = await updateExpensePayer(env.DB, a, b, nowMs);
    if (!ok) return { text: 'این هزینه پیدا نشد یا حذف شده است.' };
    const name = (await loadPartners(env.DB)).find((p) => p.id === b)?.name ?? b;
    return { text: `🔄 پرداخت‌کننده به <b>${esc(name)}</b> تغییر کرد.` };
  }
  if (kind === 'del' && a) {
    const ok = await softDeleteExpense(env.DB, a, nowMs);
    return { text: ok ? '🗑️ هزینه حذف شد.' : 'این هزینه پیدا نشد یا قبلاً حذف شده است.' };
  }

  if (!conv) return staleReply();

  if (kind === 'amt' && a && conv.step === 'awaiting_amount') {
    const euros = Number(a);
    if (!Number.isFinite(euros) || euros <= 0) return staleReply();
    return setAmount(env, chatId, conv, euros, nowMs);
  }
  if (kind === 'cat' && a && conv.step === 'awaiting_category') {
    return setCategory(env, chatId, conv, a, nowMs);
  }
  if (data === 'skip' && conv.step === 'awaiting_description') {
    return setDescription(env, chatId, conv, '', nowMs);
  }
  if (kind === 'pay' && a && conv.step === 'awaiting_spender') {
    return saveWizardExpense(env, chatId, conv, a, nowMs);
  }
  return staleReply();
}

async function setAmount(env: Env, chatId: string, conv: Conversation, euros: number, nowMs: number): Promise<Reply> {
  const amountCents = eurosToCents(euros);
  await setConversation(env.DB, chatId, 'awaiting_category', { ...conv.draft, amountCents }, nowMs);
  return {
    text: `✅ <b>مبلغ: ${faMoney(amountCents)}</b>\n\nلطفاً دسته‌بندی این خرید را انتخاب کنید:`,
    markup: await categoryMarkup(env),
  };
}

async function setCategory(env: Env, chatId: string, conv: Conversation, categoryId: string, nowMs: number): Promise<Reply> {
  const categories = await loadCategories(env.DB);
  const category = categories.find((c) => c.id === categoryId);
  if (!category) return staleReply();
  await setConversation(env.DB, chatId, 'awaiting_description', { ...conv.draft, categoryId }, nowMs);
  return {
    text: `🏷️ <b>دسته‌بندی:</b> ${category.icon} ${esc(category.nameFa)}\n\n📝 توضیحات این خرید را بنویسید (اختیاری):`,
    markup: inline([[{ text: '⏭️ بدون توضیح', data: 'skip' }], CANCEL_ROW]),
  };
}

async function setDescription(env: Env, chatId: string, conv: Conversation, description: string, nowMs: number): Promise<Reply> {
  await setConversation(env.DB, chatId, 'awaiting_spender', { ...conv.draft, description }, nowMs);
  return { text: '👤 چه کسی این خرید را پرداخت کرد؟', markup: await spenderMarkup(env) };
}

async function saveWizardExpense(env: Env, chatId: string, conv: Conversation, paidBy: string, nowMs: number): Promise<Reply> {
  const draft: WizardDraft = conv.draft;
  if (draft.amountCents === undefined || !draft.categoryId) {
    await clearConversation(env.DB, chatId);
    return staleReply();
  }
  const { date, time } = localParts(nowMs, env.APP_TIMEZONE);
  const id = await insertExpense(
    env.DB,
    {
      amountCents: draft.amountCents,
      categoryId: draft.categoryId,
      description: draft.description ?? '',
      date,
      time,
      paidBy,
      createdVia: 'telegram',
      createdByChatId: chatId,
    },
    nowMs,
  );
  await clearConversation(env.DB, chatId);
  return savedReply(env, { id, amountCents: draft.amountCents, categoryId: draft.categoryId, description: draft.description ?? '', paidBy, date, time });
}

// ---- Quick entry ----

async function quickEntry(env: Env, chatId: string, partner: Partner, text: string, nowMs: number): Promise<Reply> {
  const categories = await loadCategories(env.DB);
  const parsed = parseQuickEntry(text.replace(/٫/g, '.'), categories);
  if (!parsed) {
    return { text: 'مبلغ و توضیح را بفرستید، مثلاً:\n<code>۴۵٫۵۰ سوپرمارکت</code>\nیا /help را بزنید.' };
  }
  const { date, time } = localParts(nowMs, env.APP_TIMEZONE);
  const amountCents = eurosToCents(parsed.amount);
  const id = await insertExpense(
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
  return savedReply(env, { id, amountCents, categoryId: parsed.categoryId, description: parsed.description, paidBy: partner.id, date, time });
}

interface SavedExpense {
  id: string;
  amountCents: number;
  categoryId: string;
  description: string;
  paidBy: string;
  date: string;
  time: string;
}

/** Confirmation for a saved expense, with buttons to change the payer or delete it. */
async function savedReply(env: Env, e: SavedExpense): Promise<Reply> {
  const [categories, partners] = await Promise.all([loadCategories(env.DB), loadPartners(env.DB)]);
  const category = categories.find((c) => c.id === e.categoryId);
  const payer = partners.find((p) => p.id === e.paidBy);
  const other = partners.find((p) => p.id !== e.paidBy);

  let msg = `✅ <b>هزینه با موفقیت در سیستم ثبت شد!</b>\n${SEP}\n`;
  msg += `💵 <b>مبلغ:</b> ${faMoney(e.amountCents)}\n`;
  msg += `🏷️ <b>دسته‌بندی:</b> ${category?.icon ?? '🛒'} ${esc(category?.nameFa ?? e.categoryId)}\n`;
  if (e.description) msg += `📝 <b>توضیحات:</b> ${esc(e.description)}\n`;
  msg += `👤 <b>پرداخت‌کننده:</b> <b>${esc(payer?.name ?? 'نامشخص')}</b>\n`;
  msg += `📅 <b>تاریخ:</b> ${dateLabel(e.date)} (ساعت ${fa(e.time)})\n`;
  msg += `${SEP}\n🔄 در پایگاه داده ذخیره و در گزارش ماهانه لحاظ شد.`;

  const rows: Button[][] = [];
  if (other) rows.push([{ text: `🔄 تغییر پرداخت‌کننده به ${other.name}`, data: `flip:${e.id}:${other.id}` }]);
  rows.push([{ text: '🗑️ حذف این هزینه', data: `del:${e.id}` }]);
  return { text: msg, markup: inline(rows) };
}

// ---- Keyboards ----

const CANCEL_ROW: Button[] = [{ text: '❌ انصراف', data: 'cancel' }];

function amountRows(): Button[][] {
  return [AMOUNT_PRESETS.map((n) => ({ text: `€${n}`, data: `amt:${n}` })), CANCEL_ROW];
}

async function categoryMarkup(env: Env): Promise<unknown> {
  const categories = await loadCategories(env.DB);
  return inline([...pairs(categories.map((c) => ({ text: `${c.icon} ${c.nameFa}`, data: `cat:${c.id}` }))), CANCEL_ROW]);
}

async function spenderMarkup(env: Env): Promise<unknown> {
  const partners = await loadPartners(env.DB);
  return inline([partners.map((p) => ({ text: `👤 ${p.name}`, data: `pay:${p.id}` })), CANCEL_ROW]);
}

/** Splits buttons into rows of two. */
function pairs(buttons: Button[]): Button[][] {
  const rows: Button[][] = [];
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  return rows;
}

function inline(rows: Button[][]): unknown {
  return { inline_keyboard: rows.map((row) => row.map((b) => ({ text: b.text, callback_data: b.data }))) };
}

function staleReply(): Reply {
  return { text: 'این مرحله دیگر معتبر نیست. دوباره از ➕ ثبت هزینه جدید شروع کنید.' };
}

// ---- Reports ----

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

function helpText(name: string): string {
  return [
    `سلام <b>${esc(name)}</b> عزیز! خوش آمدید 🏡💳`,
    '',
    'این ربات برای ثبت مخارج مشترک خانواده به یورو (€) است.',
    '',
    '<b>ثبت سریع:</b> مبلغ و توضیح را در یک پیام بفرستید:',
    '<code>۴۵٫۵۰ سوپرمارکت شیر و نان</code>',
    '<code>۶۰ بنزین</code>',
    '',
    '<b>ثبت با دکمه‌ها:</b> ➕ ثبت هزینه جدید را بزنید و مراحل را دنبال کنید.',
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
