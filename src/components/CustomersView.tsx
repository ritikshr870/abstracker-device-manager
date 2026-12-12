import React from 'react';
import {
  User,
  Search,
  Plus,
  Pencil,
  Trash2,
  Eye,
  Phone,
  CarFront,
  Store,
  Copy,
  Check,
  X,
} from 'lucide-react';
import type { SimRecord } from '../types/sim';
import { StatusBadge, PaymentBadge, VahanTagBadge } from './Badges';

interface CustomersViewProps {
  records: SimRecord[];
  dealerFilter: string;
  onDealerFilterChange: (dealer: string) => void;
  dealerSuggestions: string[];
  canEdit: boolean;
  canDelete: boolean;
  hideFinancials?: boolean;
  onAddCustomer: (presetDealer?: string) => void;
  onView: (record: SimRecord) => void;
  onEdit: (record: SimRecord) => void;
  onDelete: (record: SimRecord) => void;
}

export const CustomersView: React.FC<CustomersViewProps> = ({
  records,
  dealerFilter,
  onDealerFilterChange,
  dealerSuggestions,
  canEdit,
  canDelete,
  hideFinancials = false,
  onAddCustomer,
  onView,
  onEdit,
  onDelete,
}) => {
  const [search, setSearch] = React.useState('');
  const [page, setPage] = React.useState(1);
  const [copiedId, setCopiedId] = React.useState<string | null>(null);
  const pageSize = 25;

  const customerRecords = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = records.filter((r) => {
      const hasCustomerOrVehicle = Boolean(
        r.customerName || r.mobileNumber || r.vehicleNumber
      );
      if (!hasCustomerOrVehicle) return false;
      if (dealerFilter === '__NONE__' && r.dealerName !== '') return false;
      if (
        dealerFilter &&
        dealerFilter !== '__NONE__' &&
        (r.dealerName || '').toLowerCase() !== dealerFilter.toLowerCase()
      ) {
        return false;
      }
      if (q) {
        const hay = `${r.customerName} ${r.mobileNumber} ${r.customerAddress || ''} ${r.vehicleNumber} ${r.vahanTagStatus || ''} ${!hideFinancials && r.vahanTagCharge ? r.vahanTagCharge : ''} ${r.dealerName} ${r.imei}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    return list.sort((a, b) =>
      (a.customerName || a.vehicleNumber || '').localeCompare(
        b.customerName || b.vehicleNumber || '',
        undefined,
        { sensitivity: 'base' }
      )
    );
  }, [records, dealerFilter, search]);

  const totalPages = Math.max(1, Math.ceil(customerRecords.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visible = customerRecords.slice((safePage - 1) * pageSize, safePage * pageSize);

  const copyPhone = (e: React.MouseEvent, phone: string, id: string) => {
    e.stopPropagation();
    if (!phone) return;
    navigator.clipboard.writeText(phone);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1200);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-800">
            <User className="h-5 w-5 text-sky-400" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Customers &amp; End-Users
            </h2>
            <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
              {customerRecords.length} customers
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-56 sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search customer, phone, vehicle..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-7 pl-8 text-xs outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute top-1/2 right-2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <select
            value={dealerFilter}
            onChange={(e) => {
              onDealerFilterChange(e.target.value);
              setPage(1);
            }}
            className="max-w-[180px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
          >
            <option value="">All Dealers</option>
            {dealerSuggestions.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
            <option value="__NONE__">Unassigned Dealer</option>
          </select>

          {canEdit && (
            <button
              type="button"
              onClick={() => onAddCustomer(dealerFilter && dealerFilter !== '__NONE__' ? dealerFilter : undefined)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              <Plus className="h-3.5 w-3.5" /> Add Customer
            </button>
          )}
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        {/* Mobile Cards (< md) */}
        <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800/80">
          {visible.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
              No customers match your filter.
            </div>
          ) : (
            visible.map((r) => (
              <div
                key={`cmob-${r.id}`}
                onClick={() => onView(r)}
                className="space-y-2 p-3.5 active:bg-slate-50 dark:active:bg-slate-800/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {r.customerName || 'Owner Pending'}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs">
                      {r.mobileNumber && (
                        <a
                          href={`tel:${r.mobileNumber}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-mono-num inline-flex items-center gap-1 font-medium text-sky-600 dark:text-sky-400"
                        >
                          <Phone className="h-3 w-3" /> {r.mobileNumber}
                        </a>
                      )}
                      {r.vehicleNumber && (
                        <span className="font-mono-num rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                          {r.vehicleNumber}
                        </span>
                      )}
                      <VahanTagBadge
                        status={r.vahanTagStatus}
                        charge={!hideFinancials ? r.vahanTagCharge : undefined}
                        compact
                      />
                    </div>
                  </div>
                  <StatusBadge status={r.simStatus} />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {r.dealerName && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        <Store className="h-3 w-3" /> {r.dealerName}
                      </span>
                    )}
                    {!hideFinancials && <PaymentBadge status={r.paymentStatus} />}
                  </div>

                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => onView(r)}
                      className="rounded-lg border border-slate-200 p-1.5 text-slate-600 dark:border-slate-700 dark:text-slate-300"
                    >
                      <Eye className="h-3.5 w-3.5" />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => onEdit(r)}
                        className="rounded-lg border border-slate-200 p-1.5 text-sky-600 dark:border-slate-700 dark:text-sky-400"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => onDelete(r)}
                        className="rounded-lg border border-slate-200 p-1.5 text-rose-600 dark:border-slate-700 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        <div className="table-scroll-area hidden overflow-x-auto md:block">
          <table className="w-full min-w-[860px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <th className="px-4 py-3">Customer &amp; Phone</th>
                <th className="px-4 py-3">Vehicle</th>
                <th className="px-4 py-3">Dealer</th>
                <th className="px-4 py-3">IMEI &amp; SIM</th>
                <th className="px-4 py-3">Status</th>
                {!hideFinancials && <th className="px-4 py-3">Payment</th>}
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {visible.length === 0 ? (
                <tr>
                  <td
                    colSpan={hideFinancials ? 6 : 7}
                    className="py-12 text-center text-slate-500 dark:text-slate-400"
                  >
                    No customers match your filter.
                  </td>
                </tr>
              ) : (
                visible.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => onView(r)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-semibold text-slate-900 dark:text-white">
                        {r.customerName || 'Owner Pending'}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        {r.mobileNumber ? (
                          <>
                            <a
                              href={`tel:${r.mobileNumber}`}
                              onClick={(e) => e.stopPropagation()}
                              className="font-mono-num inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                            >
                              <Phone className="h-3 w-3" /> {r.mobileNumber}
                            </a>
                            <button
                              type="button"
                              onClick={(e) => copyPhone(e, r.mobileNumber, r.id)}
                              className="text-slate-400 hover:text-slate-700"
                            >
                              {copiedId === r.id ? (
                                <Check className="h-3 w-3 text-emerald-500" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </>
                        ) : (
                          <span className="text-[11px] text-slate-400">No phone</span>
                        )}
                        {r.customerAddress && (
                          <span className="text-[11px] text-slate-400">· {r.customerAddress}</span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-2.5">
                      <div className="font-mono-num inline-flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                        <CarFront className="h-3.5 w-3.5 text-slate-400" />
                        {r.vehicleNumber || '—'}
                      </div>
                      {(r.vehicleType || r.vahanTagStatus || (!hideFinancials && Number(r.vahanTagCharge) > 0)) && (
                        <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                          {r.vehicleType && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              {r.vehicleType}
                            </span>
                          )}
                          <VahanTagBadge
                            status={r.vahanTagStatus}
                            charge={!hideFinancials ? r.vahanTagCharge : undefined}
                            compact
                          />
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                      {r.dealerName ? (
                        <button
                          type="button"
                          onClick={() => onDealerFilterChange(r.dealerName)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Store className="h-3 w-3 text-slate-400" />
                          {r.dealerName}
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                      {r.dealerPhone && (
                        <div className="font-mono-num mt-0.5 text-[11px] text-slate-400">
                          {r.dealerPhone}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-2.5">
                      <div className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
                        {r.imei || 'IMEI Pending'}
                      </div>
                      {r.billTenure && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {r.billTenure} Year Plan
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-2.5">
                      <StatusBadge status={r.simStatus} />
                    </td>

                    {!hideFinancials && (
                      <td className="px-4 py-2.5">
                        <PaymentBadge status={r.paymentStatus} />
                      </td>
                    )}

                    <td className="px-4 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onView(r)}
                          title="View Details"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(r)}
                            title="Edit Customer & Device"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700 dark:text-slate-400 dark:hover:bg-sky-950/60"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDelete(r)}
                            title="Delete Customer Record"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <span className="font-mono-num">
            Page {safePage} of {totalPages} ({customerRecords.length})
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Prev
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
