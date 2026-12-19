import React, { useState, useMemo } from 'react';
import {
  Plus,
  X,
  AlertCircle,
  Clock,
  CheckCircle2,
  Pencil,
  Trash2,
  Bell,
} from 'lucide-react';
import type {
  CurrencyCode,
  RecurrenceType,
  Reminder,
  ReminderType,
} from '../types/moneyMate';
import {
  addDays,
  formatCurrency,
  formatRelativeDue,
  formatShortDate,
  generateId,
  getEffectiveDueDate,
  getTodayStr,
  isReminderOverdue,
} from '../utils/finance';
import { ReminderIcon } from './CategoryIcon';

const REMINDER_TYPES: ReminderType[] = [
  'EMI',
  'Credit Card Bill',
  'Rent',
  'Subscription',
  'Utilities',
];

const RECURRENCE_OPTIONS: Array<{ value: RecurrenceType; label: string }> = [
  { value: 'none', label: 'One-time' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'yearly', label: 'Yearly' },
];

type FilterTab = 'all' | 'overdue' | 'upcoming' | 'paid';

interface RemindersViewProps {
  currency: CurrencyCode;
  reminders: Reminder[];
  notificationsEnabled: boolean;
  onSaveReminder: (reminder: Reminder) => Promise<void>;
  onDeleteReminder: (id: string) => Promise<void>;
  onMarkPaid: (reminder: Reminder) => Promise<void>;
  onSnooze: (reminder: Reminder, days: number) => Promise<void>;
  onEnableNotifications: () => Promise<void>;
}

export function RemindersView({
  currency,
  reminders,
  notificationsEnabled,
  onSaveReminder,
  onDeleteReminder,
  onMarkPaid,
  onSnooze,
  onEnableNotifications,
}: RemindersViewProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [snoozeOpenId, setSnoozeOpenId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [type, setType] = useState<ReminderType>('Credit Card Bill');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(addDays(getTodayStr(), 3));
  const [recurrence, setRecurrence] = useState<RecurrenceType>('monthly');
  const [notify3Days, setNotify3Days] = useState(true);
  const [notify1Day, setNotify1Day] = useState(true);
  const [notifyDueDay, setNotifyDueDay] = useState(true);

  const openAdd = () => {
    setEditing(null);
    setTitle('');
    setType('Credit Card Bill');
    setAmount('');
    setDueDate(addDays(getTodayStr(), 3));
    setRecurrence('monthly');
    setNotify3Days(true);
    setNotify1Day(true);
    setNotifyDueDay(true);
    setModalOpen(true);
  };

  const openEdit = (r: Reminder) => {
    setEditing(r);
    setTitle(r.title);
    setType(r.type);
    setAmount(r.amount > 0 ? String(r.amount) : '');
    setDueDate(r.dueDate);
    setRecurrence(r.recurrence);
    setNotify3Days(r.notify3Days);
    setNotify1Day(r.notify1Day);
    setNotifyDueDay(r.notifyDueDay);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onSaveReminder({
      id: editing ? editing.id : generateId('rem'),
      title: title.trim(),
      type,
      amount: Math.max(0, Number(amount) || 0),
      dueDate: dueDate || getTodayStr(),
      recurrence,
      isPaid: editing ? editing.isPaid : false,
      lastPaidDate: editing?.lastPaidDate,
      snoozedUntil: editing?.snoozedUntil,
      notify3Days,
      notify1Day,
      notifyDueDay,
      updatedAt: new Date().toISOString(),
    });
    setModalOpen(false);
  };

  const overdueCount = useMemo(
    () => reminders.filter((r) => isReminderOverdue(r)).length,
    [reminders],
  );

  const filtered = useMemo(() => {
    return reminders
      .filter((r) => {
        const overdue = isReminderOverdue(r);
        if (filter === 'overdue') return overdue;
        if (filter === 'upcoming') return !r.isPaid && !overdue;
        if (filter === 'paid') return r.isPaid;
        return true;
      })
      .sort((a, b) => {
        if (a.isPaid !== b.isPaid) return a.isPaid ? 1 : -1;
        return getEffectiveDueDate(a).localeCompare(getEffectiveDueDate(b));
      });
  }, [reminders, filter]);

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Bills & renewals
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
            Due Date Reminders
          </h1>
        </div>
        <div className="flex items-center gap-2">
          {!notificationsEnabled && (
            <button
              type="button"
              onClick={onEnableNotifications}
              className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#131b24] text-slate-700 dark:text-slate-200 text-xs font-medium flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Bell className="w-4 h-4" />
              <span>Enable alerts</span>
            </button>
          )}
          <button
            type="button"
            onClick={openAdd}
            className="min-h-[44px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add reminder</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-[#131b24] border border-transparent dark:border-slate-800">
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'overdue', label: `Overdue (${overdueCount})` },
            { key: 'upcoming', label: 'Upcoming' },
            { key: 'paid', label: 'Paid' },
          ] as Array<{ key: FilterTab; label: string }>
        ).map((tab) => {
          const active = filter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setFilter(tab.key)}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white dark:bg-[#1c2633] text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Alert Cadence Note */}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Reminders support browser alerts 3 days before, 1 day before, and on the due date. Overdue items are highlighted in red until paid or snoozed.
      </p>

      {/* Reminder Cards */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-10 text-center">
          <CheckCircle2 className="w-8 h-8 text-teal-500 mx-auto mb-2" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No reminders in this filter
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((r) => {
            const overdue = isReminderOverdue(r);
            const effDate = getEffectiveDueDate(r);
            const recLabel =
              RECURRENCE_OPTIONS.find((o) => o.value === r.recurrence)?.label || 'One-time';
            const alertCadence = [
              r.notify3Days ? '3d before' : null,
              r.notify1Day ? '1d before' : null,
              r.notifyDueDay ? 'due day' : null,
            ]
              .filter(Boolean)
              .join(' · ');

            return (
              <section
                key={r.id}
                className={`rounded-2xl border p-4 sm:p-5 transition ${
                  overdue
                    ? 'bg-red-50/75 dark:bg-red-950/25 border-red-200 dark:border-red-900/60'
                    : r.isPaid
                      ? 'bg-white/60 dark:bg-[#131b24]/60 border-slate-200 dark:border-slate-800/80 opacity-80'
                      : 'bg-white dark:bg-[#131b24] border-slate-200 dark:border-slate-800'
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 ${
                        overdue
                          ? 'bg-red-100 dark:bg-red-900/50 text-red-600 dark:text-red-400'
                          : r.isPaid
                            ? 'bg-teal-100/70 dark:bg-teal-900/30 text-teal-600 dark:text-teal-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {overdue ? (
                        <AlertCircle className="w-5 h-5" />
                      ) : (
                        <ReminderIcon type={r.type} className="w-5 h-5" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {r.title}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {r.type} · {recLabel} · {formatShortDate(effDate)}
                      </p>
                      <p
                        className={`text-xs mt-1 font-medium ${
                          overdue
                            ? 'text-red-700 dark:text-red-300'
                            : r.isPaid
                              ? 'text-teal-700 dark:text-teal-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {formatRelativeDue(effDate, r.isPaid)}
                        {alertCadence ? ` · Alerts: ${alertCadence}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:justify-end shrink-0">
                    {r.amount > 0 && (
                      <span className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 mr-2">
                        {formatCurrency(r.amount, currency)}
                      </span>
                    )}

                    {!r.isPaid && (
                      <>
                        <div className="relative">
                          <button
                            type="button"
                            onClick={() =>
                              setSnoozeOpenId((prev) => (prev === r.id ? null : r.id))
                            }
                            className="min-h-[38px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0b1117] text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Snooze</span>
                          </button>
                          {snoozeOpenId === r.id && (
                            <div className="absolute right-0 mt-1.5 z-20 w-36 rounded-xl bg-white dark:bg-[#1a2430] border border-slate-200 dark:border-slate-700 shadow-lg p-1">
                              {[1, 3, 7].map((days) => (
                                <button
                                  key={days}
                                  type="button"
                                  onClick={async () => {
                                    await onSnooze(r, days);
                                    setSnoozeOpenId(null);
                                  }}
                                  className="w-full text-left px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                                >
                                  +{days} day{days === 1 ? '' : 's'}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => onMarkPaid(r)}
                          className={`min-h-[38px] px-3.5 rounded-xl text-white text-xs font-semibold transition cursor-pointer ${
                            overdue
                              ? 'bg-red-600 hover:bg-red-700'
                              : 'bg-teal-600 hover:bg-teal-700'
                          }`}
                        >
                          Mark paid
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => openEdit(r)}
                      aria-label={`Edit ${r.title}`}
                      className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(r.id)}
                      aria-label={`Delete ${r.title}`}
                      className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-slate-400 hover:bg-red-100 dark:hover:bg-red-950/40 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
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
            className="w-full sm:max-w-md bg-white dark:bg-[#131b24] rounded-t-3xl sm:rounded-2xl border-t sm:border border-slate-200 dark:border-slate-800 max-h-[92vh] overflow-y-auto pb-safe"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={editing ? 'Edit reminder' : 'Add reminder'}
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit reminder' : 'Add due date reminder'}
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
              <div>
                <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  Title
                </label>
                <input
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. HDFC Credit Card Bill"
                  className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Type
                  </label>
                  <select
                    value={type}
                    onChange={(e) => setType(e.target.value as ReminderType)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {REMINDER_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Amount (optional)
                  </label>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="0"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0"
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Due date
                  </label>
                  <input
                    type="date"
                    required
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm font-mono text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    Repeat
                  </label>
                  <select
                    value={recurrence}
                    onChange={(e) => setRecurrence(e.target.value as RecurrenceType)}
                    className="w-full h-11 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
                  >
                    {RECURRENCE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2 pt-1">
                <span className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                  Push notifications
                </span>
                <div className="flex flex-wrap gap-4">
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notify3Days}
                      onChange={(e) => setNotify3Days(e.target.checked)}
                      className="w-4 h-4 rounded accent-teal-600"
                    />
                    <span>3 days before</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notify1Day}
                      onChange={(e) => setNotify1Day(e.target.checked)}
                      className="w-4 h-4 rounded accent-teal-600"
                    />
                    <span>1 day before</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyDueDay}
                      onChange={(e) => setNotifyDueDay(e.target.checked)}
                      className="w-4 h-4 rounded accent-teal-600"
                    />
                    <span>On due date</span>
                  </label>
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[48px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition cursor-pointer"
              >
                {editing ? 'Update reminder' : 'Save reminder'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
