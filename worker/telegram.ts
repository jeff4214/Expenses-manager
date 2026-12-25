// Telegram Bot API client (outbound only). Uses fetch, so it runs on Workers.

export async function sendMessage(token: string, chatId: string, text: string, replyMarkup?: unknown): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
    }),
  });
  if (!res.ok) {
    // Log the status only. The URL contains the token, so never log it.
    console.error(`[telegram] sendMessage failed: HTTP ${res.status}`);
  }
}

/** Stops the loading spinner on an inline button. Required after every callback query. */
export async function answerCallbackQuery(token: string, callbackQueryId: string): Promise<void> {
  const res = await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ callback_query_id: callbackQueryId }),
  });
  if (!res.ok) {
    console.error(`[telegram] answerCallbackQuery failed: HTTP ${res.status}`);
  }
}

export interface TelegramCallbackQuery {
  id: string;
  data?: string;
  message?: {
    chat: { id: number };
  };
}

export interface TelegramUpdate {
  update_id: number;
  message?: {
    chat: { id: number };
    text?: string;
  };
  callback_query?: TelegramCallbackQuery;
}
