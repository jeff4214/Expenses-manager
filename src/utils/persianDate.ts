export const GREGORIAN_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

export const PERSIAN_MONTHS_NAMES = [
  'ژانویه',
  'فوریه',
  'مارس',
  'آوریل',
  'مه',
  'ژوئن',
  'ژوئیه',
  'اوت',
  'سپتامبر',
  'اکتبر',
  'نوامبر',
  'دسامبر',
];

/**
 * Converts English digits to Persian digits for display in Telegram bot
 */
export function toPersianDigits(value: string | number): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  const persianDigits = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹'];
  return str.replace(/[0-9]/g, (w) => persianDigits[+w]);
}

/**
 * Parses Persian & Arabic digits back to standard ASCII digits
 */
export function parsePersianDigits(value: string): string {
  if (!value) return '';
  return value
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632));
}

/**
 * Parses numeric amount from text string, handling Euro, commas, decimals, Persian digits
 * e.g. "12.50", "45,50", "€120", "۱۲۵.۵۰ یورو"
 */
export function parseAmount(input: string | number): number {
  if (typeof input === 'number') return input;
  if (!input) return 0;
  const normalized = parsePersianDigits(String(input));
  // Replace comma with dot if used as decimal separator (European style e.g. 14,50)
  // or clean non-numeric
  let cleaned = normalized.replace(/[^\d.,]/g, '');
  if (cleaned.includes(',') && !cleaned.includes('.')) {
    cleaned = cleaned.replace(',', '.');
  } else {
    cleaned = cleaned.replace(/,/g, '');
  }
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Formats monetary amounts in Euro (€)
 */
export function formatCurrency(
  amount: number,
  currency: string = '€',
  forTelegram = false
): string {
  const safeAmount = Number(amount) || 0;
  const isWhole = Number.isInteger(safeAmount);
  const formatted = new Intl.NumberFormat('en-IE', {
    minimumFractionDigits: isWhole ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);

  if (forTelegram) {
    return `${toPersianDigits(formatted)} یورو (€)`;
  }

  return `€${formatted}`;
}

/**
 * Returns Gregorian date breakdown for reports and display
 */
export function getGregorianDateParts(dateInput: Date | string = new Date()): {
  year: number;
  month: number; // 1-12
  day: number;
  monthName: string;
  monthNameFa: string;
  weekday: string;
  formatted: string;
  yearMonthKey: string;
} {
  const date = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const safeDate = isNaN(date.getTime()) ? new Date() : date;

  const year = safeDate.getFullYear();
  const month = safeDate.getMonth() + 1;
  const day = safeDate.getDate();
  const monthName = GREGORIAN_MONTHS[month - 1];
  const monthNameFa = PERSIAN_MONTHS_NAMES[month - 1];

  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(safeDate);
  const formatted = `${weekday}, ${monthName} ${day}, ${year}`;
  const yearMonthKey = `${year}-${String(month).padStart(2, '0')}`;

  return {
    year,
    month,
    day,
    monthName,
    monthNameFa,
    weekday,
    formatted,
    yearMonthKey,
  };
}

/**
 * Returns today's ISO date string (YYYY-MM-DD)
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getCurrentTimeStr(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

export const DEFAULT_CATEGORIES = [
  {
    id: 'groceries',
    name: 'Groceries & Supermarket',
    nameFa: 'سوپرمارکت و خواربار',
    icon: '🛒',
    color: '#10b981', // emerald
    keywords: ['سوپر', 'سوپرمارکت', 'خواربار', 'لبنیات', 'شیر', 'ماست', 'پنیر', 'گوشت', 'مرغ', 'برنج', 'روغن', 'نان', 'groceries', 'market', 'food', 'milk', 'bread'],
  },
  {
    id: 'fruits',
    name: 'Fruits & Vegetables',
    nameFa: 'میوه و سبزیجات',
    icon: '🍎',
    color: '#f59e0b', // amber
    keywords: ['میوه', 'سبزی', 'سیب', 'گوجه', 'خیار', 'پیاز', 'سیب‌زمینی', 'تره‌بار', 'موز', 'پرتقال', 'fruits', 'veg', 'apples', 'banana'],
  },
  {
    id: 'housing',
    name: 'Housing & Utilities',
    nameFa: 'مسکن و قبوض',
    icon: '🏠',
    color: '#6366f1', // indigo
    keywords: ['اجاره', 'قبض', 'آب', 'برق', 'گاز', 'شارژ', 'اینترنت', 'ساختمان', 'تعمیرات', 'rent', 'wifi', 'electricity', 'water', 'gas', 'bill'],
  },
  {
    id: 'transport',
    name: 'Transport & Fuel',
    nameFa: 'حمل‌ونقل و بنزین',
    icon: '🚗',
    color: '#3b82f6', // blue
    keywords: ['بنزین', 'اسنپ', 'تپسی', 'تاکسی', 'مترو', 'اتوبوس', 'ماشین', 'روغن ماشین', 'مکانیک', 'پارکینگ', 'fuel', 'gasoline', 'metro', 'bus', 'train', 'uber', 'taxi', 'parking'],
  },
  {
    id: 'food_dining',
    name: 'Dining & Cafes',
    nameFa: 'رستوران و کافه',
    icon: '🍽️',
    color: '#ec4899', // pink
    keywords: ['رستوران', 'کافه', 'قهوه', 'فست‌فود', 'پیتزا', 'ساندویچ', 'شام', 'ناهار', 'اسنپ‌فود', 'coffee', 'cafe', 'restaurant', 'dinner', 'lunch', 'pizza', 'takeout'],
  },
  {
    id: 'health',
    name: 'Health & Pharmacy',
    nameFa: 'دارو و درمان',
    icon: '💊',
    color: '#ef4444', // red
    keywords: ['دارو', 'داروخانه', 'دکتر', 'پزشک', 'ویزیت', 'دندانپزشکی', 'آزمایش', 'بیمارستان', 'pharmacy', 'doctor', 'medicine', 'dentist', 'clinic'],
  },
  {
    id: 'personal',
    name: 'Clothing & Personal',
    nameFa: 'پوشاک و شخصی',
    icon: '👕',
    color: '#8b5cf6', // purple
    keywords: ['لباس', 'کفش', 'شلوار', 'کیف', 'آرایشگاه', 'بهداشتی', 'شامپو', 'پوشاک', 'clothes', 'shoes', 'barber', 'haircut'],
  },
  {
    id: 'entertainment',
    name: 'Leisure & Travel',
    nameFa: 'تفریح و سفر',
    icon: '🎁',
    color: '#14b8a6', // teal
    keywords: ['سینما', 'سفر', 'هدیه', 'کادو', 'بازی', 'کتاب', 'گردش', 'استخر', 'تئاتر', 'cinema', 'travel', 'gift', 'books', 'movies'],
  },
  {
    id: 'other',
    name: 'General Household',
    nameFa: 'سایر مخارج خانه',
    icon: '📦',
    color: '#64748b', // slate
    keywords: ['سایر', 'متفرقه', 'دیگر', 'خرج', 'other', 'general'],
  },
];
