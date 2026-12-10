import React from 'react';
import {
  Store,
  Search,
  ArrowRight,
  Wallet,
  CarFront,
  CheckCircle2,
  Plus,
  Pencil,
  Trash2,
  BookOpen,
  Phone,
  MapPin,
  Users,
} from 'lucide-react';
import type { DealerLedgerEntry, DealerProfile, SimRecord } from '../types/sim';
import { computeDealerAccountStats, formatINR } from '../utils/simHelpers';

interface DealersViewProps {
  records: SimRecord[];
  dealers: DealerProfile[];
  ledgerEntries: DealerLedgerEntry[];
  canManageDealers: boolean;
  canDeleteDealers: boolean;
  hideFinancials?: boolean;
  onOpenDealerDevices: (dealerName: string) => void;
  onOpenDealerCustomers: (dealerName: string) => void;
  onOpenDealerLedger: (dealerName: string) => void;
  onEditDealer: (dealer: {
    id?: string;
    name: string;
    phone?: string;
    city?: string;
    rate1Year: number;
    rate2Year: number;
    openingBalance?: number;
    notes?: string;
  }) => void;
  onDeleteDealer: (dealer: { id?: string; name: string; count: number }) => void;
  onAddDealer: () => void;
}

interface MergedDealerCard {
  name: string;
  filterKey: string;
  profile?: DealerProfile;
  total: number;
  active: number;
  withVehicle: number;
  withCustomer: number;
  dueCount: number;
  bill1: number;
  bill2: number;
  rate1: number;
  rate2: number;
  closingBalance: number;
}

export const DealersView: React.FC<DealersViewProps> = ({
  records,
  dealers,
  ledgerEntries,
  canManageDealers,
  canDeleteDealers,
  hideFinancials = false,
  onOpenDealerDevices,
  onOpenDealerCustomers,
  onOpenDealerLedger,
  onEditDealer,
  onDeleteDealer,
  onAddDealer,
}) => {
  const [query, setQuery] = React.useState('');

  const dealerList = React.useMemo(() => {
    const profileMap = new Map<string, DealerProfile>();
    const names = new Set<string>();

    for (const d of dealers) {
      if (d.name) {
        profileMap.set(d.name.toLowerCase(), d);
        names.add(d.name);
      }
    }
    let hasUnassigned = false;
    for (const r of records) {
      if (r.dealerName) names.add(r.dealerName);
      else hasUnassigned = true;
    }

    const merged: MergedDealerCard[] = [];
    for (const name of names) {
      const profile = profileMap.get(name.toLowerCase());
      const acct = computeDealerAccountStats(name, profile, records, ledgerEntries);
      merged.push({
        name,
        filterKey: name,
        profile,
        total: acct.matchingDevices.length,
        active: acct.matchingDevices.filter((r) => String(r.simStatus || '').toLowerCase() === 'active').length,
        withVehicle: acct.matchingDevices.filter((r) => Boolean(r.vehicleNumber)).length,
        withCustomer: acct.matchingDevices.filter((r) => Boolean(r.customerName)).length,
        dueCount: acct.matchingDevices.filter((r) => String(r.paymentStatus || '').toLowerCase() === 'due').length,
        bill1: acct.bill1Count,
        bill2: acct.bill2Count,
        rate1: acct.rate1,
        rate2: acct.rate2,
        closingBalance: acct.closingBalance,
      });
    }

    if (hasUnassigned) {
      const unassigned = records.filter((r) => !r.dealerName);
      merged.push({
        name: 'Direct / Unassigned',
        filterKey: '__NONE__',
        total: unassigned.length,
        active: unassigned.filter((r) => String(r.simStatus || '').toLowerCase() === 'active').length,
        withVehicle: unassigned.filter((r) => Boolean(r.vehicleNumber)).length,
        withCustomer: unassigned.filter((r) => Boolean(r.customerName)).length,
        dueCount: unassigned.filter((r) => String(r.paymentStatus || '').toLowerCase() === 'due').length,
        bill1: unassigned.filter((r) => r.billTenure === '1').length,
        bill2: unassigned.filter((r) => r.billTenure === '2').length,
        rate1: 0,
        rate2: 0,
        closingBalance: 0,
      });
    }

    const sorted = merged.sort((a, b) => {
      if (a.filterKey === '__NONE__') return 1;
      if (b.filterKey === '__NONE__') return -1;
      return b.total - a.total;
    });

    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.profile?.phone || '').toLowerCase().includes(q) ||
        (d.profile?.city || '').toLowerCase().includes(q)
    );
  }, [records, dealers, ledgerEntries, query]);

  const totalDealers = dealerList.filter((d) => d.filterKey !== '__NONE__').length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-800">
            <Store className="h-5 w-5 text-rose-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Dealers Directory</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{totalDealers} dealers</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dealer, phone, city..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-xs outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {canManageDealers && (
            <button
              type="button"
              onClick={onAddDealer}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Dealer
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {dealerList.map((dealer) => {
          const isRealDealer = dealer.filterKey !== '__NONE__';
          return (
            <div
              key={dealer.filterKey}
              className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs transition hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-slate-700"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {dealer.name}
                    </h3>
                    {(dealer.profile?.phone || dealer.profile?.city) && (
                      <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-slate-500 dark:text-slate-400">
                        {dealer.profile?.phone && (
                          <span className="font-mono-num inline-flex items-center gap-1">
                            <Phone className="h-3 w-3" /> {dealer.profile.phone}
                          </span>
                        )}
                        {dealer.profile?.city && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" /> {dealer.profile.city}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="font-mono-num shrink-0 rounded-lg bg-slate-100 px-2.5 py-1 text-sm font-bold text-slate-900 dark:bg-slate-800 dark:text-white">
                    {dealer.total}
                  </span>
                </div>

                {isRealDealer && !hideFinancials && (
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    <span className="font-mono-num rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      1Y: {dealer.rate1 > 0 ? formatINR(dealer.rate1) : 'Not set'}
                    </span>
                    <span className="font-mono-num rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      2Y: {dealer.rate2 > 0 ? formatINR(dealer.rate2) : 'Not set'}
                    </span>
                    {(dealer.rate1 > 0 || dealer.rate2 > 0 || dealer.closingBalance !== 0) && (
                      <span
                        className={`font-mono-num rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          dealer.closingBalance > 0
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        Bal: {formatINR(dealer.closingBalance)}
                      </span>
                    )}
                  </div>
                )}

                <div
                  className={`mt-3.5 grid gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800 ${
                    hideFinancials ? 'grid-cols-2' : 'grid-cols-3'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                      <span>Active</span>
                    </div>
                    <div className="font-mono-num mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {dealer.active}
                    </div>
                  </div>
                  <div>
                    <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                      <CarFront className="h-3.5 w-3.5 text-indigo-500" />
                      <span>Customers</span>
                    </div>
                    <div className="font-mono-num mt-0.5 font-semibold text-slate-900 dark:text-white">
                      {dealer.withCustomer}
                    </div>
                  </div>
                  {!hideFinancials && (
                    <div>
                      <div className="flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        <Wallet className="h-3.5 w-3.5 text-rose-500" />
                        <span>Due</span>
                      </div>
                      <div
                        className={`font-mono-num mt-0.5 font-semibold ${
                          dealer.dueCount > 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {dealer.dueCount}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                {isRealDealer && canManageDealers && (
                  <button
                    type="button"
                    onClick={() =>
                      onEditDealer({
                        id: dealer.profile?.id,
                        name: dealer.name,
                        phone: dealer.profile?.phone || '',
                        city: dealer.profile?.city || '',
                        rate1Year: dealer.rate1,
                        rate2Year: dealer.rate2,
                        openingBalance: dealer.profile?.openingBalance || 0,
                        notes: dealer.profile?.notes || '',
                      })
                    }
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                    title="Edit dealer & pricing"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}

                {isRealDealer && canDeleteDealers && (
                  <button
                    type="button"
                    onClick={() =>
                      onDeleteDealer({
                        id: dealer.profile?.id,
                        name: dealer.name,
                        count: dealer.total,
                      })
                    }
                    className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-rose-950/40"
                    title="Delete dealer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}

                {isRealDealer && !hideFinancials && (
                  <button
                    type="button"
                    onClick={() => onOpenDealerLedger(dealer.name)}
                    className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <BookOpen className="h-3.5 w-3.5 text-sky-500" />
                    <span>Ledger</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => onOpenDealerCustomers(dealer.filterKey)}
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Users className="h-3.5 w-3.5 text-indigo-500" />
                  <span>Users</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenDealerDevices(dealer.filterKey)}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <span>Devices</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
