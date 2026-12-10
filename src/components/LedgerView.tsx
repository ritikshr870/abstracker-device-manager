import React from 'react';
import {
  IndianRupee,
  Wallet,
  CheckCircle2,
  BookOpen,
  Plus,
  Download,
  Printer,
  Pencil,
  Trash2,
  Search,
  X,
  ArrowLeft,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  DealerLedgerEntry,
  DealerProfile,
  LedgerEntryType,
  LedgerPaymentMode,
  PortalUser,
  SimRecord,
} from '../types/sim';
import {
  computeDealerAccountStats,
  ddmmyyyyToIso,
  exportDealerLedgerExcel,
  formatINR,
  getLocalIsoDate,
  type DealerStatementLine,
} from '../utils/simHelpers';
import { createLedgerEntry, deleteLedgerEntry, makeDealerDocId } from '../services/firestorePortalService';

interface LedgerViewProps {
  records: SimRecord[];
  dealers: DealerProfile[];
  ledgerEntries: DealerLedgerEntry[];
  currentUser: PortalUser;
  canEdit: boolean;
  isAdmin: boolean;
  selectedDealerName: string;
  onSelectDealerName: (name: string) => void;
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
  onDeleteDealer?: (dealer: { id?: string; name: string; count: number }) => void;
  onSaveBulkPricing?: (rate1: number, rate2: number, onlyUnpriced: boolean) => Promise<void>;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

function toLocalYmd(iso?: string): string {
  if (!iso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export const LedgerView: React.FC<LedgerViewProps> = ({
  records,
  dealers,
  ledgerEntries,
  currentUser,
  canEdit,
  isAdmin,
  selectedDealerName,
  onSelectDealerName,
  onEditDealer,
  onDeleteDealer,
  onSaveBulkPricing,
  onToast,
}) => {
  const [search, setSearch] = React.useState('');
  const [fromDate, setFromDate] = React.useState('');
  const [toDate, setToDate] = React.useState('');
  const [entryFilter, setEntryFilter] = React.useState<'all' | 'devices' | 'payments'>('all');

  // Add Payment / Ledger Entry Modal state
  const [entryModalOpen, setEntryModalOpen] = React.useState(false);
  const [entryDealer, setEntryDealer] = React.useState('');
  const [entryType, setEntryType] = React.useState<LedgerEntryType>('PAYMENT_RECEIVED');
  const [entryAmount, setEntryAmount] = React.useState('');
  const [entryDate, setEntryDate] = React.useState(getLocalIsoDate(0));
  const [entryMode, setEntryMode] = React.useState<LedgerPaymentMode>('UPI');
  const [entryRef, setEntryRef] = React.useState('');
  const [entryVehicle, setEntryVehicle] = React.useState('');
  const [entryNotes, setEntryNotes] = React.useState('');
  const [entryBusy, setEntryBusy] = React.useState(false);

  // Quick Global 1Y / 2Y Default Pricing Modal
  const [bulkPriceOpen, setBulkPriceOpen] = React.useState(false);
  const [bulkRate1, setBulkRate1] = React.useState('');
  const [bulkRate2, setBulkRate2] = React.useState('');
  const [bulkOnlyUnpriced, setBulkOnlyUnpriced] = React.useState(true);
  const [bulkBusy, setBulkBusy] = React.useState(false);

  const dealerSummaries = React.useMemo(() => {
    const profileMap = new Map<string, DealerProfile>();
    const names = new Set<string>();

    for (const d of dealers) {
      if (d.name) {
        profileMap.set(d.name.toLowerCase(), d);
        names.add(d.name);
      }
    }
    for (const r of records) {
      if (r.dealerName) names.add(r.dealerName);
    }
    for (const l of ledgerEntries) {
      if (l.dealerName) names.add(l.dealerName);
    }

    return Array.from(names)
      .map((name) => {
        const profile = profileMap.get(name.toLowerCase());
        const stats = computeDealerAccountStats(name, profile, records, ledgerEntries);
        return {
          name,
          profile,
          ...stats,
        };
      })
      .sort((a, b) => b.closingBalance - a.closingBalance || b.matchingDevices.length - a.matchingDevices.length);
  }, [records, dealers, ledgerEntries]);

  const filteredDealers = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dealerSummaries;
    return dealerSummaries.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.profile?.phone || '').toLowerCase().includes(q) ||
        (d.profile?.city || '').toLowerCase().includes(q)
    );
  }, [dealerSummaries, search]);

  const totals = React.useMemo(() => {
    let billed = 0;
    let paid = 0;
    let outstanding = 0;
    let pricedCount = 0;
    for (const d of dealerSummaries) {
      billed += d.totalBilled;
      paid += d.totalPaid;
      if (d.closingBalance > 0) outstanding += d.closingBalance;
      if (d.rate1 > 0 || d.rate2 > 0) pricedCount++;
    }
    return { billed, paid, outstanding, pricedCount, dealerCount: dealerSummaries.length };
  }, [dealerSummaries]);

  const selectedSummary = React.useMemo(
    () =>
      selectedDealerName
        ? dealerSummaries.find((d) => d.name.toLowerCase() === selectedDealerName.toLowerCase()) || null
        : null,
    [dealerSummaries, selectedDealerName]
  );

  // Build chronological account statement for selected dealer
  const statementRows = React.useMemo(() => {
    if (!selectedSummary) return [] as (DealerStatementLine & { sourceEntry?: DealerLedgerEntry })[];

    type RawLine = {
      sortDate: string;
      date: string;
      particulars: string;
      kind: string;
      modeOrRate: string;
      debit: number;
      credit: number;
      isDevice: boolean;
      sourceEntry?: DealerLedgerEntry;
    };

    const raw: RawLine[] = [];

    if (selectedSummary.openingBalance !== 0) {
      raw.push({
        sortDate: '0000-00-00',
        date: 'Opening',
        particulars: 'Opening Balance',
        kind: 'Opening',
        modeOrRate: 'Brought Forward',
        debit: selectedSummary.openingBalance > 0 ? selectedSummary.openingBalance : 0,
        credit: selectedSummary.openingBalance < 0 ? Math.abs(selectedSummary.openingBalance) : 0,
        isDevice: false,
      });
    }

    for (const dev of selectedSummary.matchingDevices) {
      const customAmt = Number(dev.deviceAmount);
      let amt = 0;
      if (dev.deviceAmount !== undefined && dev.deviceAmount !== '' && Number.isFinite(customAmt) && customAmt >= 0) {
        amt = customAmt;
      } else if (dev.billTenure === '1') {
        amt = selectedSummary.rate1;
      } else if (dev.billTenure === '2') {
        amt = selectedSummary.rate2;
      }

      const iso = ddmmyyyyToIso(dev.activation) || toLocalYmd(dev.updatedAt) || '—';
      const labelTarget = [dev.vehicleNumber, dev.customerName, dev.imei ? `IMEI ${dev.imei}` : '']
        .filter(Boolean)
        .join(' · ');

      raw.push({
        sortDate: iso === '—' ? '1900-01-01' : iso,
        date: iso,
        particulars: labelTarget || dev.id,
        kind: dev.billTenure === '1' ? '1-Yr Device' : dev.billTenure === '2' ? '2-Yr Device' : 'Device',
        modeOrRate: dev.billTenure ? `${dev.billTenure} Yr Rate` : 'Standard',
        debit: amt,
        credit: 0,
        isDevice: true,
      });
    }

    for (const entry of selectedSummary.matchingLedger) {
      const isCredit = entry.type === 'PAYMENT_RECEIVED' || entry.type === 'CREDIT_NOTE';
      const kindLabel =
        entry.type === 'PAYMENT_RECEIVED'
          ? 'Payment'
          : entry.type === 'CREDIT_NOTE'
            ? 'Credit Note'
            : entry.type === 'OPENING_BALANCE'
              ? 'Opening Adj'
              : 'Debit Charge';
      raw.push({
        sortDate: entry.date || toLocalYmd(entry.createdAt) || '1900-01-01',
        date: entry.date || toLocalYmd(entry.createdAt),
        particulars: [entry.notes || kindLabel, entry.vehicleOrImei, entry.referenceNo ? `Ref: ${entry.referenceNo}` : '']
          .filter(Boolean)
          .join(' · '),
        kind: kindLabel,
        modeOrRate: entry.paymentMode || 'Cash',
        debit: isCredit ? 0 : entry.amount,
        credit: isCredit ? entry.amount : 0,
        isDevice: false,
        sourceEntry: entry,
      });
    }

    raw.sort((a, b) => a.sortDate.localeCompare(b.sortDate));

    let running = 0;
    const withBalance = raw.map((item) => {
      running += item.debit - item.credit;
      return {
        date: item.date,
        particulars: item.particulars,
        kind: item.kind,
        modeOrRate: item.modeOrRate,
        debit: item.debit,
        credit: item.credit,
        runningBalance: running,
        isDevice: item.isDevice,
        sourceEntry: item.sourceEntry,
      };
    });

    return withBalance.filter((row) => {
      if (entryFilter === 'devices' && !row.isDevice) return false;
      if (entryFilter === 'payments' && row.isDevice) return false;
      if (fromDate && row.date !== 'Opening' && row.date !== '—' && row.date < fromDate) return false;
      if (toDate && row.date !== 'Opening' && row.date !== '—' && row.date > toDate) return false;
      return true;
    });
  }, [selectedSummary, entryFilter, fromDate, toDate]);

  const openNewEntry = (dealerName = '') => {
    setEntryDealer(dealerName || selectedSummary?.name || dealerSummaries[0]?.name || '');
    setEntryType('PAYMENT_RECEIVED');
    setEntryAmount('');
    setEntryDate(getLocalIsoDate(0));
    setEntryMode('UPI');
    setEntryRef('');
    setEntryVehicle('');
    setEntryNotes('');
    setEntryModalOpen(true);
  };

  const handleCreateEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryDealer) return;
    setEntryBusy(true);
    try {
      const prof = dealers.find((d) => d.name.toLowerCase() === entryDealer.toLowerCase());
      await createLedgerEntry(
        {
          dealerId: prof?.id || makeDealerDocId(entryDealer),
          dealerName: entryDealer,
          date: entryDate,
          type: entryType,
          amount: Number(entryAmount),
          paymentMode: entryMode,
          referenceNo: entryRef,
          vehicleOrImei: entryVehicle,
          notes: entryNotes,
        },
        currentUser
      );
      onToast(`Recorded ${formatINR(Number(entryAmount))} for ${entryDealer}`);
      setEntryModalOpen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to add ledger entry', 'err');
    } finally {
      setEntryBusy(false);
    }
  };

  const handleDeleteEntry = async (entry: DealerLedgerEntry) => {
    try {
      await deleteLedgerEntry(entry, currentUser);
      onToast('Ledger entry deleted');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to delete entry', 'err');
    }
  };

  const handleBulkPriceSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveBulkPricing) return;
    setBulkBusy(true);
    try {
      await onSaveBulkPricing(Number(bulkRate1) || 0, Number(bulkRate2) || 0, bulkOnlyUnpriced);
      setBulkPriceOpen(false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to apply rates', 'err');
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Ledger Top Summary Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Billed</span>
            <IndianRupee className="h-4 w-4 text-slate-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {formatINR(totals.billed)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Collected</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatINR(totals.paid)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Outstanding Balance</span>
            <Wallet className="h-4 w-4 text-rose-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {formatINR(totals.outstanding)}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Priced Dealers</span>
            <BookOpen className="h-4 w-4 text-sky-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {totals.pricedCount} / {totals.dealerCount}
          </div>
        </div>
      </div>

      {/* Main Workspace: All Dealer Accounts OR Individual Dealer Statement */}
      {!selectedSummary ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Dealer Pricing &amp; Account Balances
            </h2>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-56">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search dealer..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              {canEdit && onSaveBulkPricing && (
                <button
                  type="button"
                  onClick={() => setBulkPriceOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5 text-sky-500" />
                  <span>Set 1Y / 2Y Default Price</span>
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => openNewEntry()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Record Payment</span>
                </button>
              )}
            </div>
          </div>

          {/* Mobile Dealer Ledger Cards (< md) */}
          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800/80">
            {filteredDealers.map((d) => (
              <div
                key={`mdlr-${d.name}`}
                onClick={() => onSelectDealerName(d.name)}
                className="space-y-2.5 p-4 active:bg-slate-50 dark:active:bg-slate-800/40"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-slate-900 dark:text-white">{d.name}</div>
                    {(d.profile?.phone || d.profile?.city) && (
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {[d.profile.phone, d.profile.city].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-mono-num rounded-full px-2.5 py-0.5 text-xs font-bold ${
                      d.closingBalance > 0
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : d.closingBalance < 0
                          ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    {formatINR(d.closingBalance)}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px] dark:bg-slate-800/60">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">1Y Rate: </span>
                    <strong className="font-mono-num text-slate-800 dark:text-white">
                      {d.rate1 > 0 ? formatINR(d.rate1) : '—'}
                    </strong>
                    <span className="text-slate-400"> ({d.bill1Count})</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">2Y Rate: </span>
                    <strong className="font-mono-num text-slate-800 dark:text-white">
                      {d.rate2 > 0 ? formatINR(d.rate2) : '—'}
                    </strong>
                    <span className="text-slate-400"> ({d.bill2Count})</span>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Billed: </span>
                    <strong className="font-mono-num text-slate-800 dark:text-white">
                      {formatINR(d.totalBilled)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Paid: </span>
                    <strong className="font-mono-num text-emerald-600 dark:text-emerald-400">
                      {formatINR(d.totalPaid)}
                    </strong>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  {canEdit && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          onEditDealer({
                            id: d.profile?.id,
                            name: d.name,
                            phone: d.profile?.phone || '',
                            city: d.profile?.city || '',
                            rate1Year: d.rate1,
                            rate2Year: d.rate2,
                            openingBalance: d.openingBalance,
                            notes: d.profile?.notes || '',
                          })
                        }
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                      >
                        Set Price
                      </button>
                      <button
                        type="button"
                        onClick={() => openNewEntry(d.name)}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-semibold text-white"
                      >
                        + Payment
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => onSelectDealerName(d.name)}
                    className="flex-1 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white dark:bg-slate-800"
                  >
                    Open Khata
                  </button>
                  {isAdmin && onDeleteDealer && (
                    <button
                      type="button"
                      onClick={() =>
                        onDeleteDealer({
                          id: d.profile?.id,
                          name: d.name,
                          count: d.matchingDevices.length,
                        })
                      }
                      className="rounded-lg border border-slate-200 p-1.5 text-rose-600 dark:border-slate-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="table-scroll-area hidden overflow-x-auto md:block">
            <table className="w-full min-w-[920px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <th className="px-4 py-3">Dealer</th>
                  <th className="px-4 py-3">1-Year Rate</th>
                  <th className="px-4 py-3">2-Year Rate</th>
                  <th className="px-4 py-3 text-right">Total Billed</th>
                  <th className="px-4 py-3 text-right">Collected</th>
                  <th className="px-4 py-3 text-right">Net Balance</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredDealers.map((d) => (
                  <tr
                    key={d.name}
                    onClick={() => onSelectDealerName(d.name)}
                    className="cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900 dark:text-white">{d.name}</div>
                      {(d.profile?.phone || d.profile?.city) && (
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {[d.profile.phone, d.profile.city].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                        {d.rate1 > 0 ? formatINR(d.rate1) : '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {d.bill1Count} devices
                      </div>
                    </td>

                    <td className="px-4 py-3">
                      <div className="font-mono-num font-semibold text-slate-800 dark:text-slate-200">
                        {d.rate2 > 0 ? formatINR(d.rate2) : '—'}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {d.bill2Count} devices
                      </div>
                    </td>

                    <td className="font-mono-num px-4 py-3 text-right font-semibold text-slate-900 dark:text-white">
                      {formatINR(d.totalBilled)}
                    </td>

                    <td className="font-mono-num px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatINR(d.totalPaid)}
                    </td>

                    <td className="px-4 py-3 text-right">
                      <span
                        className={`font-mono-num inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                          d.closingBalance > 0
                            ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                            : d.closingBalance < 0
                              ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300'
                              : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        }`}
                      >
                        {formatINR(d.closingBalance)}
                      </span>
                    </td>

                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <div className="inline-flex items-center gap-1.5">
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                onEditDealer({
                                  id: d.profile?.id,
                                  name: d.name,
                                  phone: d.profile?.phone || '',
                                  city: d.profile?.city || '',
                                  rate1Year: d.rate1,
                                  rate2Year: d.rate2,
                                  openingBalance: d.openingBalance,
                                  notes: d.profile?.notes || '',
                                })
                              }
                              className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                            >
                              Set Price
                            </button>
                            <button
                              type="button"
                              onClick={() => openNewEntry(d.name)}
                              className="rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                            >
                              + Payment
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectDealerName(d.name)}
                          className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700"
                        >
                          Khata
                        </button>
                        {isAdmin && onDeleteDealer && (
                          <button
                            type="button"
                            onClick={() =>
                              onDeleteDealer({
                                id: d.profile?.id,
                                name: d.name,
                                count: d.matchingDevices.length,
                              })
                            }
                            className="rounded-lg border border-slate-200 p-1 text-slate-400 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700"
                            title="Delete dealer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Individual Dealer Khata / Account Statement */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onSelectDealerName('')}
                className="rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={selectedSummary.name}
                    onChange={(e) => onSelectDealerName(e.target.value)}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm font-bold text-slate-900 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    {dealerSummaries.map((d) => (
                      <option key={d.name} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                  <span className="font-mono-num rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    1Y: {formatINR(selectedSummary.rate1)}
                  </span>
                  <span className="font-mono-num rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    2Y: {formatINR(selectedSummary.rate2)}
                  </span>
                  <span
                    className={`font-mono-num rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      selectedSummary.closingBalance > 0
                        ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    }`}
                  >
                    Balance: {formatINR(selectedSummary.closingBalance)}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 no-print">
              {canEdit && (
                <button
                  type="button"
                  onClick={() =>
                    onEditDealer({
                      id: selectedSummary.profile?.id,
                      name: selectedSummary.name,
                      phone: selectedSummary.profile?.phone || '',
                      city: selectedSummary.profile?.city || '',
                      rate1Year: selectedSummary.rate1,
                      rate2Year: selectedSummary.rate2,
                      openingBalance: selectedSummary.openingBalance,
                      notes: selectedSummary.profile?.notes || '',
                    })
                  }
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                >
                  <Pencil className="h-3.5 w-3.5" /> Set 1Y / 2Y Price
                </button>
              )}

              {canEdit && (
                <button
                  type="button"
                  onClick={() => openNewEntry(selectedSummary.name)}
                  className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Payment / Entry
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  exportDealerLedgerExcel(
                    selectedSummary.name,
                    statementRows,
                    `ledger-${selectedSummary.name.replace(/\s+/g, '-').toLowerCase()}.xlsx`
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" /> Excel
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Printer className="h-3.5 w-3.5" /> Print
              </button>
            </div>
          </div>

          {/* Statement Filters */}
          <div className="flex flex-wrap items-center gap-2.5 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 no-print">
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'All Entries' },
                  { id: 'devices', label: 'Device Billings' },
                  { id: 'payments', label: 'Payments & Adjustments' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setEntryFilter(tab.id)}
                  className={`rounded-lg px-3 py-1.5 ${
                    entryFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="font-mono-num rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="font-mono-num rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            {(fromDate || toDate || entryFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  setEntryFilter('all');
                }}
                className="text-xs font-semibold text-rose-600 hover:underline"
              >
                Reset
              </button>
            )}
          </div>

          {/* Statement Table */}
          <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            {/* Mobile Statement Cards */}
            <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800/80">
              {statementRows.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                  No ledger transactions found.
                </div>
              ) : (
                statementRows.map((row, idx) => (
                  <div key={`mstmt-${idx}`} className="space-y-1.5 p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] text-slate-500">{row.date}</span>
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                          row.credit > 0
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {row.kind}
                      </span>
                    </div>
                    <div className="font-semibold text-slate-900 dark:text-white">{row.particulars}</div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-slate-500">{row.modeOrRate}</span>
                      <div className="flex items-center gap-3 font-mono-num">
                        {row.debit > 0 && (
                          <span className="font-semibold text-rose-600 dark:text-rose-400">
                            +{formatINR(row.debit)}
                          </span>
                        )}
                        {row.credit > 0 && (
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            -{formatINR(row.credit)}
                          </span>
                        )}
                        <span className="font-bold text-slate-900 dark:text-white">
                          Bal {formatINR(row.runningBalance)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="table-scroll-area hidden overflow-x-auto md:block">
              <table className="w-full min-w-[820px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Particulars</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Rate / Mode</th>
                    <th className="px-4 py-3 text-right">Debit (+)</th>
                    <th className="px-4 py-3 text-right">Credit (-)</th>
                    <th className="px-4 py-3 text-right">Balance</th>
                    {isAdmin && <th className="px-3 py-3 text-right no-print">Del</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {statementRows.length === 0 ? (
                    <tr>
                      <td colSpan={isAdmin ? 8 : 7} className="py-12 text-center text-slate-500 dark:text-slate-400">
                        No ledger transactions found.
                      </td>
                    </tr>
                  ) : (
                    statementRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-slate-600 dark:text-slate-300">
                          {row.date}
                        </td>
                        <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-white">
                          {row.particulars}
                        </td>
                        <td className="px-4 py-2.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              row.credit > 0
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {row.kind}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-500 dark:text-slate-400">
                          {row.modeOrRate}
                        </td>
                        <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right font-semibold text-rose-600 dark:text-rose-400">
                          {row.debit > 0 ? formatINR(row.debit) : '—'}
                        </td>
                        <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {row.credit > 0 ? formatINR(row.credit) : '—'}
                        </td>
                        <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right font-bold text-slate-900 dark:text-white">
                          {formatINR(row.runningBalance)}
                        </td>
                        {isAdmin && (
                          <td className="px-3 py-2.5 text-right no-print">
                            {row.sourceEntry && (
                              <button
                                type="button"
                                onClick={() => void handleDeleteEntry(row.sourceEntry!)}
                                className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                                title="Delete entry"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Record Payment / Ledger Entry Modal */}
      {entryModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setEntryModalOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Record Dealer Ledger Entry
              </h3>
              <button
                type="button"
                onClick={() => setEntryModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateEntry} className="mt-4 space-y-3.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Dealer *
                </label>
                <select
                  required
                  value={entryDealer}
                  onChange={(e) => setEntryDealer(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {dealerSummaries.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.name} (Bal: {formatINR(d.closingBalance)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Entry Type *
                  </label>
                  <select
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as LedgerEntryType)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="PAYMENT_RECEIVED">Payment Received (-)</option>
                    <option value="CREDIT_NOTE">Credit / Discount (-)</option>
                    <option value="DEBIT_CHARGE">Debit / Charge (+)</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Amount (₹) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={entryAmount}
                    onChange={(e) => setEntryAmount(e.target.value)}
                    placeholder="e.g. 5000"
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Date
                  </label>
                  <input
                    type="date"
                    required
                    value={entryDate}
                    onChange={(e) => setEntryDate(e.target.value)}
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Payment Mode
                  </label>
                  <select
                    value={entryMode}
                    onChange={(e) => setEntryMode(e.target.value as LedgerPaymentMode)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="UPI">UPI</option>
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="Cheque">Cheque</option>
                    <option value="Adjustment">Adjustment</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Ref / UTR No
                  </label>
                  <input
                    type="text"
                    value={entryRef}
                    onChange={(e) => setEntryRef(e.target.value)}
                    placeholder="Optional"
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Vehicle / IMEI
                  </label>
                  <input
                    type="text"
                    value={entryVehicle}
                    onChange={(e) => setEntryVehicle(e.target.value.toUpperCase())}
                    placeholder="Optional"
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Remarks
                </label>
                <input
                  type="text"
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  placeholder="Optional note"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEntryModalOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={entryBusy}
                  className="rounded-xl bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {entryBusy ? 'Saving...' : 'Save Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Set Default 1Y / 2Y Pricing Across Dealers Modal */}
      {bulkPriceOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setBulkPriceOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Set Default 1Y / 2Y Pricing
              </h3>
              <button
                type="button"
                onClick={() => setBulkPriceOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleBulkPriceSubmit} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    1-Year Rate (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={bulkRate1}
                    onChange={(e) => setBulkRate1(e.target.value)}
                    placeholder="e.g. 2500"
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    2-Year Rate (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={bulkRate2}
                    onChange={(e) => setBulkRate2(e.target.value)}
                    placeholder="e.g. 3800"
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-bold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={bulkOnlyUnpriced}
                  onChange={(e) => setBulkOnlyUnpriced(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-sky-600"
                />
                <span>Only dealers with ₹0 pricing</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkPriceOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={bulkBusy}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600"
                >
                  {bulkBusy ? 'Applying...' : 'Apply Rates'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
