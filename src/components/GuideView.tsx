import React, { useState } from 'react';
import {
  Server,
  Bot,
  Database,
  Smartphone,
  ExternalLink,
  Terminal,
  ShieldCheck,
  Zap,
  Moon,
  Sun,
  Activity,
  Copy,
  CheckCircle2,
  Trash2,
} from 'lucide-react';

interface GuideViewProps {
  onOpenConnectModal: () => void;
  onOpenSimulator: () => void;
}

export const GuideView: React.FC<GuideViewProps> = ({
  onOpenConnectModal,
}) => {
  const [copiedUrl, setCopiedUrl] = useState(false);

  const sharedAppUrl = 'https://ais-pre-7ntrede7bghzmvsqyvsnee-534483857597.europe-west1.run.app';
  const healthCheckUrl = `${sharedAppUrl}/api/health`;

  const copyHealthUrl = () => {
    navigator.clipboard.writeText(healthCheckUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div className="max-w-5xl mx-auto space-y-8 py-4">
      {/* Hero */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-850 border border-slate-700/80 rounded-2xl p-6 sm:p-8 shadow-xl">
        <div className="flex items-center gap-3 text-emerald-400 text-xs font-bold tracking-wider uppercase mb-2">
          <Server className="w-4 h-4" />
          Architecture & 24/7 Deployment Guide
        </div>
        <h2 className="text-2xl sm:text-3xl font-black text-white">
          Why Does the Bot Sleep & How to Keep It Running 24/7
        </h2>
        <p className="text-sm text-slate-300 mt-2 max-w-2xl leading-relaxed">
          Clear answers to why the robot paused when closing your laptop, how permanent deletions now work, and how to keep your Telegram bot active 24/7 without your laptop.
        </p>
      </div>

      {/* Part 1: Why the Bot Slept & The 24/7 Solution */}
      <div className="bg-slate-800/80 border border-amber-500/30 rounded-2xl p-6 shadow-xl space-y-5 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-amber-500/5 rounded-full blur-2xl pointer-events-none"></div>

        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-400 flex items-center justify-center shrink-0">
            <Moon className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">
              1. Why Did the Robot Only Respond When You Opened the Laptop Page?
            </h3>
            <p className="text-xs text-slate-400">
              Understanding Google Cloud Run container sleep and how to keep it awake
            </p>
          </div>
        </div>

        <div className="text-sm text-slate-300 space-y-3 leading-relaxed">
          <p>
            When you were using <strong className="text-blue-300">https://aistudio.google.com/apps/...</strong> on your laptop, you were connected to the <em>development container</em>. In serverless cloud platforms like Google Cloud Run:
          </p>
          <ul className="list-disc list-inside space-y-1.5 pl-2 text-xs text-slate-300">
            <li>
              When you close the browser tab or your laptop, Google Cloud Run <strong>scales the development container to zero (sleeps)</strong> after a few minutes of inactivity to save compute.
            </li>
            <li>
              While the container is asleep, the Node.js Telegram listener process is paused.
            </li>
            <li>
              As soon as you opened the AI Studio page on your laptop again, Cloud Run woke up the server, and the bot immediately resumed!
            </li>
          </ul>
        </div>

        {/* The 100% Free 24/7 Solution */}
        <div className="bg-slate-900/90 border border-emerald-500/30 rounded-xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm">
            <Sun className="w-5 h-5" />
            How to Keep the Robot Awake 24/7 (Free Forever - No Laptop Needed):
          </div>

          <p className="text-xs text-slate-300 leading-relaxed">
            You can keep the server permanently awake by setting up a <strong>free automated pinger</strong> (like <a href="https://uptimerobot.com" target="_blank" rel="noreferrer" className="text-blue-400 underline font-semibold">UptimeRobot.com</a> or <a href="https://cron-job.org" target="_blank" rel="noreferrer" className="text-blue-400 underline font-semibold">cron-job.org</a>). They send a tiny ping every 5 minutes so Cloud Run never goes to sleep!
          </p>

          <div className="space-y-2 bg-slate-950 p-4 rounded-lg border border-slate-800 text-xs">
            <div className="text-slate-400 font-medium">Your Dedicated 24/7 Health-Check URL:</div>
            <div className="flex items-center gap-2">
              <code className="text-emerald-400 font-mono flex-1 bg-slate-900 px-3 py-2 rounded border border-slate-700 select-all overflow-x-auto">
                {healthCheckUrl}
              </code>
              <button
                onClick={copyHealthUrl}
                className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded text-xs font-semibold flex items-center gap-1.5 border border-slate-700 transition shrink-0"
              >
                {copiedUrl ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy URL
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="text-xs text-slate-300 space-y-1 pl-1">
            <div className="font-semibold text-white">3 Simple Steps on UptimeRobot (Takes 1 Minute):</div>
            <ol className="list-decimal list-inside space-y-1 text-slate-400">
              <li>Go to <strong className="text-blue-300">uptimerobot.com</strong> (Free sign up).</li>
              <li>Click <strong>+ Add New Monitor</strong>, select Monitor Type: <strong>HTTP(s)</strong>.</li>
              <li>Paste the URL above and set Monitoring Interval to <strong>5 minutes</strong>.</li>
            </ol>
            <p className="text-emerald-400 text-[11px] pt-1">
              ✓ Once set, your Telegram bot will answer on your phone 24/7, 365 days a year, even when all your laptops and computers are completely turned off!
            </p>
          </div>
        </div>
      </div>

      {/* Part 2: Permanent Deletion Fix */}
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 shadow-lg space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-white">
              2. Why Were Deleted Spending Items Not Removing Permanently?
            </h3>
            <p className="text-xs text-slate-400">
              Fixing seed data re-initialization and browser iframe dialog blocks
            </p>
          </div>
        </div>

        <div className="text-sm text-slate-300 space-y-3 leading-relaxed">
          <p>
            This happened because of two technical reasons, both of which are now permanently fixed:
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-4 space-y-2">
              <div className="font-bold text-rose-400 text-xs flex items-center gap-1.5">
                <span>Issue 1: Mock Seed Data Re-generation</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Earlier, the server had 4 default mock demo expenses (<code className="text-slate-300">exp-1</code> through <code className="text-slate-300">exp-4</code>) hardcoded in <code className="text-slate-300">initialData</code>. Whenever a server instance restarted or scaled, it would re-seed those dummy items.
              </p>
              <div className="text-xs text-emerald-400 font-medium">
                ✓ Fixed: Seed mock expenses have been completely deleted from both the database and code.
              </div>
            </div>

            <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-4 space-y-2">
              <div className="font-bold text-rose-400 text-xs flex items-center gap-1.5">
                <span>Issue 2: Browser iframe confirm() Block</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                The delete action previously used the browser's native <code className="text-slate-300">window.confirm()</code>. Modern browsers inside iframes often block native confirm popups, causing clicks to silently fail.
              </p>
              <div className="text-xs text-emerald-400 font-medium">
                ✓ Fixed: Replaced with a custom in-app modal that deletes permanently on every browser & phone.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Part 3: Architecture & Message Flow */}
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 shadow-lg space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
          <Server className="w-5 h-5 text-blue-400" />
          3. How the Message Flow Works
        </h3>

        {/* Visual Flow diagram */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 pt-2">
          {/* Step 1 */}
          <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                <span>STEP 1</span>
                <Smartphone className="w-4 h-4 text-emerald-400" />
              </div>
              <h4 className="font-bold text-white text-sm">Your Phones</h4>
              <p className="text-xs text-slate-400 mt-1">
                You (Android) and your spouse (iOS) press the Persian buttons in Telegram or type a quick expense.
              </p>
            </div>
            <div className="text-[11px] text-emerald-400 font-mono mt-3">Telegram Client</div>
          </div>

          {/* Step 2 */}
          <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                <span>STEP 2</span>
                <Bot className="w-4 h-4 text-blue-400" />
              </div>
              <h4 className="font-bold text-white text-sm">Telegram Cloud</h4>
              <p className="text-xs text-slate-400 mt-1">
                Telegram's global servers receive your button click and queue it securely on api.telegram.org.
              </p>
            </div>
            <div className="text-[11px] text-blue-400 font-mono mt-3">api.telegram.org</div>
          </div>

          {/* Step 3 */}
          <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                <span>STEP 3</span>
                <Server className="w-4 h-4 text-purple-400" />
              </div>
              <h4 className="font-bold text-white text-sm">App Backend (Node.js)</h4>
              <p className="text-xs text-slate-400 mt-1">
                The server fetches the update, records the Euro amount, saves it to the shared database, and answers immediately.
              </p>
            </div>
            <div className="text-[11px] text-purple-400 font-mono mt-3">Long Polling Engine</div>
          </div>

          {/* Step 4 */}
          <div className="bg-slate-900/90 border border-slate-700/80 rounded-xl p-4 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs text-slate-400 font-bold mb-2">
                <span>STEP 4</span>
                <Database className="w-4 h-4 text-amber-400" />
              </div>
              <h4 className="font-bold text-white text-sm">Shared DB & Live Sync</h4>
              <p className="text-xs text-slate-400 mt-1">
                Data persists in <code className="text-white text-[11px]">db.json</code> and broadcasts via Server-Sent Events (SSE) so both phones see updates instantly.
              </p>
            </div>
            <div className="text-[11px] text-amber-400 font-mono mt-3">Real-time SSE</div>
          </div>
        </div>
      </div>

      {/* Part 4: Self-Hosting Alternative (Render, VPS, Railway) */}
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-6 shadow-lg space-y-4">
        <h3 className="text-lg font-bold text-white flex items-center gap-2.5">
          <Terminal className="w-5 h-5 text-purple-400" />
          4. Alternative: Deploying to Free Permanent Hosting (Render.com, Railway, VPS)
        </h3>
        <p className="text-xs text-slate-300 leading-relaxed">
          If you ever want to run your bot completely independently outside Google Cloud Run:
        </p>

        <div className="bg-slate-950 rounded-xl p-4 font-mono text-xs text-slate-200 space-y-2 border border-slate-800 overflow-x-auto">
          <div className="text-slate-500"># 1. Download or clone this project repository</div>
          <div className="text-emerald-400">npm install</div>
          <div className="text-slate-500 mt-2"># 2. Build production assets</div>
          <div className="text-emerald-400">npm run build</div>
          <div className="text-slate-500 mt-2"># 3. Start the permanent server</div>
          <div className="text-emerald-400">npm start</div>
        </div>

        <div className="p-3.5 bg-slate-900/60 rounded-xl border border-slate-700 text-xs text-slate-400 space-y-1">
          <div className="font-bold text-slate-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            Recommended Free Services for 24/7 Bots:
          </div>
          <p>
            <strong>Render.com</strong> (Free Web Service / Background Worker) and <strong>Railway.app</strong> run 24/7 processes that never sleep.
          </p>
        </div>
      </div>
    </div>
  );
};
