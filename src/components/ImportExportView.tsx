import React from 'react';
import { Upload, Download, FileSpreadsheet, RotateCcw, CheckCircle2, AlertCircle, Copy } from 'lucide-react';
import type { SimRecord } from '../types/sim';
import { exportRecordsToCsv, exportRecordsToExcel, parseSpreadsheetFile } from '../utils/simHelpers';
import { formatAuthError } from '../lib/firebase';
import { COMPLETE_FIRESTORE_RULES } from '../services/firestorePortalService';

interface ImportExportViewProps {
  allRecords: SimRecord[];
  filteredRecords: SimRecord[];
  canImport: boolean;
  isAdmin: boolean;
  onImport: (rows: Partial<SimRecord>[], mode: 'append' | 'upsert' | 'replace') => Promise<void>;
  onResetSeed: () => Promise<void>;
}

export const ImportExportView: React.FC<ImportExportViewProps> = ({
  allRecords,
  filteredRecords,
  canImport,
  isAdmin,
  onImport,
  onResetSeed,
}) => {
  const [mode, setMode] = React.useState<'upsert' | 'append' | 'replace'>('upsert');
  const [parsedRows, setParsedRows] = React.useState<Partial<SimRecord>[] | null>(null);
  const [fileName, setFileName] = React.useState('');
  const [statusMsg, setStatusMsg] = React.useState('');
  const [errMsg, setErrMsg] = React.useState('');
  const [busy, setBusy] = React.useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrMsg('');
    setStatusMsg('');
    try {
      const rows = await parseSpreadsheetFile(file);
      setParsedRows(rows);
      setFileName(file.name);
      if (rows.length === 0) {
        setErrMsg('No device, IMEI, or customer rows detected in this spreadsheet.');
      }
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Failed to parse spreadsheet');
    }
  };

  const executeImport = async () => {
    if (!parsedRows || parsedRows.length === 0) return;
    setBusy(true);
    setErrMsg('');
    try {
      await onImport(parsedRows, mode);
      setStatusMsg(`Imported ${parsedRows.length} rows cleanly using ${mode.toUpperCase()} mode.`);
      setParsedRows(null);
      setFileName('');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : 'Import failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    setBusy(true);
    setErrMsg('');
    setStatusMsg('');
    try {
      await onResetSeed();
      setStatusMsg('Pushed 795 devices and dealers to Cloud Database.');
    } catch (err) {
      setErrMsg(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCopyRules = () => {
    navigator.clipboard.writeText(COMPLETE_FIRESTORE_RULES);
    setStatusMsg('Copied complete security rules to clipboard.');
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Import Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-white">
            <Upload className="h-4 w-4 text-rose-500" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Import Customer / Device Excel or CSV
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatically matches rows by IMEI (or Car Number) and enriches customer, dealer &amp; vehicle fields
            </p>
          </div>
        </div>

        {!canImport ? (
          <div className="mt-5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-400">
            Import access requires Employee, Supervisor, or Admin permissions. You can export Excel &amp; CSV reports on the right.
          </div>
        ) : (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'upsert', title: 'Match by IMEI', desc: 'Update matched, add new' },
                { id: 'append', title: 'Append New', desc: 'Add all rows to list' },
                { id: 'replace', title: 'Replace All', desc: 'Overwrite portal DB' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`rounded-lg border p-2.5 text-left ${
                  mode === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-rose-500 dark:bg-rose-600'
                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                <div className="text-xs font-semibold">{opt.title}</div>
                <div className={`text-[10px] ${mode === opt.id ? 'text-slate-200' : 'text-slate-500 dark:text-slate-400'}`}>
                  {opt.desc}
                </div>
              </button>
            ))}
          </div>

          <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center hover:border-slate-400 dark:border-slate-700 dark:bg-slate-800/40">
            <FileSpreadsheet className="h-7 w-7 text-slate-400" />
            <span className="mt-2 text-xs font-semibold text-slate-700 dark:text-slate-200">
              {fileName || 'Click to choose .xlsx, .xls, or .csv file'}
            </span>
            <span className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
              Recognizes IMEI / EMI/ID Number, Customer Name, Mobile, Car Number, Fiting By / Dealer, Payment Status
            </span>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFileChange} className="hidden" />
          </label>

          {parsedRows && parsedRows.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/70">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-white">
                  Ready to import {parsedRows.length} rows
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={executeImport}
                  className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600"
                >
                  {busy ? 'Importing...' : 'Apply Import'}
                </button>
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                Sample: {parsedRows[0].customerName || 'No Name'} · {parsedRows[0].vehicleNumber || 'No Vehicle'} · IMEI{' '}
                {parsedRows[0].imei || 'Pending'}
              </p>
            </div>
          )}

          {statusMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              {statusMsg}
            </div>
          )}

          {errMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {errMsg}
            </div>
          )}
        </div>
        )}
      </div>

      {/* Export & Restore Card */}
      <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <Download className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Export Portal Reports
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Clean exports containing Customer, Phone, Vehicle, Dealer, IMEI, Vahan, SIM &amp; Billing details
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => exportRecordsToExcel(filteredRecords, 'abstracker-filtered-export.xlsx')}
              className="flex flex-col items-start rounded-xl border border-slate-200 p-3.5 text-left hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Export Filtered Excel (.xlsx)
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                {filteredRecords.length} matching records
              </span>
            </button>

            <button
              type="button"
              onClick={() => exportRecordsToExcel(allRecords, 'abstracker-all-devices.xlsx')}
              className="flex flex-col items-start rounded-xl border border-slate-200 p-3.5 text-left hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Export All Devices (.xlsx)
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Full {allRecords.length} record database
              </span>
            </button>

            <button
              type="button"
              onClick={() => exportRecordsToCsv(filteredRecords, 'abstracker-filtered-export.csv')}
              className="flex flex-col items-start rounded-xl border border-slate-200 p-3.5 text-left hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Export Filtered CSV (.csv)
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                UTF-8 comma-separated
              </span>
            </button>

            <button
              type="button"
              onClick={() => exportRecordsToCsv(allRecords, 'abstracker-all-devices.csv')}
              className="flex flex-col items-start rounded-xl border border-slate-200 p-3.5 text-left hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Export All CSV (.csv)
              </span>
              <span className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Complete fleet backup
              </span>
            </button>
          </div>
        </div>

        {isAdmin && (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Push all 795 master records &amp; dealers to Cloud Database
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyRules}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" /> Copy Rules
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleReset}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600"
              >
                <RotateCcw className="h-3.5 w-3.5" /> {busy ? 'Pushing...' : 'Push All 795 Records'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
