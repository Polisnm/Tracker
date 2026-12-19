import React, { useState, useEffect } from 'react';
import { X, Trash2 } from 'lucide-react';
import type {
  CurrencyCode,
  Expense,
  ExpenseCategory,
  PaymentMode,
} from '../types/moneyMate';
import {
  CURRENCY_MAP,
  EXPENSE_CATEGORIES,
  generateId,
  getTodayStr,
} from '../utils/finance';
import { CategoryIcon } from './CategoryIcon';

interface QuickAddModalProps {
  isOpen: boolean;
  currency: CurrencyCode;
  editingExpense: Expense | null;
  onClose: () => void;
  onSave: (expense: Expense) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const PAYMENT_MODES: PaymentMode[] = ['UPI', 'Cash', 'Card'];

export function QuickAddModal({
  isOpen,
  currency,
  editingExpense,
  onClose,
  onSave,
  onDelete,
}: QuickAddModalProps) {
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('Food');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [date, setDate] = useState(getTodayStr());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    if (editingExpense) {
      setAmount(String(editingExpense.amount));
      setCategory(editingExpense.category);
      setPaymentMode(editingExpense.paymentMode);
      setDate(editingExpense.date);
      setNote(editingExpense.note);
    } else {
      setAmount('');
      setCategory('Food');
      setPaymentMode('UPI');
      setDate(getTodayStr());
      setNote('');
    }
    setError('');
  }, [isOpen, editingExpense]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    setSaving(true);
    try {
      await onSave({
        id: editingExpense ? editingExpense.id : generateId('exp'),
        amount: Math.round(numericAmount * 100) / 100,
        category,
        paymentMode,
        date: date || getTodayStr(),
        note: note.trim(),
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } catch {
      setError('Could not save expense. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const symbol = CURRENCY_MAP[currency]?.symbol || '₹';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-white dark:bg-[#131b24] rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto pb-safe"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={editingExpense ? 'Edit expense' : 'Quick add expense'}
      >
        <div className="sm:hidden flex justify-center pt-3">
          <div className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" />
        </div>

        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {editingExpense ? 'Edit expense' : 'Quick add expense'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5">
          <div>
            <label
              htmlFor="exp-amount"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Amount
            </label>
            <div className="relative flex items-center">
              <span className="absolute left-4 text-2xl font-semibold text-slate-400 dark:text-slate-500 font-mono">
                {symbol}
              </span>
              <input
                id="exp-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                autoFocus
                placeholder="0"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full h-14 pl-11 pr-4 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-2">
              Category
            </span>
            <div className="grid grid-cols-3 gap-2">
              {EXPENSE_CATEGORIES.map((cat) => {
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap ${
                      active
                        ? 'bg-teal-600 text-white border-teal-600'
                        : 'bg-white dark:bg-[#0b1117] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <CategoryIcon category={cat} className="w-4 h-4 shrink-0" />
                    <span>{cat}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                Payment mode
              </span>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0b1117]">
                {PAYMENT_MODES.map((mode) => {
                  const active = paymentMode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setPaymentMode(mode)}
                      className={`min-h-[38px] rounded-lg text-xs font-medium transition cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white dark:bg-[#1a2430] text-slate-900 dark:text-slate-100 shadow-xs'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label
                htmlFor="exp-date"
                className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
              >
                Date
              </label>
              <input
                id="exp-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full h-[46px] px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="exp-note"
              className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5"
            >
              Note
            </label>
            <input
              id="exp-note"
              type="text"
              maxLength={120}
              placeholder="e.g. Lunch, Uber ride, electricity bill"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full h-11 px-3.5 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-red-600 dark:text-red-400" role="alert">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            {editingExpense && onDelete && (
              <button
                type="button"
                onClick={async () => {
                  await onDelete(editingExpense.id);
                  onClose();
                }}
                aria-label="Delete expense"
                className="min-h-[48px] px-4 rounded-xl border border-red-200 dark:border-red-900/60 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 flex items-center justify-center transition cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[48px] px-5 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.99] text-white text-sm font-semibold transition cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingExpense ? 'Update expense' : 'Save expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
