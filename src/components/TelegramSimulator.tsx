import React, { useState, useEffect, useRef } from 'react';
import {
  Send,
  RotateCcw,
  Sparkles,
  Bot,
  User,
  Smartphone,
  ExternalLink,
  ChevronDown,
  Info,
} from 'lucide-react';
import type { Partner } from '../types.ts';

interface Message {
  id: string;
  sender: 'user' | 'bot';
  senderName: string;
  text: string;
  time: string;
  replyMarkup?: {
    inline_keyboard?: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
    keyboard?: Array<Array<{ text: string }>>;
  };
}

interface TelegramSimulatorProps {
  partners: Partner[];
  onExpenseAddedOrChanged?: () => void;
  onOpenConnectModal?: () => void;
}

export const TelegramSimulator: React.FC<TelegramSimulatorProps> = ({
  partners,
  onExpenseAddedOrChanged,
  onOpenConnectModal,
}) => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [currentSpouse, setCurrentSpouse] = useState(partners[0]?.name || 'Partner 1');
  const [activeReplyKeyboard, setActiveReplyKeyboard] = useState<Array<Array<{ text: string }>>>([
    [{ text: '➕ ثبت هزینه جدید' }, { text: '📊 گزارش ماهانه' }],
    [{ text: '📜 آخرین هزینه‌ها' }, { text: '💰 وضعیت بودجه' }],
    [{ text: '👥 سهم خرج‌ها' }, { text: '📱 داشبورد آنلاین' }],
    [{ text: '❓ راهنمای ربات' }],
  ]);
  const [isLoading, setIsLoading] = useState(false);
  const [showReplyKeyboard, setShowReplyKeyboard] = useState(true);
  const chatScrollRef = useRef<HTMLDivElement>(null);

  // Initialize with /start on mount
  useEffect(() => {
    if (messages.length === 0) {
      sendMessage('/start', false);
    }
  }, []);

  // Auto scroll to bottom
  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, isLoading]);

  const getTimeString = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };

  const sendMessage = async (textToSend: string, isUserAction = true) => {
    const text = textToSend.trim();
    if (!text) return;

    if (isUserAction) {
      const userMsg: Message = {
        id: `msg-${Date.now()}-${Math.random()}`,
        sender: 'user',
        senderName: currentSpouse,
        text,
        time: getTimeString(),
      };
      setMessages((prev) => [...prev, userMsg]);
      setInputText('');
    }

    setIsLoading(true);

    try {
      const res = await fetch('/api/telegram/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          chatId: `sim-user-${currentSpouse}`,
          senderName: currentSpouse,
        }),
      });

      const data = await res.json();
      if (data.reply) {
        const botMsg: Message = {
          id: `bot-${Date.now()}-${Math.random()}`,
          sender: 'bot',
          senderName: 'Family Bot',
          text: data.reply.text,
          time: getTimeString(),
          replyMarkup: data.reply.reply_markup,
        };

        setMessages((prev) => [...prev, botMsg]);

        if (data.reply.reply_markup?.keyboard) {
          setActiveReplyKeyboard(data.reply.reply_markup.keyboard);
          setShowReplyKeyboard(true);
        }

        if (
          data.reply.text.includes('موفقیت') ||
          data.reply.text.includes('ثبت شد')
        ) {
          onExpenseAddedOrChanged?.();
        }
      }
    } catch (e) {
      console.error('Simulator error:', e);
      setMessages((prev) => [
        ...prev,
        {
          id: `bot-err-${Date.now()}`,
          sender: 'bot',
          senderName: 'Family Bot',
          text: '⚠️ Connection error with the server.',
          time: getTimeString(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleCallbackClick = async (callbackData?: string) => {
    if (!callbackData) return;
    setIsLoading(true);
    try {
      const res = await fetch('/api/telegram/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callbackData,
          chatId: `sim-user-${currentSpouse}`,
          senderName: currentSpouse,
        }),
      });

      const data = await res.json();
      if (data.reply) {
        const botMsg: Message = {
          id: `bot-${Date.now()}-${Math.random()}`,
          sender: 'bot',
          senderName: 'Family Bot',
          text: data.reply.text,
          time: getTimeString(),
          replyMarkup: data.reply.reply_markup,
        };

        setMessages((prev) => [...prev, botMsg]);

        if (data.reply.reply_markup?.keyboard) {
          setActiveReplyKeyboard(data.reply.reply_markup.keyboard);
        }

        if (
          data.reply.text.includes('موفقیت') ||
          data.reply.text.includes('ثبت شد')
        ) {
          onExpenseAddedOrChanged?.();
        }
      }
    } catch (e) {
      console.error('Callback error:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetChat = () => {
    setMessages([]);
    setTimeout(() => {
      sendMessage('/start', false);
    }, 100);
  };

  // Helper to render markdown bold and lines
  const renderBotText = (raw: string) => {
    const lines = raw.split('\n');
    return (
      <div className="space-y-1 text-sm leading-relaxed" dir="auto">
        {lines.map((line, idx) => {
          if (line.startsWith('━━━━')) {
            return <div key={idx} className="border-t border-slate-600/40 my-1" />;
          }

          const formatted = line.replace(/\*(.*?)\*/g, '<strong class="font-bold text-white">$1</strong>');
          return (
            <p
              key={idx}
              className="text-slate-200"
              dangerouslySetInnerHTML={{ __html: formatted }}
            />
          );
        })}
      </div>
    );
  };

  return (
    <div className="max-w-4xl mx-auto py-4">
      {/* Top Banner & Spouse Switcher */}
      <div className="bg-slate-800/90 border border-slate-700/80 rounded-2xl p-4 mb-4 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-lg">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600/20 text-blue-400 flex items-center justify-center">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-bold text-white flex items-center gap-2">
              Live Telegram Bot Simulator
              <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                Synced with Database (€)
              </span>
            </h3>
            <p className="text-xs text-slate-400">
              Interactive preview with Persian keyboard navigation. Any expense logged here immediately syncs with the Euro dashboard.
            </p>
          </div>
        </div>

        {/* Spouse Switcher */}
        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <span className="text-xs text-slate-300 font-medium">Send as:</span>
          <div className="inline-flex bg-slate-900/80 p-1 rounded-xl border border-slate-700">
            {partners.map((p) => {
              const active = currentSpouse === p.name;
              return (
                <button
                  key={p.id}
                  onClick={() => setCurrentSpouse(p.name)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <User className="w-3.5 h-3.5" />
                  {p.name}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Telegram Phone Screen Container */}
      <div className="w-full max-w-xl mx-auto bg-slate-950 border-2 border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[700px] relative">
        {/* Telegram Header */}
        <div className="bg-slate-900 border-b border-slate-800 px-4 py-3 flex items-center justify-between z-10">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white font-bold shadow-md">
                <Bot className="w-5 h-5" />
              </div>
              <span className="absolute bottom-0 right-0 w-3 h-3 bg-emerald-500 border-2 border-slate-900 rounded-full"></span>
            </div>
            <div>
              <div className="font-bold text-white text-sm flex items-center gap-1.5">
                هم‌خرج | ربات مخارج خانواده
              </div>
              <div className="text-[11px] text-blue-400">bot • online (auto-sync)</div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={handleResetChat}
              title="Reset conversation"
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            {onOpenConnectModal && (
              <button
                onClick={onOpenConnectModal}
                title="Connect real Telegram bot"
                className="flex items-center gap-1 text-xs px-2.5 py-1.5 bg-blue-600/30 text-blue-300 hover:bg-blue-600 hover:text-white rounded-lg transition font-medium"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Connect Real Bot
              </button>
            )}
          </div>
        </div>

        {/* Telegram Chat Message History */}
        <div
          ref={chatScrollRef}
          className="flex-1 p-4 overflow-y-auto space-y-4 bg-slate-950/90 bg-[radial-gradient(#1e293b_1px,transparent_1px)] [background-size:16px_16px]"
        >
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} max-w-[90%] ${
                  isUser ? 'ml-auto mr-0' : 'mr-auto ml-0'
                }`}
              >
                {/* Sender badge */}
                <span className="text-[10px] text-slate-400 mb-1 px-1">
                  {isUser ? msg.senderName : 'هم‌خرج Bot'}
                </span>

                {/* Chat Bubble */}
                <div
                  className={`p-3.5 rounded-2xl shadow-sm text-sm relative ${
                    isUser
                      ? 'bg-blue-600 text-white rounded-tr-none'
                      : 'bg-slate-800/95 border border-slate-700/80 text-slate-200 rounded-tl-none'
                  }`}
                >
                  {isUser ? (
                    <p className="font-medium whitespace-pre-wrap">{msg.text}</p>
                  ) : (
                    renderBotText(msg.text)
                  )}

                  {/* Timestamp */}
                  <div className="flex justify-end items-center gap-1 mt-1 text-[10px] text-slate-400">
                    <span>{msg.time}</span>
                    {isUser && <span>✓✓</span>}
                  </div>
                </div>

                {/* Inline Persian Keyboard Buttons */}
                {msg.replyMarkup?.inline_keyboard && (
                  <div className="mt-2 w-full space-y-1.5">
                    {msg.replyMarkup.inline_keyboard.map((row, rIdx) => (
                      <div key={rIdx} className="flex gap-1.5 w-full">
                        {row.map((btn, bIdx) => {
                          if (btn.url) {
                            return (
                              <a
                                key={bIdx}
                                href={btn.url}
                                target="_blank"
                                rel="noreferrer"
                                className="flex-1 py-2 px-3 text-center text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-blue-300 hover:text-white rounded-xl border border-slate-700 transition flex items-center justify-center gap-1"
                              >
                                {btn.text}
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            );
                          }
                          return (
                            <button
                              key={bIdx}
                              onClick={() => handleCallbackClick(btn.callback_data)}
                              className="flex-1 py-2 px-3 text-center text-xs font-semibold bg-slate-800/95 hover:bg-slate-750 text-white rounded-xl border border-slate-700/90 hover:border-slate-600 transition shadow-sm active:scale-95 font-['Vazirmatn',system-ui,sans-serif]"
                            >
                              {btn.text}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs text-slate-400 bg-slate-800/60 w-fit px-3 py-2 rounded-xl">
              <div className="flex gap-1">
                <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce"></span>
                <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce [animation-delay:0.2s]"></span>
                <span className="w-1.5 h-1.5 bg-blue-400 rounded-full animate-bounce [animation-delay:0.4s]"></span>
              </div>
              <span>Typing...</span>
            </div>
          )}
        </div>

        {/* Telegram Reply Keyboard in Persian */}
        {showReplyKeyboard && activeReplyKeyboard.length > 0 && (
          <div className="bg-slate-900/95 border-t border-slate-800 p-2 space-y-1.5 font-['Vazirmatn',system-ui,sans-serif]">
            <div className="flex items-center justify-between px-1">
              <span className="text-[10px] text-slate-400 flex items-center gap-1">
                <Sparkles className="w-3 h-3 text-blue-400" />
                کیبورد فارسی تلگرام (Persian Buttons)
              </span>
              <button
                onClick={() => setShowReplyKeyboard(!showReplyKeyboard)}
                className="text-[10px] text-slate-400 hover:text-slate-200"
              >
                Hide Keyboard
              </button>
            </div>
            {activeReplyKeyboard.map((row, rIdx) => (
              <div key={rIdx} className="flex gap-1.5">
                {row.map((btn, bIdx) => (
                  <button
                    key={bIdx}
                    onClick={() => sendMessage(btn.text)}
                    className="flex-1 py-2 px-2 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-xl border border-slate-700/80 transition active:scale-95 shadow-sm text-center truncate"
                  >
                    {btn.text}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        {/* Telegram Input Bar */}
        <div className="bg-slate-900 border-t border-slate-800 p-2.5 flex items-center gap-2">
          {!showReplyKeyboard && (
            <button
              onClick={() => setShowReplyKeyboard(true)}
              className="p-2 text-blue-400 hover:bg-slate-800 rounded-xl transition"
              title="Show Persian Telegram Buttons"
            >
              <ChevronDown className="w-5 h-5 rotate-180" />
            </button>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage(inputText);
            }}
            className="flex-1 flex items-center gap-2"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={`Message as ${currentSpouse}... (e.g., 45.50 groceries or ۴۵.۵۰ سوپرمارکت)`}
              className="flex-1 bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!inputText.trim() || isLoading}
              className="p-2.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded-xl transition shadow-md"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>

      {/* Quick Tips */}
      <div className="mt-4 bg-slate-800/40 border border-slate-700/60 rounded-xl p-3 text-xs text-slate-400 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-slate-300">💡 Fast Natural Text Entry:</strong> Both partners can type quick amounts with a description in one message in Persian or English, such as:
          <span className="font-mono text-emerald-400 bg-slate-900 px-1.5 py-0.5 rounded mx-1">45.50 سوپرمارکت شیر و نان</span>
          or
          <span className="font-mono text-emerald-400 bg-slate-900 px-1.5 py-0.5 rounded mx-1">60 بنزین</span>
          or
          <span className="font-mono text-emerald-400 bg-slate-900 px-1.5 py-0.5 rounded mx-1">€25 cafe</span>
          . The bot will automatically categorize, record the Euro amount, and sync with the database.
        </div>
      </div>
    </div>
  );
};
