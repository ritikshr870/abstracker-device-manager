import React from 'react';
import { cleanAmountString, getExpiryHealth, normalizeVahanTagStatus } from '../utils/simHelpers';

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

const VAHAN_TAG_BADGE_MAP: Record<
  string,
  { label: string; compactLabel: string; cls: string; dotCls: string; title: string }
> = {
  'Not Tagged': {
    label: 'Not Tagged / Fresh',
    compactLabel: 'Fresh / Not Tagged',
    cls: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
    dotCls: 'bg-slate-400',
    title: 'Vehicle was not tagged previously (Fresh on Vahan)',
  },
  Tagged: {
    label: 'Tagged (New)',
    compactLabel: 'Tagged (New)',
    cls: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/80 dark:bg-emerald-950/60 dark:text-emerald-300',
    dotCls: 'bg-emerald-500',
    title: 'Vehicle tagged new on Vahan',
  },
  'Previously Tagged': {
    label: 'Previously Tagged',
    compactLabel: 'Prev. Tagged',
    cls: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/80 dark:bg-amber-950/60 dark:text-amber-300',
    dotCls: 'bg-amber-500',
    title: 'Vehicle was already tagged previously on Vahan',
  },
  'Other Company Tagged': {
    label: 'Other Company Tagged',
    compactLabel: 'Other Co. Tag',
    cls: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/80 dark:bg-rose-950/60 dark:text-rose-300',
    dotCls: 'bg-rose-500',
    title: 'Vehicle was tagged with another company GPS device on Vahan',
  },
  'Untag Done': {
    label: 'Untag Done',
    compactLabel: 'Untag Done',
    cls: 'border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-800/80 dark:bg-teal-950/60 dark:text-teal-300',
    dotCls: 'bg-teal-500',
    title: 'Untagged from previous device and updated on Vahan',
  },
};

export const VahanTagBadge: React.FC<{
  status?: string;
  charge?: string | number;
  compact?: boolean;
}> = ({ status, charge, compact = false }) => {
  const normalized = normalizeVahanTagStatus(status);
  const cleanAmt = cleanAmountString(charge);
  const numericAmt = cleanAmt ? Number(cleanAmt) : 0;
  const chargeText = numericAmt > 0 ? ` · ₹${numericAmt.toLocaleString('en-IN')}` : '';

  if (!normalized && numericAmt <= 0) return null;

  if (!normalized && numericAmt > 0) {
    return (
      <span
        title={`Vahan Tag / Untag Charge: ₹${numericAmt.toLocaleString('en-IN')}`}
        className="inline-flex items-center gap-1 rounded-md border border-violet-200 bg-violet-50 px-1.5 py-0.5 text-[10px] font-semibold text-violet-700 dark:border-violet-800/80 dark:bg-violet-950/60 dark:text-violet-300"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-violet-500" />
        Vahan Charge · ₹{numericAmt.toLocaleString('en-IN')}
      </span>
    );
  }

  const meta = VAHAN_TAG_BADGE_MAP[normalized];
  if (!meta) return null;

  return (
    <span
      title={`${meta.title}${chargeText ? ` (Charge: ₹${numericAmt.toLocaleString('en-IN')})` : ''}`}
      className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${meta.cls}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dotCls}`} />
      <span>{compact ? meta.compactLabel : meta.label}</span>
      {chargeText && <span className="font-mono-num">{chargeText}</span>}
    </span>
  );
};
