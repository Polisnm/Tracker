import React, { useState, useEffect } from 'react';
import { Lock, Fingerprint, Delete } from 'lucide-react';
import { sha256Pin, verifyBiometricCredential } from '../utils/security';

interface PinLockScreenProps {
  pinHash: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  onUnlock: () => void;
}

export function PinLockScreen({
  pinHash,
  biometricEnabled,
  biometricCredentialId,
  onUnlock,
}: PinLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  const handleDigit = (digit: string) => {
    if (checking || pin.length >= 4) return;
    setError('');
    setPin((prev) => prev + digit);
  };

  const handleBackspace = () => {
    setError('');
    setPin((prev) => prev.slice(0, -1));
  };

  useEffect(() => {
    if (pin.length !== 4) return;
    let cancelled = false;
    setChecking(true);
    sha256Pin(pin).then((hash) => {
      if (cancelled) return;
      if (hash === pinHash) {
        onUnlock();
      } else {
        setError('Incorrect PIN. Please try again.');
        setPin('');
      }
      setChecking(false);
    });
    return () => {
      cancelled = true;
    };
  }, [pin, pinHash, onUnlock]);

  const handleBiometric = async () => {
    if (!biometricCredentialId) return;
    setError('');
    const ok = await verifyBiometricCredential(biometricCredentialId);
    if (ok) {
      onUnlock();
    } else {
      setError('Biometric verification failed. Use your 4-digit PIN.');
    }
  };

  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#f6f7f9] dark:bg-[#0b1117] px-6 py-10">
      <div className="w-full max-w-xs flex flex-col items-center text-center">
        <div className="w-14 h-14 rounded-2xl bg-teal-600 text-white flex items-center justify-center mb-5 shadow-sm">
          <Lock className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          MoneyMate Locked
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1.5">
          Enter your 4-digit PIN to view your finances.
        </p>

        <div className="flex items-center gap-4 my-7" aria-label={`PIN digits entered: ${pin.length} of 4`}>
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`w-3.5 h-3.5 rounded-full transition-colors ${
                idx < pin.length
                  ? 'bg-teal-600 dark:bg-teal-400'
                  : 'bg-slate-300 dark:bg-slate-700'
              }`}
            />
          ))}
        </div>

        {error ? (
          <p className="text-xs font-medium text-red-600 dark:text-red-400 mb-4 min-h-[18px]" role="alert">
            {error}
          </p>
        ) : (
          <div className="mb-4 min-h-[18px]" />
        )}

        <div className="grid grid-cols-3 gap-3 w-full">
          {keys.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => handleDigit(k)}
              className="h-14 rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 active:scale-95 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition cursor-pointer"
            >
              {k}
            </button>
          ))}
          <button
            type="button"
            onClick={handleBiometric}
            disabled={!biometricEnabled || !biometricCredentialId}
            aria-label="Unlock with biometrics"
            className="h-14 rounded-2xl flex items-center justify-center bg-transparent text-teal-600 dark:text-teal-400 disabled:opacity-25 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition cursor-pointer"
          >
            <Fingerprint className="w-6 h-6" />
          </button>
          <button
            type="button"
            onClick={() => handleDigit('0')}
            className="h-14 rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 text-xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100 active:scale-95 hover:bg-slate-50 dark:hover:bg-slate-800/80 transition cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            aria-label="Delete digit"
            className="h-14 rounded-2xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800/50 transition cursor-pointer"
          >
            <Delete className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
