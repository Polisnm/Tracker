import type { Reminder } from '../types/moneyMate';
import { diffDaysFromToday, getEffectiveDueDate } from './finance';

export async function sha256Pin(pin: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(`moneymate_v1_pin:${pin}`);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function isPlatformBiometricAvailable(): Promise<boolean> {
  try {
    if (
      typeof window === 'undefined' ||
      !('PublicKeyCredential' in window) ||
      typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function'
    ) {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export async function registerBiometricCredential(): Promise<string | null> {
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const userId = crypto.getRandomValues(new Uint8Array(16));
    const cred = (await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'MoneyMate' },
        user: {
          id: userId,
          name: 'local-owner@moneymate.app',
          displayName: 'MoneyMate Owner',
        },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
        },
        timeout: 60000,
      },
    })) as PublicKeyCredential | null;
    if (!cred) return null;
    return cred.id;
  } catch {
    return null;
  }
}

export async function verifyBiometricCredential(credentialId: string): Promise<boolean> {
  try {
    const binary = atob(credentialId.replace(/-/g, '+').replace(/_/g, '/'));
    const rawId = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) rawId[i] = binary.charCodeAt(i);
    const challenge = crypto.getRandomValues(new Uint8Array(32));
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        allowCredentials: [{ id: rawId, type: 'public-key' }],
        userVerification: 'required',
        timeout: 60000,
      },
    });
    return Boolean(assertion);
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export function triggerDueNotifications(reminders: Reminder[]): number {
  if (typeof window === 'undefined' || !('Notification' in window)) return 0;
  if (Notification.permission !== 'granted') return 0;

  const todayKey = new Date().toISOString().slice(0, 10);
  let sent = 0;

  for (const r of reminders) {
    if (r.isPaid) continue;
    const due = getEffectiveDueDate(r);
    const diff = diffDaysFromToday(due);

    const shouldNotify =
      diff < 0 ||
      (diff === 0 && r.notifyDueDay) ||
      (diff === 1 && r.notify1Day) ||
      (diff === 3 && r.notify3Days);

    if (!shouldNotify) continue;

    const dedupeKey = `mm_notif_${r.id}_${todayKey}_${diff}`;
    if (localStorage.getItem(dedupeKey)) continue;

    const body =
      diff < 0
        ? `Overdue by ${Math.abs(diff)} day(s). Tap MoneyMate to review.`
        : diff === 0
          ? `Due today (${due}).`
          : `Due in ${diff} day${diff === 1 ? '' : 's'} (${due}).`;

    try {
      new Notification(`MoneyMate: ${r.title}`, {
        body,
        icon: '/icon.svg',
      });
      localStorage.setItem(dedupeKey, '1');
      sent++;
    } catch {
      // Ignore notification construction failure in restricted frames
    }
  }
  return sent;
}
