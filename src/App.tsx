import React, { useState, useEffect, useCallback } from 'react';
import { Navbar } from './components/Navbar.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { MonthlyReportView } from './components/MonthlyReportView.tsx';
import { GuideView } from './components/GuideView.tsx';
import { AddExpenseModal } from './components/AddExpenseModal.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { DEFAULT_CATEGORIES } from './utils/persianDate.ts';
import type { HouseholdData, Partner, BudgetConfig, MonthlyReport } from './types.ts';

// The Worker has no live-event stream, so the dashboard refreshes on a timer.
const POLL_INTERVAL_MS = 15000;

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
      webhookActive: true,
      pollingActive: false,
    },
  });

  const [monthlyReport, setMonthlyReport] = useState<MonthlyReport | null>(null);
  const [activeTab, setActiveTab] = useState<'dashboard' | 'report' | 'guide'>('dashboard');
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [isConnectedLive, setIsConnectedLive] = useState(false);

  // Loads the household data and the current month's report.
  const fetchData = useCallback(async () => {
    try {
      const [resData, resReport] = await Promise.all([fetch('/api/data'), fetch('/api/reports/monthly')]);
      if (!resData.ok || !resReport.ok) {
        throw new Error(`HTTP ${resData.status} / ${resReport.status}`);
      }
      setData(await resData.json());
      setMonthlyReport(await resReport.json());
      setIsConnectedLive(true);
    } catch (e) {
      setIsConnectedLive(false);
      console.error('Failed to refresh data:', e);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const timer = setInterval(fetchData, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [fetchData]);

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
      body: JSON.stringify(newExpenseData),
    });

    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error || 'Failed to record expense');
    }
    await fetchData();
  };

  const handleDeleteExpense = async (id: string) => {
    const res = await fetch(`/api/expenses/${id}`, { method: 'DELETE' });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error || 'Failed to delete expense');
    }
    await fetchData();
  };

  const handleUpdatePartners = async (partners: Partner[]) => {
    const res = await fetch('/api/partners', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ partners }),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error || 'Failed to save partners');
    }
    await fetchData();
  };

  const handleUpdateBudget = async (budget: Partial<BudgetConfig>) => {
    const res = await fetch('/api/budget', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(budget),
    });
    if (!res.ok) {
      const err = (await res.json()) as { error?: string };
      throw new Error(err.error || 'Failed to save budget');
    }
    await fetchData();
  };

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-['Inter',system-ui,sans-serif]">
      {/* Main Navbar */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenAddModal={() => setIsAddModalOpen(true)}
        onOpenSettingsModal={() => setIsSettingsModalOpen(true)}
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

        {activeTab === 'guide' && <GuideView />}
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
