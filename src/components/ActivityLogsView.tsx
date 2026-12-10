import React from 'react';
import {
  Activity,
  Search,
  Radio,
  PowerOff,
  Wallet,
  Pencil,
  Trash2,
  UserCheck,
  FileSpreadsheet,
  Store,
  BookOpen,
  X,
} from 'lucide-react';
import type { ActivityAction, ActivityLog, SimRecord } from '../types/sim';

interface ActivityLogsViewProps {
  logs: ActivityLog[];
  records: SimRecord[];
  isLimitedWorker?: boolean;
  currentUserEmail?: string;
  onInspectImei: (imei: string) => void;
}

const ACTION_BADGES: Record<ActivityAction, { label: string; style: string; icon: React.ReactNode }> = {
  DEVICE_ACTIVATED: {
    label: 'Activated Device',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
    icon: <Radio className="h-3 w-3" />,
  },
  DEVICE_INACTIVATED: {
    label: 'Marked Inactive',
    style: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    icon: <PowerOff className="h-3 w-3" />,
  },
  PAYMENT_MARKED_PAID: {
    label: 'Payment Paid',
    style: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
    icon: <Wallet className="h-3 w-3" />,
  },
  DEVICE_CREATED: {
    label: 'Added Device',
    style: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300',
    icon: <Pencil className="h-3 w-3" />,
  },
  DEVICE_UPDATED: {
    label: 'Edited Device',
    style: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    icon: <Pencil className="h-3 w-3" />,
  },
  BULK_UPDATE: {
    label: 'Bulk Update',
    style: 'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/60 dark:text-violet-300',
    icon: <Pencil className="h-3 w-3" />,
  },
  DEVICE_DELETED: {
    label: 'Deleted Device',
    style: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    icon: <Trash2 className="h-3 w-3" />,
  },
  BULK_DELETE: {
    label: 'Bulk Delete',
    style: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    icon: <Trash2 className="h-3 w-3" />,
  },
  IMPORT_EXCEL: {
    label: 'Excel Import',
    style: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-300',
    icon: <FileSpreadsheet className="h-3 w-3" />,
  },
  SEED_SYNCED: {
    label: 'Database Synced',
    style: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950/60 dark:text-teal-300',
    icon: <FileSpreadsheet className="h-3 w-3" />,
  },
  LOGIN: {
    label: 'User Login',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
    icon: <UserCheck className="h-3 w-3" />,
  },
  LOGOUT: {
    label: 'User Logout',
    style: 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400',
    icon: <UserCheck className="h-3 w-3" />,
  },
  USER_CREATED: {
    label: 'User Created',
    style: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300',
    icon: <UserCheck className="h-3 w-3" />,
  },
  USER_UPDATED: {
    label: 'User Updated',
    style: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300',
    icon: <UserCheck className="h-3 w-3" />,
  },
  USER_DELETED: {
    label: 'User Removed',
    style: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    icon: <UserCheck className="h-3 w-3" />,
  },
  DEALER_UPDATED: {
    label: 'Dealer Pricing',
    style: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
    icon: <Store className="h-3 w-3" />,
  },
  DEALER_DELETED: {
    label: 'Dealer Deleted',
    style: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    icon: <Trash2 className="h-3 w-3" />,
  },
  LEDGER_ADDED: {
    label: 'Ledger Entry',
    style: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300',
    icon: <BookOpen className="h-3 w-3" />,
  },
  LEDGER_DELETED: {
    label: 'Ledger Deleted',
    style: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
    icon: <Trash2 className="h-3 w-3" />,
  },
};

export const ActivityLogsView: React.FC<ActivityLogsViewProps> = ({
  logs,
  records,
  isLimitedWorker = false,
  currentUserEmail = '',
  onInspectImei,
}) => {
  const [search, setSearch] = React.useState('');
  const [actorFilter, setActorFilter] = React.useState('');
  const [categoryFilter, setCategoryFilter] = React.useState('all');

  const scopedLogs = React.useMemo(() => {
    if (!isLimitedWorker) return logs;
    const target = currentUserEmail.trim().toLowerCase();
    return logs.filter((l) => (l.actorEmail || '').toLowerCase() === target);
  }, [logs, isLimitedWorker, currentUserEmail]);

  const actors = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const l of scopedLogs) {
      if (l.actorEmail) map.set(l.actorEmail, l.actorName || l.actorEmail);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [scopedLogs]);

  const stats = React.useMemo(() => {
    let activations = 0;
    let payments = 0;
    let edits = 0;
    const perUser = new Map<string, number>();

    for (const l of scopedLogs) {
      if (l.action === 'DEVICE_ACTIVATED') activations++;
      if (l.action === 'PAYMENT_MARKED_PAID') payments++;
      if (l.action === 'DEVICE_CREATED' || l.action === 'DEVICE_UPDATED' || l.action === 'BULK_UPDATE') {
        edits++;
      }
      if (l.actorEmail) {
        perUser.set(l.actorEmail, (perUser.get(l.actorEmail) || 0) + 1);
      }
    }
    const topActor = Array.from(perUser.entries()).sort((a, b) => b[1] - a[1])[0];
    return {
      total: scopedLogs.length,
      activations,
      payments,
      edits,
      topActorEmail: topActor?.[0] || '—',
      topActorCount: topActor?.[1] || 0,
    };
  }, [scopedLogs]);

  const filteredLogs = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedLogs.filter((l) => {
      if (!isLimitedWorker && actorFilter && l.actorEmail !== actorFilter) return false;
      if (categoryFilter === 'activations' && l.action !== 'DEVICE_ACTIVATED') return false;
      if (categoryFilter === 'inactivations' && l.action !== 'DEVICE_INACTIVATED') return false;
      if (categoryFilter === 'payments' && l.action !== 'PAYMENT_MARKED_PAID' && l.action !== 'LEDGER_ADDED') return false;
      if (
        categoryFilter === 'edits' &&
        !['DEVICE_CREATED', 'DEVICE_UPDATED', 'BULK_UPDATE', 'IMPORT_EXCEL'].includes(l.action)
      ) {
        return false;
      }
      if (
        categoryFilter === 'team' &&
        !['LOGIN', 'LOGOUT', 'USER_CREATED', 'USER_UPDATED', 'USER_DELETED'].includes(l.action)
      ) {
        return false;
      }
      if (q) {
        const hay = `${l.actorName} ${l.actorEmail} ${l.summary} ${l.targetImei || ''} ${l.targetVehicle || ''} ${l.targetCustomer || ''} ${(l.changes || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedLogs, isLimitedWorker, search, actorFilter, categoryFilter]);

  const activeImeiSet = React.useMemo(
    () => new Set(records.map((r) => r.imei).filter(Boolean)),
    [records]
  );

  return (
    <div className="space-y-4">
      {/* Audit KPIs */}
      <div
        className={`grid grid-cols-1 gap-3 sm:grid-cols-2 ${
          isLimitedWorker ? 'lg:grid-cols-2' : 'lg:grid-cols-4'
        }`}
      >
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{isLimitedWorker ? 'My Audit Events' : 'Recorded Audit Events'}</span>
            <Activity className="h-4 w-4 text-slate-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {stats.total}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Live audit trail
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCategoryFilter(categoryFilter === 'activations' ? 'all' : 'activations')}
          className="rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-2xs hover:border-emerald-300 dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>{isLimitedWorker ? 'My Device Activations' : 'Device Activations'}</span>
            <Radio className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {stats.activations}
          </div>
          <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            Click to filter activated devices
          </p>
        </button>

        {!isLimitedWorker && (
          <>
            <button
              type="button"
              onClick={() => setCategoryFilter(categoryFilter === 'payments' ? 'all' : 'payments')}
              className="rounded-2xl border border-slate-200/90 bg-white p-4 text-left shadow-2xs hover:border-sky-300 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Payment Confirmations</span>
                <Wallet className="h-4 w-4 text-sky-500" />
              </div>
              <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {stats.payments}
              </div>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Marked Paid actions tracked by user
              </p>
            </button>

            <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
                <span>Most Active Operator</span>
                <UserCheck className="h-4 w-4 text-rose-500" />
              </div>
              <div className="mt-2 truncate text-sm font-bold text-slate-900 dark:text-white" title={stats.topActorEmail}>
                {stats.topActorEmail}
              </div>
              <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                {stats.topActorCount} logged actions · {stats.edits} edits/imports
              </p>
            </div>
          </>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="relative min-w-[240px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search IMEI, vehicle number, customer, or change detail..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-sm outline-none focus:border-rose-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {!isLimitedWorker && (
          <select
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <option value="">All Team Users</option>
            {actors.map(([email, label]) => (
              <option key={email} value={email}>
                {label} ({email})
              </option>
            ))}
          </select>
        )}

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <option value="all">All Event Types</option>
          <option value="activations">Device Activations Only</option>
          <option value="inactivations">Device Deactivations Only</option>
          {!isLimitedWorker && <option value="payments">Payment Updates Only</option>}
          <option value="edits">Device Adds &amp; Edits</option>
          {!isLimitedWorker && <option value="team">User Logins &amp; Team Changes</option>}
        </select>
      </div>

      {/* Audit Log Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Mobile Timeline Cards */}
        <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800/80">
          {filteredLogs.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
              No activity events match your filters.
            </div>
          ) : (
            filteredLogs.map((log) => {
              const badge = ACTION_BADGES[log.action] || ACTION_BADGES.DEVICE_UPDATED;
              const canJump = Boolean(log.targetImei && activeImeiSet.has(log.targetImei));
              return (
                <div key={`mlog-${log.id}`} className="space-y-1.5 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold ${badge.style}`}>
                      {badge.icon}
                      {badge.label}
                    </span>
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {new Date(log.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white">{log.summary}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>{log.actorName || log.actorEmail}</span>
                    {log.targetImei && (
                      <button
                        type="button"
                        disabled={!canJump}
                        onClick={() => onInspectImei(log.targetImei!)}
                        className={`font-mono-num font-semibold ${
                          canJump ? 'text-sky-600 underline dark:text-sky-400' : 'text-slate-400'
                        }`}
                      >
                        {log.targetVehicle ? `${log.targetVehicle} · ` : ''}
                        {log.targetImei}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="table-scroll-area hidden overflow-x-auto md:block">
          <table className="w-full min-w-[920px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <th className="px-4 py-3">Date &amp; Time</th>
                <th className="px-4 py-3">User / Operator</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Device &amp; Change Summary</th>
                <th className="px-4 py-3">Target Vehicle / IMEI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-500 dark:text-slate-400">
                    No activity events match your current filters.
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const badge = ACTION_BADGES[log.action] || ACTION_BADGES.DEVICE_UPDATED;
                  const canJump = Boolean(log.targetImei && activeImeiSet.has(log.targetImei));
                  return (
                    <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="font-mono-num px-4 py-3 whitespace-nowrap text-slate-500 dark:text-slate-400">
                        {new Date(log.createdAt).toLocaleString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                          second: '2-digit',
                        })}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-white">{log.actorName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {log.actorEmail} · <span className="capitalize">{log.actorRole}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badge.style}`}
                        >
                          {badge.icon}
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-800 dark:text-slate-200">{log.summary}</div>
                        {log.changes && log.changes.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {log.changes.slice(0, 4).map((ch, idx) => (
                              <span
                                key={idx}
                                className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {ch}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        {log.targetImei || log.targetVehicle || log.targetCustomer ? (
                          <div>
                            {log.targetVehicle && (
                              <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                                {log.targetVehicle}
                              </div>
                            )}
                            {log.targetImei && (
                              <button
                                type="button"
                                disabled={!canJump}
                                onClick={() => log.targetImei && onInspectImei(log.targetImei)}
                                className={`font-mono-num text-[11px] ${
                                  canJump
                                    ? 'font-semibold text-rose-600 hover:underline dark:text-rose-400'
                                    : 'text-slate-500'
                                }`}
                              >
                                {log.targetImei}
                              </button>
                            )}
                          </div>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
