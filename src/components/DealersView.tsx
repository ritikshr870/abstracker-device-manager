import React from 'react';
import { Store, Search, ArrowRight, Wallet, CarFront, CheckCircle2 } from 'lucide-react';
import type { SimRecord } from '../types/sim';

interface DealersViewProps {
  records: SimRecord[];
  onOpenDealerDevices: (dealerName: string) => void;
}

interface DealerStats {
  name: string;
  filterKey: string;
  total: number;
  active: number;
  withVehicle: number;
  withCustomer: number;
  dueCount: number;
  bill1: number;
  bill2: number;
}

export const DealersView: React.FC<DealersViewProps> = ({ records, onOpenDealerDevices }) => {
  const [query, setQuery] = React.useState('');

  const dealerList = React.useMemo(() => {
    const map = new Map<string, DealerStats>();
    for (const r of records) {
      const hasDealer = Boolean(r.dealerName);
      const key = hasDealer ? r.dealerName : '__NONE__';
      const label = hasDealer ? r.dealerName : 'Direct / No Dealer Assigned';
      let item = map.get(key);
      if (!item) {
        item = {
          name: label,
          filterKey: key,
          total: 0,
          active: 0,
          withVehicle: 0,
          withCustomer: 0,
          dueCount: 0,
          bill1: 0,
          bill2: 0,
        };
        map.set(key, item);
      }
      item.total++;
      if (r.simStatus.toLowerCase() === 'active') item.active++;
      if (r.vehicleNumber) item.withVehicle++;
      if (r.customerName) item.withCustomer++;
      if (r.paymentStatus.toLowerCase() === 'due') item.dueCount++;
      if (r.billTenure === '1') item.bill1++;
      if (r.billTenure === '2') item.bill2++;
    }

    const sorted = Array.from(map.values()).sort((a, b) => {
      if (a.filterKey === '__NONE__') return 1;
      if (b.filterKey === '__NONE__') return -1;
      return b.total - a.total;
    });

    const q = query.trim().toLowerCase();
    if (!q) return sorted;
    return sorted.filter((d) => d.name.toLowerCase().includes(q));
  }, [records, query]);

  const totalDealers = dealerList.filter((d) => d.filterKey !== '__NONE__').length;
  const totalFittedByDealers = dealerList
    .filter((d) => d.filterKey !== '__NONE__')
    .reduce((sum, d) => sum + d.total, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-slate-800">
            <Store className="h-5 w-5 text-rose-400" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-white">
              Dealers &amp; Installation Partners
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {totalDealers} named dealers managing {totalFittedByDealers} fitted devices
            </p>
          </div>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dealer name..."
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-3 pl-9 text-sm outline-none focus:border-rose-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {dealerList.map((dealer) => (
          <div
            key={dealer.filterKey}
            className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{dealer.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {dealer.withCustomer} customers · {dealer.bill1} (1Yr) / {dealer.bill2} (2Yr)
                  </p>
                </div>
                <span className="font-mono-num rounded-lg bg-slate-100 px-2.5 py-1 text-sm font-bold text-slate-900 dark:bg-slate-800 dark:text-white">
                  {dealer.total}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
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
                    <span>Vehicles</span>
                  </div>
                  <div className="font-mono-num mt-0.5 font-semibold text-slate-900 dark:text-white">
                    {dealer.withVehicle}
                  </div>
                </div>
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
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenDealerDevices(dealer.filterKey)}
              className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <span>View {dealer.total} Devices</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};
