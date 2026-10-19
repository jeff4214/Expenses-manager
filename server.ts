import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { db } from './server/db.ts';
import { telegramBot } from './server/telegramBot.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const isDev = process.env.NODE_ENV !== 'production';

// Body parsers
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Health check for 24/7 uptime monitors (UptimeRobot, Cron-job.org, Render health check, etc.)
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    uptime: process.uptime(),
    time: new Date().toISOString(),
    botPolling: telegramBot.isPolling(),
    expensesCount: db.getData().expenses.length,
    storage: db.getStorageStatus(),
  });
});

app.get('/api/database/status', (_req, res) => {
  res.json(db.getStorageStatus());
});

app.post('/api/database/sync', async (_req, res) => {
  const success = await db.syncFromCloud();
  res.json({ success, status: db.getStorageStatus() });
});

// --- API Endpoints ---

// 1. Get full state
app.get('/api/data', (_req, res) => {
  res.json(db.getData());
});

// Backup / export data
app.get('/api/data/export', (_req, res) => {
  res.setHeader('Content-Disposition', 'attachment; filename="family-expenses-backup.json"');
  res.setHeader('Content-Type', 'application/json');
  res.send(JSON.stringify(db.getData(), null, 2));
});

// Restore / import data
app.post('/api/data/import', (req, res) => {
  try {
    const imported = db.importData(req.body);
    res.json({ success: true, data: imported });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Invalid backup data' });
  }
});

// Download full project ZIP for GitHub / Render deployment
app.get('/api/download-zip', (_req, res) => {
  const zipPath = path.resolve(__dirname, 'family-expenses-telegram-bot.zip');
  if (fs.existsSync(zipPath)) {
    res.download(zipPath, 'family-expenses-telegram-bot.zip');
  } else {
    res.status(404).send('ZIP file not found');
  }
});

// 2. Real-time Server-Sent Events (SSE)
app.get('/api/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  // Send initial ping
  res.write(`event: connected\ndata: ${JSON.stringify({ time: Date.now() })}\n\n`);

  const unsubscribe = db.subscribeSSE((dataStr) => {
    res.write(dataStr);
  });

  // Keep alive ping
  const interval = setInterval(() => {
    res.write(': keepalive\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(interval);
    unsubscribe();
  });
});

// 3. Add expense
app.post('/api/expenses', (req, res) => {
  try {
    const { amount, category, categoryName, description, date, time, paidBy, createdVia } = req.body;
    if (!amount || isNaN(Number(amount))) {
      return res.status(400).json({ error: 'مبلغ هزینه الزامی و باید عدد باشد' });
    }

    const newExpense = db.addExpense({
      amount: Number(amount),
      category: category || 'other',
      categoryName: categoryName || 'سایر مخارج خانه',
      description: description || '',
      date,
      time,
      paidBy: paidBy || 'رضا',
      createdVia: createdVia || 'web',
    });

    res.status(201).json(newExpense);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'خطا در ثبت هزینه' });
  }
});

// 4. Update expense
app.put('/api/expenses/:id', (req, res) => {
  try {
    const updated = db.updateExpense(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ error: 'هزینه یافت نشد' });
    }
    res.json(updated);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. Delete expense
app.delete('/api/expenses/:id', (req, res) => {
  const success = db.deleteExpense(req.params.id);
  if (!success) {
    return res.status(404).json({ error: 'هزینه یافت نشد' });
  }
  res.json({ success: true, id: req.params.id });
});

// 6. Monthly report
app.get('/api/reports/monthly', (req, res) => {
  const key = req.query.monthKey as string | undefined;
  const report = db.getMonthlyReport(key);
  res.json(report);
});

// 7. Update budget
app.post('/api/budget', (req, res) => {
  const updated = db.updateBudget(req.body);
  res.json(updated);
});

// 8. Update partners
app.post('/api/partners', (req, res) => {
  const { partners } = req.body;
  if (!Array.isArray(partners)) {
    return res.status(400).json({ error: 'لیست شرکا نامعتبر است' });
  }
  const updated = db.updatePartners(partners);
  res.json(updated);
});

// 9. Telegram Simulator endpoint (for testing in browser)
app.post('/api/telegram/simulate', (req, res) => {
  const { text, chatId = 'sim-chat-1', senderName = 'رضا', callbackData } = req.body;

  if (callbackData) {
    const result = telegramBot.handleCallbackQuery(chatId, callbackData, undefined, senderName);
    return res.json(result);
  }

  const reply = telegramBot.handleMessage(chatId, text || '', senderName);
  res.json({ reply });
});

// 10. Telegram Webhook endpoint (Called by Telegram servers if webhook is enabled)
app.post('/api/telegram/webhook', async (req, res) => {
  res.status(200).send('OK');

  try {
    const update = req.body;
    const botConfig = db.getData().botConfig;
    const token = botConfig.botToken || process.env.TELEGRAM_BOT_TOKEN;

    if (!token) return;
    await telegramBot.processIncomingUpdate(token, update);
  } catch (err) {
    console.error('Error handling Telegram webhook update:', err);
  }
});

// 11. Configure Telegram Bot (Auto-starts Long Polling for direct reliability)
app.post('/api/telegram/config', async (req, res) => {
  try {
    const { botToken, mode = 'polling' } = req.body;
    if (!botToken) {
      telegramBot.stopPolling();
      db.updateTelegramConfig({
        botToken: '',
        botUsername: '',
        webhookActive: false,
        pollingActive: false,
        lastErrorMessage: '',
      });
      return res.json({ success: true, message: 'Telegram configuration cleared' });
    }

    // Verify token with Telegram getMe
    const botInfo = await telegramBot.callTelegramApi(botToken, 'getMe');
    if (!botInfo.ok) {
      return res.status(400).json({ error: botInfo.description || 'Invalid Telegram bot token' });
    }

    const botUsername = botInfo.result?.username || '';

    // If explicit webhook requested on custom public server
    const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
    const isAiStudioDevUrl = appUrl.includes('ais-dev') || appUrl.includes('ais-pre');

    if (mode === 'webhook' && !isAiStudioDevUrl && appUrl.startsWith('https://')) {
      telegramBot.stopPolling();
      const webhookUrl = `${appUrl}/api/telegram/webhook`;
      const result = await telegramBot.registerWebhook(botToken, webhookUrl);
      return res.json({
        success: true,
        mode: 'webhook',
        webhookActive: true,
        pollingActive: false,
        botUsername: result.botUsername,
        webhookUrl,
      });
    } else {
      // Default & Recommended: Long Polling (works 100% behind proxies, dev URLs, and firewalls)
      await telegramBot.startPolling(botToken);
      return res.json({
        success: true,
        mode: 'polling',
        pollingActive: true,
        webhookActive: false,
        botUsername,
      });
    }
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Error configuring Telegram bot' });
  }
});

// Start / Stop Polling manually
app.post('/api/telegram/start-polling', async (req, res) => {
  const config = db.getData().botConfig;
  const token = config.botToken || process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(400).json({ error: 'No Telegram bot token configured' });
  await telegramBot.startPolling(token);
  res.json({ success: true, pollingActive: true });
});

app.post('/api/telegram/stop-polling', (_req, res) => {
  telegramBot.stopPolling();
  res.json({ success: true, pollingActive: false });
});

// Reconnect polling cleanly
app.post('/api/telegram/reconnect', async (_req, res) => {
  const config = db.getData().botConfig;
  const token = config.botToken || process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(400).json({ error: 'No Telegram bot token configured' });
  telegramBot.stopPolling();
  await new Promise((r) => setTimeout(r, 1000));
  await telegramBot.startPolling(token);
  res.json({ success: true, message: 'Reconnected successfully' });
});

// 12. Check Telegram Status
app.get('/api/telegram/status', async (_req, res) => {
  const config = db.getData().botConfig;
  const token = config.botToken || process.env.TELEGRAM_BOT_TOKEN;

  if (!token) {
    return res.json({
      configured: false,
      config,
    });
  }

  const status = await telegramBot.getBotStatus(token);
  res.json({
    configured: true,
    config: {
      ...config,
      pollingActive: telegramBot.isPolling(),
    },
    status,
    logs: telegramBot.getLogs(),
  });
});

// 13. Send test message
app.post('/api/telegram/test-message', async (req, res) => {
  try {
    const { chatId } = req.body;
    const config = db.getData().botConfig;
    const token = config.botToken || process.env.TELEGRAM_BOT_TOKEN;

    if (!token) {
      return res.status(400).json({ error: 'Telegram Bot Token is not configured' });
    }
    if (!chatId) {
      return res.status(400).json({ error: 'Chat ID is required' });
    }

    const testReply = {
      text: '🔔 *پیام آزمایشی از سامانه مدیریت مخارج خانواده*\n\nارتباط ربات با سرور و دیتابیس مشترک با موفقیت برقرار است! ✅\nهم‌اکنون می‌توانید دکمه‌های زیر را لمس کنید:',
      reply_markup: telegramBot.getMainKeyboard(),
    };

    const result = await telegramBot.sendTelegramMessage(token, chatId, testReply);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Error sending test message' });
  }
});

// --- Server & Vite Setup ---
async function startServer() {
  // 1. Initial Cloud Database synchronization from Upstash Redis (if configured)
  await db.syncFromCloud().catch((err: any) => {
    console.error('[Startup] Upstash Redis initial sync error:', err.message);
  });

  if (isDev) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.resolve(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);

    const isAiStudio = Boolean(
      process.env.APPLET_ID ||
      process.env.GOOGLE_RUNTIME ||
      process.env.CNB_STACK_ID ||
      process.env.APP_URL?.includes('run.app')
    );
    const isRender = Boolean(
      !isAiStudio && (
        process.env.RENDER ||
        process.env.RENDER_SERVICE_ID ||
        process.env.RENDER_EXTERNAL_HOSTNAME
      )
    );
    const isProduction = process.env.NODE_ENV === 'production' && !isAiStudio;
    const isExplicitlyEnabled = process.env.ENABLE_BOT_POLLING === 'true' && !isAiStudio;

    // Auto-start polling on Render.com (Production) or when explicitly requested.
    // In local AI Studio Dev, keep polling disabled on boot so Render runs 24/7 without conflicts!
    const shouldPoll = isRender || isProduction || isExplicitlyEnabled;
    const configuredToken = db.getData().botConfig.botToken || process.env.TELEGRAM_BOT_TOKEN;

    if (shouldPoll && configuredToken) {
      console.log(`[TelegramBot] Auto-starting polling on ${isRender ? 'Render.com (Production)' : 'server boot'}...`);
      telegramBot.startPolling(configuredToken).catch((err) => {
        console.error('Error starting Telegram polling on boot:', err);
      });
    } else {
      console.log('[TelegramBot] Polling disabled in AI Studio Dev server so Render.com can run 24/7 exclusively.');
    }
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
});
