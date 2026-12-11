import React from 'react';
import { getExpiryHealth } from '../utils/simHelpers';

const PROVIDER_STYLES: Record<string, string> = {
  Growspace: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800',
  Taisys: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/60 dark:text-violet-300 dark:border-violet-800',
  Sensorise: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/60 dark:text-teal-300 dark:border-teal-800',
};

export const ProviderBadge: React.FC<{ provider: string }> = ({ provider }) => {
  if (!provider) {
    return (
      <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400">
        Pending Provider
      </span>
    );
  }
  const cls =
    PROVIDER_STYLES[provider] ||
    'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-semibold ${cls}`}>
      {provider}
    </span>
  );
};

export const StatusBadge: React.FC<{ status: string }> = ({ status }) => {
  const norm = String(status || '').trim().toLowerCase();
  if (norm === 'active') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Active
      </span>
    );
  }
  if (norm === 'inactive') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
        Inactive
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
      <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      {status || 'Provisioned'}
    </span>
  );
};

export const PaymentBadge: React.FC<{ status: string }> = ({ status }) => {
  const norm = String(status || '').trim().toLowerCase();
  if (!norm) {
    return <span className="text-xs text-slate-400 dark:text-slate-600">—</span>;
  }
  if (norm === 'due' || norm === 'unpaid' || norm === 'pending') {
    return (
      <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
        {status}
      </span>
    );
  }
  if (norm === 'paid' || norm === 'clear' || norm === 'cleared') {
    return (
      <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
        {status}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
      {status}
    </span>
  );
};

export const BillBadge: React.FC<{ billTenure: string; billNetwork?: string }> = ({ billTenure, billNetwork }) => {
  if (!billTenure && !billNetwork) {
    return <span className="text-xs text-slate-400 dark:text-slate-600">—</span>;
  }
  return (
    <div className="inline-flex items-center gap-1">
      {billTenure && (
        <span
          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold ${
            billTenure === '2'
              ? 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-300'
              : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
          }`}
        >
          {billTenure} {billTenure === '1' ? 'Year' : 'Years'}
        </span>
      )}
      {billNetwork && (
        <span className="inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
          {billNetwork}
        </span>
      )}
    </div>
  );
};

export const ExpiryPill: React.FC<{ activation: string; expiry: string }> = ({ activation, expiry }) => {
  const health = getExpiryHealth(activation, expiry);
  if (health.state === 'none') {
    return <span className="text-[11px] text-slate-400 dark:text-slate-500">Not Activated</span>;
  }
  const colorMap: Record<string, string> = {
    expired: 'text-rose-600 dark:text-rose-400',
    critical: 'text-amber-600 dark:text-amber-400',
    warning: 'text-orange-600 dark:text-orange-400',
    healthy: 'text-emerald-600 dark:text-emerald-400',
  };
  return <span className={`text-[11px] font-medium ${colorMap[health.state]}`}>{health.label}</span>;
};

export const VahanTagBadge: React.FC<{
  status?: string;
  otherVehicle?: string;
  compact?: boolean;
}> = ({ status, otherVehicle, compact = false }) => {
  const s = (status || '').trim();
  const other = (otherVehicle || '').trim().toUpperCase();
  if (!s && !other) return null;

  if (s === 'Other Vehicle' || (!s && other)) {
    return (
      <span
        title={other ? `Tagged on other vehicle (${other}) on Vahan` : 'Tagged on another vehicle on Vahan'}
        className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/60 dark:text-indigo-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-indigo-500" />
        {other ? `Vahan: ${other}` : compact ? 'Other Veh' : 'Other Vehicle'}
      </span>
    );
  }

  if (s === 'Not Tagged') {
    return (
      <span
        title="Not Tagged on Vahan"
        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
        Not Tagged
      </span>
    );
  }

  if (s === 'Tagged') {
    return (
      <span
        title="Tagged on Vahan"
        className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        Vahan Tagged
      </span>
    );
  }

  return null;
};
