import React, { useState } from 'react';
import {
  X,
  Check,
  Users,
  Wallet,
  Download,
} from 'lucide-react';
import type { Partner, BudgetConfig, Expense } from '../types.ts';
import { formatCurrency, parseAmount } from '../utils/persianDate.ts';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  partners: Partner[];
  budget: BudgetConfig;
  expenses: Expense[];
  onUpdatePartners: (partners: Partner[]) => Promise<void>;
  onUpdateBudget: (budget: Partial<BudgetConfig>) => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  partners,
  budget,
  expenses,
  onUpdatePartners,
  onUpdateBudget,
}) => {
  const [partner1Name, setPartner1Name] = useState(partners[0]?.name || 'Partner 1');
  const [partner2Name, setPartner2Name] = useState(partners[1]?.name || 'Partner 2');
  const [budgetStr, setBudgetStr] = useState(String(budget.monthlyBudget || 1100));
  const [currency, setCurrency] = useState<'€' | 'EUR'>(budget.currency || '€');
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  if (!isOpen) return null;

  const currentBudgetNum = parseAmount(budgetStr);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    try {
      const updatedPartners: Partner[] = [
        {
          ...partners[0],
          name: partner1Name.trim() || 'Partner 1',
          role: 'partner1',
        },
        {
          ...partners[1],
          name: partner2Name.trim() || 'Partner 2',
          role: 'partner2',
        },
      ];

      await onUpdatePartners(updatedPartners);
      await onUpdateBudget({
        monthlyBudget: currentBudgetNum,
        currency,
      });

      setSaveSuccess(true);
      setTimeout(() => {
        setSaveSuccess(false);
        onClose();
      }, 1000);
    } catch (e) {
      console.error('Error saving settings:', e);
    } finally {
      setIsSaving(false);
    }
  };

  const handleExportCSV = () => {
    const headers = ['ID', 'Amount (EUR)', 'Category', 'Description', 'Date', 'Time', 'Paid By', 'Source'];
    const rows = expenses.map((e) => [
      e.id,
      e.amount,
      e.categoryName,
      `"${(e.description || '').replace(/"/g, '""')}"`,
      e.date,
      e.time || '',
      e.paidBy,
      e.createdVia,
    ]);

    const csvContent =
      '\uFEFF' +
      [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `household-expenses-${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg bg-slate-800 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700 bg-slate-800/80">
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-blue-400" />
            Household & Budget Settings
          </h2>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-6">
          {saveSuccess && (
            <div className="p-3 bg-emerald-500/20 border border-emerald-500/40 rounded-xl text-emerald-300 text-sm flex items-center gap-2">
              <Check className="w-4 h-4" />
              Settings saved successfully!
            </div>
          )}

          {/* Partners Names */}
          <div>
            <label className="text-sm font-bold text-slate-200 mb-3 flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              Partner Names (Account Managers)
            </label>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Partner 1 Name:</label>
                <input
                  type="text"
                  value={partner1Name}
                  onChange={(e) => setPartner1Name(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                  placeholder="e.g. Alex"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Partner 2 Name:</label>
                <input
                  type="text"
                  value={partner2Name}
                  onChange={(e) => setPartner2Name(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
                  placeholder="e.g. Jordan"
                />
              </div>
            </div>
          </div>

          {/* Budget Setting */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-sm font-bold text-slate-200 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-emerald-400" />
                Monthly Household Budget Cap
              </label>
              <span className="text-xs font-semibold text-emerald-400">
                {formatCurrency(currentBudgetNum, currency)}
              </span>
            </div>
            <p className="text-xs text-slate-400 mb-3">
              Both the web dashboard and Telegram bot calculate consumption rate against this cap.
            </p>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <span className="absolute left-4 top-2.5 text-slate-400 font-bold">€</span>
                <input
                  type="text"
                  value={budgetStr}
                  onChange={(e) => setBudgetStr(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-4 py-2.5 text-sm text-white font-mono focus:outline-none focus:border-blue-500"
                  placeholder="2000"
                />
              </div>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as '€' | 'EUR')}
                className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500"
              >
                <option value="€">EUR (€)</option>
              </select>
            </div>
          </div>

          {/* Data Export */}
          <div className="border-t border-slate-700/80 pt-4 space-y-4">
            <div>
              <h4 className="text-sm font-bold text-slate-200 mb-1 flex items-center gap-2">
                <Download className="w-4 h-4 text-blue-400" />
                خروجی اکسل / CSV
              </h4>
              <button
                type="button"
                onClick={handleExportCSV}
                className="py-2 px-3 bg-slate-900 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-xl border border-slate-700 transition flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                دانلود فایل اکسل ({expenses.length} ردیف)
              </button>
            </div>

          </div>

          {/* Actions */}
          <div className="pt-2 flex items-center gap-3">
            <button
              type="submit"
              disabled={isSaving}
              className="flex-1 py-3 px-4 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-xl transition shadow-lg shadow-blue-900/30 flex items-center justify-center gap-2"
            >
              <Check className="w-4 h-4" />
              {isSaving ? 'Saving...' : 'Save Settings'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="py-3 px-5 bg-slate-700 hover:bg-slate-600 text-slate-300 font-medium rounded-xl transition"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
