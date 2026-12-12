import React from 'react';
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Copy,
  Check,
  Eye,
  Pencil,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Phone,
} from 'lucide-react';
import type { SimRecord, SortField, SortDirection } from '../types/sim';
import { ProviderBadge, StatusBadge, BillBadge, PaymentBadge, ExpiryPill, VahanTagBadge } from './Badges';

interface SimTableProps {
  records: SimRecord[];
  totalFiltered: number;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAllVisible: () => void;
  sortField: SortField;
  sortDirection: SortDirection;
  onSort: (field: SortField) => void;
  onView: (record: SimRecord) => void;
  onEdit: (record: SimRecord) => void;
  onDelete: (record: SimRecord) => void;
  onFilterByDealer: (dealerName: string) => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  canEdit?: boolean;
  canDelete?: boolean;
  hideFinancials?: boolean;
}

const PAGE_SIZE_OPTIONS = [25, 50, 100, 250];

export const SimTable: React.FC<SimTableProps> = ({
  records,
  totalFiltered,
  selectedIds,
  onToggleSelect,
  onToggleSelectAllVisible,
  sortField,
  sortDirection,
  onSort,
  onView,
  onEdit,
  onDelete,
  onFilterByDealer,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  canEdit = true,
  canDelete = true,
  hideFinancials = false,
}) => {
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);

  const copyValue = (e: React.MouseEvent, text: string, key: string) => {
    e.stopPropagation();
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1200);
  };

  const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
  const allVisibleSelected = records.length > 0 && records.every((r) => selectedIds.has(r.id));

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) return <ArrowUpDown className="h-3 w-3 text-slate-400" />;
    return sortDirection === 'asc' ? (
      <ArrowUp className="h-3 w-3 text-rose-600 dark:text-rose-400" />
    ) : (
      <ArrowDown className="h-3 w-3 text-rose-600 dark:text-rose-400" />
    );
  };

  const SortHeader: React.FC<{ field: SortField; label: string }> = ({ field, label }) => (
    <button
      type="button"
      onClick={() => onSort(field)}
      className="inline-flex items-center gap-1 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
    >
      <span>{label}</span>
      {renderSortIcon(field)}
    </button>
  );

  const startNum = totalFiltered === 0 ? 0 : (page - 1) * pageSize + 1;
  const endNum = Math.min(totalFiltered, page * pageSize);

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      {/* Mobile Card List (< md) */}
      <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800/80">
        {records.length === 0 ? (
          <div className="px-4 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
            No devices match your current search or filter criteria.
          </div>
        ) : (
          records.map((r) => {
            const isSelected = selectedIds.has(r.id);
            return (
              <div
                key={`mob-${r.id}`}
                onClick={() => onView(r)}
                className={`space-y-2.5 p-3.5 transition ${
                  isSelected ? 'bg-rose-50/60 dark:bg-rose-950/20' : 'active:bg-slate-50 dark:active:bg-slate-800/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <div className="pt-0.5" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(r.id)}
                        aria-label={`Select ${r.customerName || r.imei}`}
                        className="h-4 w-4 rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                        {r.customerName || (r.vehicleNumber ? 'Owner Pending' : 'Unassigned Stock')}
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
                          <span className="font-mono-num rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[11px] font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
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
                  </div>
                  <StatusBadge status={r.simStatus} />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 pl-6.5">
                  <ProviderBadge provider={r.esim} />
                  <BillBadge billTenure={r.billTenure} billNetwork={r.billNetwork} />
                  {!hideFinancials && <PaymentBadge status={r.paymentStatus} />}
                  {r.dealerName && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFilterByDealer(r.dealerName);
                      }}
                      className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {r.dealerName}
                    </button>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pl-6.5 text-[11px]">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-slate-600 dark:text-slate-300">
                      <span className="font-mono-num font-semibold">{r.imei || 'IMEI Pending'}</span>
                      {r.imei && (
                        <button
                          type="button"
                          onClick={(e) => copyValue(e, r.imei, `m-imei-${r.id}`)}
                          className="p-0.5 text-slate-400"
                        >
                          {copiedKey === `m-imei-${r.id}` ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                    <ExpiryPill activation={r.activation} expiry={r.expiry} />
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
            );
          })
        )}
      </div>

      {/* Desktop Data Table (>= md) */}
      <div className="table-scroll-area hidden overflow-x-auto md:block">
        <table className="w-full min-w-[1060px] border-collapse text-left">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-800/60">
              <th className="w-10 px-3 py-3 text-center">
                <input
                  type="checkbox"
                  checked={allVisibleSelected}
                  onChange={onToggleSelectAllVisible}
                  aria-label="Select visible rows"
                  className="h-4 w-4 cursor-pointer rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                />
              </th>
              <th className="px-3 py-3">
                <SortHeader field="customerName" label="Customer & Phone" />
              </th>
              <th className="px-3 py-3">
                <SortHeader field="vehicleNumber" label="Vehicle" />
              </th>
              <th className="px-3 py-3">
                <SortHeader field="imei" label="IMEI & Vahan" />
              </th>
              <th className="px-3 py-3">
                <SortHeader field="dealerName" label="Dealer" />
              </th>
              <th className="px-3 py-3">
                <SortHeader field="esim" label="Provider & Status" />
              </th>
              <th className="px-3 py-3">
                <SortHeader field="expiry" label="Activation & Expiry" />
              </th>
              <th className="px-3 py-3">
                <SortHeader field="billTenure" label="Plan & Validity" />
              </th>
              {!hideFinancials && (
                <th className="px-3 py-3">
                  <SortHeader field="paymentStatus" label="Payment" />
                </th>
              )}
              <th className="px-3 py-3 text-right text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Actions
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 text-sm dark:divide-slate-800/80">
            {records.length === 0 ? (
              <tr>
                <td colSpan={hideFinancials ? 9 : 10} className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
                  No devices match your current search or filter criteria.
                </td>
              </tr>
            ) : (
              records.map((r) => {
                const isSelected = selectedIds.has(r.id);
                return (
                  <tr
                    key={r.id}
                    onClick={() => onView(r)}
                    className={`cursor-pointer ${
                      isSelected
                        ? 'bg-rose-50/60 dark:bg-rose-950/20'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <td className="px-3 py-2.5 text-center" onClick={(e) => e.stopPropagation()}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => onToggleSelect(r.id)}
                        aria-label={`Select ${r.customerName || r.imei}`}
                        className="h-4 w-4 cursor-pointer rounded border-slate-300 text-rose-600 focus:ring-rose-500"
                      />
                    </td>

                    <td className="px-3 py-2.5">
                      <div className="max-w-[200px]">
                        {r.customerName ? (
                          <div className="truncate font-semibold text-slate-900 dark:text-slate-100" title={r.customerName}>
                            {r.customerName}
                          </div>
                        ) : (
                          <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                            {r.vehicleNumber ? 'Owner Pending' : 'Unassigned Stock'}
                          </span>
                        )}
                        {r.mobileNumber && (
                          <div className="mt-0.5 flex items-center gap-1 text-xs text-slate-500 dark:text-slate-400">
                            <Phone className="h-3 w-3 shrink-0 text-slate-400" />
                            <span className="font-mono-num">{r.mobileNumber}</span>
                            <button
                              type="button"
                              onClick={(e) => copyValue(e, r.mobileNumber, `mob-${r.id}`)}
                              title="Copy phone number"
                              className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-700 dark:hover:text-slate-200"
                            >
                              {copiedKey === `mob-${r.id}` ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.vehicleNumber || r.vahanTagStatus || (!hideFinancials && Number(r.vahanTagCharge) > 0) ? (
                        <div>
                          {r.vehicleNumber ? (
                            <div className="flex items-center gap-1">
                              <span className="font-mono-num inline-flex items-center rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-xs font-semibold text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                {r.vehicleNumber}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => copyValue(e, r.vehicleNumber, `veh-${r.id}`)}
                                title="Copy vehicle number"
                                className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                {copiedKey === `veh-${r.id}` ? (
                                  <Check className="h-3 w-3 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3 w-3" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400 dark:text-slate-600">—</span>
                          )}
                          {(r.vehicleType || r.vahanTagStatus || (!hideFinancials && Number(r.vahanTagCharge) > 0)) && (
                            <div className="mt-1 flex flex-wrap items-center gap-1.5">
                              {r.vehicleType && (
                                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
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
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-600">—</span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.imei ? (
                        <div>
                          <div className="flex items-center gap-1">
                            <span className="font-mono-num text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {r.imei}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => copyValue(e, r.imei, `imei-${r.id}`)}
                              title="Copy IMEI"
                              className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                            >
                              {copiedKey === `imei-${r.id}` ? (
                                <Check className="h-3 w-3 text-emerald-600" />
                              ) : (
                                <Copy className="h-3 w-3" />
                              )}
                            </button>
                          </div>
                          {r.vahanSrNo && (
                            <div className="font-mono-num mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                              {r.vahanSrNo}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                          IMEI Pending
                        </span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      {r.dealerName ? (
                        <button
                          type="button"
                          onClick={() => onFilterByDealer(r.dealerName)}
                          title={`Filter devices by ${r.dealerName}`}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
                        >
                          {r.dealerName}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400 dark:text-slate-600">—</span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <ProviderBadge provider={r.esim} />
                        <StatusBadge status={r.simStatus} />
                      </div>
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      {r.activation || r.expiry ? (
                        <div>
                          <div className="font-mono-num text-xs text-slate-700 dark:text-slate-300">
                            {r.activation || '—'} → {r.expiry || '—'}
                          </div>
                          <ExpiryPill activation={r.activation} expiry={r.expiry} />
                        </div>
                      ) : (
                        <ExpiryPill activation="" expiry="" />
                      )}
                    </td>

                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <BillBadge billTenure={r.billTenure} billNetwork={r.billNetwork} />
                        {r.tenure && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400">{r.tenure}</span>
                        )}
                      </div>
                    </td>

                    {!hideFinancials && (
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <PaymentBadge status={r.paymentStatus} />
                      </td>
                    )}

                    <td className="px-3 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onView(r)}
                          title="View Details"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(r)}
                            title="Edit Device & Customer"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-sky-50 hover:text-sky-700 dark:text-slate-400 dark:hover:bg-sky-950/60 dark:hover:text-sky-300"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => onDelete(r)}
                            title="Delete Record"
                            className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="flex items-center gap-3">
          <span>
            Showing <strong className="font-mono-num text-slate-900 dark:text-white">{startNum}</strong>–
            <strong className="font-mono-num text-slate-900 dark:text-white">{endNum}</strong> of{' '}
            <strong className="font-mono-num text-slate-900 dark:text-white">{totalFiltered}</strong> records
          </span>
          <label className="inline-flex items-center gap-1.5">
            <span>Rows:</span>
            <select
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              {PAGE_SIZE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt} / page
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <ChevronLeft className="h-3.5 w-3.5" /> Prev
          </button>
          <span className="font-mono-num px-2 font-medium text-slate-700 dark:text-slate-300">
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            Next <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};
