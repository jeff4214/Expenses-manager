import React from 'react';
import {
  PieChart,
  Calendar,
  Wallet,
  Users,
  TrendingUp,
  AlertTriangle,
  CheckCircle,
  Printer,
} from 'lucide-react';
import type { MonthlyReport, Category, Partner } from '../types.ts';
import { formatCurrency } from '../utils/persianDate.ts';

interface MonthlyReportViewProps {
  report: MonthlyReport;
  categories: Category[];
  partners: Partner[];
  currency: string;
}

export const MonthlyReportView: React.FC<MonthlyReportViewProps> = ({
  report,
  currency = '€',
}) => {
  const isOverBudget = report.totalExpenses > report.budgetTarget && report.budgetTarget > 0;
  const isCloseToBudget = report.budgetUsedPercent >= 80 && !isOverBudget;

  // Safe daily spend for remaining days of Gregorian month
  const today = new Date();
  const daysInMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  const remainingDays = Math.max(1, daysInMonth - today.getDate() + 1);
  const safeDailySpend = Math.max(0, Math.round((report.budgetRemaining / remainingDays) * 100) / 100);

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-850 border border-slate-700/80 rounded-2xl p-6 shadow-xl flex flex-col md:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center border border-emerald-500/30 shadow-inner">
            <PieChart className="w-7 h-7" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black text-white">
                Monthly Spending Report: {report.monthName} {report.year}
              </h2>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-semibold border border-emerald-500/30">
                Euro (€)
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Synchronized household expense analytics and partner balance breakdown
            </p>
          </div>
        </div>

        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2 bg-slate-700/70 hover:bg-slate-750 text-slate-200 rounded-xl border border-slate-600/50 text-xs font-semibold transition"
        >
          <Printer className="w-4 h-4" />
          Print / PDF Export
        </button>
      </div>

      {/* 4 Key Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Expenses */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Total Month Spending</span>
            <Wallet className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-white tracking-tight">
            {formatCurrency(report.totalExpenses, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-2 flex items-center gap-1">
            <span>Entries logged:</span>
            <strong className="text-slate-200 font-bold">{report.expenseCount} purchases</strong>
          </div>
        </div>

        {/* Budget Target */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Monthly Budget Goal</span>
            <Calendar className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-black text-white tracking-tight">
            {formatCurrency(report.budgetTarget, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-2 flex items-center gap-1">
            <span>Budget consumed:</span>
            <strong
              className={`font-bold ${
                isOverBudget ? 'text-rose-400' : isCloseToBudget ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {report.budgetUsedPercent}%
            </strong>
          </div>
        </div>

        {/* Budget Remaining */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Budget Remaining</span>
            {isOverBudget ? (
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            ) : (
              <CheckCircle className="w-4 h-4 text-emerald-400" />
            )}
          </div>
          <div
            className={`text-2xl font-black tracking-tight ${
              isOverBudget ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {formatCurrency(report.budgetRemaining, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-2">
            {isOverBudget ? '⚠️ Budget limit exceeded' : 'Within target comfort zone'}
          </div>
        </div>

        {/* Safe Daily Allowance */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-slate-400 text-xs font-medium mb-2">
            <span>Daily Spending Allowance</span>
            <TrendingUp className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-black text-purple-300 tracking-tight">
            {formatCurrency(safeDailySpend, currency)}
          </div>
          <div className="text-xs text-slate-400 mt-2">
            For {remainingDays} remaining days this month
          </div>
        </div>
      </div>

      {/* Budget Progress Bar */}
      <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg">
        <div className="flex items-center justify-between text-xs font-bold mb-2">
          <span className="text-slate-200">Budget Consumption Progress</span>
          <span
            className={
              isOverBudget ? 'text-rose-400' : isCloseToBudget ? 'text-amber-400' : 'text-emerald-400'
            }
          >
            {report.budgetUsedPercent}% used
          </span>
        </div>
        <div className="w-full bg-slate-900 rounded-full h-3.5 overflow-hidden p-0.5 border border-slate-700">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              isOverBudget
                ? 'bg-gradient-to-r from-amber-500 to-rose-500'
                : isCloseToBudget
                ? 'bg-gradient-to-r from-emerald-500 to-amber-500'
                : 'bg-gradient-to-r from-teal-500 to-emerald-500'
            }`}
            style={{ width: `${Math.min(100, report.budgetUsedPercent)}%` }}
          />
        </div>
      </div>

      {/* Two Column Layout: Categories Breakdown & Spouse Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Categories Breakdown */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-700 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <PieChart className="w-4 h-4 text-emerald-400" />
              Category Breakdown
            </h3>
            <span className="text-xs text-slate-400">
              {report.categoryBreakdown.length} active categories
            </span>
          </div>

          {report.categoryBreakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No expenses recorded for this month yet.
            </div>
          ) : (
            <div className="space-y-3">
              {report.categoryBreakdown.map((cat) => (
                <div key={cat.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-base">{cat.icon}</span>
                      <span className="font-semibold text-white">{cat.name}</span>
                      <span className="text-slate-400 text-[11px]">
                        ({cat.count} purchases)
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-slate-200">
                        {formatCurrency(cat.total, currency)}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded border border-emerald-500/20">
                        {cat.percentage}%
                      </span>
                    </div>
                  </div>
                  {/* Category progress bar */}
                  <div className="w-full bg-slate-900 rounded-full h-2 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${cat.percentage}%`,
                        backgroundColor: cat.color || '#10b981',
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Spouses Spending Comparison */}
        <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-slate-700 pb-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-blue-400" />
              Couple Spending Balance
            </h3>
            <span className="text-xs text-slate-400">Partner Contribution</span>
          </div>

          {report.partnerBreakdown.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No entries recorded yet.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Visual Balance Bar */}
              {report.partnerBreakdown.length >= 2 && (
                <div>
                  <div className="flex justify-between text-xs font-semibold mb-1 text-slate-300">
                    <span>{report.partnerBreakdown[0].name} ({report.partnerBreakdown[0].percentage}%)</span>
                    <span>{report.partnerBreakdown[1].name} ({report.partnerBreakdown[1].percentage}%)</span>
                  </div>
                  <div className="w-full h-3 rounded-full overflow-hidden flex bg-slate-900 border border-slate-700">
                    <div
                      className="bg-blue-500 h-full"
                      style={{ width: `${report.partnerBreakdown[0].percentage}%` }}
                    />
                    <div
                      className="bg-pink-500 h-full"
                      style={{ width: `${report.partnerBreakdown[1].percentage}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Partner Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {report.partnerBreakdown.map((p, idx) => (
                  <div
                    key={p.name}
                    className="p-4 rounded-xl bg-slate-900/80 border border-slate-700/80 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-sm text-white flex items-center gap-1.5">
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${
                            idx === 0 ? 'bg-blue-500' : 'bg-pink-500'
                          }`}
                        />
                        {p.name}
                      </span>
                      <span className="text-xs font-bold text-slate-300 bg-slate-800 px-2 py-0.5 rounded-lg border border-slate-700">
                        {p.percentage}% share
                      </span>
                    </div>
                    <div className="text-lg font-black text-white">
                      {formatCurrency(p.total, currency)}
                    </div>
                    <div className="text-xs text-slate-400">
                      Total items: <span className="text-slate-200 font-bold">{p.count} purchases</span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Balance insight */}
              {report.partnerBreakdown.length >= 2 && (
                <div className="p-3 bg-slate-900/60 rounded-xl border border-slate-700/70 text-xs text-slate-300 leading-relaxed">
                  💡 <strong>Balance Insight:</strong> Contribution variance between partners this month is{' '}
                  <span className="text-emerald-400 font-bold">
                    {formatCurrency(
                      Math.abs(report.partnerBreakdown[0].total - report.partnerBreakdown[1].total),
                      currency
                    )}
                  </span>
                  .
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
