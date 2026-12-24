import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eurosToCents, centsToEuros, formatEuro } from '../../worker/core/money.ts';
import { localParts, isIsoDate, isHhMm } from '../../worker/core/dates.ts';
import { parseAmount, parseQuickEntry, normalizeText } from '../../worker/core/parse.ts';
import { buildMonthlyReport } from '../../worker/core/report.ts';
import type { Category, Expense, Partner } from '../../worker/core/types.ts';

const CATS: Category[] = [
  { id: 'groceries', name: 'Groceries & Supermarket', nameFa: 'سوپرمارکت و خواربار', icon: '🛒', color: '#10b981',
    keywords: ['سوپر', 'شیر', 'نان', 'groceries', 'milk'] },
  { id: 'transport', name: 'Transport & Fuel', nameFa: 'حمل‌ونقل و بنزین', icon: '🚗', color: '#3b82f6',
    keywords: ['بنزین', 'taxi', 'fuel'] },
  { id: 'food_dining', name: 'Dining & Cafes', nameFa: 'رستوران و کافه', icon: '🍽️', color: '#ec4899',
    keywords: ['کافه', 'coffee', 'شیر'] },
  { id: 'other', name: 'General Household', nameFa: 'سایر مخارج خانه', icon: '📦', color: '#64748b',
    keywords: ['سایر', 'other'] },
];

const PARTNERS: Partner[] = [
  { id: 'p1', name: 'Reza', telegramChatId: '81575641' },
  { id: 'p2', name: 'Mozhdeh', telegramChatId: '227931649' },
];

function exp(partial: Partial<Expense> & Pick<Expense, 'id' | 'amountCents' | 'date' | 'paidBy'>): Expense {
  return {
    categoryId: 'other', description: '', time: null, createdAt: 0, deletedAt: null, ...partial,
  };
}

// ---- money ----

test('eurosToCents handles float noise', () => {
  assert.equal(eurosToCents(0.1 + 0.2), 30);
  assert.equal(eurosToCents(12.5), 1250);
  assert.equal(eurosToCents(1.005), 101); // 1.005 is 1.00499... in float; EPSILON nudge rounds up
  assert.throws(() => eurosToCents(Number.NaN));
});

test('centsToEuros and formatEuro', () => {
  assert.equal(centsToEuros(1250), 12.5);
  assert.equal(formatEuro(1250), '€12.50');
  assert.equal(formatEuro(123456), '€1,234.56');
  assert.equal(formatEuro(-5), '-€0.05');
});

// ---- dates ----

test('localParts converts UTC instant to household timezone', () => {
  // 2026-06-30T23:30:00Z is already 2026-07-01 02:30 in Helsinki (UTC+3 in summer)
  const p = localParts(Date.UTC(2026, 5, 30, 23, 30), 'Europe/Helsinki');
  assert.equal(p.date, '2026-07-01');
  assert.equal(p.time, '02:30');
  assert.equal(p.yearMonth, '2026-07');
});

test('isIsoDate rejects impossible dates', () => {
  assert.equal(isIsoDate('2026-02-28'), true);
  assert.equal(isIsoDate('2026-02-30'), false);
  assert.equal(isIsoDate('26-02-28'), false);
  assert.equal(isHhMm('23:59'), true);
  assert.equal(isHhMm('24:00'), false);
});

// ---- parsing ----

test('normalizeText folds Arabic letters, Persian digits and ZWNJ', () => {
  assert.equal(normalizeText('ك ي ۱۲'), 'ک ی 12');
  assert.equal(normalizeText('سوپر\u200cمارکت'), 'سوپر مارکت');
});

test('parseAmount handles decimals, commas, currency and Persian digits', () => {
  assert.equal(parseAmount('12.50'), 12.5);
  assert.equal(parseAmount('45,50'), 45.5);
  assert.equal(parseAmount('€120'), 120);
  assert.equal(parseAmount('۱۲۵.۵۰'), 125.5);
  assert.equal(parseAmount('1,234.50'), 1234.5);
  assert.equal(parseAmount('abc'), null);
  assert.equal(parseAmount('0'), null);
});

test('quick entry: amount, category by keyword, description', () => {
  const r = parseQuickEntry('45.50 سوپرمارکت شیر و پنیر', CATS);
  assert.ok(r);
  assert.equal(r.amount, 45.5);
  assert.equal(r.categoryId, 'groceries');
});

test('quick entry: first matching category wins (old code took the last)', () => {
  // "شیر" matches groceries (first) and food_dining; groceries must win
  const r = parseQuickEntry('10 شیر', CATS);
  assert.equal(r?.categoryId, 'groceries');
});

test('quick entry: falls back to "other" when no keyword matches', () => {
  const r = parseQuickEntry('12 ابزار', CATS);
  assert.equal(r?.categoryId, 'other');
  assert.equal(r?.amount, 12);
  assert.equal(r?.description, 'ابزار');
});

test('quick entry: a bare number with no text is rejected (same as old bot)', () => {
  assert.equal(parseQuickEntry('12', CATS), null);
});

test('quick entry: returns null when no amount', () => {
  assert.equal(parseQuickEntry('سلام دوست', CATS), null);
});

test('quick entry: English keyword and Persian digits', () => {
  const r = parseQuickEntry('۶۰ بنزین', CATS);
  assert.equal(r?.amount, 60);
  assert.equal(r?.categoryId, 'transport');
});

// ---- report ----

test('monthly report: totals, budget, breakdowns, ignores other months and deleted rows', () => {
  const expenses: Expense[] = [
    exp({ id: 'a', amountCents: 4550, categoryId: 'groceries', date: '2026-07-02', time: '10:00', paidBy: 'p1', createdAt: 1 }),
    exp({ id: 'b', amountCents: 1200, categoryId: 'transport', date: '2026-07-05', time: '08:00', paidBy: 'p2', createdAt: 2 }),
    exp({ id: 'c', amountCents: 800, categoryId: 'groceries', date: '2026-06-30', paidBy: 'p1', createdAt: 3 }),
    exp({ id: 'd', amountCents: 9999, categoryId: 'groceries', date: '2026-07-06', paidBy: 'p1', createdAt: 4, deletedAt: 99 }),
  ];
  const r = buildMonthlyReport({
    yearMonth: '2026-07', expenses, categories: CATS, partners: PARTNERS, budgetCents: 110000,
  });

  assert.equal(r.totalCents, 5750);
  assert.equal(r.expenseCount, 2);
  assert.equal(r.budgetRemainingCents, 104250);
  assert.equal(r.budgetUsedPercent, 5);
  assert.deepEqual(r.categories.map((c) => [c.id, c.totalCents, c.percentage]), [
    ['groceries', 4550, 79],
    ['transport', 1200, 21],
  ]);
  assert.deepEqual(r.partners.map((p) => [p.name, p.totalCents]), [
    ['Reza', 4550],
    ['Mozhdeh', 1200],
  ]);
  assert.deepEqual(r.recent.map((e) => e.id), ['b', 'a']); // newest first
});

test('monthly report: empty month and zero budget do not divide by zero', () => {
  const r = buildMonthlyReport({
    yearMonth: '2026-01', expenses: [], categories: CATS, partners: PARTNERS, budgetCents: 0,
  });
  assert.equal(r.totalCents, 0);
  assert.equal(r.budgetUsedPercent, 0);
  assert.equal(r.budgetRemainingCents, 0);
  assert.deepEqual(r.categories, []);
  assert.deepEqual(r.recent, []);
});

test('monthly report: unknown partner id is labelled Unknown', () => {
  const r = buildMonthlyReport({
    yearMonth: '2026-07',
    expenses: [exp({ id: 'x', amountCents: 100, date: '2026-07-01', paidBy: 'ghost' })],
    categories: CATS, partners: PARTNERS, budgetCents: 1000,
  });
  assert.equal(r.partners[0].name, 'Unknown');
});
