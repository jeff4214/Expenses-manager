import React, { useState } from 'react';
import {
  Wallet,
  Calendar,
  Search,
  Plus,
  Trash2,
  Clock,
  Bot,
  ArrowUpRight,
  TrendingDown,
  Tag,
  AlertTriangle,
} from 'lucide-react';
import type { Expense, Category, Partner, BudgetConfig } from '../types.ts';
import {
  formatCurrency,
  getGregorianDateParts,
  getTodayIsoDate,
} from '../utils/persianDate.ts';

interface DashboardViewProps {
  expenses: Expense[];
  categories: Category[];
  partners: Partner[];
  budget: BudgetConfig;
  onOpenAddModal: () => void;
  onDeleteExpense: (id: string) => Promise<void>;
  onOpenTelegramSimulator: () => void;
  onOpenTelegramConnect: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  expenses,
  categories,
  partners,
  budget,
  onOpenAddModal,
  onDeleteExpense,
  onOpenTelegramSimulator,
  onOpenTelegramConnect,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [selectedPartner, setSelectedPartner] = useState<string>('all');
  const [expenseToDelete, setExpenseToDelete] = useState<Expense | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const currency = budget.currency || '€';
  const todayIso = getTodayIsoDate();

  // Calculations for current Gregorian month
  const nowGregorian = getGregorianDateParts(new Date());
  const thisMonthExpenses = expenses.filter((e) => {
    const g = getGregorianDateParts(e.date);
    return g.yearMonthKey === nowGregorian.yearMonthKey;
  });

  const totalSpentThisMonth = thisMonthExpenses.reduce((sum, e) => sum + (e.amount || 0), 0);
  const totalSpentToday = expenses
    .filter((e) => e.date === todayIso)
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  const budgetTarget = budget.monthlyBudget || 2000;
  const budgetRemaining = Math.max(0, budgetTarget - totalSpentThisMonth);
  const budgetUsedPercent = budgetTarget > 0 ? Math.round((totalSpentThisMonth / budgetTarget) * 100) : 0;

  // Filtered expenses
  const filteredExpenses = expenses.filter((e) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      searchTerm === '' ||
      (e.description && e.description.toLowerCase().includes(term)) ||
      (e.categoryName && e.categoryName.toLowerCase().includes(term)) ||
      (e.categoryNameFa && e.categoryNameFa.includes(searchTerm)) ||
      (e.paidBy && e.paidBy.toLowerCase().includes(term));

    const matchesCategory = selectedCategory === 'all' || e.category === selectedCategory;
    const matchesPartner = selectedPartner === 'all' || e.paidBy === selectedPartner;

    return matchesSearch && matchesCategory && matchesPartner;
  });

  const confirmDelete = async () => {
    if (!expenseToDelete) return;
    setIsDeleting(true);
    try {
      await onDeleteExpense(expenseToDelete.id);
      setExpenseToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* 4 Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Month Spend */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-slate-600 transition">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Monthly Spending ({nowGregorian.monthName})</span>
            <div className="w-8 h-8 rounded-xl bg-blue-500/10 text-blue-400 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-white font-mono tracking-tight">
            {formatCurrency(totalSpentThisMonth, currency)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs">
            <span className="text-slate-400">Total entries:</span>
            <span className="text-blue-400 font-bold">{thisMonthExpenses.length} purchases</span>
          </div>
        </div>

        {/* Budget Target */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-slate-600 transition">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Monthly Budget Goal</span>
            <div className="w-8 h-8 rounded-xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-white font-mono tracking-tight">
            {formatCurrency(budgetTarget, currency)}
          </div>
          <div className="mt-3 flex items-center gap-2 text-xs">
            <div className="w-full bg-slate-700 h-1.5 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all ${
                  budgetUsedPercent > 90
                    ? 'bg-rose-500'
                    : budgetUsedPercent > 75
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, budgetUsedPercent)}%` }}
              ></div>
            </div>
            <span className="text-slate-300 font-bold shrink-0">{budgetUsedPercent}%</span>
          </div>
        </div>

        {/* Remaining Budget */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-slate-600 transition">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Remaining Balance</span>
            <div className="w-8 h-8 rounded-xl bg-indigo-500/10 text-indigo-400 flex items-center justify-center">
              <TrendingDown className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-white font-mono tracking-tight">
            {formatCurrency(budgetRemaining, currency)}
          </div>
          <div className="mt-3 flex items-center gap-1.5 text-xs text-slate-400">
            {budgetRemaining > 0 ? (
              <span className="text-emerald-400 font-medium">Safe buffer available</span>
            ) : (
              <span className="text-rose-400 font-medium">Over budget limit</span>
            )}
          </div>
        </div>

        {/* Today's Spend */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-slate-600 transition">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Spent Today</span>
            <div className="w-8 h-8 rounded-xl bg-purple-500/10 text-purple-400 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-white font-mono tracking-tight">
            {formatCurrency(totalSpentToday, currency)}
          </div>
          <div className="mt-3 flex items-center gap-1 text-xs text-slate-400">
            <span>Date:</span>
            <span className="text-slate-300 font-medium">{nowGregorian.formatted}</span>
          </div>
        </div>
      </div>

      {/* Quick Action Hero Banner */}
      <div className="bg-gradient-to-r from-blue-900/40 via-indigo-900/30 to-purple-900/40 border border-blue-500/20 rounded-2xl p-6 flex flex-col md:flex-row items-center justify-between gap-6 shadow-xl">
        <div className="space-y-1.5 text-center md:text-left">
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-blue-500/20 text-blue-300 text-xs font-semibold border border-blue-500/30">
            <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></span>
            Cross-Platform Shared System
          </div>
          <h2 className="text-lg md:text-xl font-bold text-white">
            Log expenses instantly via Telegram Robot on Android & iOS
          </h2>
          <p className="text-xs md:text-sm text-slate-300 max-w-xl">
            All purchases sent to your Telegram bot sync in real-time. Fast one-line syntax: <code className="bg-slate-800/80 px-1.5 py-0.5 rounded text-emerald-300 font-mono text-xs">45.50 groceries bread and milk</code>.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0 w-full md:w-auto">
          <button
            onClick={onOpenAddModal}
            className="flex-1 md:flex-initial px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl shadow-lg shadow-blue-900/40 transition flex items-center justify-center gap-2"
          >
            <Plus className="w-4 h-4" />
            Add Expense (Web)
          </button>
          <button
            onClick={onOpenTelegramConnect}
            className="flex-1 md:flex-initial px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-xs rounded-xl transition flex items-center justify-center gap-2"
          >
            <Bot className="w-4 h-4 text-blue-400" />
            Telegram Status
          </button>
        </div>
      </div>

      {/* Expenses History Table & Filter */}
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl shadow-xl overflow-hidden">
        {/* Table Header & Controls */}
        <div className="p-5 border-b border-slate-700/80 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-white">Household Expense History</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Showing {filteredExpenses.length} of {expenses.length} shared entries
            </p>
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2.5">
            {/* Search Input */}
            <div className="relative min-w-[200px] flex-1 sm:flex-initial">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search descriptions, categories..."
                className="w-full bg-slate-900/90 border border-slate-700 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Category Filter */}
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>

            {/* Partner Filter */}
            <select
              value={selectedPartner}
              onChange={(e) => setSelectedPartner(e.target.value)}
              className="bg-slate-900/90 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Spouses</option>
              {partners.map((p) => (
                <option key={p.id} value={p.name}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Expenses List */}
        {filteredExpenses.length === 0 ? (
          <div className="p-12 text-center text-slate-400 space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-slate-700/50 text-slate-400 flex items-center justify-center mx-auto">
              <Tag className="w-6 h-6" />
            </div>
            <p className="text-sm font-medium text-slate-300">No expenses found</p>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              No entries match the current filters. Log a new expense via the button above or through Telegram robot.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-700/50">
            {filteredExpenses.map((exp) => {
              const catObj = categories.find((c) => c.id === exp.category);
              const gDate = getGregorianDateParts(exp.date);

              return (
                <div
                  key={exp.id}
                  className="p-4 hover:bg-slate-700/20 transition flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 group"
                >
                  {/* Left: Category Icon & Details */}
                  <div className="flex items-center gap-3.5">
                    <div
                      className="w-10 h-10 rounded-xl flex items-center justify-center text-lg shrink-0"
                      style={{ backgroundColor: `${catObj?.color || '#3b82f6'}20` }}
                    >
                      {catObj?.icon || '🛒'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-white text-sm">
                          {exp.categoryName || catObj?.name}
                        </span>
                        {/* Channel Badge */}
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md font-medium border ${
                            exp.createdVia === 'telegram'
                              ? 'bg-blue-500/10 text-blue-300 border-blue-500/30'
                              : exp.createdVia === 'simulation'
                              ? 'bg-purple-500/10 text-purple-300 border-purple-500/30'
                              : 'bg-slate-700/60 text-slate-300 border-slate-600'
                          }`}
                        >
                          {exp.createdVia === 'telegram'
                            ? '📱 Telegram Bot'
                            : exp.createdVia === 'simulation'
                            ? '🤖 Simulator'
                            : '💻 Web Panel'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-0.5 line-clamp-1">
                        {exp.description || 'No description'}
                      </p>
                    </div>
                  </div>

                  {/* Right: Amount, Spender, Date & Delete Action */}
                  <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-4 border-t sm:border-t-0 pt-2 sm:pt-0 border-slate-800">
                    <div className="text-left sm:text-right">
                      <div className="text-sm font-black text-white font-mono">
                        {formatCurrency(exp.amount, currency)}
                      </div>
                      <div className="text-[11px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span className="text-blue-400 font-medium">Paid by {exp.paidBy}</span>
                        <span>•</span>
                        <span>{gDate.formatted}</span>
                      </div>
                    </div>

                    <button
                      onClick={() => setExpenseToDelete(exp)}
                      title="Delete expense"
                      className="p-2 text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 rounded-lg transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Delete Confirmation In-App Modal (Safe inside iframes) */}
      {expenseToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="w-full max-w-md bg-slate-800 border border-slate-700 rounded-2xl shadow-2xl p-6 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/20 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-bold text-white text-base">Delete Expense Record?</h3>
                <p className="text-xs text-slate-400">
                  This action will permanently delete this record from the database.
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-slate-900/90 rounded-xl border border-slate-700/60 text-xs space-y-1.5">
              <div className="flex justify-between text-slate-300">
                <span>Amount:</span>
                <span className="font-bold text-white font-mono">
                  {formatCurrency(expenseToDelete.amount, currency)}
                </span>
              </div>
              <div className="flex justify-between text-slate-300">
                <span>Category:</span>
                <span className="font-medium text-slate-200">{expenseToDelete.categoryName}</span>
              </div>
              {expenseToDelete.description && (
                <div className="flex justify-between text-slate-300">
                  <span>Description:</span>
                  <span className="text-slate-200 truncate max-w-[200px]">
                    {expenseToDelete.description}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-slate-300">
                <span>Paid by:</span>
                <span className="text-blue-400 font-medium">{expenseToDelete.paidBy}</span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setExpenseToDelete(null)}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={isDeleting}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-lg shadow-rose-900/30 disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
