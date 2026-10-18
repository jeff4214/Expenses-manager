import React, { useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  AlertCircle,
  Copy,
  ExternalLink,
  Bot,
  Send,
  HelpCircle,
  ShieldCheck,
  RefreshCw,
  Server,
  Zap,
  Terminal,
} from 'lucide-react';
import type { TelegramConfig } from '../types.ts';

interface TelegramConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  botConfig: TelegramConfig;
  onUpdateConfig: (botToken: string, useWebhook: boolean) => Promise<any>;
}

export const TelegramConnectModal: React.FC<TelegramConnectModalProps> = ({
  isOpen,
  onClose,
  botConfig,
  onUpdateConfig,
}) => {
  const [tokenInput, setTokenInput] = useState(botConfig.botToken || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error' | 'info';
    text: string;
  } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [testChatId, setTestChatId] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);
  const [logs, setLogs] = useState<Array<{ time: string; message: string }>>([]);

  const fetchStatusAndLogs = async () => {
    try {
      const res = await fetch('/api/telegram/status');
      const data = await res.json();
      if (data.logs && Array.isArray(data.logs)) {
        setLogs(data.logs);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (isOpen) {
      setTokenInput(botConfig.botToken || '');
      fetchStatusAndLogs();
      const interval = setInterval(fetchStatusAndLogs, 3500);
      return () => clearInterval(interval);
    }
  }, [isOpen, botConfig.botToken]);

  if (!isOpen) return null;

  const handleSaveToken = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tokenInput.trim()) {
      setStatusMessage({ type: 'error', text: 'Please enter a valid Telegram Bot Token' });
      return;
    }

    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      const res = await onUpdateConfig(tokenInput.trim(), false);
      setStatusMessage({
        type: 'success',
        text: `Bot configured and listening successfully! Username: @${res.botUsername || botConfig.botUsername || 'your_bot'}`,
      });
      fetchStatusAndLogs();
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Error connecting to Telegram API',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReconnect = async () => {
    setIsReconnecting(true);
    try {
      const res = await fetch('/api/telegram/reconnect', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        setStatusMessage({
          type: 'success',
          text: 'Bot connection restarted fresh! Try sending /start in Telegram.',
        });
        fetchStatusAndLogs();
      }
    } catch (err: any) {
      setStatusMessage({
        type: 'error',
        text: err.message || 'Error restarting bot listener',
      });
    } finally {
      setIsReconnecting(false);
    }
  };

  const handleSendTestMessage = async () => {
    if (!testChatId.trim()) return;
    setIsTesting(true);
    setTestResult(null);

    try {
      const res = await fetch('/api/telegram/test-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: testChatId.trim() }),
      });
      const data = await res.json();
      if (data.ok) {
        setTestResult('✅ Test message and interactive buttons sent to your Telegram chat successfully!');
        fetchStatusAndLogs();
      } else {
        setTestResult(`❌ Failed to send: ${data.description || data.error || 'Check Chat ID'}`);
      }
    } catch (err: any) {
      setTestResult(`❌ Error: ${err.message}`);
    } finally {
      setIsTesting(false);
    }
  };

  const botLink = botConfig.botUsername ? `https://t.me/${botConfig.botUsername}` : '';

  const copyToClipboard = () => {
    if (botLink) {
      navigator.clipboard.writeText(botLink);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-2xl bg-slate-800 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700 bg-slate-800/80">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-blue-500/20 text-blue-400 rounded-xl">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-base">Connect Real Telegram Bot</h3>
              <p className="text-xs text-slate-400">
                Setup your Telegram bot for Euro expense tracking on Android & iOS
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          {/* Status Alert */}
          {statusMessage && (
            <div
              className={`p-3.5 rounded-xl border flex items-center gap-2.5 text-sm ${
                statusMessage.type === 'success'
                  ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                  : 'bg-red-500/15 border-red-500/40 text-red-300'
              }`}
            >
              {statusMessage.type === 'success' ? (
                <CheckCircle2 className="w-5 h-5 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 shrink-0" />
              )}
              <span>{statusMessage.text}</span>
            </div>
          )}

          {/* Current Status Box */}
          <div className="bg-slate-900/80 border border-slate-700/80 rounded-2xl p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                  botConfig.pollingActive
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-amber-500/20 text-amber-400'
                }`}
              >
                <Bot className="w-6 h-6" />
              </div>
              <div>
                <div className="font-bold text-white text-sm flex items-center gap-2">
                  Connection Status:
                  {botConfig.pollingActive ? (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-ping"></span>
                      Listening Live (Ready for /start & Buttons)
                    </span>
                  ) : (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30">
                      Token not configured yet
                    </span>
                  )}
                </div>
                {botConfig.botUsername && (
                  <div className="text-xs text-blue-400 mt-0.5 font-mono">
                    @{botConfig.botUsername}
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {botConfig.botUsername && (
                <>
                  <a
                    href={botLink}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5 shadow-md shadow-blue-900/30"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open @{botConfig.botUsername}
                  </a>
                  <button
                    onClick={copyToClipboard}
                    className="p-2 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-xl border border-slate-700 transition"
                    title="Copy link"
                  >
                    {copiedLink ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </>
              )}
              {botConfig.botToken && (
                <button
                  type="button"
                  onClick={handleReconnect}
                  disabled={isReconnecting}
                  className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs font-medium rounded-xl border border-slate-700 transition flex items-center gap-1.5"
                  title="Restart Polling Listener"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isReconnecting ? 'animate-spin' : ''}`} />
                  Reconnect Bot
                </button>
              )}
            </div>
          </div>

          {/* Quick Troubleshooting in Persian */}
          <div className="bg-blue-950/40 border border-blue-800/40 rounded-xl p-4 text-right dir-rtl space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-300">
              <span>راهنمای فعال‌سازی دکمه‌ها در گوشی:</span>
            </div>
            <ul className="text-xs text-slate-300 space-y-1.5 list-disc list-inside leading-relaxed">
              <li>
                در تلگرام گوشی خود به ربات پیام <code>/start</code> یا <code>شروع</code> بفرستید تا کیبورد فارسی ظاهر شود.
              </li>
              <li>
                وقتی روی <strong>«➕ ثبت هزینه جدید»</strong> می‌زنید، ربات مبالغ پیشنهادی (۱۰€، ۲۰€، ۵۰€، ۱۰۰€) را نمایش می‌دهد یا می‌توانید هر عددی مثل <code>35.50</code> را تایپ کنید.
              </li>
              <li>
                می‌توانید خریدهای خود را مستقیماً در یک خط بدون دکمه ثبت کنید: مثلاً <code>45.50 سوپرمارکت گوشت و مرغ</code>.
              </li>
              <li>
                اگر در صورت قطعی اینترنت دکمه‌ها پاسخ ندادند، روی دکمه <strong>«Reconnect Bot»</strong> بالا کلیک کنید تا ارتباط فوراً تجدید شود.
              </li>
            </ul>
          </div>

          {/* 24/7 Keep-Alive Tip in Persian */}
          <div className="bg-amber-950/40 border border-amber-700/40 rounded-xl p-4 text-right dir-rtl space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-300">
              <span>روشن نگه داشتن ۲۴ ساعته ربات (بدون نیاز به لپ‌تاپ):</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              محیط پیش‌نمایش وقتی تب مرورگر لپ‌تاپ بسته می‌شود، بعد از چند دقیقه به خواب (Sleep) می‌رود. برای این‌که ربات حتی وقتی لپ‌تاپ کاملاً خاموش است ۲۴ ساعته بیدار بماند، کافی است در سایت رایگان <strong>UptimeRobot.com</strong> ثبت‌نام کنید و آدرس زیر را برای پایش ۵ دقیقه‌ای ثبت نمایید:
            </p>
            <div className="bg-slate-900/90 p-2 rounded border border-slate-700 font-mono text-[11px] text-emerald-400 select-all text-left dir-ltr overflow-x-auto">
              https://ais-pre-7ntrede7bghzmvsqyvsnee-534483857597.europe-west1.run.app/api/health
            </div>
          </div>

          {/* Live Activity Logs */}
          <div className="bg-slate-950/80 border border-slate-800 rounded-xl p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 font-mono">
              <span className="flex items-center gap-1.5 text-slate-300 font-bold">
                <Terminal className="w-3.5 h-3.5 text-blue-400" />
                Live Telegram Activity Logs:
              </span>
              <span className="text-[10px] text-slate-500">Auto-refreshing</span>
            </div>
            <div className="bg-slate-900 rounded-lg p-2.5 max-h-36 overflow-y-auto space-y-1 font-mono text-[11px]">
              {logs.length === 0 ? (
                <div className="text-slate-500 italic">No events logged yet. Messages from Telegram will appear here live.</div>
              ) : (
                logs.slice(0, 15).map((log, i) => (
                  <div key={i} className="flex gap-2 text-slate-300">
                    <span className="text-slate-500 shrink-0">[{log.time}]</span>
                    <span className={log.message.includes('ERROR') || log.message.includes('Conflict') ? 'text-amber-400' : log.message.includes('INCOMING') ? 'text-emerald-400' : 'text-slate-300'}>
                      {log.message}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Setup Guide */}
          <div className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 space-y-3">
            <h4 className="text-sm font-bold text-slate-200 flex items-center gap-2">
              <HelpCircle className="w-4 h-4 text-blue-400" />
              BotFather Setup Instructions:
            </h4>
            <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside pl-1 leading-relaxed">
              <li>
                Open the official Telegram app on your iPhone or Android and search for <strong className="text-blue-400 font-mono">@BotFather</strong>.
              </li>
              <li>
                Send the command <span className="bg-slate-900 px-1.5 py-0.5 rounded text-emerald-400 font-mono">/newbot</span>.
              </li>
              <li>
                Choose a display name (e.g. <span className="text-white">Our Family Expenses</span>).
              </li>
              <li>
                Choose a unique username ending in "bot" (e.g. <span className="text-white font-mono">RezaSaraExpenseBot</span>).
              </li>
              <li>
                Copy the HTTP API token BotFather gives you (looks like <span className="font-mono text-slate-400">123456789:AA...</span>) and paste it below.
              </li>
            </ol>
          </div>

          {/* Form */}
          <form onSubmit={handleSaveToken} className="space-y-4">
            <div>
              <label className="text-sm font-medium text-slate-200 mb-1.5 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                Telegram HTTP API Token
              </label>
              <input
                type="text"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="123456789:ABCdefGhIJKlmNoPQRsTUVwxyZ..."
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white font-mono placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex-1 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition shadow-lg shadow-blue-900/30 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Connecting Bot...
                  </>
                ) : (
                  <>
                    <Zap className="w-4 h-4" />
                    Save & Activate Bot
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Test Message Box (if token is entered) */}
          {botConfig.botToken && (
            <div className="border-t border-slate-700/80 pt-5 space-y-3">
              <h4 className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <Send className="w-4 h-4 text-emerald-400" />
                Send Test Message & Buttons to Telegram
              </h4>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={testChatId}
                  onChange={(e) => setTestChatId(e.target.value)}
                  placeholder="Your numeric Telegram Chat ID"
                  className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-mono placeholder-slate-500"
                />
                <button
                  type="button"
                  onClick={handleSendTestMessage}
                  disabled={isTesting || !testChatId.trim()}
                  className="px-4 py-2 bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-white text-xs font-bold rounded-xl transition flex items-center gap-1.5"
                >
                  {isTesting ? 'Sending...' : 'Send Test'}
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                (Tip: To find your Telegram Chat ID, send a quick message to <span className="font-mono text-blue-400">@userinfobot</span> in Telegram).
              </p>
              {testResult && (
                <div className="text-xs p-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200">
                  {testResult}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
