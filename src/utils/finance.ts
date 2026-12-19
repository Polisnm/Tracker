import type {
  CurrencyCode,
  EmiLoan,
  EmiPayment,
  Expense,
  ExpenseCategory,
  RecurrenceType,
  Reminder,
} from '../types/moneyMate';

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'Food',
  'Travel',
  'Bills',
  'Shopping',
  'Health',
  'Other',
];

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  Food: '#0d9488',
  Travel: '#0284c7',
  Bills: '#d97706',
  Shopping: '#6366f1',
  Health: '#dc2626',
  Other: '#64748b',
};

export const CURRENCY_MAP: Record<CurrencyCode, { symbol: string; locale: string; label: string }> = {
  INR: { symbol: '₹', locale: 'en-IN', label: 'INR (₹)' },
  USD: { symbol: '$', locale: 'en-US', label: 'USD ($)' },
  EUR: { symbol: '€', locale: 'de-DE', label: 'EUR (€)' },
  GBP: { symbol: '£', locale: 'en-GB', label: 'GBP (£)' },
};

export function formatCurrency(amount: number, currency: CurrencyCode = 'INR'): string {
  const cfg = CURRENCY_MAP[currency] || CURRENCY_MAP.INR;
  return new Intl.NumberFormat(cfg.locale, {
    style: 'currency',
    currency,
    maximumFractionDigits: Math.abs(amount) % 1 === 0 ? 0 : 2,
  }).format(amount);
}

export function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getMonthKey(dateStr: string): string {
  return dateStr.slice(0, 7);
}

export function addDays(dateStr: string, days: number): string {
  const d = parseLocalDate(dateStr);
  d.setDate(d.getDate() + days);
  return toLocalDateStr(d);
}

export function addMonths(dateStr: string, months: number): string {
  const d = parseLocalDate(dateStr);
  const originalDay = d.getDate();
  d.setMonth(d.getMonth() + months);
  if (d.getDate() !== originalDay) {
    d.setDate(0);
  }
  return toLocalDateStr(d);
}

export function parseLocalDate(dateStr: string): Date {
  const parts = dateStr.split('-').map(Number);
  return new Date(parts[0] || 2026, (parts[1] || 1) - 1, parts[2] || 1);
}

export function toLocalDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function diffDaysFromToday(dateStr: string): number {
  const today = parseLocalDate(getTodayStr());
  const target = parseLocalDate(dateStr);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatShortDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatFullDate(dateStr: string): string {
  const d = parseLocalDate(dateStr);
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatRelativeDue(dateStr: string, isPaid: boolean): string {
  if (isPaid) return 'Paid';
  const diff = diffDaysFromToday(dateStr);
  if (diff < 0) return `Overdue by ${Math.abs(diff)} day${Math.abs(diff) === 1 ? '' : 's'}`;
  if (diff === 0) return 'Due today';
  if (diff === 1) return 'Due tomorrow';
  return `Due in ${diff} days`;
}

export function calculateSuggestedEmi(
  principal: number,
  annualRatePct: number,
  tenureMonths: number,
): number {
  if (principal <= 0 || tenureMonths <= 0) return 0;
  const r = annualRatePct / 12 / 100;
  if (r === 0) return Math.round(principal / tenureMonths);
  const factor = Math.pow(1 + r, tenureMonths);
  return Math.round((principal * r * factor) / (factor - 1));
}

export interface EmiComputed {
  paidMonths: number;
  remainingMonths: number;
  remainingBalance: number;
  totalPaidAmount: number;
  totalPayable: number;
  progressPct: number;
  nextDueDate: string;
  isCurrentMonthPaid: boolean;
  isCompleted: boolean;
}

export function computeEmiStatus(emi: EmiLoan, payments: EmiPayment[]): EmiComputed {
  const loanPayments = payments.filter((p) => p.emiId === emi.id);
  const paidMonths = loanPayments.length;
  const remainingMonths = Math.max(0, emi.tenureMonths - paidMonths);
  const totalPayable = emi.monthlyAmount * emi.tenureMonths;
  const totalPaidAmount = loanPayments.reduce((sum, p) => sum + p.amount, 0);

  // Reducing balance approximation for remaining principal
  const r = emi.interestRate / 12 / 100;
  let remainingBalance = 0;
  if (remainingMonths === 0) {
    remainingBalance = 0;
  } else if (r === 0) {
    remainingBalance = Math.max(0, emi.principal - totalPaidAmount);
  } else {
    const pv = emi.monthlyAmount * ((1 - Math.pow(1 + r, -remainingMonths)) / r);
    remainingBalance = Math.max(0, Math.round(pv));
  }

  const progressPct =
    emi.tenureMonths > 0 ? Math.min(100, Math.round((paidMonths / emi.tenureMonths) * 100)) : 0;

  const start = parseLocalDate(emi.startDate);
  const nextMonthDate = new Date(start.getFullYear(), start.getMonth() + paidMonths, emi.dueDay);
  const maxDay = new Date(nextMonthDate.getFullYear(), nextMonthDate.getMonth() + 1, 0).getDate();
  nextMonthDate.setDate(Math.min(emi.dueDay, maxDay));
  const nextDueDate = toLocalDateStr(nextMonthDate);

  const currentMonthKey = getMonthKey(getTodayStr());
  const isCurrentMonthPaid = loanPayments.some((p) => p.monthKey === currentMonthKey);

  return {
    paidMonths,
    remainingMonths,
    remainingBalance,
    totalPaidAmount,
    totalPayable,
    progressPct,
    nextDueDate,
    isCurrentMonthPaid,
    isCompleted: remainingMonths === 0,
  };
}

export function advanceDueDate(dateStr: string, recurrence: RecurrenceType): string {
  switch (recurrence) {
    case 'monthly':
      return addMonths(dateStr, 1);
    case 'quarterly':
      return addMonths(dateStr, 3);
    case 'yearly':
      return addMonths(dateStr, 12);
    default:
      return dateStr;
  }
}

export function isReminderOverdue(reminder: Reminder): boolean {
  if (reminder.isPaid) return false;
  const effectiveDate = reminder.snoozedUntil && reminder.snoozedUntil > reminder.dueDate
    ? reminder.snoozedUntil
    : reminder.dueDate;
  return diffDaysFromToday(effectiveDate) < 0;
}

export function getEffectiveDueDate(reminder: Reminder): string {
  if (reminder.snoozedUntil && reminder.snoozedUntil > reminder.dueDate) {
    return reminder.snoozedUntil;
  }
  return reminder.dueDate;
}

export function getWeekBounds(anchorDateStr: string): { start: string; end: string } {
  const d = parseLocalDate(anchorDateStr);
  const day = d.getDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const start = new Date(d);
  start.setDate(d.getDate() + mondayOffset);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  return { start: toLocalDateStr(start), end: toLocalDateStr(end) };
}

export function filterExpensesByPeriod(
  expenses: Expense[],
  period: 'daily' | 'weekly' | 'monthly',
  anchorDate: string,
): Expense[] {
  if (period === 'daily') {
    return expenses.filter((e) => e.date === anchorDate);
  }
  if (period === 'weekly') {
    const { start, end } = getWeekBounds(anchorDate);
    return expenses.filter((e) => e.date >= start && e.date <= end);
  }
  const monthKey = getMonthKey(anchorDate);
  return expenses.filter((e) => e.date.startsWith(monthKey));
}

export function generateId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}
