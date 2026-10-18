import React from 'react';
import {
  Wallet,
  PieChart,
  Bot,
  Settings,
  Plus,
  BookOpen,
} from 'lucide-react';
import type { TelegramConfig } from '../types.ts';

interface NavbarProps {
  activeTab: 'dashboard' | 'report' | 'simulator' | 'guide';
  setActiveTab: (tab: 'dashboard' | 'report' | 'simulator' | 'guide') => void;
  onOpenAddModal: () => void;
  onOpenConnectModal: () => void;
  onOpenSettingsModal: () => void;
  botConfig: TelegramConfig;
  isConnectedLive: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  onOpenAddModal,
  onOpenConnectModal,
  onOpenSettingsModal,
  botConfig,
  isConnectedLive,
}) => {
  return (
    <header className="sticky top-0 z-40 bg-slate-900/90 backdrop-blur-md border-b border-slate-800">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-2">
          {/* Logo & Branding */}
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-500 flex items-center justify-center text-white shadow-lg shadow-emerald-900/40 font-black">
              €
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-black text-white tracking-tight">
                  FairShare
                </h1>
                <span className="hidden sm:inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-slate-700">
                  Couple Expense Tracker
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px]">
                <span
                  className={`w-2 h-2 rounded-full ${
                    isConnectedLive ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                  }`}
                />
                <span className="text-slate-400">
                  {isConnectedLive ? 'Live Sync Active' : 'Connecting...'}
                </span>
              </div>
            </div>
          </div>

          {/* Navigation Tabs (Desktop) */}
          <nav className="hidden md:flex items-center gap-1 bg-slate-800/80 p-1 rounded-xl border border-slate-700/80">
            <button
              onClick={() => setActiveTab('dashboard')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'dashboard'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/50'
              }`}
            >
              <Wallet className="w-3.5 h-3.5" />
              Expenses
            </button>

            <button
              onClick={() => setActiveTab('report')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'report'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/50'
              }`}
            >
              <PieChart className="w-3.5 h-3.5" />
              Monthly Report
            </button>

            <button
              onClick={() => setActiveTab('simulator')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'simulator'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/50'
              }`}
            >
              <Bot className="w-3.5 h-3.5" />
              Telegram Bot
            </button>

            <button
              onClick={() => setActiveTab('guide')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                activeTab === 'guide'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-slate-300 hover:text-white hover:bg-slate-700/50'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              How It Works & Setup
            </button>
          </nav>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            {/* Telegram Bot Connect Button */}
            <button
              onClick={onOpenConnectModal}
              className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 border ${
                botConfig.webhookActive || botConfig.pollingActive
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                  : 'bg-blue-500/10 text-blue-300 border-blue-500/30 hover:bg-blue-500/20'
              }`}
              title="Connect Telegram Bot"
            >
              <Bot className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {botConfig.webhookActive || botConfig.pollingActive ? 'Bot Connected' : 'Connect Telegram'}
              </span>
            </button>

            {/* Settings Button */}
            <button
              onClick={onOpenSettingsModal}
              className="p-2 text-slate-400 hover:text-white bg-slate-800/80 hover:bg-slate-750 border border-slate-700/80 rounded-xl transition"
              title="Household & Budget Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            {/* Quick Add Button */}
            <button
              onClick={onOpenAddModal}
              className="flex items-center gap-1.5 px-3 sm:px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-xl transition shadow-lg shadow-emerald-900/30 active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span className="hidden sm:inline">Add Expense</span>
            </button>
          </div>
        </div>

        {/* Mobile Navigation Tabs (visible on small screens) */}
        <div className="flex md:hidden items-center justify-around py-2 border-t border-slate-800 text-xs">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`flex-1 py-1.5 text-center font-bold rounded-lg transition ${
              activeTab === 'dashboard' ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-400'
            }`}
          >
            Expenses
          </button>
          <button
            onClick={() => setActiveTab('report')}
            className={`flex-1 py-1.5 text-center font-bold rounded-lg transition ${
              activeTab === 'report' ? 'text-emerald-400 bg-emerald-500/10' : 'text-slate-400'
            }`}
          >
            Report
          </button>
          <button
            onClick={() => setActiveTab('simulator')}
            className={`flex-1 py-1.5 text-center font-bold rounded-lg transition ${
              activeTab === 'simulator' ? 'text-blue-400 bg-blue-500/10' : 'text-slate-400'
            }`}
          >
            Telegram Bot
          </button>
          <button
            onClick={() => setActiveTab('guide')}
            className={`flex-1 py-1.5 text-center font-bold rounded-lg transition ${
              activeTab === 'guide' ? 'text-purple-400 bg-purple-500/10' : 'text-slate-400'
            }`}
          >
            Setup Guide
          </button>
        </div>
      </div>
    </header>
  );
};
