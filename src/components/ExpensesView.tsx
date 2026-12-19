import React, { useState, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Search,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from 'recharts';
import type {
  CurrencyCode,
  Expense,
  ExpenseCategory,
  PeriodView,
} from '../types/moneyMate';
import {
  CATEGORY_COLORS,
  EXPENSE_CATEGORIES,
  addDays,
  addMonths,
  filterExpensesByPeriod,
  formatCurrency,
  formatFullDate,
  formatShortDate,
  getTodayStr,
  getWeekBounds,
  parseLocalDate,
  toLocalDateStr,
} from '../utils/finance';
import { CategoryIcon } from './CategoryIcon';

interface ExpensesViewProps {
  currency: CurrencyCode;
  darkMode: boolean;
  expenses: Expense[];
  onQuickAdd: () => void;
  onEdit: (expense: Expense) => void;
  onDelete: (id: string) => Promise<void>;
}

export function ExpensesView({
  currency,
  darkMode,
  expenses,
  onQuickAdd,
  onEdit,
  onDelete,
}: ExpensesViewProps) {
  const [period, setPeriod] = useState<PeriodView>('monthly');
  const [anchorDate, setAnchorDate] = useState<string>(getTodayStr());
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<ExpenseCategory | 'All'>('All');

  const stepPeriod = (dir: -1 | 1) => {
    if (period === 'daily') setAnchorDate((d) => addDays(d, dir));
    else if (period === 'weekly') setAnchorDate((d) => addDays(d, dir * 7));
    else setAnchorDate((d) => addMonths(d, dir));
  };

  const periodLabel = useMemo(() => {
    if (period === 'daily') {
      return anchorDate === getTodayStr() ? `Today · ${formatShortDate(anchorDate)}` : formatFullDate(anchorDate);
    }
    if (period === 'weekly') {
      const { start, end } = getWeekBounds(anchorDate);
      return `${formatShortDate(start)} – ${formatShortDate(end)}`;
    }
    return parseLocalDate(anchorDate).toLocaleDateString('en-US', {
      month: 'long',
      year: 'numeric',
    });
  }, [period, anchorDate]);

  const periodExpenses = useMemo(
    () => filterExpensesByPeriod(expenses, period, anchorDate),
    [expenses, period, anchorDate],
  );

  const filteredExpenses = useMemo(() => {
    const q = search.trim().toLowerCase();
    return periodExpenses.filter((e) => {
      if (categoryFilter !== 'All' && e.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        e.note.toLowerCase().includes(q) ||
        e.category.toLowerCase().includes(q) ||
        e.paymentMode.toLowerCase().includes(q)
      );
    });
  }, [periodExpenses, search, categoryFilter]);

  const periodTotal = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + e.amount, 0),
    [filteredExpenses],
  );

  const pieData = useMemo(() => {
    const map: Record<string, number> = {};
    for (const e of periodExpenses) {
      map[e.category] = (map[e.category] || 0) + e.amount;
    }
    return EXPENSE_CATEGORIES.map((name) => ({
      name,
      value: map[name] || 0,
      color: CATEGORY_COLORS[name],
    })).filter((d) => d.value > 0);
  }, [periodExpenses]);

  const barData = useMemo(() => {
    if (period === 'daily') {
      const pts = [];
      for (let i = -6; i <= 0; i++) {
        const dStr = addDays(anchorDate, i);
        const total = expenses
          .filter((e) => e.date === dStr)
          .reduce((s, e) => s + e.amount, 0);
        pts.push({
          label: parseLocalDate(dStr).toLocaleDateString('en-US', { weekday: 'short' }),
          total,
        });
      }
      return pts;
    }
    if (period === 'weekly') {
      const { start } = getWeekBounds(anchorDate);
      const pts = [];
      for (let i = 0; i < 7; i++) {
        const dStr = addDays(start, i);
        const total = expenses
          .filter((e) => e.date === dStr)
          .reduce((s, e) => s + e.amount, 0);
        pts.push({
          label: parseLocalDate(dStr).toLocaleDateString('en-US', { weekday: 'short' }),
          total,
        });
      }
      return pts;
    }
    // Monthly: 6-month trend ending at anchor month
    const anchor = parseLocalDate(anchorDate);
    const pts = [];
    for (let i = -5; i <= 0; i++) {
      const d = new Date(anchor.getFullYear(), anchor.getMonth() + i, 1);
      const mKey = toLocalDateStr(d).slice(0, 7);
      const total = expenses
        .filter((e) => e.date.startsWith(mKey))
        .reduce((s, e) => s + e.amount, 0);
      pts.push({
        label: d.toLocaleDateString('en-US', { month: 'short' }),
        total,
      });
    }
    return pts;
  }, [expenses, period, anchorDate]);

  const groupedByDate = useMemo(() => {
    const groups: Array<{ date: string; total: number; items: Expense[] }> = [];
    const map = new Map<string, Expense[]>();
    for (const e of filteredExpenses) {
      const arr = map.get(e.date) || [];
      arr.push(e);
      map.set(e.date, arr);
    }
    for (const [date, items] of map.entries()) {
      groups.push({
        date,
        total: items.reduce((s, i) => s + i.amount, 0),
        items,
      });
    }
    groups.sort((a, b) => b.date.localeCompare(a.date));
    return groups;
  }, [filteredExpenses]);

  const tickColor = darkMode ? '#94a3b8' : '#64748b';
  const gridColor = darkMode ? '#1e293b' : '#e2e8f0';
  const tooltipStyle = {
    backgroundColor: darkMode ? '#131b24' : '#ffffff',
    borderColor: darkMode ? '#334155' : '#e2e8f0',
    borderRadius: '12px',
    color: darkMode ? '#f1f5f9' : '#0f172a',
    fontSize: '12px',
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Spending tracker
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            Expenses
          </h1>
        </div>
        <button
          type="button"
          onClick={onQuickAdd}
          className="min-h-[44px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add expense</span>
        </button>
      </div>

      {/* Period Switcher + Total Card */}
      <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#0b1117] self-start">
            {(['daily', 'weekly', 'monthly'] as PeriodView[]).map((p) => {
              const active = period === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`min-h-[36px] px-4 rounded-lg text-xs font-semibold capitalize transition cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-[#1a2430] text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {p}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => stepPeriod(-1)}
              aria-label="Previous period"
              className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200 min-w-[140px] text-center">
              {periodLabel}
            </span>
            <button
              type="button"
              onClick={() => stepPeriod(1)}
              aria-label="Next period"
              className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total spent ({period})
            </p>
            <p className="text-3xl font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
              {formatCurrency(periodTotal, currency)}
            </p>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {filteredExpenses.length} matching {filteredExpenses.length === 1 ? 'transaction' : 'transactions'}
          </p>
        </div>
      </section>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Pie Chart by Category */}
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            Spending by category
          </h2>
          {pieData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              No spending data for this period.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
              <div className="h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={48}
                      outerRadius={78}
                      paddingAngle={2}
                      stroke="none"
                    >
                      {pieData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={tooltipStyle}
                      formatter={(val: unknown) => formatCurrency(Number(val) || 0, currency)}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <ul className="space-y-2.5">
                {pieData.map((item) => (
                  <li key={item.name} className="flex items-center justify-between text-sm">
                    <span className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span>{item.name}</span>
                    </span>
                    <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatCurrency(item.value, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>

        {/* Bar Chart Over Time */}
        <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 mb-3">
            {period === 'monthly' ? 'Last 6 months' : period === 'weekly' ? 'Daily in this week' : 'Last 7 days'}
          </h2>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={barData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
                <XAxis
                  dataKey="label"
                  tick={{ fill: tickColor, fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: tickColor, fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  width={54}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(val: unknown) => formatCurrency(Number(val) || 0, currency)}
                  cursor={{ fill: darkMode ? 'rgba(148,163,184,0.08)' : 'rgba(15,23,42,0.04)' }}
                />
                <Bar dataKey="total" fill="#0d9488" radius={[6, 6, 0, 0]} maxBarSize={38} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Search & Category Filter */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes, category, or payment mode..."
            className="w-full h-11 pl-10 pr-4 rounded-xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(['All', ...EXPENSE_CATEGORIES] as const).map((cat) => {
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-teal-600 text-white'
                    : 'bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Grouped Ledger List */}
      {groupedByDate.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No expenses found for this view
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Try changing the date period or add a new entry.
          </p>
          <button
            type="button"
            onClick={onQuickAdd}
            className="mt-4 min-h-[42px] px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold cursor-pointer hover:bg-teal-700"
          >
            Add expense
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map((group) => (
            <section
              key={group.date}
              className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="flex items-center justify-between px-5 py-2.5 bg-slate-50/70 dark:bg-[#0f161f] border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {group.date === getTodayStr() ? 'Today' : formatFullDate(group.date)}
                </span>
                <span className="text-xs font-mono tabular-nums font-semibold text-slate-700 dark:text-slate-200">
                  {formatCurrency(group.total, currency)}
                </span>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {group.items.map((exp) => (
                  <li
                    key={exp.id}
                    className="flex items-center justify-between gap-3 px-5 py-3.5"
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
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {exp.category} · {exp.paymentMode}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mr-1">
                        {formatCurrency(exp.amount, currency)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onEdit(exp)}
                        aria-label={`Edit ${exp.note || exp.category}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(exp.id)}
                        aria-label={`Delete ${exp.note || exp.category}`}
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 transition cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
