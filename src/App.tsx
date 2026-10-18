import React, { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { MonthlyReportView } from './components/MonthlyReportView.tsx';
import { TelegramSimulator } from './components/TelegramSimulator.tsx';
import { GuideView } from './components/GuideView.tsx';
import { AddExpenseModal } from './components/AddExpenseModal.tsx';
import { TelegramConnectModal } from './components/TelegramConnectModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { DEFAULT_CATEGORIES, formatCurrency } from './utils/persianDate.ts';
import type {
  HouseholdData,
  Expense,
  Partner,
  BudgetConfig,
  TelegramConfig,
  MonthlyReport,
} from './types.ts';

export default function App() {
  const [data, setData] = useState<HouseholdData>({
    partners: [
      { id: 'p1', name: 'Partner 1', role: 'partner1', avatarColor: '#3b82f6' },
      { id: 'p2', name: 'Partner 2', role: 'partner2', avatarColor: '#ec4899' },
    ],
    categories: DEFAULT_CATEGORIES,
    expenses: [],
    budget: {
      monthlyBudget: 2000,
      currency: '€',
      notifyThresholdPercent: 85,
    },
    botConfig: {
      botToken: '',
      botUsername: '',
      webhookUrl: '',
      webhookActive: false,
      pollingActive: false,
    },
  });

  const [monthlyReport, setMonthlyReport] = useState<MonthlyReport | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'report' | 'simulator' | 'guide'>('dashboard');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isConnectModalOpen, setIsConnectModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isConnectedLive, setIsConnectedLive] = useState(false);
  const [notification, setNotification] = useState<{ message: string; sub?: string } | null>(null);

  // Fetch initial data
  const fetchData = useCallback(async () => {
    try {
      const [resData, resReport] = await Promise.all([
        fetch('/api/data'),
        fetch('/api/reports/monthly'),
      ]);

      if (resData.ok) {
        const fullData: HouseholdData = await resData.json();
        setData(fullData);
      }
      if (resReport.ok) {
        const report: MonthlyReport = await resReport.json();
        setMonthlyReport(report);
      }
    } catch (e) {
      console.error('Failed to fetch initial data:', e);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Connect to SSE for real-time live synchronization
  useEffect(() => {
    let eventSource: EventSource | null = null;
    let reconnectTimeout: NodeJS.Timeout | null = null;

    const connectSSE = () => {
      eventSource = new EventSource('/api/events');

      eventSource.onopen = () => {
        setIsConnectedLive(true);
      };

      eventSource.addEventListener('expense_added', (e: MessageEvent) => {
        try {
          const newExp: Expense = JSON.parse(e.data);
          setData((prev) => ({
            ...prev,
            expenses: [newExp, ...prev.expenses.filter((x) => x.id !== newExp.id)],
          }));

          fetch('/api/reports/monthly')
            .then((r) => r.json())
            .then(setMonthlyReport)
            .catch(() => {});

          setNotification({
            message: `New expense logged: ${formatCurrency(newExp.amount, '€')}`,
            sub: `${newExp.categoryName} by ${newExp.paidBy} (${newExp.createdVia === 'telegram' ? 'Telegram Bot' : 'Web'})`,
          });
          setTimeout(() => setNotification(null), 4000);
        } catch {
          // ignore
        }
      });

      eventSource.addEventListener('expense_deleted', (e: MessageEvent) => {
        try {
          const { id } = JSON.parse(e.data);
          setData((prev) => ({
            ...prev,
            expenses: prev.expenses.filter((x) => x.id !== id),
          }));
          fetch('/api/reports/monthly')
            .then((r) => r.json())
            .then(setMonthlyReport)
            .catch(() => {});
        } catch {
          // ignore
        }
      });

      eventSource.addEventListener('budget_updated', (e: MessageEvent) => {
        try {
          const newBudget: BudgetConfig = JSON.parse(e.data);
          setData((prev) => ({ ...prev, budget: newBudget }));
          fetch('/api/reports/monthly')
            .then((r) => r.json())
            .then(setMonthlyReport)
            .catch(() => {});
        } catch {
          // ignore
        }
      });

      eventSource.addEventListener('partners_updated', (e: MessageEvent) => {
        try {
          const newPartners: Partner[] = JSON.parse(e.data);
          setData((prev) => ({ ...prev, partners: newPartners }));
        } catch {
          // ignore
        }
      });

      eventSource.addEventListener('bot_config_updated', (e: MessageEvent) => {
        try {
          const newBotConfig: TelegramConfig = JSON.parse(e.data);
          setData((prev) => ({ ...prev, botConfig: newBotConfig }));
        } catch {
          // ignore
        }
      });

      eventSource.onerror = () => {
        setIsConnectedLive(false);
        eventSource?.close();
        reconnectTimeout = setTimeout(connectSSE, 4000);
      };
    };

    connectSSE();

    return () => {
      eventSource?.close();
      if (reconnectTimeout) clearTimeout(reconnectTimeout);
    };
  }, []);

  // Actions
  const handleAddExpense = async (newExpenseData: {
    amount: number;
    category: string;
    categoryName: string;
    categoryNameFa?: string;
    description: string;
    date: string;
    paidBy: string;
  }) => {
    const res = await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...newExpenseData,
        createdVia: 'web',
      }),
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to record expense');
    }

    const created: Expense = await res.json();
    setData((prev) => ({
      ...prev,
      expenses: [created, ...prev.expenses.filter((e) => e.id !== created.id)],
    }));

    const repRes = await fetch('/api/reports/monthly');
    if (repRes.ok) {
      setMonthlyReport(await repRes.json());
    }
  };

  const handleDeleteExpense = async (id: string) => {
    const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Failed to delete expense');
    }

    setData((prev) => ({
      ...prev,
      expenses: prev.expenses.filter((e) => e.id !== id),
    }));

    const repRes = await fetch('/api/reports/monthly');
    if (repRes.ok) {
      setMonthlyReport(await repRes.json());
    }
  };

  const handleUpdatePartners = async (partners: Partner[]) => {
    const res = await fetch('/api/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partners }),
    });
    if (res.ok) {
      const updated = await res.json();
      setData((prev) => ({ ...prev, partners: updated }));
    }
  };

  const handleUpdateBudget = async (budget: Partial<BudgetConfig>) => {
    const res = await fetch('/api/budget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(budget),
    });
    if (res.ok) {
      const updated = await res.json();
      setData((prev) => ({ ...prev, budget: updated }));
      const repRes = await fetch('/api/reports/monthly');
      if (repRes.ok) {
        setMonthlyReport(await repRes.json());
      }
    }
  };

  const handleUpdateTelegramConfig = async (token: string, setupWebhook: boolean) => {
    const res = await fetch('/api/telegram/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ botToken: token, setupWebhook }),
    });

    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.error || 'Failed to connect to Telegram');
    }

    fetchData();
    return data;
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-['Inter',system-ui,sans-serif]">
      {/* Toast Notification */}
      {notification && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-emerald-600 text-white px-5 py-3 rounded-2xl shadow-2xl border border-emerald-400/40 flex flex-col items-center animate-in fade-in slide-in-from-top duration-300">
          <span className="font-bold text-sm">{notification.message}</span>
          {notification.sub && (
            <span className="text-xs text-emerald-100 mt-0.5">{notification.sub}</span>
          )}
        </div>
      )}

      {/* Main Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        onOpenConnectModal={() => setIsConnectModalOpen(true)}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
        botConfig={data.botConfig}
        isConnectedLive={isConnectedLive}
      />

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {activeTab === 'dashboard' && (
          <DashboardView
            expenses={data.expenses}
            categories={data.categories}
            partners={data.partners}
            budget={data.budget}
            onOpenAddModal={() => setIsAddModalOpen(true)}
            onDeleteExpense={handleDeleteExpense}
            onOpenTelegramSimulator={() => setActiveTab('simulator')}
            onOpenTelegramConnect={() => setIsConnectModalOpen(true)}
          />
        )}

        {activeTab === 'report' && monthlyReport && (
          <MonthlyReportView
            report={monthlyReport}
            categories={data.categories}
            partners={data.partners}
            currency={data.budget.currency}
          />
        )}

        {activeTab === 'simulator' && (
          <TelegramSimulator
            partners={data.partners}
            onExpenseAddedOrChanged={fetchData}
            onOpenConnectModal={() => setIsConnectModalOpen(true)}
          />
        )}

        {activeTab === 'guide' && (
          <GuideView
            onOpenConnectModal={() => setIsConnectModalOpen(true)}
            onOpenSimulator={() => setActiveTab('simulator')}
          />
        )}
      </main>

      {/* Modals */}
      <AddExpenseModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        categories={data.categories}
        partners={data.partners}
        currency={data.budget.currency}
        onAddExpense={handleAddExpense}
      />

      <TelegramConnectModal
        isOpen={isConnectModalOpen}
        onClose={() => setIsConnectModalOpen(false)}
        botConfig={data.botConfig}
        onUpdateConfig={handleUpdateTelegramConfig}
      />

      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        partners={data.partners}
        budget={data.budget}
        expenses={data.expenses}
        onUpdatePartners={handleUpdatePartners}
        onUpdateBudget={handleUpdateBudget}
      />
    </div>
  );
}
