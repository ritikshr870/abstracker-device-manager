import React from 'react';
import { Cpu, Radio, PowerOff, CarFront, Wallet } from 'lucide-react';
import type { SimRecord } from '../types/sim';
import { isRecordActive, isRecordAssigned } from '../utils/simHelpers';

interface KpiCardsProps {
  records: SimRecord[];
  activePreset?: string;
  hideFinancials?: boolean;
  onQuickFilter: (preset: 'all' | 'active' | 'inactive' | 'assigned' | 'due') => void;
}

export const KpiCards: React.FC<KpiCardsProps> = ({
  records,
  activePreset,
  hideFinancials = false,
  onQuickFilter,
}) => {
  const total = records.length;
  const activeCount = records.filter(isRecordActive).length;
  const inactiveCount = total - activeCount;
  const activePct = total > 0 ? Math.round((activeCount / total) * 1000) / 10 : 0;

  const assignedCount = records.filter(isRecordAssigned).length;
  const vehicleCount = records.filter((r) => Boolean(r.vehicleNumber)).length;
  const dealerCount = new Set(records.map((r) => r.dealerName).filter(Boolean)).size;
  const dueCount = records.filter((r) => String(r.paymentStatus || '').toLowerCase() === 'due').length;

  const cardHighlight = (preset: string) =>
    activePreset === preset
      ? 'ring-2 ring-rose-500/80 border-rose-300 dark:border-rose-700'
      : 'border-slate-200/90 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700';

  return (
    <div
      className={`grid grid-cols-2 gap-2.5 sm:grid-cols-2 sm:gap-3 ${
        hideFinancials ? 'lg:grid-cols-4' : 'lg:grid-cols-5'
      }`}
    >
      <button
        type="button"
        onClick={() => onQuickFilter('all')}
        className={`flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-2xs dark:bg-slate-900 ${cardHighlight('all')}`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Devices</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <Cpu className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="font-mono-num text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {total.toLocaleString()}
          </span>
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {dealerCount} dealers
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Complete device inventory
        </p>
      </button>

      <button
        type="button"
        onClick={() => onQuickFilter('active')}
        className={`flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-2xs dark:bg-slate-900 ${cardHighlight('active')}`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Devices</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
            <Radio className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="font-mono-num text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
            {activeCount.toLocaleString()}
          </span>
          <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
            {activePct}%
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Live activated SIM devices
        </p>
      </button>

      <button
        type="button"
        onClick={() => onQuickFilter('inactive')}
        className={`flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-2xs dark:bg-slate-900 ${cardHighlight('inactive')}`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Inactive Devices</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400">
            <PowerOff className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="font-mono-num text-2xl font-bold tracking-tight text-amber-600 dark:text-amber-400">
            {inactiveCount.toLocaleString()}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {(100 - activePct).toFixed(1)}%
          </span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          Provisioned and inactive units
        </p>
      </button>

      <button
        type="button"
        onClick={() => onQuickFilter('assigned')}
        className={`flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-2xs dark:bg-slate-900 ${cardHighlight('assigned')}`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Assigned Vehicles</span>
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400">
            <CarFront className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="mt-2.5 flex items-baseline gap-2">
          <span className="font-mono-num text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            {vehicleCount.toLocaleString()}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">of {assignedCount} fitted</span>
        </div>
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
          {total - assignedCount} unassigned spare stock
        </p>
      </button>

      {!hideFinancials && (
        <button
          type="button"
          onClick={() => onQuickFilter('due')}
          className={`col-span-2 flex flex-col justify-between rounded-2xl border bg-white p-4 text-left shadow-2xs sm:col-span-1 dark:bg-slate-900 ${cardHighlight('due')}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Payment Due</span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400">
              <Wallet className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2">
            <span className="font-mono-num text-2xl font-bold tracking-tight text-rose-600 dark:text-rose-400">
              {dueCount.toLocaleString()}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">accounts due</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Click to review due accounts
          </p>
        </button>
      )}
    </div>
  );
};
