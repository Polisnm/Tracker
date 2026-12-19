import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Home,
  Receipt,
  Landmark,
  Bell,
  Cloud,
  Plus,
  Moon,
  Sun,
  Settings,
  Wallet,
} from 'lucide-react';
import type {
  AppSettings,
  EmiLoan,
  EmiPayment,
  ExcelWorkbookData,
  Expense,
  NavTab,
  Reminder,
  SyncMetadata,
} from './types/moneyMate';
import {
  clearAllTables,
  deleteEmiPaymentRow,
  deleteEmiRow,
  deleteExpenseRow,
  deleteReminderRow,
  initSqliteDb,
  insertEmiPayment,
  loadAllData,
  replaceWorkbookData,
  restoreSampleData,
  upsertEmi,
  upsertExpense,
  upsertReminder,
} from './db/sqliteDb';
import {
  addDays,
  advanceDueDate,
  generateId,
  getMonthKey,
  getTodayStr,
  isReminderOverdue,
} from './utils/finance';
import { triggerDueNotifications } from './utils/security';
import { buildWorkbookUint8Array, uint8ToBase64 } from './utils/excelSync';
import { HomeDashboard } from './components/HomeDashboard';
import { ExpensesView } from './components/ExpensesView';
import { EmisView } from './components/EmisView';
import { RemindersView } from './components/RemindersView';
import { SyncView } from './components/SyncView';
import { QuickAddModal } from './components/QuickAddModal';
import { SettingsDrawer } from './components/SettingsDrawer';
import { PinLockScreen } from './components/PinLockScreen';

const DEFAULT_SETTINGS: AppSettings = {
  currency: 'INR',
  pinEnabled: false,
  pinHash: '',
  biometricEnabled: false,
  notificationsEnabled: false,
  monthlyBudget: 45000,
};

const DEFAULT_SYNC_META: SyncMetadata = {
  selectedFileId: '',
  selectedFileName: '',
  selectedFileETag: '',
  lastSyncedAt: '',
  autoSync: false,
  localUpdatedAt: '',
};

function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem('moneymate_settings');
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadSyncMeta(): SyncMetadata {
  try {
    const raw = localStorage.getItem('moneymate_sync_meta');
    return raw ? { ...DEFAULT_SYNC_META, ...JSON.parse(raw) } : DEFAULT_SYNC_META;
  } catch {
    return DEFAULT_SYNC_META;
  }
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'expenses', label: 'Expenses', icon: Receipt },
  { id: 'emis', label: 'EMIs', icon: Landmark },
  { id: 'reminders', label: 'Dues', icon: Bell },
  { id: 'sync', label: 'Sync', icon: Cloud },
];

export default function App() {
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('moneymate_theme');
      if (saved) return saved === 'dark';
      return window.matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  });

  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [settings, setSettings] = useState<AppSettings>(loadSettings);
  const [syncMeta, setSyncMeta] = useState<SyncMetadata>(loadSyncMeta);
  const [isLocked, setIsLocked] = useState<boolean>(() => {
    const s = loadSettings();
    return Boolean(s.pinEnabled && s.pinHash);
  });

  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState('');
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [emis, setEmis] = useState<EmiLoan[]>([]);
  const [emiPayments, setEmiPayments] = useState<EmiPayment[]>([]);
  const [reminders, setReminders] = useState<Reminder[]>([]);

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const autoSyncTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem('moneymate_theme', darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage error
    }
  }, [darkMode]);

  const handleUpdateSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    try {
      localStorage.setItem('moneymate_settings', JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }, []);

  const handleUpdateSyncMeta = useCallback((next: SyncMetadata) => {
    setSyncMeta(next);
    try {
      localStorage.setItem('moneymate_sync_meta', JSON.stringify(next));
    } catch {
      // Ignore storage error
    }
  }, []);

  const refreshFromSqlite = useCallback(async () => {
    const data = await loadAllData();
    setExpenses(data.expenses);
    setEmis(data.emis);
    setEmiPayments(data.emiPayments);
    setReminders(data.reminders);
    return data;
  }, []);

  useEffect(() => {
    let active = true;
    initSqliteDb()
      .then(() => refreshFromSqlite())
      .then((data) => {
        if (!active) return;
        setDbReady(true);
        if (settings.notificationsEnabled) {
          triggerDueNotifications(data.reminders);
        }
      })
      .catch((err) => {
        if (!active) return;
        setDbError(err instanceof Error ? err.message : 'Failed to initialize offline SQLite database.');
      });
    return () => {
      active = false;
    };
  }, [refreshFromSqlite, settings.notificationsEnabled]);

  const scheduleAutoSync = useCallback(
    (latest: ExcelWorkbookData) => {
      const updatedAt = new Date().toISOString();
      handleUpdateSyncMeta({ ...syncMeta, localUpdatedAt: updatedAt });
      if (!syncMeta.autoSync || !syncMeta.selectedFileId) return;
      if (autoSyncTimerRef.current) window.clearTimeout(autoSyncTimerRef.current);
      autoSyncTimerRef.current = window.setTimeout(async () => {
        try {
          const bytes = buildWorkbookUint8Array(latest);
          const res = await fetch(
            `/api/onedrive/file/${encodeURIComponent(syncMeta.selectedFileId)}`,
            {
              method: 'PUT',
              credentials: 'include',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                base64Content: uint8ToBase64(bytes),
                ifMatchETag: syncMeta.selectedFileETag || undefined,
              }),
            },
          );
          if (res.ok) {
            const json = (await res.json()) as { file?: { eTag: string } };
            handleUpdateSyncMeta({
              ...syncMeta,
              localUpdatedAt: updatedAt,
              selectedFileETag: json.file?.eTag || syncMeta.selectedFileETag,
              lastSyncedAt: new Date().toISOString(),
            });
          } else if (res.status === 409) {
            showToast('OneDrive conflict detected. Open Sync tab to choose which version to keep.');
          }
        } catch {
          // Offline — changes remain safely stored in SQLite
        }
      }, 1500);
    },
    [syncMeta, handleUpdateSyncMeta, showToast],
  );

  // CRUD handlers
  const handleSaveExpense = async (expense: Expense) => {
    await upsertExpense(expense);
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
    showToast(editingExpense ? 'Expense updated.' : 'Expense added.');
    setEditingExpense(null);
  };

  const handleDeleteExpense = async (id: string) => {
    await deleteExpenseRow(id);
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
    showToast('Expense deleted.');
  };

  const handleSaveEmi = async (emi: EmiLoan) => {
    await upsertEmi(emi);
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
    showToast('EMI saved.');
  };

  const handleDeleteEmi = async (id: string) => {
    await deleteEmiRow(id);
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
    showToast('EMI deleted.');
  };

  const handleToggleEmiMonthPaid = async (
    emi: EmiLoan,
    markPaid: boolean,
    logExpense: boolean,
  ) => {
    const today = getTodayStr();
    const monthKey = getMonthKey(today);
    if (markPaid) {
      await insertEmiPayment({
        id: generateId('pay'),
        emiId: emi.id,
        monthKey,
        paidDate: today,
        amount: emi.monthlyAmount,
      });
      if (logExpense) {
        await upsertExpense({
          id: generateId('exp'),
          amount: emi.monthlyAmount,
          category: 'Bills',
          paymentMode: 'UPI',
          date: today,
          note: `${emi.name} (${monthKey} EMI)`,
          updatedAt: new Date().toISOString(),
        });
      }
      showToast(`Marked ${emi.name} paid for ${monthKey}.`);
    } else {
      await deleteEmiPaymentRow(emi.id, monthKey);
      showToast(`Undid ${monthKey} payment for ${emi.name}.`);
    }
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
  };

  const handleSaveReminder = async (reminder: Reminder) => {
    await upsertReminder(reminder);
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
    showToast('Reminder saved.');
  };

  const handleDeleteReminder = async (id: string) => {
    await deleteReminderRow(id);
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
    showToast('Reminder deleted.');
  };

  const handleMarkReminderPaid = async (reminder: Reminder) => {
    const today = getTodayStr();
    if (reminder.recurrence !== 'none') {
      const nextDue = advanceDueDate(reminder.dueDate, reminder.recurrence);
      await upsertReminder({
        ...reminder,
        dueDate: nextDue,
        snoozedUntil: undefined,
        isPaid: false,
        lastPaidDate: today,
        updatedAt: new Date().toISOString(),
      });
      showToast(`${reminder.title} marked paid. Next due ${nextDue}.`);
    } else {
      await upsertReminder({
        ...reminder,
        isPaid: true,
        snoozedUntil: undefined,
        lastPaidDate: today,
        updatedAt: new Date().toISOString(),
      });
      showToast(`${reminder.title} marked paid.`);
    }
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
  };

  const handleSnoozeReminder = async (reminder: Reminder, days: number) => {
    const base = reminder.snoozedUntil && reminder.snoozedUntil > getTodayStr()
      ? reminder.snoozedUntil
      : getTodayStr();
    const snoozedUntil = addDays(base, days);
    await upsertReminder({
      ...reminder,
      snoozedUntil,
      updatedAt: new Date().toISOString(),
    });
    const next = await refreshFromSqlite();
    scheduleAutoSync({ expenses: next.expenses, emis: next.emis, reminders: next.reminders });
    showToast(`Snoozed until ${snoozedUntil}.`);
  };

  const handleApplyImportedData = async (data: ExcelWorkbookData, newETag?: string) => {
    await replaceWorkbookData(data);
    await refreshFromSqlite();
    if (newETag !== undefined) {
      handleUpdateSyncMeta({
        ...syncMeta,
        selectedFileETag: newETag,
        lastSyncedAt: new Date().toISOString(),
      });
    }
  };

  const overdueCount = reminders.filter((r) => isReminderOverdue(r)).length;

  if (isLocked && settings.pinEnabled && settings.pinHash) {
    return (
      <PinLockScreen
        pinHash={settings.pinHash}
        biometricEnabled={settings.biometricEnabled}
        biometricCredentialId={settings.biometricCredentialId}
        onUnlock={() => setIsLocked(false)}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f6f7f9] dark:bg-[#0b1117] text-slate-900 dark:text-slate-100">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 lg:sticky lg:top-0 lg:h-screen bg-white dark:bg-[#0f161f] border-r border-slate-200 dark:border-slate-800 p-5">
        <div className="flex items-center gap-2.5 mb-8">
          <div className="w-9 h-9 rounded-xl bg-teal-600 text-white flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <span className="text-lg font-display font-bold tracking-tight whitespace-nowrap">
            MoneyMate
          </span>
        </div>

        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between text-sm font-medium transition cursor-pointer ${
                  active
                    ? 'bg-teal-600/10 text-teal-700 dark:text-teal-400'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  <span>{item.id === 'reminders' ? 'Reminders' : item.id === 'sync' ? 'OneDrive Sync' : item.label}</span>
                </span>
                {item.id === 'reminders' && overdueCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-red-600 dark:text-red-400">
                    {overdueCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="space-y-2 pt-4 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={() => {
              setEditingExpense(null);
              setQuickAddOpen(true);
            }}
            className="w-full min-h-[44px] rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Quick add</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label="Toggle color mode"
              className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label="Open settings"
              className="min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Top Header (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 flex items-center justify-between bg-white/90 dark:bg-[#0f161f]/90 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 pt-safe">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-teal-600 text-white flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
          <span className="text-base font-display font-bold tracking-tight whitespace-nowrap">
            MoneyMate
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setDarkMode((d) => !d)}
            aria-label="Toggle color mode"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            aria-label="Open settings"
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
        {dbError ? (
          <div className="rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-6 text-sm text-red-700 dark:text-red-300">
            Could not open local SQLite storage: {dbError}
          </div>
        ) : !dbReady ? (
          <div className="py-20 text-center text-sm text-slate-500 dark:text-slate-400">
            Opening offline SQLite database...
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              <HomeDashboard
                currency={settings.currency}
                monthlyBudget={settings.monthlyBudget}
                expenses={expenses}
                emis={emis}
                emiPayments={emiPayments}
                reminders={reminders}
                onQuickAdd={() => {
                  setEditingExpense(null);
                  setQuickAddOpen(true);
                }}
                onEditExpense={(exp) => {
                  setEditingExpense(exp);
                  setQuickAddOpen(true);
                }}
                onNavigate={setActiveTab}
                onMarkReminderPaid={handleMarkReminderPaid}
              />
            )}

            {activeTab === 'expenses' && (
              <ExpensesView
                currency={settings.currency}
                darkMode={darkMode}
                expenses={expenses}
                onQuickAdd={() => {
                  setEditingExpense(null);
                  setQuickAddOpen(true);
                }}
                onEdit={(exp) => {
                  setEditingExpense(exp);
                  setQuickAddOpen(true);
                }}
                onDelete={handleDeleteExpense}
              />
            )}

            {activeTab === 'emis' && (
              <EmisView
                currency={settings.currency}
                emis={emis}
                emiPayments={emiPayments}
                onSaveEmi={handleSaveEmi}
                onDeleteEmi={handleDeleteEmi}
                onToggleMonthPaid={handleToggleEmiMonthPaid}
              />
            )}

            {activeTab === 'reminders' && (
              <RemindersView
                currency={settings.currency}
                reminders={reminders}
                notificationsEnabled={settings.notificationsEnabled}
                onSaveReminder={handleSaveReminder}
                onDeleteReminder={handleDeleteReminder}
                onMarkPaid={handleMarkReminderPaid}
                onSnooze={handleSnoozeReminder}
                onEnableNotifications={async () => {
                  setSettingsOpen(true);
                }}
              />
            )}

            {activeTab === 'sync' && (
              <SyncView
                localData={{ expenses, emis, reminders }}
                syncMeta={syncMeta}
                onUpdateSyncMeta={handleUpdateSyncMeta}
                onApplyImportedData={handleApplyImportedData}
                onNotify={showToast}
              />
            )}
          </>
        )}
      </main>

      {/* Mobile Bottom Tab Bar (58px) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[58px] bg-white/95 dark:bg-[#0f161f]/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-5 items-center pb-safe"
      >
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 cursor-pointer relative ${
                active
                  ? 'text-teal-600 dark:text-teal-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] font-medium whitespace-nowrap">
                {item.label}
              </span>
              {item.id === 'reminders' && overdueCount > 0 && (
                <span className="absolute top-1.5 right-4 text-[10px] font-mono font-bold text-red-600 dark:text-red-400">
                  {overdueCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Modals & Drawers */}
      <QuickAddModal
        isOpen={quickAddOpen}
        currency={settings.currency}
        editingExpense={editingExpense}
        onClose={() => {
          setQuickAddOpen(false);
          setEditingExpense(null);
        }}
        onSave={handleSaveExpense}
        onDelete={handleDeleteExpense}
      />

      <SettingsDrawer
        isOpen={settingsOpen}
        darkMode={darkMode}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        onUpdateSettings={handleUpdateSettings}
        onLockNow={() => setIsLocked(true)}
        onClearData={async () => {
          await clearAllTables();
          await refreshFromSqlite();
        }}
        onRestoreSample={async () => {
          await restoreSampleData();
          await refreshFromSqlite();
        }}
        onNotify={showToast}
      />

      {/* Toast Feedback */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium shadow-lg whitespace-nowrap max-w-[90vw] truncate"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
