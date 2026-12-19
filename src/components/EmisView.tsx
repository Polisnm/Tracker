import React, { useState, useMemo } from 'react';
import {
  Plus,
  X,
  CheckCircle2,
  Pencil,
  Trash2,
  Undo2,
  Landmark,
} from 'lucide-react';
import type { CurrencyCode, EmiLoan, EmiPayment } from '../types/moneyMate';
import {
  calculateSuggestedEmi,
  computeEmiStatus,
  formatCurrency,
  formatShortDate,
  generateId,
  getMonthKey,
  getTodayStr,
} from '../utils/finance';

interface EmisViewProps {
  currency: CurrencyCode;
  emis: EmiLoan[];
  emiPayments: EmiPayment[];
  onSaveEmi: (emi: EmiLoan) => Promise<void>;
  onDeleteEmi: (id: string) => Promise<void>;
  onToggleMonthPaid: (emi: EmiLoan, markPaid: boolean, logExpense: boolean) => Promise<void>;
}

export function EmisView({
  currency,
  emis,
  emiPayments,
  onSaveEmi,
  onDeleteEmi,
  onToggleMonthPaid,
}: EmisViewProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<EmiLoan | null>(null);
  const [logExpenseOnPay, setLogExpenseOnPay] = useState(true);

  const [name, setName] = useState('');
  const [lender, setLender] = useState('');
  const [principal, setPrincipal] = useState('');
  const [interestRate, setInterestRate] = useState('9');
  const [tenureMonths, setTenureMonths] = useState('24');
  const [monthlyAmount, setMonthlyAmount] = useState('');
  const [startDate, setStartDate] = useState(getTodayStr());
  const [dueDay, setDueDay] = useState('5');
  const [error, setError] = useState('');

  const openAdd = () => {
    setEditing(null);
    setName('');
    setLender('');
    setPrincipal('');
    setInterestRate('9');
    setTenureMonths('24');
    setMonthlyAmount('');
    setStartDate(getTodayStr());
    setDueDay('5');
    setError('');
    setModalOpen(true);
  };

  const openEdit = (emi: EmiLoan) => {
    setEditing(emi);
    setName(emi.name);
    setLender(emi.lender);
    setPrincipal(String(emi.principal));
    setInterestRate(String(emi.interestRate));
    setTenureMonths(String(emi.tenureMonths));
    setMonthlyAmount(String(emi.monthlyAmount));
    setStartDate(emi.startDate);
    setDueDay(String(emi.dueDay));
    setError('');
    setModalOpen(true);
  };

  const handleAutoCalc = () => {
    const suggested = calculateSuggestedEmi(
      Number(principal) || 0,
      Number(interestRate) || 0,
      Number(tenureMonths) || 0,
    );
    if (suggested > 0) setMonthlyAmount(String(suggested));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a loan name.');
      return;
    }
    const p = Number(principal);
    const t = Math.round(Number(tenureMonths));
    const m = Number(monthlyAmount) || calculateSuggestedEmi(p, Number(interestRate) || 0, t);
    if (p <= 0 || t <= 0 || m <= 0) {
      setError('Principal, tenure, and monthly EMI must be greater than 0.');
      return;
    }
    await onSaveEmi({
      id: editing ? editing.id : generateId('emi'),
      name: name.trim(),
      lender: lender.trim() || 'Lender',
      principal: p,
      interestRate: Math.max(0, Number(interestRate) || 0),
      tenureMonths: t,
      monthlyAmount: m,
      startDate: startDate || getTodayStr(),
      dueDay: Math.min(31, Math.max(1, Math.round(Number(dueDay) || 5))),
      updatedAt: new Date().toISOString(),
    });
    setModalOpen(false);
  };

  const summary = useMemo(() => {
    let monthlyBurden = 0;
    let totalRemainingBalance = 0;
    let remainingToPayThisMonth = 0;
    let activeLoans = 0;
    for (const emi of emis) {
      const s = computeEmiStatus(emi, emiPayments);
      if (!s.isCompleted) {
        activeLoans++;
        monthlyBurden += emi.monthlyAmount;
        totalRemainingBalance += s.remainingBalance;
        if (!s.isCurrentMonthPaid) remainingToPayThisMonth += emi.monthlyAmount;
      }
    }
    return { monthlyBurden, totalRemainingBalance, remainingToPayThisMonth, activeLoans };
  }, [emis, emiPayments]);

  const currentMonthLabel = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Loans & installments
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            EMI Manager
          </h1>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="min-h-[44px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add EMI</span>
        </button>
      </div>

      {/* Dashboard Summary Card */}
      <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800">
          <div className="pt-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total EMI burden ({currentMonthLabel})
            </p>
            <p className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100 mt-1">
              {formatCurrency(summary.monthlyBurden, currency)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {summary.activeLoans} active {summary.activeLoans === 1 ? 'loan' : 'loans'}
            </p>
          </div>
          <div className="pt-4 sm:pt-0 sm:pl-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Due this month
            </p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {formatCurrency(summary.remainingToPayThisMonth, currency)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {summary.remainingToPayThisMonth === 0 ? 'All paid for ' + getMonthKey(getTodayStr()) : 'Pending payment'}
            </p>
          </div>
          <div className="pt-4 sm:pt-0 sm:pl-5">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total remaining balance
            </p>
            <p className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-1">
              {formatCurrency(summary.totalRemainingBalance, currency)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              Estimated principal left
            </p>
          </div>
        </div>

        <label className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={logExpenseOnPay}
            onChange={(e) => setLogExpenseOnPay(e.target.checked)}
            className="w-4 h-4 rounded accent-teal-600"
          />
          <span>Also log as a Bills expense when marking this month’s EMI as paid</span>
        </label>
      </section>

      {/* Loan Cards */}
      {emis.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-10 text-center">
          <Landmark className="w-9 h-9 text-slate-400 mx-auto mb-2.5" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No EMIs tracked yet
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Add home, car, phone, or no-cost EMIs to auto-calculate balance and tenure progress.
          </p>
          <button
            type="button"
            onClick={openAdd}
            className="mt-4 min-h-[42px] px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold cursor-pointer hover:bg-teal-700"
          >
            Add your first EMI
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {emis.map((emi) => {
            const st = computeEmiStatus(emi, emiPayments);
            return (
              <section
                key={emi.id}
                className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {emi.name}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {emi.lender} · {emi.interestRate}% p.a. · {emi.tenureMonths} mo
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEdit(emi)}
                        aria-label={`Edit ${emi.name}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteEmi(emi.id)}
                        aria-label={`Delete ${emi.name}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Key Metrics */}
                  <div className="grid grid-cols-3 gap-3 mt-4">
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Monthly EMI</p>
                      <p className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatCurrency(emi.monthlyAmount, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Remaining</p>
                      <p className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {formatCurrency(st.remainingBalance, currency)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">Months left</p>
                      <p className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                        {st.remainingMonths}
                      </p>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="mt-4">
                    <div className="flex items-center justify-between text-xs mb-1.5">
                      <span className="text-slate-500 dark:text-slate-400">
                        {st.paidMonths} of {emi.tenureMonths} installments paid
                      </span>
                      <span className="font-mono tabular-nums font-semibold text-teal-600 dark:text-teal-400">
                        {st.progressPct}%
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-600 transition-all"
                        style={{ width: `${st.progressPct}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Footer Action */}
                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {st.isCompleted ? (
                      <span className="text-teal-600 dark:text-teal-400 font-semibold">
                        Loan paid off
                      </span>
                    ) : (
                      <span>Next due · {formatShortDate(st.nextDueDate)}</span>
                    )}
                  </div>

                  {!st.isCompleted && (
                    st.isCurrentMonthPaid ? (
                      <button
                        type="button"
                        onClick={() => onToggleMonthPaid(emi, false, false)}
                        className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition"
                      >
                        <CheckCircle2 className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                        <span>Paid this month</span>
                        <Undo2 className="w-3.5 h-3.5 ml-1 opacity-60" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onToggleMonthPaid(emi, true, logExpenseOnPay)}
                        className="min-h-[38px] px-3.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition cursor-pointer"
                      >
                        Mark month paid
                      </button>
                    )
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/50 backdrop-blur-xs p-0 sm:p-4"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white dark:bg-[#131b24] rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Edit EMI' : 'Add EMI'}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit EMI loan' : 'Add EMI loan'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Loan name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Home Loan"
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Lender
                  </label>
                  <input
                    value={lender}
                    onChange={(e) => setLender(e.target.value)}
                    placeholder="e.g. HDFC Bank"
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Principal
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    required
                    value={principal}
                    onChange={(e) => setPrincipal(e.target.value)}
                    placeholder="500000"
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Rate (% p.a.)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.1"
                    min="0"
                    value={interestRate}
                    onChange={(e) => setInterestRate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Tenure (mo)
                  </label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min="1"
                    required
                    value={tenureMonths}
                    onChange={(e) => setTenureMonths(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Monthly EMI amount
                  </label>
                  <button
                    type="button"
                    onClick={handleAutoCalc}
                    className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    Auto-calculate
                  </button>
                </div>
                <input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  required
                  value={monthlyAmount}
                  onChange={(e) => setMonthlyAmount(e.target.value)}
                  placeholder="Calculated or custom amount"
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Start date
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Due day (1–31)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="31"
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              {error && <p className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>}

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition cursor-pointer"
              >
                {editing ? 'Update EMI' : 'Save EMI'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
