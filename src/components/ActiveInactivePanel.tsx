import React from 'react';
import { Radio, PowerOff, UserCheck, PackageCheck, ArrowUpRight, AlertTriangle } from 'lucide-react';
import type { SimRecord } from '../types/sim';
import { getExpiryHealth, isRecordActive, isRecordAssigned } from '../utils/simHelpers';

interface ActiveInactivePanelProps {
  records: SimRecord[];
  activeStatusFilter: string;
  onSelectStatusFilter: (simStatus: string, assignment?: 'all' | 'assigned' | 'unassigned') => void;
  onSelectProviderFilter: (esim: string, simStatus?: string) => void;
  onSelectExpiring: () => void;
}

export const ActiveInactivePanel: React.FC<ActiveInactivePanelProps> = ({
  records,
  activeStatusFilter,
  onSelectStatusFilter,
  onSelectProviderFilter,
  onSelectExpiring,
}) => {
  const stats = React.useMemo(() => {
    const total = records.length;
    let active = 0;
    let provisioned = 0;
    let inactiveExplicit = 0;
    let assignedInactive = 0;
    let stockInactive = 0;
    let renewalRisk = 0;

    const providerMap = new Map<string, { active: number; inactive: number }>();

    for (const r of records) {
      const isAct = isRecordActive(r);
      const norm = r.simStatus.trim().toLowerCase();
      if (isAct) {
        active++;
      } else {
        if (norm === 'inactive') inactiveExplicit++;
        else provisioned++;
        if (isRecordAssigned(r)) assignedInactive++;
        else stockInactive++;
      }

      const health = getExpiryHealth(r.activation, r.expiry);
      if (health.state === 'expired' || health.state === 'critical' || health.state === 'warning') {
        renewalRisk++;
      }

      const pKey = r.esim || 'Unassigned';
      const cur = providerMap.get(pKey) || { active: 0, inactive: 0 };
      if (isAct) cur.active++;
      else cur.inactive++;
      providerMap.set(pKey, cur);
    }

    const inactiveTotal = total - active;
    const activePct = total > 0 ? Math.round((active / total) * 1000) / 10 : 0;
    const inactivePct = total > 0 ? Math.round((inactiveTotal / total) * 1000) / 10 : 0;

    const providers = Array.from(providerMap.entries())
      .map(([name, counts]) => ({ name, ...counts, total: counts.active + counts.inactive }))
      .sort((a, b) => b.total - a.total);

    return {
      total,
      active,
      inactiveTotal,
      provisioned,
      inactiveExplicit,
      assignedInactive,
      stockInactive,
      renewalRisk,
      activePct,
      inactivePct,
      providers,
    };
  }, [records]);

  // SVG Donut ring geometry (r = 46 -> circumference ~ 289.03)
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const activeStrokeLen = (stats.activePct / 100) * circumference;

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      {/* Card 1: Fleet Activation Ratio Ring + 1-Click Switcher */}
      <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Active vs Inactive Overview
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Live fleet SIM connectivity ratio
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-semibold dark:border-slate-700 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => onSelectStatusFilter('', 'all')}
              className={`rounded-md px-2 py-1 ${
                activeStatusFilter === ''
                  ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              All
            </button>
            <button
              type="button"
              onClick={() => onSelectStatusFilter('Active', 'all')}
              className={`rounded-md px-2 py-1 ${
                activeStatusFilter === 'Active'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-500 hover:text-emerald-700 dark:text-slate-400 dark:hover:text-emerald-300'
              }`}
            >
              Active
            </button>
            <button
              type="button"
              onClick={() => onSelectStatusFilter('__INACTIVE__', 'all')}
              className={`rounded-md px-2 py-1 ${
                activeStatusFilter === '__INACTIVE__'
                  ? 'bg-amber-600 text-white'
                  : 'text-slate-500 hover:text-amber-700 dark:text-slate-400 dark:hover:text-amber-300'
              }`}
            >
              Inactive
            </button>
          </div>
        </div>

        <div className="my-4 flex items-center gap-5">
          <div className="relative h-28 w-28 shrink-0">
            <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="13"
                className="stroke-amber-100 dark:stroke-amber-950/70"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="13"
                strokeDasharray={`${circumference} ${circumference}`}
                className="stroke-amber-500"
              />
              <circle
                cx="60"
                cy="60"
                r={radius}
                fill="none"
                strokeWidth="13"
                strokeLinecap="round"
                strokeDasharray={`${activeStrokeLen} ${circumference}`}
                className="stroke-emerald-500"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono-num text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                {stats.activePct}%
              </span>
              <span className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                Active
              </span>
            </div>
          </div>

          <div className="flex-1 space-y-2.5">
            <button
              type="button"
              onClick={() => onSelectStatusFilter('Active', 'all')}
              className="flex w-full items-center justify-between rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3 py-2 text-left hover:border-emerald-300 dark:border-emerald-900/60 dark:bg-emerald-950/30"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                <Radio className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Active SIMs
              </span>
              <span className="font-mono-num text-sm font-bold text-emerald-700 dark:text-emerald-300">
                {stats.active}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectStatusFilter('__INACTIVE__', 'all')}
              className="flex w-full items-center justify-between rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-left hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/30"
            >
              <span className="flex items-center gap-2 text-xs font-semibold text-amber-800 dark:text-amber-300">
                <PowerOff className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                Inactive / Prov
              </span>
              <span className="font-mono-num text-sm font-bold text-amber-700 dark:text-amber-300">
                {stats.inactiveTotal}
              </span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-2.5 text-[11px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
          <span>
            {stats.provisioned} Provisioned · {stats.inactiveExplicit} Marked Inactive
          </span>
          <span className="font-mono-num font-semibold text-slate-700 dark:text-slate-300">
            {stats.total} Total
          </span>
        </div>
      </div>

      {/* Card 2: Carrier-wise Active vs Inactive Breakdown */}
      <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Active vs Inactive by Carrier
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click a provider to filter matching units
            </p>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-medium">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> Active
            </span>
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
              <span className="h-2 w-2 rounded-full bg-amber-500" /> Inactive
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {stats.providers.map((p) => {
            const activeW = p.total > 0 ? Math.round((p.active / p.total) * 100) : 0;
            const inactiveW = 100 - activeW;
            const filterKey = p.name === 'Unassigned' ? '' : p.name;
            return (
              <div
                key={p.name}
                className="rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40"
              >
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() => filterKey && onSelectProviderFilter(filterKey)}
                    className={`font-semibold ${
                      filterKey
                        ? 'text-slate-800 hover:text-rose-600 dark:text-slate-200 dark:hover:text-rose-400'
                        : 'cursor-default text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {p.name}
                  </button>
                  <div className="font-mono-num flex items-center gap-2 text-[11px]">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {p.active} Active
                    </span>
                    <span className="text-slate-300 dark:text-slate-600">·</span>
                    <span className="font-semibold text-amber-700 dark:text-amber-400">
                      {p.inactive} Inactive
                    </span>
                  </div>
                </div>
                <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  {activeW > 0 && (
                    <div
                      style={{ width: `${activeW}%` }}
                      className="h-full bg-emerald-500"
                      title={`${p.active} Active`}
                    />
                  )}
                  {inactiveW > 0 && (
                    <div
                      style={{ width: `${inactiveW}%` }}
                      className="h-full bg-amber-500"
                      title={`${p.inactive} Inactive/Provisioned`}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Card 3: Actionable Inactive & Readiness Queue */}
      <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
        <div className="mb-3">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Inactive &amp; Activation Queue
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Separate customer-pending activations from spare stock
          </p>
        </div>

        <div className="space-y-2.5">
          <button
            type="button"
            onClick={() => onSelectStatusFilter('__INACTIVE__', 'assigned')}
            className="flex w-full items-center justify-between rounded-xl border border-rose-200/80 bg-rose-50/70 p-3 text-left hover:border-rose-300 dark:border-rose-900/60 dark:bg-rose-950/30"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-rose-600 shadow-2xs dark:bg-slate-900 dark:text-rose-400">
                <UserCheck className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Assigned Customer — Inactive
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Fitted or customer-linked waiting SIM/IMEI activation
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-base font-bold text-rose-600 dark:text-rose-400">
                {stats.assignedInactive}
              </span>
              <ArrowUpRight className="h-4 w-4 text-rose-500" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectStatusFilter('__INACTIVE__', 'unassigned')}
            className="flex w-full items-center justify-between rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 text-left hover:border-amber-300 dark:border-amber-900/60 dark:bg-amber-950/30"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-amber-600 shadow-2xs dark:bg-slate-900 dark:text-amber-400">
                <PackageCheck className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Ready Provisioned Stock
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Unassigned units ready for vehicle fitting
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-base font-bold text-amber-700 dark:text-amber-300">
                {stats.stockInactive}
              </span>
              <ArrowUpRight className="h-4 w-4 text-amber-500" />
            </div>
          </button>

          <button
            type="button"
            onClick={onSelectExpiring}
            className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-left hover:border-slate-300 dark:border-slate-800 dark:bg-slate-800/40"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-slate-700 shadow-2xs dark:bg-slate-900 dark:text-slate-300">
                <AlertTriangle className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Expired / Expiring &lt;= 90 Days
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                  Active SIMs approaching renewal cutoff
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-mono-num text-base font-bold text-slate-900 dark:text-white">
                {stats.renewalRisk}
              </span>
              <ArrowUpRight className="h-4 w-4 text-slate-400" />
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
