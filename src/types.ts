export interface Expense {
  id: string;
  amount: number; // In Euro (€)
  category: string; // e.g., 'groceries', 'utilities', etc.
  categoryName: string; // Display name e.g. 'Groceries & Supplies'
  categoryNameFa?: string; // Persian name e.g. 'سوپرمارکت و خواربار'
  description: string;
  date: string; // YYYY-MM-DD (Gregorian)
  time?: string; // HH:mm
  paidBy: string; // Partner name e.g. 'Alex' or 'Jordan'
  createdVia: 'telegram' | 'web' | 'simulation';
  createdAt: number;
}

export interface Category {
  id: string;
  name: string; // English
  nameFa: string; // Persian for Telegram buttons
  icon: string;
  color: string;
  keywords: string[];
}

export interface Partner {
  id: string;
  name: string;
  role: 'partner1' | 'partner2';
  telegramChatId?: string;
  telegramUsername?: string;
  avatarColor: string;
}

export interface BudgetConfig {
  monthlyBudget: number; // e.g. 1500 €
  currency: '€' | 'EUR';
  notifyThresholdPercent: number;
}

export interface TelegramConfig {
  botToken: string;
  botUsername: string;
  webhookUrl: string;
  webhookActive: boolean;
  pollingActive: boolean;
  lastUpdateTimestamp?: number;
  lastErrorMessage?: string;
}

export interface HouseholdData {
  partners: Partner[];
  categories: Category[];
  expenses: Expense[];
  budget: BudgetConfig;
  botConfig: TelegramConfig;
}

export interface CategorySpendSummary {
  id: string;
  name: string;
  nameFa?: string;
  icon: string;
  color: string;
  total: number;
  percentage: number;
  count: number;
}

export interface PartnerSpendSummary {
  name: string;
  total: number;
  percentage: number;
  count: number;
}

export interface MonthlyReport {
  year: number;
  month: number;
  monthName: string; // e.g. "September"
  monthNameFa?: string; // e.g. "سپتامبر"
  totalExpenses: number;
  budgetTarget: number;
  budgetRemaining: number;
  budgetUsedPercent: number;
  expenseCount: number;
  categoryBreakdown: CategorySpendSummary[];
  partnerBreakdown: PartnerSpendSummary[];
  recentExpenses: Expense[];
}

