import type { Database, SqlJsStatic, SqlValue } from 'sql.js';

declare global {
  interface Window {
    initSqlJs?: (config?: { locateFile?: (file: string) => string }) => Promise<SqlJsStatic>;
  }
}

async function loadSqlJs(): Promise<SqlJsStatic> {
  if (typeof window !== 'undefined' && typeof window.initSqlJs === 'function') {
    return window.initSqlJs({ locateFile: () => '/sql-wasm-browser.wasm' });
  }
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[data-sqljs="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Failed to load SQLite runtime.')));
      return;
    }
    const script = document.createElement('script');
    script.src = '/sql-wasm-browser.js';
    script.dataset.sqljs = 'true';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load SQLite runtime.'));
    document.head.appendChild(script);
  });
  if (typeof window.initSqlJs !== 'function') {
    throw new Error('SQLite runtime did not expose initSqlJs.');
  }
  return window.initSqlJs({ locateFile: () => '/sql-wasm-browser.wasm' });
}
import type {
  EmiLoan,
  EmiPayment,
  ExcelWorkbookData,
  Expense,
  Reminder,
} from '../types/moneyMate';
import { addDays, addMonths, getTodayStr } from '../utils/finance';

const IDB_NAME = 'moneymate_sqlite_store';
const IDB_STORE = 'db_snapshots';
const IDB_KEY = 'moneymate.sqlite';

let dbInstance: Database | null = null;
let initPromise: Promise<Database> | null = null;

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readDbBytes(): Promise<Uint8Array | null> {
  try {
    const idb = await openIdb();
    return await new Promise((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve((req.result as Uint8Array | undefined) ?? null);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return null;
  }
}

async function writeDbBytes(bytes: Uint8Array): Promise<void> {
  try {
    const idb = await openIdb();
    await new Promise<void>((resolve, reject) => {
      const tx = idb.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(bytes, IDB_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Non-fatal in private browsing contexts
  }
}

function createSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      amount REAL NOT NULL,
      category TEXT NOT NULL,
      payment_mode TEXT NOT NULL,
      date TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emis (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      lender TEXT NOT NULL,
      principal REAL NOT NULL,
      interest_rate REAL NOT NULL,
      tenure_months INTEGER NOT NULL,
      monthly_amount REAL NOT NULL,
      start_date TEXT NOT NULL,
      due_day INTEGER NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS emi_payments (
      id TEXT PRIMARY KEY,
      emi_id TEXT NOT NULL,
      month_key TEXT NOT NULL,
      paid_date TEXT NOT NULL,
      amount REAL NOT NULL,
      UNIQUE(emi_id, month_key)
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      type TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      due_date TEXT NOT NULL,
      recurrence TEXT NOT NULL DEFAULT 'monthly',
      is_paid INTEGER NOT NULL DEFAULT 0,
      last_paid_date TEXT,
      snoozed_until TEXT,
      notify_3_days INTEGER NOT NULL DEFAULT 1,
      notify_1_day INTEGER NOT NULL DEFAULT 1,
      notify_due_day INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );
  `);
}

function seedSampleData(db: Database): void {
  const today = getTodayStr();
  const nowIso = new Date().toISOString();

  const sampleExpenses: Expense[] = [
    { id: 'exp_s1', amount: 420, category: 'Food', paymentMode: 'UPI', date: today, note: 'Lunch & filter coffee', updatedAt: nowIso },
    { id: 'exp_s2', amount: 850, category: 'Travel', paymentMode: 'Card', date: today, note: 'Metro pass & cab ride', updatedAt: nowIso },
    { id: 'exp_s3', amount: 1450, category: 'Bills', paymentMode: 'UPI', date: addDays(today, -1), note: 'Fiber broadband plan', updatedAt: nowIso },
    { id: 'exp_s4', amount: 2390, category: 'Shopping', paymentMode: 'Card', date: addDays(today, -2), note: 'Weekly groceries & pantry', updatedAt: nowIso },
    { id: 'exp_s5', amount: 680, category: 'Health', paymentMode: 'UPI', date: addDays(today, -4), note: 'Pharmacy refill', updatedAt: nowIso },
    { id: 'exp_s6', amount: 540, category: 'Food', paymentMode: 'Cash', date: addDays(today, -5), note: 'Fresh produce market', updatedAt: nowIso },
    { id: 'exp_s7', amount: 1920, category: 'Travel', paymentMode: 'Card', date: addDays(today, -8), note: 'Fuel tank top-up', updatedAt: nowIso },
    { id: 'exp_s8', amount: 3200, category: 'Shopping', paymentMode: 'Card', date: addDays(today, -11), note: 'Running shoes', updatedAt: nowIso },
    { id: 'exp_s9', amount: 1280, category: 'Bills', paymentMode: 'UPI', date: addDays(today, -14), note: 'Electricity bill', updatedAt: nowIso },
    { id: 'exp_s10', amount: 490, category: 'Other', paymentMode: 'UPI', date: addDays(today, -18), note: 'Cloud storage & printouts', updatedAt: nowIso },
    { id: 'exp_s11', amount: 1120, category: 'Food', paymentMode: 'Card', date: addDays(today, -32), note: 'Family dinner', updatedAt: nowIso },
    { id: 'exp_s12', amount: 2150, category: 'Health', paymentMode: 'UPI', date: addDays(today, -35), note: 'Annual checkup lab test', updatedAt: nowIso },
  ];

  const expStmt = db.prepare(
    'INSERT OR IGNORE INTO expenses (id, amount, category, payment_mode, date, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  for (const e of sampleExpenses) {
    expStmt.run([e.id, e.amount, e.category, e.paymentMode, e.date, e.note, e.updatedAt]);
  }
  expStmt.free();

  const emi1Start = addMonths(today, -11);
  const emi2Start = addMonths(today, -6);
  const sampleEmis: EmiLoan[] = [
    {
      id: 'emi_s1',
      name: 'Car Loan — Civic',
      lender: 'HDFC Bank',
      principal: 650000,
      interestRate: 8.9,
      tenureMonths: 48,
      monthlyAmount: 16145,
      startDate: emi1Start,
      dueDay: 5,
      updatedAt: nowIso,
    },
    {
      id: 'emi_s2',
      name: 'Laptop No-Cost EMI',
      lender: 'ICICI Card',
      principal: 96000,
      interestRate: 0,
      tenureMonths: 12,
      monthlyAmount: 8000,
      startDate: emi2Start,
      dueDay: 20,
      updatedAt: nowIso,
    },
  ];

  const emiStmt = db.prepare(
    'INSERT OR IGNORE INTO emis (id, name, lender, principal, interest_rate, tenure_months, monthly_amount, start_date, due_day, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const m of sampleEmis) {
    emiStmt.run([
      m.id,
      m.name,
      m.lender,
      m.principal,
      m.interestRate,
      m.tenureMonths,
      m.monthlyAmount,
      m.startDate,
      m.dueDay,
      m.updatedAt,
    ]);
  }
  emiStmt.free();

  const payStmt = db.prepare(
    'INSERT OR IGNORE INTO emi_payments (id, emi_id, month_key, paid_date, amount) VALUES (?, ?, ?, ?, ?)',
  );
  for (let i = 0; i < 11; i++) {
    const d = addMonths(emi1Start, i);
    payStmt.run([`pay_s1_${i}`, 'emi_s1', d.slice(0, 7), d, 16145]);
  }
  for (let i = 0; i < 6; i++) {
    const d = addMonths(emi2Start, i);
    payStmt.run([`pay_s2_${i}`, 'emi_s2', d.slice(0, 7), d, 8000]);
  }
  payStmt.free();

  const sampleReminders: Reminder[] = [
    {
      id: 'rem_s1',
      title: 'Car Loan EMI',
      type: 'EMI',
      amount: 16145,
      dueDate: addDays(today, -2),
      recurrence: 'monthly',
      isPaid: false,
      notify3Days: true,
      notify1Day: true,
      notifyDueDay: true,
      updatedAt: nowIso,
    },
    {
      id: 'rem_s2',
      title: 'Credit Card Statement',
      type: 'Credit Card Bill',
      amount: 12450,
      dueDate: addDays(today, 2),
      recurrence: 'monthly',
      isPaid: false,
      notify3Days: true,
      notify1Day: true,
      notifyDueDay: true,
      updatedAt: nowIso,
    },
    {
      id: 'rem_s3',
      title: 'Apartment Rent',
      type: 'Rent',
      amount: 22000,
      dueDate: addDays(today, 5),
      recurrence: 'monthly',
      isPaid: false,
      notify3Days: true,
      notify1Day: true,
      notifyDueDay: true,
      updatedAt: nowIso,
    },
    {
      id: 'rem_s4',
      title: 'Music & Cloud Bundle',
      type: 'Subscription',
      amount: 349,
      dueDate: addDays(today, 12),
      recurrence: 'monthly',
      isPaid: false,
      notify3Days: true,
      notify1Day: false,
      notifyDueDay: true,
      updatedAt: nowIso,
    },
    {
      id: 'rem_s5',
      title: 'Water & Gas Utility',
      type: 'Utilities',
      amount: 890,
      dueDate: addDays(today, 19),
      recurrence: 'quarterly',
      isPaid: false,
      notify3Days: true,
      notify1Day: true,
      notifyDueDay: true,
      updatedAt: nowIso,
    },
  ];

  const remStmt = db.prepare(
    `INSERT OR IGNORE INTO reminders
      (id, title, type, amount, due_date, recurrence, is_paid, last_paid_date, snoozed_until, notify_3_days, notify_1_day, notify_due_day, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const r of sampleReminders) {
    remStmt.run([
      r.id,
      r.title,
      r.type,
      r.amount,
      r.dueDate,
      r.recurrence,
      r.isPaid ? 1 : 0,
      r.lastPaidDate ?? null,
      r.snoozedUntil ?? null,
      r.notify3Days ? 1 : 0,
      r.notify1Day ? 1 : 0,
      r.notifyDueDay ? 1 : 0,
      r.updatedAt,
    ]);
  }
  remStmt.free();
}

async function persist(): Promise<void> {
  if (!dbInstance) return;
  const bytes = dbInstance.export();
  await writeDbBytes(bytes);
}

export async function initSqliteDb(): Promise<Database> {
  if (dbInstance) return dbInstance;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    const SQL = await loadSqlJs();
    const savedBytes = await readDbBytes();
    const db = savedBytes ? new SQL.Database(savedBytes) : new SQL.Database();
    createSchema(db);
    if (!savedBytes && !localStorage.getItem('moneymate_initialized')) {
      seedSampleData(db);
      localStorage.setItem('moneymate_initialized', '1');
      await writeDbBytes(db.export());
    }
    dbInstance = db;
    return db;
  })();

  return initPromise;
}

function queryRows<T>(db: Database, sql: string, params: SqlValue[] = []): T[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as unknown as T);
  }
  stmt.free();
  return rows;
}

export async function loadAllData(): Promise<{
  expenses: Expense[];
  emis: EmiLoan[];
  emiPayments: EmiPayment[];
  reminders: Reminder[];
}> {
  const db = await initSqliteDb();

  const rawExpenses = queryRows<{
    id: string;
    amount: number;
    category: string;
    payment_mode: string;
    date: string;
    note: string;
    updated_at: string;
  }>(db, 'SELECT id, amount, category, payment_mode, date, note, updated_at FROM expenses ORDER BY date DESC, updated_at DESC');

  const expenses: Expense[] = rawExpenses.map((r) => ({
    id: r.id,
    amount: Number(r.amount),
    category: r.category as Expense['category'],
    paymentMode: r.payment_mode as Expense['paymentMode'],
    date: r.date,
    note: r.note,
    updatedAt: r.updated_at,
  }));

  const rawEmis = queryRows<{
    id: string;
    name: string;
    lender: string;
    principal: number;
    interest_rate: number;
    tenure_months: number;
    monthly_amount: number;
    start_date: string;
    due_day: number;
    updated_at: string;
  }>(db, 'SELECT id, name, lender, principal, interest_rate, tenure_months, monthly_amount, start_date, due_day, updated_at FROM emis ORDER BY due_day ASC');

  const emis: EmiLoan[] = rawEmis.map((r) => ({
    id: r.id,
    name: r.name,
    lender: r.lender,
    principal: Number(r.principal),
    interestRate: Number(r.interest_rate),
    tenureMonths: Number(r.tenure_months),
    monthlyAmount: Number(r.monthly_amount),
    startDate: r.start_date,
    dueDay: Number(r.due_day),
    updatedAt: r.updated_at,
  }));

  const rawPayments = queryRows<{
    id: string;
    emi_id: string;
    month_key: string;
    paid_date: string;
    amount: number;
  }>(db, 'SELECT id, emi_id, month_key, paid_date, amount FROM emi_payments ORDER BY month_key DESC');

  const emiPayments: EmiPayment[] = rawPayments.map((r) => ({
    id: r.id,
    emiId: r.emi_id,
    monthKey: r.month_key,
    paidDate: r.paid_date,
    amount: Number(r.amount),
  }));

  const rawReminders = queryRows<{
    id: string;
    title: string;
    type: string;
    amount: number;
    due_date: string;
    recurrence: string;
    is_paid: number;
    last_paid_date: string | null;
    snoozed_until: string | null;
    notify_3_days: number;
    notify_1_day: number;
    notify_due_day: number;
    updated_at: string;
  }>(db, 'SELECT * FROM reminders ORDER BY due_date ASC');

  const reminders: Reminder[] = rawReminders.map((r) => ({
    id: r.id,
    title: r.title,
    type: r.type as Reminder['type'],
    amount: Number(r.amount),
    dueDate: r.due_date,
    recurrence: r.recurrence as Reminder['recurrence'],
    isPaid: r.is_paid === 1,
    lastPaidDate: r.last_paid_date ?? undefined,
    snoozedUntil: r.snoozed_until ?? undefined,
    notify3Days: r.notify_3_days === 1,
    notify1Day: r.notify_1_day === 1,
    notifyDueDay: r.notify_due_day === 1,
    updatedAt: r.updated_at,
  }));

  return { expenses, emis, emiPayments, reminders };
}

export async function upsertExpense(e: Expense): Promise<void> {
  const db = await initSqliteDb();
  db.run(
    `INSERT INTO expenses (id, amount, category, payment_mode, date, note, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       amount=excluded.amount,
       category=excluded.category,
       payment_mode=excluded.payment_mode,
       date=excluded.date,
       note=excluded.note,
       updated_at=excluded.updated_at`,
    [e.id, e.amount, e.category, e.paymentMode, e.date, e.note, e.updatedAt],
  );
  await persist();
}

export async function deleteExpenseRow(id: string): Promise<void> {
  const db = await initSqliteDb();
  db.run('DELETE FROM expenses WHERE id = ?', [id]);
  await persist();
}

export async function upsertEmi(m: EmiLoan): Promise<void> {
  const db = await initSqliteDb();
  db.run(
    `INSERT INTO emis (id, name, lender, principal, interest_rate, tenure_months, monthly_amount, start_date, due_day, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name=excluded.name,
       lender=excluded.lender,
       principal=excluded.principal,
       interest_rate=excluded.interest_rate,
       tenure_months=excluded.tenure_months,
       monthly_amount=excluded.monthly_amount,
       start_date=excluded.start_date,
       due_day=excluded.due_day,
       updated_at=excluded.updated_at`,
    [
      m.id,
      m.name,
      m.lender,
      m.principal,
      m.interestRate,
      m.tenureMonths,
      m.monthlyAmount,
      m.startDate,
      m.dueDay,
      m.updatedAt,
    ],
  );
  await persist();
}

export async function deleteEmiRow(id: string): Promise<void> {
  const db = await initSqliteDb();
  db.run('DELETE FROM emis WHERE id = ?', [id]);
  db.run('DELETE FROM emi_payments WHERE emi_id = ?', [id]);
  await persist();
}

export async function insertEmiPayment(p: EmiPayment): Promise<void> {
  const db = await initSqliteDb();
  db.run(
    'INSERT OR IGNORE INTO emi_payments (id, emi_id, month_key, paid_date, amount) VALUES (?, ?, ?, ?, ?)',
    [p.id, p.emiId, p.monthKey, p.paidDate, p.amount],
  );
  await persist();
}

export async function deleteEmiPaymentRow(emiId: string, monthKey: string): Promise<void> {
  const db = await initSqliteDb();
  db.run('DELETE FROM emi_payments WHERE emi_id = ? AND month_key = ?', [emiId, monthKey]);
  await persist();
}

export async function upsertReminder(r: Reminder): Promise<void> {
  const db = await initSqliteDb();
  db.run(
    `INSERT INTO reminders
      (id, title, type, amount, due_date, recurrence, is_paid, last_paid_date, snoozed_until, notify_3_days, notify_1_day, notify_due_day, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       title=excluded.title,
       type=excluded.type,
       amount=excluded.amount,
       due_date=excluded.due_date,
       recurrence=excluded.recurrence,
       is_paid=excluded.is_paid,
       last_paid_date=excluded.last_paid_date,
       snoozed_until=excluded.snoozed_until,
       notify_3_days=excluded.notify_3_days,
       notify_1_day=excluded.notify_1_day,
       notify_due_day=excluded.notify_due_day,
       updated_at=excluded.updated_at`,
    [
      r.id,
      r.title,
      r.type,
      r.amount,
      r.dueDate,
      r.recurrence,
      r.isPaid ? 1 : 0,
      r.lastPaidDate ?? null,
      r.snoozedUntil ?? null,
      r.notify3Days ? 1 : 0,
      r.notify1Day ? 1 : 0,
      r.notifyDueDay ? 1 : 0,
      r.updatedAt,
    ],
  );
  await persist();
}

export async function deleteReminderRow(id: string): Promise<void> {
  const db = await initSqliteDb();
  db.run('DELETE FROM reminders WHERE id = ?', [id]);
  await persist();
}

export async function replaceWorkbookData(data: ExcelWorkbookData): Promise<void> {
  const db = await initSqliteDb();
  db.run('BEGIN TRANSACTION');
  try {
    db.run('DELETE FROM expenses');
    db.run('DELETE FROM emis');
    db.run('DELETE FROM reminders');

    const expStmt = db.prepare(
      'INSERT INTO expenses (id, amount, category, payment_mode, date, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    for (const e of data.expenses) {
      expStmt.run([e.id, e.amount, e.category, e.paymentMode, e.date, e.note, e.updatedAt]);
    }
    expStmt.free();

    const emiStmt = db.prepare(
      'INSERT INTO emis (id, name, lender, principal, interest_rate, tenure_months, monthly_amount, start_date, due_day, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    for (const m of data.emis) {
      emiStmt.run([
        m.id,
        m.name,
        m.lender,
        m.principal,
        m.interestRate,
        m.tenureMonths,
        m.monthlyAmount,
        m.startDate,
        m.dueDay,
        m.updatedAt,
      ]);
    }
    emiStmt.free();

    const remStmt = db.prepare(
      `INSERT INTO reminders
        (id, title, type, amount, due_date, recurrence, is_paid, last_paid_date, snoozed_until, notify_3_days, notify_1_day, notify_due_day, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const r of data.reminders) {
      remStmt.run([
        r.id,
        r.title,
        r.type,
        r.amount,
        r.dueDate,
        r.recurrence,
        r.isPaid ? 1 : 0,
        r.lastPaidDate ?? null,
        r.snoozedUntil ?? null,
        r.notify3Days ? 1 : 0,
        r.notify1Day ? 1 : 0,
        r.notifyDueDay ? 1 : 0,
        r.updatedAt,
      ]);
    }
    remStmt.free();

    db.run('COMMIT');
  } catch (err) {
    db.run('ROLLBACK');
    throw err;
  }
  await persist();
}

export async function clearAllTables(): Promise<void> {
  const db = await initSqliteDb();
  db.run('DELETE FROM expenses');
  db.run('DELETE FROM emis');
  db.run('DELETE FROM emi_payments');
  db.run('DELETE FROM reminders');
  await persist();
}

export async function restoreSampleData(): Promise<void> {
  const db = await initSqliteDb();
  db.run('DELETE FROM expenses');
  db.run('DELETE FROM emis');
  db.run('DELETE FROM emi_payments');
  db.run('DELETE FROM reminders');
  seedSampleData(db);
  await persist();
}
