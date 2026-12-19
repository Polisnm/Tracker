import * as XLSX from 'xlsx';
import type {
  EmiLoan,
  ExcelWorkbookData,
  Expense,
  ExpenseCategory,
  PaymentMode,
  RecurrenceType,
  Reminder,
  ReminderType,
} from '../types/moneyMate';
import { EXPENSE_CATEGORIES, generateId, getTodayStr } from './finance';

const VALID_PAYMENTS: PaymentMode[] = ['Cash', 'UPI', 'Card'];
const VALID_REMINDER_TYPES: ReminderType[] = [
  'EMI',
  'Credit Card Bill',
  'Rent',
  'Subscription',
  'Utilities',
];
const VALID_RECURRENCE: RecurrenceType[] = ['none', 'monthly', 'quarterly', 'yearly'];

export function buildWorkbookUint8Array(data: ExcelWorkbookData): Uint8Array {
  const wb = XLSX.utils.book_new();

  const expenseRows = data.expenses.map((e) => ({
    ID: e.id,
    Date: e.date,
    Category: e.category,
    Amount: e.amount,
    PaymentMode: e.paymentMode,
    Note: e.note,
    UpdatedAt: e.updatedAt,
  }));
  const wsExpenses = XLSX.utils.json_to_sheet(
    expenseRows.length > 0
      ? expenseRows
      : [{ ID: '', Date: '', Category: '', Amount: '', PaymentMode: '', Note: '', UpdatedAt: '' }],
  );
  XLSX.utils.book_append_sheet(wb, wsExpenses, 'Expenses');

  const emiRows = data.emis.map((m) => ({
    ID: m.id,
    LoanName: m.name,
    Lender: m.lender,
    Principal: m.principal,
    InterestRate: m.interestRate,
    TenureMonths: m.tenureMonths,
    MonthlyAmount: m.monthlyAmount,
    StartDate: m.startDate,
    DueDay: m.dueDay,
    UpdatedAt: m.updatedAt,
  }));
  const wsEmis = XLSX.utils.json_to_sheet(
    emiRows.length > 0
      ? emiRows
      : [
          {
            ID: '',
            LoanName: '',
            Lender: '',
            Principal: '',
            InterestRate: '',
            TenureMonths: '',
            MonthlyAmount: '',
            StartDate: '',
            DueDay: '',
            UpdatedAt: '',
          },
        ],
  );
  XLSX.utils.book_append_sheet(wb, wsEmis, 'EMIs');

  const reminderRows = data.reminders.map((r) => ({
    ID: r.id,
    Title: r.title,
    Type: r.type,
    Amount: r.amount,
    DueDate: r.dueDate,
    Recurrence: r.recurrence,
    IsPaid: r.isPaid ? 'TRUE' : 'FALSE',
    LastPaidDate: r.lastPaidDate || '',
    SnoozedUntil: r.snoozedUntil || '',
    Notify3Days: r.notify3Days ? 'TRUE' : 'FALSE',
    Notify1Day: r.notify1Day ? 'TRUE' : 'FALSE',
    NotifyDueDay: r.notifyDueDay ? 'TRUE' : 'FALSE',
    UpdatedAt: r.updatedAt,
  }));
  const wsReminders = XLSX.utils.json_to_sheet(
    reminderRows.length > 0
      ? reminderRows
      : [
          {
            ID: '',
            Title: '',
            Type: '',
            Amount: '',
            DueDate: '',
            Recurrence: '',
            IsPaid: '',
            LastPaidDate: '',
            SnoozedUntil: '',
            Notify3Days: '',
            Notify1Day: '',
            NotifyDueDay: '',
            UpdatedAt: '',
          },
        ],
  );
  XLSX.utils.book_append_sheet(wb, wsReminders, 'Reminders');

  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  return new Uint8Array(out);
}

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toBool(val: unknown, fallback = false): boolean {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') {
    const s = val.trim().toLowerCase();
    if (s === 'true' || s === 'yes' || s === '1') return true;
    if (s === 'false' || s === 'no' || s === '0') return false;
  }
  if (typeof val === 'number') return val !== 0;
  return fallback;
}

function toNum(val: unknown, fallback = 0): number {
  const n = Number(val);
  return Number.isFinite(n) ? n : fallback;
}

function cleanDateStr(val: unknown): string {
  if (typeof val === 'string' && /^\d{4}-\d{2}-\d{2}/.test(val.trim())) {
    return val.trim().slice(0, 10);
  }
  if (typeof val === 'number' && val > 20000 && val < 80000) {
    // Excel serial date
    const utcDays = Math.floor(val - 25569);
    const d = new Date(utcDays * 86400 * 1000);
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
  }
  return getTodayStr();
}

export function parseWorkbookUint8Array(bytes: Uint8Array): ExcelWorkbookData {
  const wb = XLSX.read(bytes, { type: 'array' });
  const nowIso = new Date().toISOString();

  const expenses: Expense[] = [];
  const expSheet = wb.Sheets['Expenses'];
  if (expSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(expSheet, { defval: '' });
    for (const row of rows) {
      const amount = toNum(row['Amount']);
      if (amount <= 0 && !row['Note'] && !row['Category']) continue;
      const rawCat = String(row['Category'] || 'Other').trim() as ExpenseCategory;
      const rawPay = String(row['PaymentMode'] || 'UPI').trim() as PaymentMode;
      expenses.push({
        id: String(row['ID'] || '').trim() || generateId('exp'),
        date: cleanDateStr(row['Date']),
        category: EXPENSE_CATEGORIES.includes(rawCat) ? rawCat : 'Other',
        amount,
        paymentMode: VALID_PAYMENTS.includes(rawPay) ? rawPay : 'UPI',
        note: String(row['Note'] || '').trim(),
        updatedAt: String(row['UpdatedAt'] || '').trim() || nowIso,
      });
    }
  }

  const emis: EmiLoan[] = [];
  const emiSheet = wb.Sheets['EMIs'];
  if (emiSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(emiSheet, { defval: '' });
    for (const row of rows) {
      const name = String(row['LoanName'] || '').trim();
      const monthlyAmount = toNum(row['MonthlyAmount']);
      if (!name && monthlyAmount <= 0) continue;
      emis.push({
        id: String(row['ID'] || '').trim() || generateId('emi'),
        name: name || 'Loan EMI',
        lender: String(row['Lender'] || 'Bank').trim(),
        principal: toNum(row['Principal']),
        interestRate: toNum(row['InterestRate']),
        tenureMonths: Math.max(1, Math.round(toNum(row['TenureMonths'], 12))),
        monthlyAmount,
        startDate: cleanDateStr(row['StartDate']),
        dueDay: Math.min(31, Math.max(1, Math.round(toNum(row['DueDay'], 5)))),
        updatedAt: String(row['UpdatedAt'] || '').trim() || nowIso,
      });
    }
  }

  const reminders: Reminder[] = [];
  const remSheet = wb.Sheets['Reminders'];
  if (remSheet) {
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(remSheet, { defval: '' });
    for (const row of rows) {
      const title = String(row['Title'] || '').trim();
      if (!title) continue;
      const rawType = String(row['Type'] || 'Utilities').trim() as ReminderType;
      const rawRec = String(row['Recurrence'] || 'monthly').trim().toLowerCase() as RecurrenceType;
      reminders.push({
        id: String(row['ID'] || '').trim() || generateId('rem'),
        title,
        type: VALID_REMINDER_TYPES.includes(rawType) ? rawType : 'Utilities',
        amount: toNum(row['Amount']),
        dueDate: cleanDateStr(row['DueDate']),
        recurrence: VALID_RECURRENCE.includes(rawRec) ? rawRec : 'monthly',
        isPaid: toBool(row['IsPaid'], false),
        lastPaidDate: String(row['LastPaidDate'] || '').trim() || undefined,
        snoozedUntil: String(row['SnoozedUntil'] || '').trim() || undefined,
        notify3Days: toBool(row['Notify3Days'], true),
        notify1Day: toBool(row['Notify1Day'], true),
        notifyDueDay: toBool(row['NotifyDueDay'], true),
        updatedAt: String(row['UpdatedAt'] || '').trim() || nowIso,
      });
    }
  }

  return { expenses, emis, reminders };
}

export function downloadLocalWorkbook(data: ExcelWorkbookData, filename = 'MoneyMate.xlsx'): void {
  const bytes = buildWorkbookUint8Array(data);
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
