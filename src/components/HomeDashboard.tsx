import React, { useMemo } from 'react';
import {
  Plus,
  AlertCircle,
  ArrowRight,
  CalendarClock,
  Landmark,
  CheckCircle2,
} from 'lucide-react';
import type {
  CurrencyCode,
  EmiLoan,
  EmiPayment,
  Expense,
  NavTab,
  Reminder,
} from '../types/moneyMate';
import {
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  computeEmiStatus,
  diffDaysFromToday,
  formatCurrency,
  formatRelativeDue,
  formatShortDate,
  getEffectiveDueDate,
  getMonthKey,
  getTodayStr,
  isReminderOverdue,
} from '../utils/finance';
import { CategoryIcon, ReminderIcon } from './CategoryIcon';

interface HomeDashboardProps {
  currency: CurrencyCode;
  monthlyBudget: number;
  expenses: Expense[];
  emis: EmiLoan[];
  emiPayments: EmiPayment[];
  reminders: Reminder[];
  onQuickAdd: () => void;
  onEditExpense: (expense: Expense) => void;
  onNavigate: (tab: NavTab) => void;
  onMarkReminderPaid: (reminder: Reminder) => Promise<void>;
}

export function HomeDashboard({
  currency,
  monthlyBudget,
  expenses,
  emis,
  emiPayments,
  reminders,
  onQuickAdd,
  onEditExpense,
  onNavigate,
  onMarkReminderPaid,
}: HomeDashboardProps) {
  const today = getTodayStr();
  const currentMonthKey = getMonthKey(today);

  const monthExpenses = useMemo(
    () => expenses.filter((e) => e.date.startsWith(currentMonthKey)),
    [expenses, currentMonthKey],
  );

  const monthTotal = useMemo(
    () => monthExpenses.reduce((sum, e) => sum + e.amount, 0),
    [monthExpenses],
  );

  const categoryTotals = useMemo(() => {
    const map: Record<string, number> = {};
    for (const c of EXPENSE_CATEGORIES) map[c] = 0;
    for (const e of monthExpenses) map[e.category] = (map[e.category] || 0) + e.amount;
    return EXPENSE_CATEGORIES.map((category) => ({
      category,
      total: map[category] || 0,
      pct: monthTotal > 0 ? ((map[category] || 0) / monthTotal) * 100 : 0,
    }))
      .filter((x) => x.total > 0)
      .sort((a, b) => b.total - a.total);
  }, [monthExpenses, monthTotal]);

  const emiSummary = useMemo(() => {
    let monthlyBurden = 0;
    let dueThisMonth = 0;
    let paidThisMonth = 0;
    for (const emi of emis) {
      const status = computeEmiStatus(emi, emiPayments);
      if (status.isCompleted) continue;
      monthlyBurden += emi.monthlyAmount;
      if (status.isCurrentMonthPaid) {
        paidThisMonth += emi.monthlyAmount;
      } else {
        dueThisMonth += emi.monthlyAmount;
      }
    }
    return { monthlyBurden, dueThisMonth, paidThisMonth };
  }, [emis, emiPayments]);

  const overdueReminders = useMemo(
    () => reminders.filter((r) => isReminderOverdue(r)),
    [reminders],
  );

  const upcoming7Days = useMemo(
    () =>
      reminders
        .filter((r) => {
          if (r.isPaid) return false;
          const diff = diffDaysFromToday(getEffectiveDueDate(r));
          return diff >= 0 && diff <= 7;
        })
        .sort((a, b) => getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b))),
    [reminders],
  );

  const budgetPct =
    monthlyBudget > 0 ? Math.min(100, Math.round((monthTotal / monthlyBudget) * 100)) : 0;

  const monthLabel = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const upcomingTotal = upcoming7Days.reduce((s, r) => s + r.amount, 0);

  return (
    <div className="space-y-6">
      {/* Greeting / Title Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Overview · {monthLabel}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            Home
          </h1>
        </div>
        <button
          type="button"
          onClick={onQuickAdd}
          className="min-h-[44px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 active:scale-[0.98] text-white text-sm font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Add expense</span>
        </button>
      </div>

      {/* Overdue Alert Banner */}
      {overdueReminders.length > 0 && (
        <div className="rounded-2xl bg-red-50 dark:bg-red-950/35 border border-red-200 dark:border-red-900/60 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-red-800 dark:text-red-200">
                {overdueReminders.length} overdue {overdueReminders.length === 1 ? 'bill' : 'bills'} need attention
              </p>
              <p className="text-xs text-red-700/80 dark:text-red-300/80 mt-0.5">
                {overdueReminders.map((r) => r.title).join(' · ')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reminders')}
            className="min-h-[38px] px-3.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <span>Review dues</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* This Month's Spending */}
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Spent this month
            </p>
            <p className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100 mt-1.5">
              {formatCurrency(monthTotal, currency)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {monthExpenses.length} {monthExpenses.length === 1 ? 'entry' : 'entries'} logged
            </p>
          </div>

          {monthlyBudget > 0 && (
            <div className="mt-5">
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-slate-500 dark:text-slate-400">
                  Budget {formatCurrency(monthlyBudget, currency)}
                </span>
                <span
                  className={`font-mono tabular-nums font-medium ${
                    budgetPct >= 95
                      ? 'text-red-600 dark:text-red-400'
                      : budgetPct >= 75
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-teal-600 dark:text-teal-400'
                  }`}
                >
                  {budgetPct}%
                </span>
              </div>
              <div className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${
                    budgetPct >= 95
                      ? 'bg-red-500'
                      : budgetPct >= 75
                        ? 'bg-amber-500'
                        : 'bg-teal-600'
                  }`}
                  style={{ width: `${budgetPct}%` }}
                />
              </div>
            </div>
          )}
        </section>

        {/* EMIs Due This Month */}
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                EMIs this month
              </p>
              <Landmark className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            </div>
            <p className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100 mt-1.5">
              {formatCurrency(emiSummary.monthlyBurden, currency)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 tabular-nums">
              {emiSummary.dueThisMonth > 0
                ? `${formatCurrency(emiSummary.dueThisMonth, currency)} remaining to pay`
                : 'All active EMIs paid this month'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('emis')}
            className="mt-5 text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 self-start cursor-pointer"
          >
            <span>Manage EMIs</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>

        {/* Upcoming Dues Next 7 Days */}
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Upcoming (next 7 days)
              </p>
              <CalendarClock className="w-4 h-4 text-slate-400 dark:text-slate-500" />
            </div>
            <p className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100 mt-1.5">
              {formatCurrency(upcomingTotal, currency)}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
              {upcoming7Days.length} {upcoming7Days.length === 1 ? 'bill' : 'bills'} due soon
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('reminders')}
            className="mt-5 text-xs font-semibold text-teal-600 dark:text-teal-400 hover:underline flex items-center gap-1 self-start cursor-pointer"
          >
            <span>Open reminders</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>
      </div>

      {/* Category Distribution Bar */}
      {categoryTotals.length > 0 && (
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Where your money went
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
            >
              See charts
            </button>
          </div>

          <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100 dark:bg-slate-800 gap-0.5">
            {categoryTotals.map((item) => (
              <div
                key={item.category}
                style={{
                  width: `${item.pct}%`,
                  backgroundColor: CATEGORY_COLORS[item.category],
                }}
                title={`${item.category}: ${formatCurrency(item.total, currency)}`}
              />
            ))}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 mt-4">
            {categoryTotals.map((item) => (
              <div key={item.category} className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <span
                    className="w-2 h-2 rounded-sm shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                  />
                  <span className="truncate">{item.category}</span>
                </div>
                <p className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
                  {formatCurrency(item.total, currency)}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Split Content: Upcoming Dues & Recent Expenses */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upcoming Reminders List */}
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Upcoming & overdue dues
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reminders')}
              className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {overdueReminders.length === 0 && upcoming7Days.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle2 className="w-8 h-8 text-teal-500 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                You are all caught up
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                No overdue or upcoming bills in the next 7 days.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {[...overdueReminders, ...upcoming7Days].slice(0, 5).map((r) => {
                const overdue = isReminderOverdue(r);
                const effDate = getEffectiveDueDate(r);
                return (
                  <li
                    key={r.id}
                    className={`flex items-center justify-between gap-3 px-5 py-3.5 ${
                      overdue ? 'bg-red-50/60 dark:bg-red-950/20' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          overdue
                            ? 'bg-red-100 dark:bg-red-900/40 text-red-600 dark:text-red-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <ReminderIcon type={r.type} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {r.title}
                        </p>
                        <p
                          className={`text-xs truncate ${
                            overdue
                              ? 'text-red-600 dark:text-red-400 font-medium'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {formatRelativeDue(effDate, r.isPaid)} · {formatShortDate(effDate)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {r.amount > 0 && (
                        <span className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                          {formatCurrency(r.amount, currency)}
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => onMarkReminderPaid(r)}
                        className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer whitespace-nowrap"
                      >
                        Mark paid
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Recent Expenses List */}
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recent expenses
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('expenses')}
              className="text-xs font-medium text-teal-600 dark:text-teal-400 hover:underline cursor-pointer"
            >
              View all
            </button>
          </div>
          {expenses.length === 0 ? (
            <div className="p-8 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                No expenses recorded yet
              </p>
              <button
                type="button"
                onClick={onQuickAdd}
                className="mt-3 min-h-[40px] px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold cursor-pointer hover:bg-teal-700"
              >
                Log first expense
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {expenses.slice(0, 5).map((exp) => (
                <li key={exp.id}>
                  <button
                    type="button"
                    onClick={() => onEditExpense(exp)}
                    className="w-full flex items-center justify-between gap-3 px-5 py-3.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 transition cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-9 h-9 rounded-xl flex items-center justify-center text-white shrink-0"
                        style={{ backgroundColor: CATEGORY_COLORS[exp.category] }}
                      >
                        <CategoryIcon category={exp.category} className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {exp.note || exp.category}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {exp.category} · {exp.paymentMode} · {formatShortDate(exp.date)}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 shrink-0">
                      {formatCurrency(exp.amount, currency)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
