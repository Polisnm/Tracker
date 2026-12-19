import React, { useState, useEffect } from 'react';
import {
  X,
  Moon,
  Sun,
  Lock,
  Fingerprint,
  Bell,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import type { AppSettings, CurrencyCode } from '../types/moneyMate';
import { CURRENCY_MAP } from '../utils/finance';
import {
  isPlatformBiometricAvailable,
  registerBiometricCredential,
  requestNotificationPermission,
  sha256Pin,
} from '../utils/security';

interface SettingsDrawerProps {
  isOpen: boolean;
  darkMode: boolean;
  settings: AppSettings;
  onClose: () => void;
  onToggleDarkMode: () => void;
  onUpdateSettings: (next: AppSettings) => void;
  onLockNow: () => void;
  onClearData: () => Promise<void>;
  onRestoreSample: () => Promise<void>;
  onNotify: (msg: string) => void;
}

export function SettingsDrawer({
  isOpen,
  darkMode,
  settings,
  onClose,
  onToggleDarkMode,
  onUpdateSettings,
  onLockNow,
  onClearData,
  onRestoreSample,
  onNotify,
}: SettingsDrawerProps) {
  const [pinDraft, setPinDraft] = useState('');
  const [showPinSetup, setShowPinSetup] = useState(false);
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [budgetDraft, setBudgetDraft] = useState(String(settings.monthlyBudget || ''));

  useEffect(() => {
    if (!isOpen) return;
    setBudgetDraft(String(settings.monthlyBudget || ''));
    setShowPinSetup(false);
    setPinDraft('');
    setConfirmClear(false);
    isPlatformBiometricAvailable().then(setBiometricSupported);
  }, [isOpen, settings.monthlyBudget]);

  if (!isOpen) return null;

  const handleSavePin = async () => {
    if (!/^\d{4}$/.test(pinDraft)) {
      onNotify('Enter exactly 4 digits for your PIN.');
      return;
    }
    const hash = await sha256Pin(pinDraft);
    onUpdateSettings({
      ...settings,
      pinEnabled: true,
      pinHash: hash,
    });
    setShowPinSetup(false);
    setPinDraft('');
    onNotify('4-digit app lock enabled.');
  };

  const handleDisablePin = () => {
    onUpdateSettings({
      ...settings,
      pinEnabled: false,
      pinHash: '',
      biometricEnabled: false,
      biometricCredentialId: undefined,
    });
    onNotify('App lock turned off.');
  };

  const handleToggleBiometric = async () => {
    if (!settings.pinEnabled) {
      onNotify('Set a 4-digit PIN first as a fallback unlock method.');
      return;
    }
    if (settings.biometricEnabled) {
      onUpdateSettings({
        ...settings,
        biometricEnabled: false,
        biometricCredentialId: undefined,
      });
      onNotify('Biometric unlock disabled.');
      return;
    }
    const credId = await registerBiometricCredential();
    if (!credId) {
      onNotify('Biometric setup was cancelled or unavailable on this browser.');
      return;
    }
    onUpdateSettings({
      ...settings,
      biometricEnabled: true,
      biometricCredentialId: credId,
    });
    onNotify('Biometric unlock registered.');
  };

  const handleToggleNotifications = async () => {
    if (settings.notificationsEnabled) {
      onUpdateSettings({ ...settings, notificationsEnabled: false });
      onNotify('Due date notifications paused.');
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      onUpdateSettings({ ...settings, notificationsEnabled: true });
      onNotify('Due date alerts enabled (3 days, 1 day, and due day).');
    } else if (perm === 'unsupported') {
      onNotify('Browser notifications are not supported in this view.');
    } else {
      onNotify('Notification permission denied by browser settings.');
    }
  };

  const handleBudgetBlur = () => {
    const val = Math.max(0, Number(budgetDraft) || 0);
    if (val !== settings.monthlyBudget) {
      onUpdateSettings({ ...settings, monthlyBudget: val });
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full bg-white dark:bg-[#131b24] border-l border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 pb-safe">
          {/* Appearance */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Preferences
            </h3>
            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Appearance</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {darkMode ? 'Dark mode' : 'Light mode'}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleDarkMode}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                <span>{darkMode ? 'Light' : 'Dark'}</span>
              </button>
            </div>

            <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800/80">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">Currency</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">Display symbol across app</p>
              </div>
              <select
                value={settings.currency}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, currency: e.target.value as CurrencyCode })
                }
                aria-label="Currency"
                className="h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              >
                {(Object.keys(CURRENCY_MAP) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code}>
                    {CURRENCY_MAP[code].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-4 py-2">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  Monthly budget
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Optional target for home progress
                </p>
              </div>
              <input
                type="number"
                inputMode="numeric"
                min="0"
                value={budgetDraft}
                onChange={(e) => setBudgetDraft(e.target.value)}
                onBlur={handleBudgetBlur}
                placeholder="45000"
                className="w-28 h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-700 text-right text-sm font-mono tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </section>

          {/* Security & App Lock */}
          <section className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Security & Alerts
            </h3>

            <div className="space-y-2 py-2 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 mt-0.5 text-slate-500 dark:text-slate-400 shrink-0" />
                  <div>
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                      PIN app lock
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {settings.pinEnabled ? '4-digit PIN active (SHA-256 hashed)' : 'Off'}
                    </p>
                  </div>
                </div>
                {settings.pinEnabled ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onLockNow();
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-teal-600 text-white text-xs font-medium cursor-pointer hover:bg-teal-700 transition"
                    >
                      Lock
                    </button>
                    <button
                      type="button"
                      onClick={handleDisablePin}
                      className="min-h-[36px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 transition"
                    >
                      Off
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowPinSetup((s) => !s)}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-medium cursor-pointer hover:opacity-90 transition"
                  >
                    Set PIN
                  </button>
                )}
              </div>

              {showPinSetup && !settings.pinEnabled && (
                <div className="flex items-center gap-2 pt-2">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={4}
                    placeholder="4-digit PIN"
                    value={pinDraft}
                    onChange={(e) => setPinDraft(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    className="flex-1 h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-700 text-sm font-mono tracking-widest text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={handleSavePin}
                    className="h-10 px-4 rounded-xl bg-teal-600 text-white text-xs font-semibold cursor-pointer hover:bg-teal-700"
                  >
                    Enable
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800/80">
              <div className="flex items-start gap-2.5">
                <Fingerprint className="w-4 h-4 mt-0.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Biometric unlock
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {biometricSupported
                      ? settings.biometricEnabled
                        ? 'Enabled via device authenticator'
                        : 'Use fingerprint or Face ID'
                      : 'Available on supported mobile/desktop devices'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleBiometric}
                disabled={!biometricSupported && !settings.biometricEnabled}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition cursor-pointer disabled:opacity-40 ${
                  settings.biometricEnabled
                    ? 'bg-teal-600 text-white'
                    : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {settings.biometricEnabled ? 'On' : 'Enable'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 py-2">
              <div className="flex items-start gap-2.5">
                <Bell className="w-4 h-4 mt-0.5 text-slate-500 dark:text-slate-400 shrink-0" />
                <div>
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    Due date alerts
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Notify 3 days before, 1 day before, and on due date
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleToggleNotifications}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition cursor-pointer ${
                  settings.notificationsEnabled
                    ? 'bg-teal-600 text-white'
                    : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300'
                }`}
              >
                {settings.notificationsEnabled ? 'On' : 'Allow'}
              </button>
            </div>
          </section>

          {/* Local SQLite Data */}
          <section className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Local SQLite Storage
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Your expenses, EMIs, and reminders are stored offline in a local SQLite database inside this browser (persisted in IndexedDB).
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onRestoreSample();
                  onNotify('Sample dataset loaded.');
                }}
                className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore sample data</span>
              </button>

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="min-h-[40px] px-3.5 rounded-xl border border-red-200 dark:border-red-900/60 text-xs font-medium text-red-600 dark:text-red-400 flex items-center gap-2 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear all data</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={async () => {
                    await onClearData();
                    setConfirmClear(false);
                    onNotify('All local records cleared.');
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl bg-red-600 text-white text-xs font-semibold cursor-pointer hover:bg-red-700 transition"
                >
                  Confirm clear
                </button>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
