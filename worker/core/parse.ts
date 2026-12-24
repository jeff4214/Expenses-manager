// Parsing for Telegram input: Persian/English digits, amounts, and one-line quick entry.
// Pure: no I/O.

import type { Category } from './types.ts';

/** Normalizes Persian/Arabic letter and digit variants, ZWNJ, and emojis, for matching. */
export function normalizeText(input: string): string {
  if (!input) return '';
  return input
    .replace(/[\u200c\u200b]/g, ' ')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Converts Persian and Arabic digits to ASCII digits. */
export function toAsciiDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

/**
 * Parses an amount such as "12.50", "45,50", "€120", "۱۲۵.۵۰". Returns null if no valid positive amount.
 * A lone comma is treated as a decimal separator; with both present, commas are thousands separators.
 */
export function parseAmount(input: string): number | null {
  const ascii = toAsciiDigits(String(input));
  let cleaned = ascii.replace(/[^\d.,]/g, '');
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }
  const value = parseFloat(cleaned);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export interface QuickParse {
  amount: number; // euros
  categoryId: string;
  description: string;
}

/**
 * One-line quick entry, e.g. "45.50 سوپرمارکت شیر و پنیر", "12 بنزین", "€25 cafe".
 * Picks the first category whose keyword appears in the text (categories in array order).
 * Falls back to the category with id "other", or the first category.
 */
export function parseQuickEntry(text: string, categories: Category[]): QuickParse | null {
  const ascii = toAsciiDigits(text).trim();
  const match = ascii.match(/(\d+(?:[.,]\d+)?)/);
  if (!match) return null;

  const amount = parseAmount(match[1]);
  if (amount === null) return null;

  const rest = normalizeText(ascii.replace(match[0], '')).trim();
  if (!rest && ascii.length < 3) return null;

  const fallback = categories.find((c) => c.id === 'other') ?? categories[0];
  if (!fallback) return null;

  let chosen = fallback;
  outer: for (const cat of categories) {
    for (const kw of cat.keywords) {
      if (rest.includes(kw.toLowerCase())) {
        chosen = cat;
        break outer;
      }
    }
  }

  let description = rest;
  const catLabel = normalizeText(chosen.nameFa || chosen.name);
  if (catLabel && description.includes(catLabel)) {
    description = description.replace(catLabel, '').trim();
  }

  return {
    amount,
    categoryId: chosen.id,
    description: description || catLabel,
  };
}
