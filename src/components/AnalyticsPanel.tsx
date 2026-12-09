import React from 'react';
import type { SimRecord } from '../types/sim';
import { getExpiryHealth, isRecordAssigned, parseDDMMYYYYToUtc } from '../utils/simHelpers';

interface AnalyticsPanelProps {
  records: SimRecord[];
  onFilterByDealer: (dealerName: string) => void;
  onFilterByPayment: (status: string) => void;
}

export const AnalyticsPanel: React.FC<AnalyticsPanelProps> = ({
  records,
  onFilterByDealer,
  onFilterByPayment,
}) => {
  const total = records.length || 1;

  const providers = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const r of records) {
      const k = r.esim || 'Pending eSIM';
      map.set(k, (map.get(k) || 0) + 1);
    }
    return Array.from(map.entries()).sort((a, b) => b[1] - a[1]);
  }, [records]);

  const topDealers = React.useMemo(() => {
    const map = new Map<string, { total: number; due: number }>();
    for (const r of records) {
      if (!r.dealerName) continue;
      const cur = map.get(r.dealerName) || { total: 0, due: 0 };
      cur.total++;
      if (r.paymentStatus.toLowerCase() === 'due') cur.due++;
      map.set(r.dealerName, cur);
    }
    return Array.from(map.entries())
      .map(([name, s]) => ({ name, ...s }))
      .sort((a, b) => b.total - a.total)
      .slice(0, 10);
  }, [records]);

  const expiryYears = React.useMemo(() => {
    const counts = { Expired: 0, '2026': 0, '2027': 0, '2028+': 0, 'Not Activated': 0 };
    for (const r of records) {
      const ms = parseDDMMYYYYToUtc(r.expiry);
      if (ms === null) {
        counts['Not Activated']++;
        continue;
      }
      const health = getExpiryHealth(r.activation, r.expiry);
      if (health.state === 'expired') {
        counts.Expired++;
        continue;
      }
      const yr = new Date(ms).getUTCFullYear();
      if (yr <= 2026) counts['2026']++;
      else if (yr === 2027) counts['2027']++;
      else counts['2028+']++;
    }
    return Object.entries(counts);
  }, [records]);

  const billingSummary = React.useMemo(() => {
    let ab = 0;
    let vb = 0;
    let bill1 = 0;
    let bill2 = 0;
    let due = 0;
    let paid = 0;
    let assigned = 0;

    for (const r of records) {
      if (r.billNetwork.toUpperCase() === 'A+B') ab++;
      if (r.billNetwork.toUpperCase() === 'V+B') vb++;
      if (r.billTenure === '1') bill1++;
      if (r.billTenure === '2') bill2++;
      const p = r.paymentStatus.toLowerCase();
      if (p === 'due') due++;
      else if (p === 'paid' || p === 'clear') paid++;
      if (isRecordAssigned(r)) assigned++;
    }
    return { ab, vb, bill1, bill2, due, paid, assigned, unassigned: records.length - assigned };
  }, [records]);

  const providerBarColor: Record<string, string> = {
    Growspace: 'bg-sky-500',
    Taisys: 'bg-violet-500',
    Sensorise: 'bg-teal-500',
    'Pending eSIM': 'bg-slate-400',
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* Dealer Installations Leaderboard */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Top Dealers by Device Volume
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Click any dealer to view their assigned vehicles &amp; dues
            </p>
          </div>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Top 10</span>
        </div>

        <div className="space-y-2.5">
          {topDealers.map((d) => {
            const max = topDealers[0]?.total || 1;
            const pct = Math.round((d.total / max) * 100);
            return (
              <button
                key={d.name}
                type="button"
                onClick={() => onFilterByDealer(d.name)}
                className="block w-full rounded-lg p-1.5 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60"
              >
                <div className="mb-1 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{d.name}</span>
                  <span className="font-mono-num text-slate-600 dark:text-slate-400">
                    <strong className="text-slate-900 dark:text-white">{d.total}</strong> fitted
                    {d.due > 0 && <span className="ml-2 text-rose-600 dark:text-rose-400">({d.due} Due)</span>}
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-slate-800 dark:bg-rose-500" style={{ width: `${pct}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* eSIM Provider & Billing Mix */}
      <div className="space-y-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">eSIM Provider Distribution</h3>
          <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
            Carrier connectivity breakdown across all {records.length} devices
          </p>
          <div className="space-y-3">
            {providers.map(([name, count]) => {
              const pct = Math.round((count / total) * 100);
              return (
                <div key={name}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{name}</span>
                    <span className="font-mono-num text-slate-600 dark:text-slate-400">
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className={`h-full rounded-full ${providerBarColor[name] || 'bg-indigo-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Billing, Payment &amp; Expiry Horizon
          </h3>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <button
              type="button"
              onClick={() => onFilterByPayment('Due')}
              className="rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-left hover:bg-rose-100/70 dark:border-rose-900 dark:bg-rose-950/30"
            >
              <div className="text-[11px] font-medium text-rose-700 dark:text-rose-300">Payment Due</div>
              <div className="font-mono-num mt-1 text-xl font-bold text-rose-700 dark:text-rose-300">
                {billingSummary.due}
              </div>
            </button>
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bill Tenure (2Y / 1Y)</div>
              <div className="font-mono-num mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {billingSummary.bill2} / {billingSummary.bill1}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Bill NW (A+B / V+B)</div>
              <div className="font-mono-num mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {billingSummary.ab} / {billingSummary.vb}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Assigned / Stock</div>
              <div className="font-mono-num mt-1 text-xl font-bold text-slate-900 dark:text-white">
                {billingSummary.assigned} / {billingSummary.unassigned}
              </div>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-5 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
            {expiryYears.map(([label, count]) => (
              <div key={label} className="text-center">
                <div className="text-[11px] text-slate-500 dark:text-slate-400">{label}</div>
                <div className="font-mono-num mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                  {count}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
