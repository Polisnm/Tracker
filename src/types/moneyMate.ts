export type ExpenseCategory =
  | 'Food'
  | 'Travel'
  | 'Bills'
  | 'Shopping'
  | 'Health'
  | 'Other';

export type PaymentMode = 'Cash' | 'UPI' | 'Card';

export type PeriodView = 'daily' | 'weekly' | 'monthly';

export type NavTab = 'home' | 'expenses' | 'emis' | 'reminders' | 'sync';

export type ReminderType =
  | 'EMI'
  | 'Credit Card Bill'
  | 'Rent'
  | 'Subscription'
  | 'Utilities';

export type RecurrenceType = 'none' | 'monthly' | 'quarterly' | 'yearly';

export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP';

export interface Expense {
  id: string;
  amount: number;
  category: ExpenseCategory;
  paymentMode: PaymentMode;
  date: string; // YYYY-MM-DD
  note: string;
  updatedAt: string; // ISO string
}

export interface EmiLoan {
  id: string;
  name: string;
  lender: string;
  principal: number;
  interestRate: number; // annual %
  tenureMonths: number;
  monthlyAmount: number;
  startDate: string; // YYYY-MM-DD
  dueDay: number; // 1-31
  updatedAt: string;
}

export interface EmiPayment {
  id: string;
  emiId: string;
  monthKey: string; // YYYY-MM
  paidDate: string; // YYYY-MM-DD
  amount: number;
}

export interface Reminder {
  id: string;
  title: string;
  type: ReminderType;
  amount: number;
  dueDate: string; // YYYY-MM-DD
  recurrence: RecurrenceType;
  isPaid: boolean;
  lastPaidDate?: string;
  snoozedUntil?: string;
  notify3Days: boolean;
  notify1Day: boolean;
  notifyDueDay: boolean;
  updatedAt: string;
}

export interface OneDriveFileInfo {
  id: string;
  name: string;
  size: number;
  lastModifiedDateTime: string;
  eTag: string;
  folderPath?: string;
}

export interface SyncMetadata {
  selectedFileId: string;
  selectedFileName: string;
  selectedFileETag: string;
  lastSyncedAt: string;
  autoSync: boolean;
  localUpdatedAt: string;
}

export interface AppSettings {
  currency: CurrencyCode;
  pinEnabled: boolean;
  pinHash: string;
  biometricEnabled: boolean;
  biometricCredentialId?: string;
  notificationsEnabled: boolean;
  monthlyBudget: number;
}

export interface ExcelWorkbookData {
  expenses: Expense[];
  emis: EmiLoan[];
  reminders: Reminder[];
}

export interface ConflictState {
  fileName: string;
  localUpdatedAt: string;
  remoteUpdatedAt: string;
  localCounts: { expenses: number; emis: number; reminders: number };
  remoteCounts: { expenses: number; emis: number; reminders: number };
  remoteData: ExcelWorkbookData;
  remoteETag: string;
}
