import { Redis } from '@upstash/redis';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_CATEGORIES,
  getGregorianDateParts,
  getTodayIsoDate,
  getCurrentTimeStr,
} from '../src/utils/persianDate.ts';
import type {
  HouseholdData,
  Expense,
  Partner,
  BudgetConfig,
  TelegramConfig,
  MonthlyReport,
  CategorySpendSummary,
  PartnerSpendSummary,
} from '../src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'db.json');

// Ensure data directory exists
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Initial seed data builder with configurable defaults
function getInitialData(): HouseholdData {
  return {
    partners: [
      {
        id: 'p1',
        name: process.env.PARTNER_1_NAME || 'Partner 1',
        role: 'partner1',
        avatarColor: '#3b82f6', // blue
      },
      {
        id: 'p2',
        name: process.env.PARTNER_2_NAME || 'Partner 2',
        role: 'partner2',
        avatarColor: '#ec4899', // pink
      },
    ],
    categories: DEFAULT_CATEGORIES,
    budget: {
      monthlyBudget: Number(process.env.MONTHLY_BUDGET) || 1100,
      currency: (process.env.DEFAULT_CURRENCY as '€' | 'EUR') || '€',
      notifyThresholdPercent: 85,
    },
    botConfig: {
      botToken: process.env.TELEGRAM_BOT_TOKEN || '',
      botUsername: process.env.TELEGRAM_BOT_USERNAME || '',
      webhookUrl: '',
      webhookActive: false,
      pollingActive: false,
    },
    expenses: [],
  };
}

class Database {
  private data: HouseholdData;
  private sseClients: Array<(data: string) => void> = [];
  private redis: Redis | null = null;
  private isCloudConnected = false;

  constructor() {
    this.initRedis();
    this.data = this.load();
  }

  private initRedis() {
    const url = process.env.UPSTASH_REDIS_REST_URL || process.env.REDIS_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.REDIS_TOKEN;

    if (url && token) {
      try {
        this.redis = new Redis({ url, token });
        console.log('[Database] Upstash Redis configured via environment variables.');
      } catch (err: any) {
        console.error('[Database] Failed to initialize Upstash Redis:', err.message);
      }
    } else {
      console.log('[Database] Running in local file storage mode. Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN for 24/7 cloud persistence.');
    }
  }

  public async syncFromCloud(): Promise<boolean> {
    if (!this.redis) return false;
    try {
      console.log('[Database] Connecting to Upstash Redis to sync household data...');
      const rawCloudData = await this.redis.get<any>('household:data');
      let cloudData = rawCloudData;
      if (typeof cloudData === 'string') {
        try {
          cloudData = JSON.parse(cloudData);
        } catch {}
      }

      if (cloudData && typeof cloudData === 'object' && Array.isArray(cloudData.expenses)) {
        if (cloudData.partners && cloudData.partners.length > 0) {
          this.data.partners = cloudData.partners;
        }
        if (cloudData.budget) {
          this.data.budget = cloudData.budget;
        }
        if (cloudData.categories && cloudData.categories.length > 0) {
          this.data.categories = cloudData.categories;
        }
        this.data.expenses = cloudData.expenses;
        if (cloudData.botConfig?.botToken) {
          this.data.botConfig.botToken = cloudData.botConfig.botToken;
        }
        if (cloudData.botConfig?.botUsername) {
          this.data.botConfig.botUsername = cloudData.botConfig.botUsername;
        }

        this.isCloudConnected = true;
        this.saveLocal(this.data);
        console.log(`[Database] ☁️ Loaded ${this.data.expenses.length} expense(s) and budget from Upstash Redis!`);
        return true;
      } else {
        // Initial setup: save current seed to Redis
        await this.redis.set('household:data', this.data);
        this.isCloudConnected = true;
        console.log('[Database] ☁️ Initialized new household state on Upstash Redis.');
        return true;
      }
    } catch (err: any) {
      console.error('[Database] Upstash Redis sync error:', err.message);
      return false;
    }
  }

  public getStorageStatus() {
    return {
      type: this.redis ? 'upstash-redis' : 'local-json',
      isCloudConnected: this.isCloudConnected,
      hasRedisConfig: Boolean(this.redis),
      expensesCount: this.data.expenses.length,
    };
  }

  private load(): HouseholdData {
    const seed = getInitialData();
    try {
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf-8');
        const parsed = JSON.parse(raw);

        if (!parsed.categories || parsed.categories.length === 0) {
          parsed.categories = DEFAULT_CATEGORIES;
        }
        if (!parsed.partners || parsed.partners.length === 0) {
          parsed.partners = seed.partners;
        }
        if (!parsed.budget) {
          parsed.budget = seed.budget;
        }
        if (!parsed.botConfig) {
          parsed.botConfig = seed.botConfig;
        }

        // Allow environment variables to populate bot token & username if not in file
        if (process.env.TELEGRAM_BOT_TOKEN && !parsed.botConfig.botToken) {
          parsed.botConfig.botToken = process.env.TELEGRAM_BOT_TOKEN;
        }
        if (process.env.TELEGRAM_BOT_USERNAME && !parsed.botConfig.botUsername) {
          parsed.botConfig.botUsername = process.env.TELEGRAM_BOT_USERNAME;
        }

        if (!Array.isArray(parsed.expenses)) {
          parsed.expenses = [];
        }
        return parsed;
      }
    } catch (e) {
      console.error('Error reading db.json, using initial data:', e);
    }
    this.save(seed);
    return seed;
  }

  private save(dataToSave: HouseholdData) {
    // 1. Atomic local disk write (instant fast cache)
    this.saveLocal(dataToSave);

    // 2. Asynchronous cloud persistence to Upstash Redis
    if (this.redis) {
      this.redis.set('household:data', dataToSave).catch((err: any) => {
        console.error('[Database] Upstash Redis background save failed:', err.message);
      });
    }
  }

  private saveLocal(dataToSave: HouseholdData) {
    try {
      const tmpFile = `${DB_FILE}.tmp.${Date.now()}`;
      fs.writeFileSync(tmpFile, JSON.stringify(dataToSave, null, 2), 'utf-8');
      fs.renameSync(tmpFile, DB_FILE);
    } catch (e) {
      console.error('Failed to write db.json:', e);
    }
  }

  public getData(): HouseholdData {
    return this.data;
  }

  public subscribeSSE(client: (data: string) => void) {
    this.sseClients.push(client);
    return () => {
      this.sseClients = this.sseClients.filter((c) => c !== client);
    };
  }

  public broadcast(event: string, payload: unknown) {
    const message = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.sseClients) {
      try {
        client(message);
      } catch {
        // Ignored
      }
    }
  }

  public addExpense(expenseData: Omit<Expense, 'id' | 'createdAt'>): Expense {
    const id = `exp-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
    const categoryObj = this.data.categories.find((c) => c.id === expenseData.category);
    const categoryName = categoryObj ? categoryObj.name : expenseData.categoryName || 'General Household';
    const categoryNameFa = categoryObj ? categoryObj.nameFa : expenseData.categoryNameFa || 'سایر مخارج خانه';

    const newExpense: Expense = {
      ...expenseData,
      id,
      categoryName,
      categoryNameFa,
      date: expenseData.date || getTodayIsoDate(),
      time: expenseData.time || getCurrentTimeStr(),
      createdAt: Date.now(),
    };

    this.data.expenses.unshift(newExpense);
    this.save(this.data);
    this.broadcast('expense_added', newExpense);
    return newExpense;
  }

  public updateExpense(id: string, updates: Partial<Expense>): Expense | null {
    const idx = this.data.expenses.findIndex((e) => e.id === id);
    if (idx === -1) return null;

    if (updates.category) {
      const categoryObj = this.data.categories.find((c) => c.id === updates.category);
      if (categoryObj) {
        updates.categoryName = categoryObj.name;
        updates.categoryNameFa = categoryObj.nameFa;
      }
    }

    this.data.expenses[idx] = {
      ...this.data.expenses[idx],
      ...updates,
    };

    this.save(this.data);
    this.broadcast('expense_updated', this.data.expenses[idx]);
    return this.data.expenses[idx];
  }

  public deleteExpense(id: string): boolean {
    const lenBefore = this.data.expenses.length;
    this.data.expenses = this.data.expenses.filter((e) => e.id !== id);
    if (this.data.expenses.length !== lenBefore) {
      this.save(this.data);
      this.broadcast('expense_deleted', { id });
      return true;
    }
    return false;
  }

  public updateBudget(budget: Partial<BudgetConfig>): BudgetConfig {
    this.data.budget = {
      ...this.data.budget,
      ...budget,
    };
    this.save(this.data);
    this.broadcast('budget_updated', this.data.budget);
    return this.data.budget;
  }

  public updatePartners(partners: Partner[]): Partner[] {
    this.data.partners = partners;
    this.save(this.data);
    this.broadcast('partners_updated', this.data.partners);
    return this.data.partners;
  }

  public updateTelegramConfig(config: Partial<TelegramConfig>): TelegramConfig {
    this.data.botConfig = {
      ...this.data.botConfig,
      ...config,
    };
    this.save(this.data);
    this.broadcast('bot_config_updated', this.data.botConfig);
    return this.data.botConfig;
  }

  public getMonthlyReport(targetYearMonth?: string): MonthlyReport {
    const nowGregorian = getGregorianDateParts(new Date());
    const currentKey = targetYearMonth || nowGregorian.yearMonthKey;

    // Filter expenses that belong to this Gregorian month
    const matchingExpenses = this.data.expenses.filter((exp) => {
      const expDate = getGregorianDateParts(exp.date);
      return expDate.yearMonthKey === currentKey;
    });

    const totalExpenses = matchingExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const budgetTarget = this.data.budget.monthlyBudget || 0;
    const budgetRemaining = Math.max(0, budgetTarget - totalExpenses);
    const budgetUsedPercent = budgetTarget > 0 ? Math.round((totalExpenses / budgetTarget) * 100) : 0;

    // Categories breakdown
    const categoryTotals: Record<string, { total: number; count: number }> = {};
    for (const exp of matchingExpenses) {
      if (!categoryTotals[exp.category]) {
        categoryTotals[exp.category] = { total: 0, count: 0 };
      }
      categoryTotals[exp.category].total += exp.amount || 0;
      categoryTotals[exp.category].count += 1;
    }

    const categoryBreakdown: CategorySpendSummary[] = this.data.categories
      .map((cat) => {
        const item = categoryTotals[cat.id] || { total: 0, count: 0 };
        const percentage = totalExpenses > 0 ? Math.round((item.total / totalExpenses) * 100) : 0;
        return {
          id: cat.id,
          name: cat.name,
          nameFa: cat.nameFa,
          icon: cat.icon,
          color: cat.color,
          total: item.total,
          percentage,
          count: item.count,
        };
      })
      .filter((c) => c.total > 0)
      .sort((a, b) => b.total - a.total);

    // Partner breakdown
    const partnerTotals: Record<string, { total: number; count: number }> = {};
    for (const exp of matchingExpenses) {
      const payer = exp.paidBy || 'Unknown';
      if (!partnerTotals[payer]) {
        partnerTotals[payer] = { total: 0, count: 0 };
      }
      partnerTotals[payer].total += exp.amount || 0;
      partnerTotals[payer].count += 1;
    }

    const partnerBreakdown: PartnerSpendSummary[] = Object.keys(partnerTotals)
      .map((name) => {
        const item = partnerTotals[name];
        const percentage = totalExpenses > 0 ? Math.round((item.total / totalExpenses) * 100) : 0;
        return {
          name,
          total: item.total,
          percentage,
          count: item.count,
        };
      })
      .sort((a, b) => b.total - a.total);

    return {
      year: nowGregorian.year,
      month: nowGregorian.month,
      monthName: nowGregorian.monthName,
      monthNameFa: nowGregorian.monthNameFa,
      totalExpenses,
      budgetTarget,
      budgetRemaining,
      budgetUsedPercent,
      expenseCount: matchingExpenses.length,
      categoryBreakdown,
      partnerBreakdown,
      recentExpenses: matchingExpenses.slice(0, 10),
    };
  }

  public importData(newData: Partial<HouseholdData>): HouseholdData {
    if (Array.isArray(newData.expenses)) {
      this.data.expenses = newData.expenses;
    }
    if (Array.isArray(newData.partners) && newData.partners.length > 0) {
      this.data.partners = newData.partners;
    }
    if (newData.budget) {
      this.data.budget = { ...this.data.budget, ...newData.budget };
    }
    if (newData.botConfig) {
      this.data.botConfig = { ...this.data.botConfig, ...newData.botConfig };
    }
    if (Array.isArray(newData.categories) && newData.categories.length > 0) {
      this.data.categories = newData.categories;
    }
    this.save(this.data);
    this.broadcast('data_restored', this.data);
    return this.data;
  }
}

export const db = new Database();
