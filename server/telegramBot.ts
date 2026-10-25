import { db } from './db.ts';
import {
  parsePersianDigits,
  parseAmount,
  formatCurrency,
  toPersianDigits,
  getGregorianDateParts,
  getTodayIsoDate,
  getCurrentTimeStr,
} from '../src/utils/persianDate.ts';
import type { Expense } from '../src/types.ts';

interface UserConversationState {
  step: 'idle' | 'awaiting_amount' | 'awaiting_category' | 'awaiting_description' | 'awaiting_spender';
  tempExpense: Partial<Expense>;
  lastInteraction: number;
}

interface TelegramReply {
  text: string;
  reply_markup?: {
    keyboard?: Array<Array<{ text: string }>>;
    inline_keyboard?: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
    resize_keyboard?: boolean;
    one_time_keyboard?: boolean;
    remove_keyboard?: boolean;
    is_persistent?: boolean;
  };
}

/**
 * Normalizes Persian/Arabic variations, ZWNJ, and strips emojis for reliable button/text matching
 */
export function normalizePersianText(str: string): string {
  if (!str) return '';
  return str
    .replace(/[\u200c\u200b]/g, ' ') // replace ZWNJ with space
    .replace(/[ي]/g, 'ی')
    .replace(/[ك]/g, 'ک')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 1776))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 1632))
    .replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '') // remove emojis
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

class TelegramBotManager {
  private userStates: Map<string, UserConversationState> = new Map();
  private isPollingRunning = false;
  private pollingAbortController: AbortController | null = null;
  private lastUpdateId = 0;
  private eventLogs: Array<{ time: string; message: string }> = [];
  private currentPollingSessionId = 0;
  private lastPollActivity = Date.now();
  private activeToken = '';

  constructor() {
    // Self-healing watchdog: auto-recovers if any socket ever hangs for >45 seconds
    setInterval(() => {
      if (this.isPollingRunning && this.activeToken && Date.now() - this.lastPollActivity > 45000) {
        this.logEvent('⚠️ Watchdog: polling cycle inactive for >45s. Auto-recovering connection...');
        this.startPolling(this.activeToken);
      }
    }, 20000);
    // Clean up idle sessions after 30 minutes
    setInterval(() => {
      const now = Date.now();
      for (const [chatId, state] of this.userStates.entries()) {
        if (now - state.lastInteraction > 30 * 60 * 1000) {
          this.userStates.delete(chatId);
        }
      }
    }, 5 * 60 * 1000);
  }

  public logEvent(msg: string) {
    const time = new Date().toISOString().replace('T', ' ').substring(11, 19);
    console.log(`[TelegramBot] ${msg}`);
    this.eventLogs.unshift({ time, message: msg });
    if (this.eventLogs.length > 60) {
      this.eventLogs.pop();
    }
  }

  public getLogs() {
    return this.eventLogs;
  }

  public isPolling(): boolean {
    return this.isPollingRunning;
  }

  private getState(chatId: string | number): UserConversationState {
    const key = String(chatId);
    let state = this.userStates.get(key);
    if (!state) {
      state = {
        step: 'idle',
        tempExpense: {},
        lastInteraction: Date.now(),
      };
      this.userStates.set(key, state);
    }
    state.lastInteraction = Date.now();
    return state;
  }

  private resetState(chatId: string | number) {
    const key = String(chatId);
    this.userStates.set(key, {
      step: 'idle',
      tempExpense: {},
      lastInteraction: Date.now(),
    });
  }

  /**
   * Starts Long Polling (getUpdates).
   * Includes conflict detection with backoff so two containers do not crash each other.
   */
  public async startPolling(token: string) {
    if (!token) return;
    // Invalidate any previously running or sleeping loop immediately
    this.stopPolling();
    const sessionId = ++this.currentPollingSessionId;
    this.isPollingRunning = true;
    this.activeToken = token;
    this.lastPollActivity = Date.now();
    this.pollingAbortController = new AbortController();

    // 1. Remove any previous webhook so Telegram releases updates to getUpdates queue
    try {
      const del = await this.callTelegramApi(token, 'deleteWebhook', { drop_pending_updates: false });
      this.logEvent(`deleteWebhook result: ok=${del?.ok}`);
    } catch (e: any) {
      this.logEvent(`deleteWebhook error: ${e.message}`);
    }

    // 2. Verify bot
    try {
      const botInfo = await this.callTelegramApi(token, 'getMe');
      if (botInfo.ok && botInfo.result?.username) {
        db.updateTelegramConfig({
          botToken: token,
          botUsername: botInfo.result.username,
          pollingActive: true,
          webhookActive: false,
          lastErrorMessage: '',
        });
        this.logEvent(`Bot verified: @${botInfo.result.username}`);
      }
    } catch (e: any) {
      this.logEvent(`getMe error: ${e.message}`);
    }

    this.logEvent('Starting Long Polling loop...');

    // Non-blocking background polling loop
    (async () => {
      while (this.isPollingRunning && this.currentPollingSessionId === sessionId) {
        this.lastPollActivity = Date.now();
        try {
          const payload: Record<string, unknown> = {
            offset: this.lastUpdateId > 0 ? this.lastUpdateId + 1 : 0,
            timeout: 8, // 8-second long poll avoids NAT idle disconnection
            allowed_updates: ['message', 'callback_query'],
          };

          const res = await this.callTelegramApi(
            token,
            'getUpdates',
            payload,
            18000,
            this.pollingAbortController?.signal
          );
          if (res && res.ok && Array.isArray(res.result)) {
            if (res.result.length > 0) {
              this.logEvent(`Received ${res.result.length} update(s) from Telegram`);
            }
            for (const update of res.result) {
              if (this.currentPollingSessionId !== sessionId || !this.isPollingRunning) break;
              if (update.update_id) {
                this.lastUpdateId = Math.max(this.lastUpdateId, update.update_id);
              }
              await this.processIncomingUpdate(token, update);
            }
          } else if (res && !res.ok) {
            if (res.error_code === 429) {
              const retryAfter = (res as any).parameters?.retry_after || 5;
              this.logEvent(`⚠️ Rate limit: Telegram requested wait of ${retryAfter}s`);
              await new Promise((r) => setTimeout(r, (retryAfter + 1) * 1000));
            } else if (res.error_code === 409 || res.description?.toLowerCase().includes('conflict')) {
              const backoffMs = 4000 + Math.floor(Math.random() * 3000);
              this.logEvent(`ℹ️ Standby: another instance active. Retrying in ${Math.round(backoffMs / 1000)}s...`);
              await new Promise((r) => setTimeout(r, backoffMs));
            } else if (res.error_code >= 500 || res.description?.toLowerCase().includes('gateway')) {
              this.logEvent(`⚠️ Telegram server error (${res.error_code || 502}: ${res.description || 'Bad Gateway'}). Retrying in 8s...`);
              await new Promise((r) => setTimeout(r, 8000));
            } else {
              this.logEvent(`getUpdates error: ${res.description}`);
              await new Promise((r) => setTimeout(r, 3000));
            }
          }

        } catch (err: any) {
          if (!this.isPollingRunning || this.currentPollingSessionId !== sessionId) break;
          if (err.name === 'AbortError' || err.message?.includes('aborted')) {
            break;
          }
          const reason = err.cause?.message || err.cause?.code || err.message || '';
          const isNetworkDrop = reason.includes('ECONNRESET') || reason.includes('ETIMEDOUT') || reason.includes('ECONNREFUSED');
          this.logEvent(`Polling fetch error: ${reason}`);
          // Reconnect quickly (1.5s) on network resets instead of hanging
          await new Promise((r) => setTimeout(r, isNetworkDrop ? 1500 : 4000));
        }
      }
    })();
  }

  public stopPolling() {
    this.currentPollingSessionId++; // Immediately invalidates any sleeping or running polling loops
    this.isPollingRunning = false;
    if (this.pollingAbortController) {
      this.pollingAbortController.abort();
      this.pollingAbortController = null;
    }
    db.updateTelegramConfig({ pollingActive: false });
    this.logEvent('Long polling stopped');
  }

  /**
   * Unified processor for updates coming from either Long Polling or Webhook
   */
  public async processIncomingUpdate(token: string, update: any) {
    try {
      if (update.message) {
        const chatId = update.message.chat?.id;
        const text = update.message.text || '';
        const firstName =
          update.message.from?.first_name ||
          update.message.chat?.first_name ||
          update.message.from?.username ||
          'کاربر';

        this.logEvent(`[INCOMING MESSAGE] from=${firstName} chatId=${chatId} text="${text}"`);
        const reply = this.handleMessage(chatId, text, firstName);
        await this.sendTelegramMessage(token, chatId, reply);
      } else if (update.callback_query) {
        const chatId = update.callback_query.message?.chat?.id;
        const dataStr = update.callback_query.data;
        const messageId = update.callback_query.message?.message_id;
        const firstName =
          update.callback_query.from?.first_name ||
          update.callback_query.message?.chat?.first_name ||
          'کاربر';

        this.logEvent(`[INCOMING CALLBACK] from=${firstName} chatId=${chatId} data="${dataStr}"`);
        const { reply, answerText } = this.handleCallbackQuery(chatId, dataStr, messageId, firstName);

        if (answerText) {
          try {
            await this.callTelegramApi(token, 'answerCallbackQuery', {
              callback_query_id: update.callback_query.id,
              text: answerText,
            });
          } catch {
            // ignore
          }
        }

        await this.sendTelegramMessage(token, chatId, reply);
      }
    } catch (err: any) {
      this.logEvent(`Error in processIncomingUpdate: ${err.message}`);
    }
  }

  /**
   * Main Reply Keyboard in Persian
   */
  public getMainKeyboard() {
    return {
      keyboard: [
        [{ text: '➕ ثبت هزینه جدید' }, { text: '📊 گزارش ماهانه' }],
        [{ text: '📜 آخرین هزینه‌ها' }, { text: '💰 وضعیت بودجه' }],
        [{ text: '👥 سهم خرج‌ها' }, { text: '📱 داشبورد آنلاین' }],
        [{ text: '❓ راهنمای ربات' }],
      ],
      resize_keyboard: true,
      one_time_keyboard: false,
      is_persistent: true,
    };
  }

  /**
   * Inline Keyboard for Category Selection in Persian
   */
  public getCategoryInlineKeyboard() {
    const data = db.getData();
    const rows: Array<Array<{ text: string; callback_data: string }>> = [];
    let currentRow: Array<{ text: string; callback_data: string }> = [];

    data.categories.forEach((cat) => {
      const displayName = cat.nameFa || cat.name;
      currentRow.push({
        text: `${cat.icon} ${displayName}`,
        callback_data: `cat:${cat.id}`,
      });
      if (currentRow.length === 2) {
        rows.push(currentRow);
        currentRow = [];
      }
    });

    if (currentRow.length > 0) {
      rows.push(currentRow);
    }

    rows.push([{ text: '❌ انصراف', callback_data: 'cancel' }]);

    return { inline_keyboard: rows };
  }

  /**
   * Inline Keyboard for Spender Selection
   */
  public getSpenderInlineKeyboard() {
    const data = db.getData();
    const buttons = data.partners.map((p) => ({
      text: `👤 ${p.name}`,
      callback_data: `payer:${p.name}`,
    }));

    return {
      inline_keyboard: [buttons, [{ text: '❌ انصراف', callback_data: 'cancel' }]],
    };
  }

  /**
   * Smart parse for fast one-line inputs:
   * e.g. "45.50 سوپرمارکت شیر و پنیر" or "12 بنزین" or "€25 cafe"
   */
  private tryQuickParse(text: string, defaultPayer?: string): Partial<Expense> | null {
    const normalized = parsePersianDigits(text).trim();
    // Look for number (integer or decimal like 45.50 or 45,50)
    const match = normalized.match(/(\d+(?:[.,]\d+)?)/);
    if (!match) return null;

    let amountStr = match[1];
    if (amountStr.includes(',') && !amountStr.includes('.')) {
      amountStr = amountStr.replace(',', '.');
    }
    const amount = parseFloat(amountStr);
    if (isNaN(amount) || amount <= 0) return null;

    // Remaining text
    const textWithoutAmount = normalized.replace(match[0], '').trim();
    if (!textWithoutAmount && text.length < 3) return null;

    const data = db.getData();
    let detectedCategory = data.categories.find((c) => c.id === 'other') || data.categories[0];
    let description = textWithoutAmount;

    // Check keyword matching in Persian & English
    for (const cat of data.categories) {
      for (const kw of cat.keywords) {
        if (textWithoutAmount.toLowerCase().includes(kw.toLowerCase())) {
          detectedCategory = cat;
          break;
        }
      }
    }

    const catName = detectedCategory.nameFa || detectedCategory.name;
    if (description.includes(catName)) {
      description = description.replace(catName, '').trim();
    }

    return {
      amount,
      category: detectedCategory.id,
      categoryName: detectedCategory.name,
      categoryNameFa: detectedCategory.nameFa,
      description: description || catName,
      paidBy: defaultPayer || data.partners[0]?.name || 'Partner 1',
    };
  }


  /**
   * Generates Persian Monthly Spending Report message with Euro currency & Gregorian calendar
   */
  public generateMonthlyReportMessage(): TelegramReply {
    const report = db.getMonthlyReport();
    const currency = '€';

    const progressFilled = Math.min(10, Math.floor(report.budgetUsedPercent / 10));
    const progressBar = '🟩'.repeat(progressFilled) + '⬜'.repeat(Math.max(0, 10 - progressFilled));

    let msg = `📊 <b>گزارش مخارج ماهانه خانواده (${report.monthName} ${report.year})</b>\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `💰 <b>کل هزینه‌های این ماه:</b> ${formatCurrency(report.totalExpenses, currency, true)}\n`;
    msg += `🎯 <b>سقف بودجه ماهانه:</b> ${formatCurrency(report.budgetTarget, currency, true)}\n`;
    msg += `💳 <b>باقیمانده بودجه:</b> ${formatCurrency(report.budgetRemaining, currency, true)}\n`;
    msg += `📈 <b>درصد مصرف شده:</b> ${toPersianDigits(report.budgetUsedPercent)}٪\n`;
    msg += `${progressBar}\n`;
    msg += `🔢 <b>تعداد خریدها:</b> ${toPersianDigits(report.expenseCount)} مورد\n\n`;

    msg += `📁 <b>تفکیک دسته‌بندی‌ها:</b>\n`;
    if (report.categoryBreakdown.length === 0) {
      msg += `هنوز هزینه‌ای در این ماه ثبت نشده است.\n`;
    } else {
      report.categoryBreakdown.forEach((cat) => {
        const catName = cat.nameFa || cat.name;
        msg += `${cat.icon} <b>${catName}:</b> ${formatCurrency(cat.total, currency, true)} (${toPersianDigits(cat.percentage)}٪)\n`;
      });
    }

    msg += `\n👥 <b>تفکیک پرداخت همسران:</b>\n`;
    if (report.partnerBreakdown.length === 0) {
      msg += `موردی ثبت نشده است.\n`;
    } else {
      report.partnerBreakdown.forEach((p) => {
        msg += `👤 <b>${p.name}:</b> ${formatCurrency(p.total, currency, true)} (${toPersianDigits(p.percentage)}٪)\n`;
      });
    }

    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `💡 <b>وضعیت:</b> همگام‌سازی لحظه‌ای با داشبورد برقرار است.`;

    return {
      text: msg,
      reply_markup: {
        inline_keyboard: [
          [{ text: '➕ ثبت هزینه جدید', callback_data: 'action:new_expense' }],
          [{ text: '📜 آخرین هزینه‌ها', callback_data: 'action:history' }],
        ],
      },
    };
  }

  /**
   * Generates Recent Expenses message with Euro & Gregorian dates
   */
  public generateRecentExpensesMessage(): TelegramReply {
    const data = db.getData();
    const currency = '€';
    const recent = data.expenses.slice(0, 7);

    if (recent.length === 0) {
      return {
        text: '📜 <b>هنوز هیچ هزینه‌ای در سامانه ثبت نشده است!</b>\nبرای ثبت اولین خرید روی «➕ ثبت هزینه جدید» کلیک کنید.',
        reply_markup: this.getMainKeyboard(),
      };
    }

    let msg = `📜 <b>آخرین هزینه‌های ثبت شده خانواده:</b>\n━━━━━━━━━━━━━━━━━━━━\n\n`;

    recent.forEach((exp, idx) => {
      const gDate = getGregorianDateParts(exp.date);
      const catObj = data.categories.find((c) => c.id === exp.category);
      const icon = catObj ? catObj.icon : '🛒';
      const catName = exp.categoryNameFa || catObj?.nameFa || exp.categoryName;

      msg += `${toPersianDigits(idx + 1)}. ${icon} <b>${formatCurrency(exp.amount, currency, true)}</b>\n`;
      msg += `   🏷️ ${catName}\n`;
      if (exp.description && exp.description !== catName) {
        msg += `   📝 ${exp.description}\n`;
      }
      msg += `   👤 پرداخت: <b>${exp.paidBy}</b> | 📅 ${gDate.monthName} ${toPersianDigits(gDate.day)} ${exp.time ? `(${toPersianDigits(exp.time)})` : ''}\n\n`;
    });

    msg += `━━━━━━━━━━━━━━━━━━━━\nبرای ثبت مورد جدید، از دکمه‌های زیر استفاده کنید:`;

    return {
      text: msg,
      reply_markup: this.getMainKeyboard(),
    };
  }

  /**
   * Generates Budget and Balance Status
   */
  public generateBudgetStatusMessage(): TelegramReply {
    const report = db.getMonthlyReport();
    const currency = '€';

    let msg = `💰 <b>وضعیت بودجه و تراز مالی خانواده</b>\n`;
    msg += `━━━━━━━━━━━━━━━━━━━━\n`;
    msg += `🎯 <b>بودجه ماه (${report.monthName}):</b> ${formatCurrency(report.budgetTarget, currency, true)}\n`;
    msg += `💸 <b>هزینه شده تا الان:</b> ${formatCurrency(report.totalExpenses, currency, true)}\n`;
    msg += `✅ <b>باقیمانده تا پایان ماه:</b> ${formatCurrency(report.budgetRemaining, currency, true)}\n`;

    if (report.budgetUsedPercent > 90) {
      msg += `⚠️ <b>هشدار:</b> شما بیش از ۹۰٪ از بودجه ماهانه را مصرف کرده‌اید!\n`;
    } else if (report.budgetUsedPercent > 75) {
      msg += `🔔 <b>توجه:</b> ۷۵٪ بودجه ماهانه مصرف شده است.\n`;
    } else {
      msg += `👌 <b>وضعیت مطلوب:</b> بودجه در وضعیت کنترل شده است.\n`;
    }

    msg += `\n👥 <b>سهم همسران در خریدهای این ماه:</b>\n`;
    report.partnerBreakdown.forEach((p) => {
      msg += `• ${p.name}: ${formatCurrency(p.total, currency, true)} (${toPersianDigits(p.percentage)}٪)\n`;
    });

    return {
      text: msg,
      reply_markup: this.getMainKeyboard(),
    };
  }

  /**
   * Core Telegram Message Processor with flexible Persian button matching
   */
  /**
   * Finalizes and saves an expense, broadcasts to dashboard, and returns rich confirmation with 1-tap flip/delete
   */
  public finalizeAndSaveExpense(
    chatId: string | number,
    expenseData: Partial<Expense>,
    senderName = 'کاربر'
  ): TelegramReply {
    const data = db.getData();
    const p1 = data.partners[0]?.name || 'Partner 1';
    const p2 = data.partners[1]?.name || 'Partner 2';

    // Auto-detect payer from senderName or default to Partner 1
    let payer = expenseData.paidBy;
    if (!payer) {
      if (senderName.toLowerCase().includes(p2.toLowerCase())) {
        payer = p2;
      } else {
        payer = p1;
      }
    }

    const fullExpense: Omit<Expense, 'id' | 'createdAt'> = {
      amount: expenseData.amount || 0,
      category: expenseData.category || 'other',
      categoryName: expenseData.categoryName || 'General Household',
      categoryNameFa: expenseData.categoryNameFa || 'سایر مخارج خانه',
      description: expenseData.description || '',
      date: getTodayIsoDate(),
      time: getCurrentTimeStr(),
      paidBy: payer,
      createdVia: 'telegram',
    };

    const saved = db.addExpense(fullExpense);
    this.resetState(chatId);

    const currency = '€';
    const gDate = getGregorianDateParts(saved.date);
    const catObj = data.categories.find((c) => c.id === saved.category);
    const icon = catObj ? catObj.icon : '🛒';
    const catName = saved.categoryNameFa || saved.categoryName;
    const otherPartner = payer.toLowerCase() === p1.toLowerCase() ? p2 : p1;

    let msg = `✅ <b>هزینه با موفقیت در سیستم ثبت شد!</b>
`;
    msg += `━━━━━━━━━━━━━━━━━━━━
`;
    msg += `💵 <b>مبلغ:</b> ${formatCurrency(saved.amount, currency, true)}
`;
    msg += `🏷️ <b>دسته‌بندی:</b> ${icon} ${catName}
`;
    if (saved.description) {
      msg += `📝 <b>توضیحات:</b> ${saved.description}
`;
    }
    msg += `👤 <b>پرداخت‌کننده:</b> <b>${saved.paidBy}</b>
`;
    msg += `📅 <b>تاریخ:</b> ${gDate.formatted} (ساعت ${toPersianDigits(saved.time || '')})
`;
    msg += `━━━━━━━━━━━━━━━━━━━━
`;
    msg += `🔄 در پایگاه داده ذخیره و در گزارش ماهانه لحاظ شد.`;

    return {
      text: msg,
      reply_markup: {
        inline_keyboard: [
          [{ text: `🔄 تغییر پرداخت‌کننده به ${otherPartner}`, callback_data: `flip_payer:${saved.id}:${otherPartner}` }],
          [{ text: '🗑️ حذف این هزینه', callback_data: `delete_exp:${saved.id}` }],
        ],
      },
    };
  }

  public handleMessage(
    chatId: string | number,
    text: string,
    senderName = 'کاربر',
    appUrl = ''
  ): TelegramReply {
    const rawTrimmed = (text || '').trim();
    const normalized = normalizePersianText(rawTrimmed);
    const state = this.getState(chatId);

    // 1. Cancel command
    if (
      rawTrimmed.startsWith('/cancel') ||
      normalized.includes('انصراف') ||
      normalized.includes('لغو') ||
      normalized.includes('کنسل')
    ) {
      this.resetState(chatId);
      return {
        text: 'عملیات لغو شد. به منوی اصلی بازگشتید 🏡',
        reply_markup: this.getMainKeyboard(),
      };
    }

    // 2. Help command
    if (
      rawTrimmed.startsWith('/help') ||
      normalized.includes('راهنما') ||
      normalized === 'help'
    ) {
      let helpMsg = `📖 <b>راهنمای استفاده از ربات مدیریت مخارج خانواده (یورو):</b>\n\n`;
      helpMsg += `۱. <b>ثبت گام‌به‌گام:</b> روی دکمه «➕ ثبت هزینه جدید» بزنید و مبلغ (به یورو)، دسته‌بندی و پرداخت‌کننده را انتخاب کنید.\n\n`;
      helpMsg += `۲. <b>ثبت سریع یک‌خطی (هوشمند):</b> می‌توانید مستقیماً مبلغ و موضوع خرید را در یک پیام بفرستید:\n`;
      helpMsg += `   • <code>45.50 سوپرمارکت شیر، نان و پنیر</code>\n`;
      helpMsg += `   • <code>12 میوه موز و سیب</code>\n`;
      helpMsg += `   • <code>60 بنزین</code>\n`;
      helpMsg += `   • <code>18.20 رستوران</code>\n\n`;
      helpMsg += `۳. <b>واحد پول:</b> تمام مبالغ به <b>یورو (€)</b> محاسبه و در دیتابیس مشترک ذخیره می‌شوند.\n\n`;
      helpMsg += `۴. <b>دسترسی مشترک:</b> هر خریدی که شما یا همسرتان ثبت کنید بلافاصله در داشبورد آنلاین و گزارش هر دو نفر همگام می‌شود.`;

      return {
        text: helpMsg,
        reply_markup: this.getMainKeyboard(),
      };
    }

    // 3. Start command
    if (
      rawTrimmed.startsWith('/start') ||
      normalized === 'start' ||
      normalized === 'شروع' ||
      normalized.includes('سلام') ||
      normalized.includes('درود')
    ) {
      this.resetState(chatId);
      const data = db.getData();
      const p1 = data.partners[0]?.name || 'Partner 1';
      const p2 = data.partners[1]?.name || 'Partner 2';

      let welcome = `سلام <b>${senderName}</b> عزیز! خوش آمدید 🏡💳\n\n`;
      welcome += `این ربات اختصاصی برای مدیریت مخارج مشترک <b>${p1} و ${p2}</b> با واحد پول <b>یورو (€)</b> است.\n\n`;
      welcome += `✨ <b>امکانات:</b>\n`;
      welcome += `• ثبت سریع خریدهای روزمره با کیبورد فارسی\n`;
      welcome += `• همگام‌سازی لحظه‌ای با داشبورد آنلاین\n`;
      welcome += `• گزارش ماهانه مخارج و سهم هر یک از زوجین\n`;
      welcome += `• تقویم میلادی و بودجه‌بندی به یورو (€)\n\n`;
      welcome += `برای شروع یکی از دکمه‌های زیر را لمس کنید:`;

      return {
        text: welcome,
        reply_markup: this.getMainKeyboard(),
      };
    }

    // 4. Online dashboard link
    if (
      rawTrimmed.startsWith('/dashboard') ||
      rawTrimmed.startsWith('/app') ||
      rawTrimmed.startsWith('/site') ||
      normalized.includes('داشبورد') ||
      normalized.includes('سایت') ||
      normalized.includes('آنلاین')
    ) {
      const isRender = Boolean(process.env.RENDER || process.env.RENDER_SERVICE_ID || process.env.RENDER_EXTERNAL_HOSTNAME);
      const renderHost = process.env.RENDER_EXTERNAL_HOSTNAME ? `https://${process.env.RENDER_EXTERNAL_HOSTNAME}` : '';
      const url = renderHost || process.env.APP_URL || 'https://my-app.onrender.com';
      return {
        text: `🌐 <b>داشبورد آنلاین خانواده (Euro Tracker)</b>\n\nبرای مشاهده نمودارهای تحلیلی، جدول فیلتردار مخارج و مدیریت بودجه:\n\n🔗 ${url}`,
        reply_markup: {
          inline_keyboard: [[{ text: '🌐 باز کردن داشبورد', url }]],
        },
      };
    }

    // 5. Host server & connection check (/ping, /status, /server)
    if (
      rawTrimmed.startsWith('/ping') ||
      rawTrimmed.startsWith('/status') ||
      rawTrimmed.startsWith('/server') ||
      normalized.includes('پینگ') ||
      normalized.includes('سرور') ||
      normalized.includes('وضعیت سرور')
    ) {
      const isProduction = process.env.NODE_ENV === 'production';
      const isRender = Boolean(
        process.env.RENDER ||
        process.env.RENDER_SERVICE_ID ||
        process.env.RENDER_EXTERNAL_HOSTNAME ||
        process.env.HOST_ENVIRONMENT === 'render' ||
        isProduction
      );
      const uptimeSec = Math.floor(process.uptime());

      const hours = Math.floor(uptimeSec / 3600);
      const minutes = Math.floor((uptimeSec % 3600) / 60);
      const seconds = uptimeSec % 60;
      const uptimeStr = `${hours}h ${minutes}m ${seconds}s`;

      const data = db.getData();
      const expenseCount = data.expenses.length;
      const p1 = data.partners[0]?.name || 'Partner 1';
      const p2 = data.partners[1]?.name || 'Partner 2';

      let statusMsg = `🟢 <b>وضعیت زنده ربات تلگرام:</b>\n━━━━━━━━━━━━━━━━━━━━\n\n`;
      if (isRender) {
        statusMsg += `🚀 <b>سرور میزبان:</b> <code>Render.com (Production 24/7)</code> ✅\n`;
        if (process.env.RENDER_EXTERNAL_HOSTNAME) {
          statusMsg += `🌐 <b>دامنه:</b> <code>https://${process.env.RENDER_EXTERNAL_HOSTNAME}</code>\n`;
        }
      } else {
        statusMsg += `💻 <b>سرور میزبان:</b> <code>Google AI Studio (محیط تست)</code>\n`;
      }

      statusMsg += `⏱️ <b>مدت زمان روشن بودن سرور:</b> <code>${uptimeStr}</code>\n`;
      statusMsg += `📊 <b>تعداد خریدهای ثبت‌شده:</b> ${toPersianDigits(expenseCount)} مورد\n`;
      statusMsg += `👥 <b>کاربران:</b> ${p1} و ${p2}\n`;
      statusMsg += `💶 <b>واحد پول:</b> یورو (€)\n`;
      statusMsg += `🔄 <b>نوع اتصال:</b> Long Polling مستقیم\n\n`;
      statusMsg += `<i>پاسخ مستقیماً از سرور ${isRender ? 'Render.com' : 'AI Studio'} ارسال شد.</i>`;

      return {
        text: statusMsg,
        reply_markup: this.getMainKeyboard(),
      };
    }

    // 6. Monthly report
    if (
      rawTrimmed.startsWith('/report') ||
      rawTrimmed.startsWith('/monthly') ||
      normalized.includes('گزارش ماهانه') ||
      normalized === 'گزارش'
    ) {
      return this.generateMonthlyReportMessage();
    }

    // 6.5 Recent expenses
    if (
      rawTrimmed.startsWith('/recent') ||
      rawTrimmed.startsWith('/history') ||
      normalized.includes('آخرین') ||
      normalized.includes('تاریخچه')
    ) {
      return this.generateRecentExpensesMessage();
    }

    // 7. Budget status
    if (
      rawTrimmed.startsWith('/budget') ||
      normalized.includes('بودجه') ||
      normalized.includes('وضعیت')
    ) {
      return this.generateBudgetStatusMessage();
    }

    // 8. Partner shares
    if (rawTrimmed.startsWith('/shares') || normalized.includes('سهم') || normalized.includes('خرج')) {
      const report = db.getMonthlyReport();
      const currency = '€';

      let msg = `👥 <b>تراز و سهم پرداخت زوجین در ماه ${report.monthName} ${report.year}:</b>\n━━━━━━━━━━━━━━━━━━━━\n\n`;
      report.partnerBreakdown.forEach((p) => {
        msg += `👤 <b>${p.name}:</b> ${formatCurrency(p.total, currency, true)} (${toPersianDigits(p.percentage)}٪)\n`;
        msg += `   تعداد خریدها: ${toPersianDigits(p.count)} مورد\n\n`;
      });
      msg += `━━━━━━━━━━━━━━━━━━━━\nکل مخارج مشترک: ${formatCurrency(report.totalExpenses, currency, true)}`;

      return {
        text: msg,
        reply_markup: this.getMainKeyboard(),
      };
    }

    // 9. New Expense flow initiation (matches buttons with or without emoji)
    if (
      rawTrimmed.startsWith('/new') ||
      rawTrimmed.startsWith('/add') ||
      normalized.includes('ثبت هزینه') ||
      normalized.includes('هزینه جدید') ||
      normalized === 'ثبت' ||
      rawTrimmed.includes('ثبت هزینه')
    ) {
      state.step = 'awaiting_amount';
      state.tempExpense = {};
      return {
        text: `💵 <b>ثبت هزینه جدید (واحد پول: یورو €)</b>\n\nلطفاً مبلغ هزینه را به عدد وارد کنید:\n(مثال: <code>45.50</code> یا <code>25</code> یا <code>۱۲.۵۰</code>)\n\nیا یکی از مبالغ متداول زیر را انتخاب کنید:`,
        reply_markup: {
          inline_keyboard: [
            [
              { text: '€ 10', callback_data: 'amt:10' },
              { text: '€ 20', callback_data: 'amt:20' },
              { text: '€ 50', callback_data: 'amt:50' },
              { text: '€ 100', callback_data: 'amt:100' },
            ],
            [{ text: '❌ انصراف', callback_data: 'cancel' }],
          ],
        },
      };
    }

    // 10. Handle Conversation Steps: Awaiting Amount
    if (state.step === 'awaiting_amount') {
      const amount = parseAmount(rawTrimmed);
      if (amount <= 0) {
        return {
          text: `⚠️ مبلغ وارد شده معتبر نیست!\nلطفاً فقط عدد مبلغ را به یورو وارد کنید (مثال: 45.50 یا 25):`,
          reply_markup: {
            inline_keyboard: [
              [
                { text: '€ 10', callback_data: 'amt:10' },
                { text: '€ 20', callback_data: 'amt:20' },
                { text: '€ 50', callback_data: 'amt:50' },
              ],
              [{ text: '❌ انصراف', callback_data: 'cancel' }],
            ],
          },
        };
      }

      state.tempExpense.amount = amount;
      state.step = 'awaiting_category';

      return {
        text: `✅ مبلغ: <b>${formatCurrency(amount, '€', true)}</b>\n\n🏷️ لطفاً <b>دسته‌بندی</b> این خرید را انتخاب کنید:`,
        reply_markup: this.getCategoryInlineKeyboard(),
      };
    }

    // 11. Handle Conversation Steps: Awaiting Description -> Finalize and Save Immediately!
    if (state.step === 'awaiting_description') {
      const desc = rawTrimmed === 'بدون توضیح' ? '' : rawTrimmed;
      state.tempExpense.description = desc;
      return this.finalizeAndSaveExpense(chatId, state.tempExpense, senderName);
    }

    // 11.5 Handle Conversation Steps: Awaiting Spender (if reached)
    if (state.step === 'awaiting_spender') {
      const data = db.getData();
      const p1 = data.partners[0]?.name || 'Partner 1';
      const p2 = data.partners[1]?.name || 'Partner 2';
      let payer = senderName || p1;
      if (normalized.includes(p2.toLowerCase()) || normalized.includes('همسرم')) {
        payer = p2;
      } else if (normalized.includes(p1.toLowerCase()) || normalized.includes('من')) {
        payer = p1;
      }
      state.tempExpense.paidBy = payer;
      return this.finalizeAndSaveExpense(chatId, state.tempExpense, payer);
    }

    if (state.step === 'idle') {
      const fastParsed = this.tryQuickParse(rawTrimmed, senderName);
      if (fastParsed && fastParsed.amount && fastParsed.amount > 0) {
        const created = db.addExpense({
          amount: fastParsed.amount,
          category: fastParsed.category || 'other',
          categoryName: fastParsed.categoryName || 'General Household',
          categoryNameFa: fastParsed.categoryNameFa || 'سایر مخارج خانه',
          description: fastParsed.description || fastParsed.categoryName || '',
          date: getTodayIsoDate(),
          time: getCurrentTimeStr(),
          paidBy: senderName || db.getData().partners[0]?.name || 'Partner 1',
          createdVia: 'telegram',
        });

        const gDate = getGregorianDateParts(created.date);
        const currency = '€';
        const catName = created.categoryNameFa || created.categoryName;

        let msg = `⚡ <b>ثبت سریع هزینه با موفقیت انجام شد!</b>\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `💵 <b>مبلغ:</b> ${formatCurrency(created.amount, currency, true)}\n`;
        msg += `🏷️ <b>دسته‌بندی:</b> ${catName}\n`;
        if (created.description) {
          msg += `📝 <b>توضیحات:</b> ${created.description}\n`;
        }
        msg += `👤 <b>پرداخت‌کننده:</b> ${created.paidBy}\n`;
        msg += `📅 <b>تاریخ:</b> ${gDate.formatted} (${toPersianDigits(created.time || '')})\n`;
        msg += `━━━━━━━━━━━━━━━━━━━━\n`;
        msg += `🔄 در پایگاه داده مشترک ذخیره و برای همسرتان همگام شد.`;

        return {
          text: msg,
          reply_markup: this.getMainKeyboard(),
        };
      }
    }

    // 13. Fallback response with buttons
    return {
      text: `پیام دریافت شد. برای ثبت هزینه روی «➕ ثبت هزینه جدید» بزنید یا مستقیماً مبلغ و خرید را بنویسید (مثلاً: 25.50 سوپرمارکت).`,
      reply_markup: this.getMainKeyboard(),
    };
  }

  /**
   * Handles Inline Button Callbacks
   */
  public handleCallbackQuery(
    chatId: string | number,
    dataStr: string,
    _messageId?: number,
    _senderName = 'کاربر'
  ): { reply: TelegramReply; answerText?: string } {
    const state = this.getState(chatId);

    if (dataStr === 'cancel') {
      this.resetState(chatId);
      return {
        reply: {
          text: 'عملیات لغو گردید. به منوی اصلی بازگشتید.',
          reply_markup: this.getMainKeyboard(),
        },
        answerText: 'انصراف داده شد',
      };
    }

    if (dataStr === 'action:new_expense') {
      state.step = 'awaiting_amount';
      state.tempExpense = {};
      return {
        reply: {
          text: `💵 <b>ثبت هزینه جدید (واحد پول: یورو €)</b>\n\nلطفاً مبلغ هزینه را به عدد وارد کنید:\n(مثال: <code>45.50</code> یا <code>25</code>)\n\nیا یکی از مبالغ متداول زیر را انتخاب کنید:`,
          reply_markup: {
            inline_keyboard: [
              [
                { text: '€ 10', callback_data: 'amt:10' },
                { text: '€ 20', callback_data: 'amt:20' },
                { text: '€ 50', callback_data: 'amt:50' },
                { text: '€ 100', callback_data: 'amt:100' },
              ],
              [{ text: '❌ انصراف', callback_data: 'cancel' }],
            ],
          },
        },
        answerText: 'در حال ثبت هزینه',
      };
    }

    // Fast amount selected via inline button
    if (dataStr.startsWith('amt:')) {
      const amtVal = parseFloat(dataStr.replace('amt:', ''));
      state.tempExpense.amount = amtVal;
      state.step = 'awaiting_category';
      return {
        reply: {
          text: `✅ مبلغ: <b>${formatCurrency(amtVal, '€', true)}</b>\n\n🏷️ لطفاً <b>دسته‌بندی</b> این خرید را انتخاب کنید:`,
          reply_markup: this.getCategoryInlineKeyboard(),
        },
        answerText: `مبلغ ${amtVal}€ انتخاب شد`,
      };
    }

    if (dataStr === 'action:history') {
      return {
        reply: this.generateRecentExpensesMessage(),
        answerText: 'آخرین هزینه‌ها',
      };
    }

    // Category selected
    if (dataStr.startsWith('cat:')) {
      const categoryId = dataStr.replace('cat:', '');
      const data = db.getData();
      const categoryObj = data.categories.find((c) => c.id === categoryId);

      state.tempExpense.category = categoryId;
      state.tempExpense.categoryName = categoryObj ? categoryObj.name : categoryId;
      state.tempExpense.categoryNameFa = categoryObj ? categoryObj.nameFa : categoryId;
      state.step = 'awaiting_description';

      const displayName = categoryObj?.nameFa || categoryObj?.name;

      return {
        reply: {
          text: `دسته‌بندی انتخاب شد: <b>${categoryObj?.icon} ${displayName}</b>\n\n📝 لطفاً توضیح کوتاهی برای این خرید بنویسید:\n(مثال: نان، شیر و میوه)\n\nیا دکمه زیر را لمس کنید:`,
          reply_markup: {
            inline_keyboard: [
              [{ text: '⏩ بدون توضیح', callback_data: 'skip_desc' }],
              [{ text: '❌ انصراف', callback_data: 'cancel' }],
            ],
          },
        },
        answerText: displayName,
      };
    }

    // Skip description
    if (dataStr === 'skip_desc') {
      state.tempExpense.description = '';
      state.step = 'awaiting_spender';

      return {
        reply: {
          text: `👤 این هزینه توسط چه کسی پرداخت شده است؟`,
          reply_markup: this.getSpenderInlineKeyboard(),
        },
        answerText: 'رد کردن توضیح',
      };
    }

    // Spender selected -> Finalize
    if (dataStr.startsWith('payer:')) {
      const payerName = dataStr.replace('payer:', '');
      state.tempExpense.paidBy = payerName;

      const fullExpense: Omit<Expense, 'id' | 'createdAt'> = {
        amount: state.tempExpense.amount || 0,
        category: state.tempExpense.category || 'other',
        categoryName: state.tempExpense.categoryName || 'General Household',
        categoryNameFa: state.tempExpense.categoryNameFa || 'سایر مخارج خانه',
        description: state.tempExpense.description || '',
        date: getTodayIsoDate(),
        time: getCurrentTimeStr(),
        paidBy: payerName,
        createdVia: 'telegram',
      };

      const saved = db.addExpense(fullExpense);
      this.resetState(chatId);

      const data = db.getData();
      const currency = '€';
      const gDate = getGregorianDateParts(saved.date);
      const catObj = data.categories.find((c) => c.id === saved.category);
      const icon = catObj ? catObj.icon : '🛒';
      const catName = saved.categoryNameFa || saved.categoryName;

      let msg = `✅ <b>هزینه با موفقیت در سیستم ثبت شد!</b>\n`;
      msg += `━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `💵 <b>مبلغ:</b> ${formatCurrency(saved.amount, currency, true)}\n`;
      msg += `🏷️ <b>دسته‌بندی:</b> ${icon} ${catName}\n`;
      if (saved.description) {
        msg += `📝 <b>توضیحات:</b> ${saved.description}\n`;
      }
      msg += `👤 <b>پرداخت‌کننده:</b> ${saved.paidBy}\n`;
      msg += `📅 <b>تاریخ:</b> ${gDate.formatted} (ساعت ${toPersianDigits(saved.time || '')})\n`;
      msg += `━━━━━━━━━━━━━━━━━━━━\n`;
      msg += `🔄 وضعیت مشترک هر دو کاربر همگام شد.`;

      return {
        reply: {
          text: msg,
          reply_markup: this.getMainKeyboard(),
        },
        answerText: 'با موفقیت ثبت شد ✅',
      };
    }

    return {
      reply: {
        text: 'دستور نامشخص است.',
        reply_markup: this.getMainKeyboard(),
      },
    };
  }

  public async callTelegramApi(
    token: string,
    method: string,
    payload: Record<string, unknown> = {},
    timeoutMs = 18000,
    externalSignal?: AbortSignal
  ) {
    if (!token) throw new Error('Telegram Bot Token is not configured');
    const url = `https://api.telegram.org/bot${token}/${method}`;
    const controller = new AbortController();

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        throw new Error('Aborted');
      }
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let timeoutId: NodeJS.Timeout | null = null;
    const timeoutPromise = new Promise<never>((_, reject) => {
      timeoutId = setTimeout(() => {
        controller.abort();
        reject(new Error(`Telegram API request timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      const fetchPromise = (async () => {
        const res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Connection': 'close',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });

        const text = await res.text();
        try {
          return JSON.parse(text);
        } catch {
          return {
            ok: false,
            error_code: res.status,
            description: res.status === 502 ? 'Bad Gateway' : (text.substring(0, 100) || `HTTP ${res.status}`),
          };
        }
      })();

      return await Promise.race([fetchPromise, timeoutPromise]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }
  }

  public async registerWebhook(token: string, webhookUrl: string) {
    const result = await this.callTelegramApi(token, 'setWebhook', {
      url: webhookUrl,
      drop_pending_updates: true,
      allowed_updates: ['message', 'callback_query'],
    });

    if (result.ok) {
      const botInfo = await this.callTelegramApi(token, 'getMe');
      const botUsername = botInfo.result?.username || '';

      db.updateTelegramConfig({
        botToken: token,
        botUsername,
        webhookUrl,
        webhookActive: true,
        pollingActive: false,
        lastUpdateTimestamp: Date.now(),
        lastErrorMessage: '',
      });
      return { ok: true, botUsername, result };
    } else {
      const errorMsg = result.description || 'Unknown Telegram API error';
      db.updateTelegramConfig({
        lastErrorMessage: errorMsg,
        webhookActive: false,
      });
      throw new Error(errorMsg);
    }
  }

  public async getBotStatus(token: string) {
    try {
      const me = await this.callTelegramApi(token, 'getMe');
      const webhookInfo = await this.callTelegramApi(token, 'getWebhookInfo');
      return {
        ok: true,
        bot: me.result,
        webhook: webhookInfo.result,
      };
    } catch (e: any) {
      return {
        ok: false,
        error: e.message || String(e),
      };
    }
  }

  /**
   * Robust message sender:
   * Uses HTML formatting first (immune to Markdown parenthesis/bracket errors),
   * and automatically falls back to plain text if HTML parsing ever fails.
   */
  public async sendTelegramMessage(token: string, chatId: string | number, reply: TelegramReply) {
    try {
      const res = await this.callTelegramApi(token, 'sendMessage', {
        chat_id: chatId,
        text: reply.text,
        parse_mode: 'HTML',
        reply_markup: reply.reply_markup,
      });

      if (res && res.ok) {
        this.logEvent(`[SEND OK] chatId=${chatId}`);
        return res;
      }

      this.logEvent(`[HTML SEND FAILED] chatId=${chatId} desc=${res?.description}`);

      // Fallback 1: strip tags and send raw text without parse_mode
      const rawText = reply.text.replace(/<\/?[^>]+(>|$)/g, '');
      const fallbackRes = await this.callTelegramApi(token, 'sendMessage', {
        chat_id: chatId,
        text: rawText,
        reply_markup: reply.reply_markup,
      });

      if (fallbackRes && fallbackRes.ok) {
        this.logEvent(`[FALLBACK SEND OK] chatId=${chatId}`);
        return fallbackRes;
      }

      // Fallback 2: send plain text without reply_markup in case markup caused error
      const plainRes = await this.callTelegramApi(token, 'sendMessage', {
        chat_id: chatId,
        text: rawText,
      });
      this.logEvent(`[RAW FALLBACK] chatId=${chatId} ok=${plainRes?.ok}`);
      return plainRes;
    } catch (err: any) {
      this.logEvent(`[SEND EXCEPTION] chatId=${chatId} err=${err.message}`);
      return { ok: false, error: err.message };
    }
  }
}

export const telegramBot = new TelegramBotManager();
