import React, { useState } from 'react';
import { X, Check, Calendar, Tag, FileText, User, PlusCircle } from 'lucide-react';
import type { Category, Partner } from '../types.ts';
import {
  getTodayIsoDate,
  formatCurrency,
  parseAmount,
  getGregorianDateParts,
} from '../utils/persianDate.ts';

interface AddExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  partners: Partner[];
  currency: string;
  onAddExpense: (expense: {
    amount: number;
    category: string;
    categoryName: string;
    categoryNameFa?: string;
    description: string;
    date: string;
    paidBy: string;
  }) => Promise<void>;
}

export const AddExpenseModal: React.FC<AddExpenseModalProps> = ({
  isOpen,
  onClose,
  categories,
  partners,
  currency = '€',
  onAddExpense,
}) => {
  const [amountStr, setAmountStr] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(categories[0]?.id || 'groceries');
  const [description, setDescription] = useState('');
  const [date, setDate] = useState(getTodayIsoDate());
  const [paidBy, setPaidBy] = useState(partners[0]?.name || 'Partner 1');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  const currentAmount = parseAmount(amountStr);
  const gParts = getGregorianDateParts(date);

  const quickAmounts = [10, 25, 50, 75, 100, 150];
  const quickSuggestions = [
    'Supermarket & Dairy',
    'Fresh Produce & Fruits',
    'Fuel Refill',
    'Pharmacy & Medicine',
    'Dinner / Takeout',
    'Electricity / Utilities',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentAmount || currentAmount <= 0) {
      setError('Please enter a valid amount');
      return;
    }

    const catObj = categories.find((c) => c.id === selectedCategory);
    setError('');
    setIsSubmitting(true);

    try {
      await onAddExpense({
        amount: currentAmount,
        category: selectedCategory,
        categoryName: catObj ? catObj.name : 'General Household',
        categoryNameFa: catObj ? catObj.nameFa : 'سایر مخارج خانه',
        description: description.trim() || (catObj ? catObj.name : ''),
        date,
        paidBy,
      });

      // Reset & close
      setAmountStr('');
      setDescription('');
      setDate(getTodayIsoDate());
      onClose();
    } catch (err: any) {
      setError(err.message || 'Error adding expense');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="w-full max-w-lg bg-slate-800 border border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-700 bg-slate-800/80">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-emerald-500/20 text-emerald-400 rounded-lg">
              <PlusCircle className="w-5 h-5" />
            </div>
            <h2 className="text-lg font-bold text-white">Record New Expense</h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-700 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-5">
          {error && (
            <div className="p-3 bg-red-500/20 border border-red-500/50 rounded-xl text-red-200 text-sm">
              {error}
            </div>
          )}

          {/* Amount Input */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-slate-200">
                Amount ({currency}) <span className="text-rose-400">*</span>
              </label>
              {currentAmount > 0 && (
                <span className="text-xs font-semibold px-2 py-0.5 bg-emerald-500/10 text-emerald-400 rounded border border-emerald-500/30">
                  {formatCurrency(currentAmount, currency)}
                </span>
              )}
            </div>
            <div className="relative">
              <span className="absolute left-4 top-3 text-lg font-bold text-slate-400">€</span>
              <input
                type="text"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="e.g. 45.50"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl pl-9 pr-4 py-3 text-xl font-bold text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                autoFocus
              />
            </div>

            {/* Quick Amount Adders */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {quickAmounts.map((q) => (
                <button
                  type="button"
                  key={q}
                  onClick={() => setAmountStr(String(q))}
                  className="px-2.5 py-1 text-xs bg-slate-700/60 hover:bg-slate-700 text-slate-300 rounded-lg border border-slate-600/50 transition font-medium"
                >
                  +{formatCurrency(q, currency)}
                </button>
              ))}
            </div>
          </div>

          {/* Category Selector */}
          <div>
            <label className="text-sm font-medium text-slate-200 mb-2 flex items-center gap-1.5">
              <Tag className="w-4 h-4 text-emerald-400" />
              Category
            </label>
            <div className="grid grid-cols-3 gap-2">
              {categories.map((cat) => {
                const isSelected = selectedCategory === cat.id;
                return (
                  <button
                    type="button"
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`flex flex-col items-center justify-center p-2.5 rounded-xl border transition text-center ${
                      isSelected
                        ? 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm'
                        : 'bg-slate-900/60 border-slate-700/70 text-slate-300 hover:bg-slate-700/40'
                    }`}
                  >
                    <span className="text-xl mb-1">{cat.icon}</span>
                    <span className="text-xs font-medium leading-tight">{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="text-sm font-medium text-slate-200 mb-1.5 flex items-center gap-1.5">
              <FileText className="w-4 h-4 text-emerald-400" />
              Short Description
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Milk, olive oil, and coffee beans"
              className="w-full bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            />
            {/* Quick Suggestions */}
            <div className="flex flex-wrap gap-1.5 mt-2">
              {quickSuggestions.slice(0, 4).map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setDescription(s)}
                  className="px-2 py-0.5 text-xs bg-slate-700/40 hover:bg-slate-700 text-slate-400 hover:text-slate-200 rounded-md transition"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* Date & Spender Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* Date */}
            <div>
              <label className="text-sm font-medium text-slate-200 mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-4 h-4 text-emerald-400" />
                Date
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500 text-center"
              />
              <div className="text-[11px] text-slate-400 mt-1">
                Selected: <span className="text-emerald-400 font-medium">{gParts.formatted}</span>
              </div>
            </div>

            {/* Paid By */}
            <div>
              <label className="text-sm font-medium text-slate-200 mb-1.5 flex items-center gap-1.5">
                <User className="w-4 h-4 text-emerald-400" />
                Paid By
              </label>
              <div className="grid grid-cols-2 gap-2">
                {partners.map((p) => {
                  const isSelected = paidBy === p.name;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setPaidBy(p.name)}
                      className={`px-3 py-2 text-xs font-semibold rounded-xl border transition ${
                        isSelected
                          ? 'bg-blue-600/30 border-blue-500 text-blue-300'
                          : 'bg-slate-900/60 border-slate-700 text-slate-400 hover:bg-slate-700/50'
                      }`}
                    >
                      {p.name}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Submit Buttons */}
          <div className="pt-2 flex items-center gap-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 flex items-center justify-center gap-2 py-3 px-4 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl transition shadow-lg shadow-emerald-900/30 disabled:opacity-50"
            >
              <Check className="w-5 h-5" />
              {isSubmitting ? 'Saving...' : 'Record Expense'}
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
