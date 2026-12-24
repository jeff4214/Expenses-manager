// Pure domain types. No imports from Cloudflare, Telegram, or the database.

export interface Partner {
  id: string;
  name: string;
  telegramChatId: string | null;
}

export interface Category {
  id: string;
  name: string;
  nameFa: string;
  icon: string;
  color: string;
  keywords: string[];
}

export interface Expense {
  id: string;
  amountCents: number;
  categoryId: string;
  description: string;
  date: string; // YYYY-MM-DD in household timezone
  time: string | null; // HH:mm
  paidBy: string; // partner id
  createdAt: number; // unix ms
  deletedAt: number | null;
}

export interface CategorySpend {
  id: string;
  name: string;
  nameFa: string;
  icon: string;
  color: string;
  totalCents: number;
  percentage: number;
  count: number;
}

export interface PartnerSpend {
  partnerId: string;
  name: string;
  totalCents: number;
  percentage: number;
  count: number;
}

export interface MonthlyReport {
  yearMonth: string; // YYYY-MM
  totalCents: number;
  budgetCents: number;
  budgetRemainingCents: number;
  budgetUsedPercent: number;
  expenseCount: number;
  categories: CategorySpend[];
  partners: PartnerSpend[];
  recent: Expense[]; // newest first, max 10
}
