import React from 'react';
import {
  Download,
  FileSpreadsheet,
  Printer,
  Calendar,
  Store,
  UserCheck,
  Cpu,
  IndianRupee,
  CheckCircle2,
} from 'lucide-react';
import type {
  ActivityLog,
  DealerLedgerEntry,
  DealerProfile,
  PortalUser,
  SimRecord,
} from '../types/sim';
import {
  cleanAmountString,
  ddmmyyyyToIso,
  exportDailyReportExcel,
  exportRecordsToCsv,
  formatINR,
  getLocalIsoDate,
  resolveDeviceBillAmount,
  type DailyReportRowExport,
} from '../utils/simHelpers';
import { VahanTagBadge } from './Badges';

interface DailyReportViewProps {
  records: SimRecord[];
  dealers: DealerProfile[];
  logs: ActivityLog[];
  teamUsers: PortalUser[];
  ledgerEntries: DealerLedgerEntry[];
}

function isoToLocalYmd(iso?: string): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const DailyReportView: React.FC<DailyReportViewProps> = ({
  records,
  dealers,
  logs,
  teamUsers,
  ledgerEntries,
}) => {
  const [startDate, setStartDate] = React.useState(getLocalIsoDate(0));
  const [endDate, setEndDate] = React.useState(getLocalIsoDate(0));
  const [selectedDealer, setSelectedDealer] = React.useState('');
  const [selectedUserEmail, setSelectedUserEmail] = React.useState('');
  const [scope, setScope] = React.useState<'all' | 'active' | 'due'>('all');
  const [dateMode, setDateMode] = React.useState<'any' | 'activation' | 'updated'>('any');

  const dealerProfileMap = React.useMemo(() => {
    const m = new Map<string, DealerProfile>();
    for (const d of dealers) {
      if (d.name) m.set(d.name.toLowerCase(), d);
    }
    return m;
  }, [dealers]);

  const dealerOptions = React.useMemo(() => {
    const s = new Set<string>();
    for (const d of dealers) if (d.name) s.add(d.name);
    for (const r of records) if (r.dealerName) s.add(r.dealerName);
    return Array.from(s).sort((a, b) => a.localeCompare(b));
  }, [dealers, records]);

  const userOptions = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const u of teamUsers) {
      if (u.email) map.set(u.email.toLowerCase(), u.name || u.email);
    }
    for (const l of logs) {
      if (l.actorEmail) map.set(l.actorEmail.toLowerCase(), l.actorName || l.actorEmail);
    }
    for (const r of records) {
      if (r.assignedUserEmail) map.set(r.assignedUserEmail.toLowerCase(), r.assignedUserName || r.assignedUserEmail);
      if (r.updatedByEmail) map.set(r.updatedByEmail.toLowerCase(), r.updatedByName || r.updatedByEmail);
      if (r.lastStatusByEmail) {
        const lower = r.lastStatusByEmail.toLowerCase();
        if (!map.has(lower)) map.set(lower, r.lastStatusByEmail);
      }
    }
    return Array.from(map.entries())
      .map(([email, name]) => ({ email, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [teamUsers, logs, records]);

  // Index logs by targetId and targetImei for quick activity matching within date range
  const logsByDeviceKey = React.useMemo(() => {
    const m = new Map<string, ActivityLog[]>();
    for (const l of logs) {
      if (!l.targetId && !l.targetImei) continue;
      if (l.targetId) {
        const list = m.get(l.targetId) || [];
        list.push(l);
        m.set(l.targetId, list);
      }
      if (l.targetImei) {
        const list = m.get(`imei:${l.targetImei}`) || [];
        list.push(l);
        m.set(`imei:${l.targetImei}`, list);
      }
    }
    return m;
  }, [logs]);

  const inRange = (ymd: string): boolean => {
    if (!ymd) return false;
    if (startDate && ymd < startDate) return false;
    if (endDate && ymd > endDate) return false;
    return true;
  };

  const matchedData = React.useMemo(() => {
    const matchedRecords: SimRecord[] = [];
    const rows: DailyReportRowExport[] = [];

    for (const r of records) {
      if (selectedDealer === '__NONE__' && (r.dealerName || '') !== '') continue;
      if (selectedDealer && selectedDealer !== '__NONE__' && String(r.dealerName || '').toLowerCase() !== selectedDealer.toLowerCase()) {
        continue;
      }

      if (scope === 'active' && String(r.simStatus || '').toLowerCase() !== 'active') continue;
      if (scope === 'due' && String(r.paymentStatus || '').toLowerCase() !== 'due') continue;

      const deviceLogs = [
        ...(logsByDeviceKey.get(r.id) || []),
        ...(r.imei ? logsByDeviceKey.get(`imei:${r.imei}`) || [] : []),
      ];

      if (selectedUserEmail) {
        const targetEmail = selectedUserEmail.toLowerCase();
        const directMatch =
          (r.assignedUserEmail || '').toLowerCase() === targetEmail ||
          (r.updatedByEmail || '').toLowerCase() === targetEmail ||
          (r.lastStatusByEmail || '').toLowerCase() === targetEmail;
        const logMatch = deviceLogs.some((l) => l.actorEmail.toLowerCase() === targetEmail);
        if (!directMatch && !logMatch) continue;
      }

      const actYmd = ddmmyyyyToIso(r.activation);
      const updYmd = isoToLocalYmd(r.updatedAt);
      const statusYmd = isoToLocalYmd(r.lastStatusAt);
      const matchingRangeLog = deviceLogs.find((l) => {
        const ly = isoToLocalYmd(l.createdAt);
        if (!inRange(ly)) return false;
        if (selectedUserEmail && l.actorEmail.toLowerCase() !== selectedUserEmail.toLowerCase()) return false;
        return true;
      });

      let dateOk = false;
      let effectiveDate = actYmd || updYmd || statusYmd || '';
      if (!startDate && !endDate) {
        dateOk = true;
      } else if (dateMode === 'activation') {
        dateOk = inRange(actYmd);
        effectiveDate = actYmd;
      } else if (dateMode === 'updated') {
        dateOk = inRange(updYmd) || inRange(statusYmd) || Boolean(matchingRangeLog);
        effectiveDate = matchingRangeLog ? isoToLocalYmd(matchingRangeLog.createdAt) : updYmd || statusYmd;
      } else {
        dateOk = inRange(actYmd) || inRange(updYmd) || inRange(statusYmd) || Boolean(matchingRangeLog);
        effectiveDate =
          matchingRangeLog
            ? isoToLocalYmd(matchingRangeLog.createdAt)
            : inRange(updYmd)
              ? updYmd
              : inRange(statusYmd)
                ? statusYmd
                : actYmd;
      }

      if (!dateOk) continue;

      matchedRecords.push(r);
      const prof = r.dealerName ? dealerProfileMap.get(r.dealerName.toLowerCase()) : undefined;
      const rateAmount = resolveDeviceBillAmount(r, dealerProfileMap);
      const staffName =
        matchingRangeLog?.actorName ||
        r.assignedUserName ||
        r.updatedByName ||
        r.lastStatusByEmail ||
        r.updatedByEmail ||
        '—';

      rows.push({
        date: effectiveDate || '—',
        customerName: r.customerName || '—',
        mobileNumber: r.mobileNumber || '—',
        vehicleNumber: r.vehicleNumber || '—',
        imei: r.imei || '—',
        dealerName: r.dealerName || 'Unassigned',
        dealerPhone: r.dealerPhone || prof?.phone || '',
        userHandledBy: staffName,
        planTenure: r.billTenure ? `${r.billTenure} Year` : r.tenure || '—',
        rateAmount,
        paymentStatus: r.paymentStatus || '—',
        simStatus: r.simStatus || '—',
        activation: r.activation || '—',
        expiry: r.expiry || '—',
        vahanTagStatus: r.vahanTagStatus || '—',
        vahanTagCharge: Number(cleanAmountString(r.vahanTagCharge)) || 0,
        actionSummary: matchingRangeLog?.summary || r.notes || '',
      });
    }

    const totalBilled = rows.reduce((sum, item) => sum + item.rateAmount, 0);
    const activeCount = matchedRecords.filter((r) => String(r.simStatus || '').toLowerCase() === 'active').length;

    const matchedLedgerPayments = ledgerEntries.filter((entry) => {
      if (entry.type !== 'PAYMENT_RECEIVED') return false;
      if (selectedDealer && entry.dealerName.toLowerCase() !== selectedDealer.toLowerCase()) return false;
      if (selectedUserEmail && entry.createdByEmail.toLowerCase() !== selectedUserEmail.toLowerCase()) return false;
      const d = entry.date || isoToLocalYmd(entry.createdAt);
      if (startDate && d < startDate) return false;
      if (endDate && d > endDate) return false;
      return true;
    });

    const ledgerCollected = matchedLedgerPayments.reduce((s, e) => s + (Number(e.amount) || 0), 0);

    return { matchedRecords, rows, totalBilled, activeCount, ledgerCollected };
  }, [
    records,
    selectedDealer,
    selectedUserEmail,
    scope,
    dateMode,
    startDate,
    endDate,
    logsByDeviceKey,
    dealerProfileMap,
    ledgerEntries,
  ]);

  const setPreset = (daysBack: number | 'all' | 'month') => {
    if (daysBack === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (daysBack === 'month') {
      const now = new Date();
      const first = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      setStartDate(first);
      setEndDate(getLocalIsoDate(0));
    } else if (daysBack === 0) {
      const today = getLocalIsoDate(0);
      setStartDate(today);
      setEndDate(today);
    } else if (daysBack === 1) {
      const yest = getLocalIsoDate(-1);
      setStartDate(yest);
      setEndDate(yest);
    } else {
      setStartDate(getLocalIsoDate(-(daysBack - 1)));
      setEndDate(getLocalIsoDate(0));
    }
  };

  const selectedUserObj = userOptions.find((u) => u.email === selectedUserEmail);

  const handleDownloadExcel = () => {
    const labelDealer = selectedDealer || 'All Dealers';
    const labelUser = selectedUserObj?.name || 'All Users';
    const suffix = `${startDate || 'all'}-${selectedDealer ? selectedDealer.replace(/\s+/g, '-').toLowerCase() : 'all'}`;
    exportDailyReportExcel(
      matchedData.rows,
      {
        startDate: startDate || 'All',
        endDate: endDate || 'All',
        dealerLabel: labelDealer,
        userLabel: labelUser,
        totalBilled: matchedData.totalBilled,
        ledgerCollected: matchedData.ledgerCollected,
      },
      `abstracker-daily-report-${suffix}.xlsx`
    );
  };

  return (
    <div className="space-y-4">
      {/* Report Controls */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-rose-600">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Daily Report
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadExcel}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Daily Report (.xlsx)</span>
            </button>
            <button
              type="button"
              onClick={() =>
                exportRecordsToCsv(
                  matchedData.matchedRecords,
                  `abstracker-daily-${startDate || 'all'}.csv`
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <span>CSV</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Date Quick Pills */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
            <Calendar className="h-3.5 w-3.5" /> Period:
          </span>
          {(
            [
              { label: 'Today', action: () => setPreset(0), active: startDate === getLocalIsoDate(0) && endDate === getLocalIsoDate(0) },
              { label: 'Yesterday', action: () => setPreset(1), active: startDate === getLocalIsoDate(-1) && endDate === getLocalIsoDate(-1) },
              { label: 'Last 7 Days', action: () => setPreset(7), active: startDate === getLocalIsoDate(-6) && endDate === getLocalIsoDate(0) },
              { label: 'This Month', action: () => setPreset('month'), active: false },
              { label: 'All Dates', action: () => setPreset('all'), active: !startDate && !endDate },
            ] as const
          ).map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={p.action}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${
                p.active
                  ? 'bg-slate-900 text-white dark:bg-rose-600'
                  : 'border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Dropdown Selectors */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              From Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              To Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <Store className="h-3 w-3" /> Select Dealer
            </label>
            <select
              value={selectedDealer}
              onChange={(e) => setSelectedDealer(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">All Dealers</option>
              {dealerOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
              <option value="__NONE__">Unassigned Dealer</option>
            </select>
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <UserCheck className="h-3 w-3" /> Select User / Staff
            </label>
            <select
              value={selectedUserEmail}
              onChange={(e) => setSelectedUserEmail(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="">All Users</option>
              {userOptions.map((u) => (
                <option key={u.email} value={u.email}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Status
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as 'all' | 'active' | 'due')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="due">Due</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                Date Basis
              </label>
              <select
                value={dateMode}
                onChange={(e) => setDateMode(e.target.value as 'any' | 'activation' | 'updated')}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="any">All Dates</option>
                <option value="activation">Activation</option>
                <option value="updated">Modified</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Matched Devices</span>
            <Cpu className="h-4 w-4 text-slate-500" />
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {matchedData.rows.length}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Active SIMs</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {matchedData.activeCount}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Billed Value</span>
            <IndianRupee className="h-4 w-4 text-sky-500" />
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-bold text-slate-900 dark:text-white">
            {formatINR(matchedData.totalBilled)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Ledger Collected</span>
            <IndianRupee className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="font-mono-num mt-1.5 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatINR(matchedData.ledgerCollected)}
          </div>
        </div>
      </div>

      {/* Report Table Preview */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Mobile Cards */}
        <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800/80">
          {matchedData.rows.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No records match the selected date, dealer, and user filter.
            </div>
          ) : (
            matchedData.rows.map((r, idx) => (
              <div key={`mdr-${idx}`} className="space-y-1.5 p-3.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{r.customerName}</span>
                  <span className="font-mono-num text-[11px] text-slate-500">{r.date}</span>
                </div>
                <div className="font-mono-num flex flex-wrap items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300">
                  <span>{r.vehicleNumber}</span>
                  <span>·</span>
                  <span>{r.imei}</span>
                  <VahanTagBadge status={r.vahanTagStatus} charge={r.vahanTagCharge} compact />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">
                    {r.dealerName} · {r.userHandledBy}
                  </span>
                  <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                    {r.rateAmount > 0 ? formatINR(r.rateAmount) : r.planTenure}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="table-scroll-area hidden overflow-x-auto md:block">
          <table className="w-full min-w-[960px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <th className="px-4 py-3">Date</th>
                <th className="px-4 py-3">Customer &amp; Phone</th>
                <th className="px-4 py-3">Vehicle &amp; IMEI</th>
                <th className="px-4 py-3">Dealer</th>
                <th className="px-4 py-3">User / Staff</th>
                <th className="px-4 py-3">Plan</th>
                <th className="px-4 py-3 text-right">Amount</th>
                <th className="px-4 py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {matchedData.rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No records match the selected date, dealer, and user filter.
                  </td>
                </tr>
              ) : (
                matchedData.rows.map((r, idx) => (
                  <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-slate-600 dark:text-slate-300">
                      {r.date}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">{r.customerName}</div>
                      <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                        {r.mobileNumber}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                        {r.vehicleNumber}
                      </div>
                      <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                        {r.imei}
                      </div>
                      {(r.vahanTagStatus !== '—' || r.vahanTagCharge > 0) && (
                        <div className="mt-1">
                          <VahanTagBadge status={r.vahanTagStatus} charge={r.vahanTagCharge} compact />
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-white">{r.dealerName}</div>
                      {r.dealerPhone && (
                        <div className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          {r.dealerPhone}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{r.userHandledBy}</td>
                    <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{r.planTenure}</td>
                    <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right font-semibold text-slate-900 dark:text-white">
                      {r.rateAmount > 0 ? formatINR(r.rateAmount) : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          r.simStatus.toLowerCase() === 'active'
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                        }`}
                      >
                        {r.simStatus}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
