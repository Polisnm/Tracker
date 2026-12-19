import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Cloud,
  RefreshCw,
  FileSpreadsheet,
  Download,
  Upload,
  Plus,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  Copy,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type {
  ConflictState,
  ExcelWorkbookData,
  OneDriveFileInfo,
  SyncMetadata,
} from '../types/moneyMate';
import {
  base64ToUint8,
  buildWorkbookUint8Array,
  downloadLocalWorkbook,
  parseWorkbookUint8Array,
  uint8ToBase64,
} from '../utils/excelSync';

interface AuthStatus {
  configured: boolean;
  connected: boolean;
  user: { name: string; email: string } | null;
}

interface SyncViewProps {
  localData: ExcelWorkbookData;
  syncMeta: SyncMetadata;
  onUpdateSyncMeta: (next: SyncMetadata) => void;
  onApplyImportedData: (data: ExcelWorkbookData, newETag?: string) => Promise<void>;
  onNotify: (msg: string) => void;
}

export function SyncView({
  localData,
  syncMeta,
  onUpdateSyncMeta,
  onApplyImportedData,
  onNotify,
}: SyncViewProps) {
  const [auth, setAuth] = useState<AuthStatus>({
    configured: false,
    connected: false,
    user: null,
  });
  const [connecting, setConnecting] = useState(false);
  const [authError, setAuthError] = useState('');
  const [files, setFiles] = useState<OneDriveFileInfo[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [newFileName, setNewFileName] = useState('MoneyMate.xlsx');
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [showAzureGuide, setShowAzureGuide] = useState(false);
  const [showBlueprint, setShowBlueprint] = useState(false);

  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const fetchAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      if (res.ok) {
        const data = (await res.json()) as AuthStatus;
        setAuth(data);
        return data;
      }
    } catch {
      // Ignore offline check error
    }
    return null;
  }, []);

  const fetchOneDriveFiles = useCallback(async () => {
    setLoadingFiles(true);
    try {
      const res = await fetch('/api/onedrive/files', { credentials: 'include' });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not list OneDrive files.');
      }
      const data = (await res.json()) as { files: OneDriveFileInfo[] };
      setFiles(data.files || []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load OneDrive files.');
    } finally {
      setLoadingFiles(false);
    }
  }, [onNotify]);

  useEffect(() => {
    fetchAuthStatus().then((st) => {
      if (st?.connected) fetchOneDriveFiles();
    });
  }, [fetchAuthStatus, fetchOneDriveFiles]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError('');
        const st = await fetchAuthStatus();
        if (st?.connected) {
          onNotify('Connected to Microsoft OneDrive.');
          fetchOneDriveFiles();
        }
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setAuthError(String(event.data.error || 'Microsoft sign-in failed.'));
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchAuthStatus, fetchOneDriveFiles, onNotify]);

  const handleConnect = async () => {
    setAuthError('');
    setConnecting(true);
    try {
      const res = await fetch('/api/auth/url', { credentials: 'include' });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        setConnecting(false);
        setAuthError(
          data.error || 'Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET in Settings > Secrets.',
        );
        setShowAzureGuide(true);
        return;
      }

      const popup = window.open(data.url, 'moneymate_ms_oauth', 'width=560,height=680');
      if (!popup) {
        setConnecting(false);
        setAuthError('Popup was blocked. Please allow popups for this site and try again.');
        return;
      }
      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        const st = await fetchAuthStatus();
        if (st?.connected) fetchOneDriveFiles();
      }, 500);
    } catch {
      setConnecting(false);
      setAuthError('Unable to reach authentication server.');
    }
  };

  const handleDisconnect = async () => {
    await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    setAuth((prev) => ({ ...prev, connected: false, user: null }));
    setFiles([]);
    onNotify('Disconnected from OneDrive.');
  };

  const handleCreateWorkbook = async () => {
    setSyncing(true);
    try {
      const bytes = buildWorkbookUint8Array(localData);
      const res = await fetch('/api/onedrive/create-file', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newFileName.trim() || 'MoneyMate.xlsx',
          base64Content: uint8ToBase64(bytes),
        }),
      });
      const data = (await res.json()) as { file?: OneDriveFileInfo; error?: string };
      if (!res.ok || !data.file) throw new Error(data.error || 'Create failed');
      onUpdateSyncMeta({
        ...syncMeta,
        selectedFileId: data.file.id,
        selectedFileName: data.file.name,
        selectedFileETag: data.file.eTag,
        lastSyncedAt: new Date().toISOString(),
      });
      onNotify(`Created ${data.file.name} on OneDrive.`);
      fetchOneDriveFiles();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create Excel file.');
    } finally {
      setSyncing(false);
    }
  };

  const handleImportFromOneDrive = async (file: OneDriveFileInfo) => {
    setSyncing(true);
    try {
      const res = await fetch(`/api/onedrive/file/${encodeURIComponent(file.id)}`, {
        credentials: 'include',
      });
      const data = (await res.json()) as {
        file?: OneDriveFileInfo;
        base64Content?: string;
        error?: string;
      };
      if (!res.ok || !data.base64Content || !data.file) {
        throw new Error(data.error || 'Download failed');
      }
      const parsed = parseWorkbookUint8Array(base64ToUint8(data.base64Content));
      await onApplyImportedData(parsed, data.file.eTag);
      onUpdateSyncMeta({
        ...syncMeta,
        selectedFileId: data.file.id,
        selectedFileName: data.file.name,
        selectedFileETag: data.file.eTag,
        lastSyncedAt: new Date().toISOString(),
      });
      onNotify(
        `Imported ${parsed.expenses.length} expenses, ${parsed.emis.length} EMIs, and ${parsed.reminders.length} reminders.`,
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to import Excel workbook.');
    } finally {
      setSyncing(false);
    }
  };

  const pushLocalToOneDrive = async (force = false) => {
    if (!syncMeta.selectedFileId) {
      onNotify('Select or create an Excel file on OneDrive first.');
      return;
    }
    setSyncing(true);
    try {
      const bytes = buildWorkbookUint8Array(localData);
      const res = await fetch(`/api/onedrive/file/${encodeURIComponent(syncMeta.selectedFileId)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          base64Content: uint8ToBase64(bytes),
          ifMatchETag: !force && syncMeta.selectedFileETag ? syncMeta.selectedFileETag : undefined,
        }),
      });

      if (res.status === 409) {
        // Remote changed — download remote version and ask user which version to keep
        const remoteRes = await fetch(
          `/api/onedrive/file/${encodeURIComponent(syncMeta.selectedFileId)}`,
          { credentials: 'include' },
        );
        const remoteJson = (await remoteRes.json()) as {
          file: OneDriveFileInfo;
          base64Content: string;
        };
        const remoteData = parseWorkbookUint8Array(base64ToUint8(remoteJson.base64Content));
        setConflict({
          fileName: remoteJson.file.name,
          localUpdatedAt: syncMeta.localUpdatedAt || new Date().toISOString(),
          remoteUpdatedAt: remoteJson.file.lastModifiedDateTime || new Date().toISOString(),
          localCounts: {
            expenses: localData.expenses.length,
            emis: localData.emis.length,
            reminders: localData.reminders.length,
          },
          remoteCounts: {
            expenses: remoteData.expenses.length,
            emis: remoteData.emis.length,
            reminders: remoteData.reminders.length,
          },
          remoteData,
          remoteETag: remoteJson.file.eTag,
        });
        return;
      }

      const data = (await res.json()) as { file?: OneDriveFileInfo; error?: string };
      if (!res.ok || !data.file) throw new Error(data.error || 'Sync failed');
      onUpdateSyncMeta({
        ...syncMeta,
        selectedFileETag: data.file.eTag,
        lastSyncedAt: new Date().toISOString(),
      });
      onNotify(`Synced to ${data.file.name} on OneDrive.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'OneDrive sync failed.');
    } finally {
      setSyncing(false);
    }
  };

  const handleLocalFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const parsed = parseWorkbookUint8Array(new Uint8Array(buf));
      await onApplyImportedData(parsed);
      onUpdateSyncMeta({
        ...syncMeta,
        lastSyncedAt: new Date().toISOString(),
      });
      onNotify(
        `Loaded ${parsed.expenses.length} expenses, ${parsed.emis.length} EMIs, and ${parsed.reminders.length} reminders from ${file.name}.`,
      );
    } catch {
      onNotify('Could not read Excel file. Make sure it is a valid .xlsx workbook.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const callbackUrl = `${window.location.origin}/auth/callback`;

  const copyText = (text: string, label: string) => {
    navigator.clipboard?.writeText(text).then(() => onNotify(`${label} copied.`));
  };

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Backup & spreadsheet sync
        </p>
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 mt-0.5">
          OneDrive & Excel Sync
        </h1>
      </div>

      {/* OneDrive Connection Card */}
      <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-600/10 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {auth.connected ? auth.user?.name || 'Microsoft OneDrive Connected' : 'Microsoft OneDrive'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {auth.connected
                  ? `${auth.user?.email || 'Signed in'}${syncMeta.lastSyncedAt ? ` · Last synced ${new Date(syncMeta.lastSyncedAt).toLocaleString()}` : ''}`
                  : 'Sign in with Microsoft OAuth 2.0 to pick and sync an .xlsx workbook.'}
              </p>
            </div>
          </div>

          {auth.connected ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => pushLocalToOneDrive(false)}
                disabled={syncing || !syncMeta.selectedFileId}
                className="min-h-[42px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
                <span>{syncing ? 'Syncing...' : 'Sync now'}</span>
              </button>
              <button
                type="button"
                onClick={handleDisconnect}
                aria-label="Disconnect OneDrive"
                className="min-h-[42px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={handleConnect}
              disabled={connecting}
              className="min-h-[44px] px-5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <Cloud className="w-4 h-4" />
              <span>{connecting ? 'Connecting...' : 'Connect OneDrive'}</span>
            </button>
          )}
        </div>

        {authError && (
          <div
            role="alert"
            className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 px-4 py-3 text-xs text-amber-800 dark:text-amber-200"
          >
            {authError}
          </div>
        )}

        {auth.connected && (
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={syncMeta.autoSync}
                  onChange={(e) =>
                    onUpdateSyncMeta({ ...syncMeta, autoSync: e.target.checked })
                  }
                  className="w-4 h-4 rounded accent-teal-600"
                />
                <span>Auto-sync changes to OneDrive after edits</span>
              </label>
              {syncMeta.selectedFileName && (
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Linked workbook: <strong className="text-slate-800 dark:text-slate-200">{syncMeta.selectedFileName}</strong>
                </span>
              )}
            </div>

            {/* Create new workbook */}
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={newFileName}
                onChange={(e) => setNewFileName(e.target.value)}
                placeholder="MoneyMate.xlsx"
                className="flex-1 min-w-[180px] h-10 px-3 rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={handleCreateWorkbook}
                disabled={syncing}
                className="min-h-[40px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create new .xlsx</span>
              </button>
              <button
                type="button"
                onClick={fetchOneDriveFiles}
                disabled={loadingFiles}
                className="min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {loadingFiles ? 'Refreshing...' : 'Refresh files'}
              </button>
            </div>

            {/* File list */}
            {files.length > 0 && (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl overflow-hidden">
                {files.map((f) => {
                  const selected = syncMeta.selectedFileId === f.id;
                  return (
                    <li
                      key={f.id}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 ${
                        selected ? 'bg-teal-50/70 dark:bg-teal-950/25' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FileSpreadsheet className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {f.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {f.folderPath || '/'} · Updated{' '}
                            {f.lastModifiedDateTime
                              ? new Date(f.lastModifiedDateTime).toLocaleDateString()
                              : 'recently'}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onUpdateSyncMeta({
                              ...syncMeta,
                              selectedFileId: f.id,
                              selectedFileName: f.name,
                              selectedFileETag: f.eTag,
                            });
                            onNotify(`Linked ${f.name} for sync.`);
                          }}
                          className="min-h-[34px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer flex items-center gap-1"
                        >
                          {selected && <CheckCircle2 className="w-3.5 h-3.5 text-teal-600" />}
                          <span>{selected ? 'Linked' : 'Select'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleImportFromOneDrive(f)}
                          disabled={syncing}
                          className="min-h-[34px] px-3 rounded-lg bg-slate-900 dark:bg-teal-600 text-white text-xs font-medium cursor-pointer hover:opacity-90"
                        >
                          Import
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* Local Excel (.xlsx) Export / Import — works offline immediately */}
      <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Local Excel workbook (.xlsx)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Works offline anytime. Generates three sheets: <strong>Expenses</strong>, <strong>EMIs</strong>, and <strong>Reminders</strong>.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center py-3 rounded-xl bg-slate-50 dark:bg-[#0b1117]">
          <div>
            <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {localData.expenses.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Expenses</p>
          </div>
          <div>
            <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {localData.emis.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">EMIs</p>
          </div>
          <div>
            <p className="text-lg font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {localData.reminders.length}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">Reminders</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              downloadLocalWorkbook(localData, 'MoneyMate.xlsx');
              onNotify('Downloaded MoneyMate.xlsx.');
            }}
            className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-teal-600 text-white text-xs font-semibold flex items-center gap-2 hover:opacity-90 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Export .xlsx</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx"
            onChange={handleLocalFileImport}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-2 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import .xlsx</span>
          </button>
        </div>
      </section>

      {/* Azure App Registration Steps */}
      <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowAzureGuide((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Azure App Registration setup guide (OneDrive OAuth)
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Required callback URL, API permissions, and secret names
            </p>
          </div>
          {showAzureGuide ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </button>
        {showAzureGuide && (
          <div className="px-5 pb-5 pt-1 border-t border-slate-100 dark:border-slate-800 space-y-3 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <ol className="list-decimal list-inside space-y-2">
              <li>
                Open <strong>Microsoft Entra admin center</strong> → <strong>App registrations</strong> → <strong>New registration</strong>.
              </li>
              <li>
                Name it <strong>MoneyMate</strong> and select <strong>Accounts in any organizational directory and personal Microsoft accounts</strong>.
              </li>
              <li>
                Add a <strong>Web</strong> redirect URI matching this exact URL:
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#0b1117] font-mono text-[11px] break-all">
                    {callbackUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText(callbackUrl, 'Redirect URI')}
                    className="min-h-[34px] px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    aria-label="Copy redirect URI"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              </li>
              <li>
                Under <strong>Certificates &amp; secrets</strong>, create a new client secret and copy its value.
              </li>
              <li>
                Under <strong>API permissions</strong> → <strong>Microsoft Graph</strong> (Delegated), add{' '}
                <code>User.Read</code>, <code>Files.ReadWrite</code>, and <code>offline_access</code>.
              </li>
              <li>
                In AI Studio <strong>Settings &gt; Secrets</strong>, set <code>MICROSOFT_CLIENT_ID</code> and <code>MICROSOFT_CLIENT_SECRET</code>, then click <strong>Connect OneDrive</strong>.
              </li>
            </ol>
          </div>
        )}
      </section>

      {/* Project Structure & Screens Reference */}
      <section className="rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowBlueprint((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-4 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Project structure & SQLite schema
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Preview architecture, screens list, and local tables
            </p>
          </div>
          {showBlueprint ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
        </button>
        {showBlueprint && (
          <div className="px-5 pb-5 pt-2 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <pre className="p-4 rounded-xl bg-slate-50 dark:bg-[#0b1117] text-[11px] font-mono text-slate-700 dark:text-slate-300 overflow-x-auto leading-relaxed">
{`moneymate/
├── server.ts                    # Express + Microsoft Graph OAuth 2.0 & OneDrive proxy
├── server/oauthHelpers.ts       # PKCE, CSRF state nonce binding, session store
├── public/sql-wasm-browser.wasm # SQLite WebAssembly runtime (offline storage)
├── android/                     # Ready-to-build Android Studio Gradle project
├── .github/workflows/build-apk.yml # Automated GitHub Actions APK compiler
└── src/
    ├── App.tsx                  # Mobile bottom nav, desktop sidebar, PIN lock gate
    ├── db/sqliteDb.ts           # Parameterized SQLite CRUD persisted to IndexedDB
    ├── types/moneyMate.ts       # Domain models (Expense, EmiLoan, Reminder, Sync)
    ├── utils/
    │   ├── finance.ts           # Amortization math, period filters, formatting
    │   ├── excelSync.ts         # SheetJS .xlsx builder/parser (Expenses, EMIs, Reminders)
    │   └── security.ts          # SHA-256 PIN lock, WebAuthn biometrics, notifications
    └── components/
        ├── HomeDashboard.tsx    # Spending hero, EMI burden, next 7 days, overdue alert
        ├── ExpensesView.tsx     # Daily/Weekly/Monthly views, Pie & Bar charts, ledger
        ├── EmisView.tsx         # Loan manager, remaining balance, progress bars
        ├── RemindersView.tsx    # Recurring bills, overdue red highlight, snooze/pay
        ├── SyncView.tsx         # OneDrive OAuth, .xlsx picker, conflict modal
        ├── QuickAddModal.tsx    # Fast expense add/edit bottom sheet
        ├── PinLockScreen.tsx    # 4-digit PIN + biometric lock screen
        └── SettingsDrawer.tsx   # Theme, currency, budget, lock, alerts, reset`}
            </pre>
            <a
              href="/moneymate-android-project.zip"
              download="moneymate-android-project.zip"
              className="inline-flex items-center gap-2 min-h-[40px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold transition"
            >
              <Download className="w-4 h-4" />
              <span>Download Android APK builder (.zip)</span>
            </a>
          </div>
        )}
      </section>

      {/* Conflict Resolution Modal */}
      {conflict && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Sync conflict"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131b24] border border-slate-200 dark:border-slate-800 p-6 space-y-5"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Sync conflict detected
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  <strong>{conflict.fileName}</strong> changed on OneDrive since your last sync. Choose which version to keep.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-slate-100">This device</p>
                <p className="text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                  {conflict.localCounts.expenses} exp · {conflict.localCounts.emis} EMI · {conflict.localCounts.reminders} rem
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {new Date(conflict.localUpdatedAt).toLocaleString()}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 dark:bg-[#0b1117] border border-slate-200 dark:border-slate-800 p-3.5">
                <p className="font-semibold text-slate-900 dark:text-slate-100">OneDrive file</p>
                <p className="text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
                  {conflict.remoteCounts.expenses} exp · {conflict.remoteCounts.emis} EMI · {conflict.remoteCounts.reminders} rem
                </p>
                <p className="text-[11px] text-slate-400 mt-1">
                  {new Date(conflict.remoteUpdatedAt).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={async () => {
                  await onApplyImportedData(conflict.remoteData, conflict.remoteETag);
                  onUpdateSyncMeta({
                    ...syncMeta,
                    selectedFileETag: conflict.remoteETag,
                    lastSyncedAt: new Date().toISOString(),
                  });
                  setConflict(null);
                  onNotify('Kept OneDrive Excel version.');
                }}
                className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                Keep OneDrive version
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConflict(null);
                  await pushLocalToOneDrive(true);
                }}
                className="flex-1 min-h-[44px] px-4 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer"
              >
                Keep this device
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
