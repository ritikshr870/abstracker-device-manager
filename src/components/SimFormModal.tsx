import React from 'react';
import { X, Calendar, CheckCircle2, AlertCircle } from 'lucide-react';
import type { DealerProfile, PortalUser, SimRecord } from '../types/sim';
import {
  addYearsDDMMYYYY,
  computeTenure,
  ddmmyyyyToIso,
  getTodayDDMMYYYY,
  isoToDdmmyyyy,
  isValidImeiLuhn,
  VAHAN_TAG_OPTIONS,
} from '../utils/simHelpers';

interface SimFormModalProps {
  isOpen: boolean;
  editingRecord: SimRecord | null;
  presetDealerName?: string;
  dealerSuggestions: string[];
  dealers: DealerProfile[];
  teamUsers: PortalUser[];
  currentUser: PortalUser;
  hideFinancials?: boolean;
  onClose: () => void;
  onSubmit: (payload: Partial<SimRecord>, editingId?: string) => Promise<void>;
}

const EMPTY_FORM: Partial<SimRecord> = {
  customerName: '',
  mobileNumber: '',
  customerAddress: '',
  vehicleNumber: '',
  vehicleType: '',
  vahanTagStatus: '',
  vahanTagCharge: '',
  dealerName: '',
  dealerPhone: '',
  model: 'AIS140',
  billNetwork: 'A+B',
  paymentStatus: '',
  deviceAmount: '',
  esim: 'Growspace',
  simStatus: 'Active',
  imei: '',
  vahanSrNo: '',
  simNumber: '',
  activation: '',
  expiry: '',
  tenure: '',
  billTenure: '2',
  assignedUserEmail: '',
  assignedUserName: '',
  notes: '',
};

export const SimFormModal: React.FC<SimFormModalProps> = ({
  isOpen,
  editingRecord,
  presetDealerName = '',
  dealerSuggestions,
  dealers,
  teamUsers,
  currentUser,
  hideFinancials = false,
  onClose,
  onSubmit,
}) => {
  const [form, setForm] = React.useState<Partial<SimRecord>>(EMPTY_FORM);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');

  const dealerProfileMap = React.useMemo(() => {
    const m = new Map<string, DealerProfile>();
    for (const d of dealers || []) {
      if (d?.name) m.set(d.name.toLowerCase(), d);
    }
    return m;
  }, [dealers]);

  React.useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingRecord) {
      const prof = editingRecord.dealerName
        ? dealerProfileMap.get(editingRecord.dealerName.toLowerCase())
        : undefined;
      setForm({
        ...EMPTY_FORM,
        ...editingRecord,
        dealerPhone: editingRecord.dealerPhone || prof?.phone || '',
        assignedUserEmail: editingRecord.assignedUserEmail || currentUser.email,
        assignedUserName: editingRecord.assignedUserName || currentUser.name,
      });
    } else {
      const prof = presetDealerName
        ? dealerProfileMap.get(presetDealerName.toLowerCase())
        : undefined;
      setForm({
        ...EMPTY_FORM,
        dealerName: presetDealerName || '',
        dealerPhone: prof?.phone || '',
        assignedUserEmail: currentUser.email,
        assignedUserName: currentUser.name,
      });
    }
  }, [isOpen, editingRecord, presetDealerName, dealerProfileMap, currentUser]);

  const staffOptions = React.useMemo(() => {
    const list = new Map<string, string>();
    if (currentUser?.email) {
      list.set(currentUser.email, currentUser.name || currentUser.email);
    }
    for (const u of teamUsers || []) {
      if (u?.email) list.set(u.email, u.name || u.email);
    }
    if (form.assignedUserEmail && !list.has(form.assignedUserEmail)) {
      list.set(form.assignedUserEmail, form.assignedUserName || form.assignedUserEmail);
    }
    return Array.from(list.entries()).map(([email, name]) => ({ email, name }));
  }, [currentUser, teamUsers, form.assignedUserEmail, form.assignedUserName]);

  if (!isOpen) return null;

  const setField = (key: keyof SimRecord, val: string) => {
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if ((key === 'activation' || key === 'expiry') && next.activation && next.expiry) {
        const calc = computeTenure(next.activation, next.expiry);
        if (calc) next.tenure = calc;
      }
      if (key === 'dealerName') {
        const prof = val ? dealerProfileMap.get(val.trim().toLowerCase()) : undefined;
        if (prof) {
          if (!prev.dealerPhone && prof.phone) next.dealerPhone = prof.phone;
          const rate = next.billTenure === '1' ? prof.rate1Year : next.billTenure === '2' ? prof.rate2Year : 0;
          if (!prev.deviceAmount && rate > 0) next.deviceAmount = String(rate);
        }
      }
      if (key === 'billTenure' && next.dealerName) {
        const prof = dealerProfileMap.get(next.dealerName.trim().toLowerCase());
        if (prof) {
          const rate = val === '1' ? prof.rate1Year : val === '2' ? prof.rate2Year : 0;
          if (rate > 0) next.deviceAmount = String(rate);
        }
      }
      return next;
    });
  };

  const handleStaffChange = (emailVal: string) => {
    const match = teamUsers.find((u) => u.email.toLowerCase() === emailVal.toLowerCase());
    setForm((prev) => ({
      ...prev,
      assignedUserEmail: emailVal,
      assignedUserName: match?.name || (emailVal === currentUser.email ? currentUser.name : emailVal),
    }));
  };

  const applyQuickYears = (years: number) => {
    const start = form.activation || getTodayDDMMYYYY();
    const end = addYearsDDMMYYYY(start, years, 0);
    const prof = form.dealerName ? dealerProfileMap.get(form.dealerName.trim().toLowerCase()) : undefined;
    const rate = prof ? (years === 1 ? prof.rate1Year : prof.rate2Year) : 0;
    setForm((prev) => ({
      ...prev,
      activation: start,
      expiry: end,
      tenure: computeTenure(start, end),
      billTenure: String(years),
      simStatus: 'Active',
      ...(rate > 0 && !prev.deviceAmount ? { deviceAmount: String(rate) } : {}),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await onSubmit(form, editingRecord?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save device');
    } finally {
      setSubmitting(false);
    }
  };

  const imeiDigits = (form.imei || '').trim();
  const imeiOk = /^\d{15}$/.test(imeiDigits) && isValidImeiLuhn(imeiDigits);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onClick={onClose}>
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            {editingRecord ? 'Edit Device, Customer & Dealer' : 'Add Device'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {/* 1. Customer & Vehicle */}
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Customer &amp; Vehicle
            </h3>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Customer Name
                </label>
                <input
                  type="text"
                  value={form.customerName || ''}
                  onChange={(e) => setField('customerName', e.target.value)}
                  placeholder="Customer name"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Customer Phone
                </label>
                <input
                  type="text"
                  value={form.mobileNumber || ''}
                  onChange={(e) => setField('mobileNumber', e.target.value)}
                  placeholder="10-digit mobile"
                  className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Customer City / Address
                </label>
                <input
                  type="text"
                  value={form.customerAddress || ''}
                  onChange={(e) => setField('customerAddress', e.target.value)}
                  placeholder="City or address"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Vehicle Number
                </label>
                <input
                  type="text"
                  value={form.vehicleNumber || ''}
                  onChange={(e) => setField('vehicleNumber', e.target.value.toUpperCase())}
                  placeholder="e.g. BR01PL9702"
                  className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Vehicle Type
                </label>
                <input
                  type="text"
                  list="vehicle-type-options"
                  value={form.vehicleType || ''}
                  onChange={(e) => setField('vehicleType', e.target.value)}
                  placeholder="Truck, Bus, Car"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <datalist id="vehicle-type-options">
                  <option value="Truck" />
                  <option value="Bus" />
                  <option value="Car" />
                  <option value="Pickup" />
                  <option value="Tractor" />
                </datalist>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Vahan Vehicle Tag / Untag Status
                </label>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {[
                    { value: '', label: 'Not Set' },
                    ...VAHAN_TAG_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
                  ].map((opt) => {
                    const active = (form.vahanTagStatus || '') === opt.value;
                    const activeCls =
                      opt.value === 'Not Tagged'
                        ? 'border-slate-500 bg-slate-100 text-slate-800 dark:border-slate-500 dark:bg-slate-800 dark:text-slate-200'
                        : opt.value === 'Tagged'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : opt.value === 'Previously Tagged'
                            ? 'border-amber-500 bg-amber-50 text-amber-800 dark:border-amber-500 dark:bg-amber-950/60 dark:text-amber-300'
                            : opt.value === 'Other Company Tagged'
                              ? 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-300'
                              : opt.value === 'Untag Done'
                                ? 'border-teal-500 bg-teal-50 text-teal-700 dark:border-teal-500 dark:bg-teal-950/60 dark:text-teal-300'
                                : 'border-slate-900 bg-slate-900 text-white dark:border-sky-500 dark:bg-sky-600 dark:text-white';
                    return (
                      <button
                        key={opt.value || 'unset'}
                        type="button"
                        onClick={() => setField('vahanTagStatus', opt.value)}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                          active
                            ? activeCls
                            : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700/60'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                {!hideFinancials && (
                  <div className="mt-2.5">
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Vahan Tag / Untag Charge (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.vahanTagCharge || ''}
                      onChange={(e) => setField('vahanTagCharge', e.target.value)}
                      placeholder="0 (extra charge if previously / other company tagged)"
                      className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 2. Dealer, Staff User & Billing */}
          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Dealer, User &amp; Billing
            </h3>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Dealer Name
                </label>
                <input
                  type="text"
                  list="dealer-name-options"
                  value={form.dealerName || ''}
                  onChange={(e) => setField('dealerName', e.target.value)}
                  placeholder="Select or type dealer"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <datalist id="dealer-name-options">
                  {dealerSuggestions.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Dealer Phone
                </label>
                <input
                  type="text"
                  value={form.dealerPhone || ''}
                  onChange={(e) => setField('dealerPhone', e.target.value)}
                  placeholder="Dealer phone"
                  className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Handled By (User)
                </label>
                <select
                  value={form.assignedUserEmail || currentUser.email}
                  onChange={(e) => handleStaffChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  {staffOptions.map((u) => (
                    <option key={u.email} value={u.email}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>

              {!hideFinancials && (
                <>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Device Rate (₹)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={form.deviceAmount || ''}
                      onChange={(e) => setField('deviceAmount', e.target.value)}
                      placeholder="Auto from dealer rate"
                      className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Payment Status
                    </label>
                    <select
                      value={form.paymentStatus || ''}
                      onChange={(e) => setField('paymentStatus', e.target.value)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="">Not Set</option>
                      <option value="Due">Due</option>
                      <option value="Paid">Paid</option>
                      <option value="Partial">Partial</option>
                    </select>
                  </div>
                </>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Plan</label>
                  <select
                    value={form.billTenure || ''}
                    onChange={(e) => setField('billTenure', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">—</option>
                    <option value="1">1 Year</option>
                    <option value="2">2 Years</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Network</label>
                  <select
                    value={form.billNetwork || ''}
                    onChange={(e) => setField('billNetwork', e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">—</option>
                    <option value="A+B">A+B</option>
                    <option value="V+B">V+B</option>
                  </select>
                </div>
              </div>
            </div>
          </div>

          {/* 3. Device, Vahan & SIM */}
          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Hardware &amp; Validity
            </h3>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">15-Digit IMEI</label>
                  {imeiDigits && (
                    <span className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${imeiOk ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {imeiOk && <CheckCircle2 className="h-3 w-3" />}
                      {imeiOk ? 'Valid' : `${imeiDigits.length} digits`}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={form.imei || ''}
                  onChange={(e) => setField('imei', e.target.value)}
                  placeholder="86619207..."
                  className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Vahan Sr No</label>
                <input
                  type="text"
                  value={form.vahanSrNo || ''}
                  onChange={(e) => setField('vahanSrNo', e.target.value)}
                  placeholder="GPSB4GA..."
                  className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">SIM Number</label>
                <input
                  type="text"
                  value={form.simNumber || ''}
                  onChange={(e) => setField('simNumber', e.target.value)}
                  placeholder="SIM number"
                  className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">eSIM Provider</label>
                <select
                  value={form.esim || ''}
                  onChange={(e) => setField('esim', e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">Pending</option>
                  <option value="Growspace">Growspace</option>
                  <option value="Taisys">Taisys</option>
                  <option value="Sensorise">Sensorise</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">SIM Status</label>
                <select
                  value={form.simStatus || 'Provisioned'}
                  onChange={(e) => setField('simStatus', e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Active">Active</option>
                  <option value="Provisioned">Provisioned</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Model / Validity
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={form.model || ''}
                    onChange={(e) => setField('model', e.target.value)}
                    placeholder="AIS140"
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <input
                    type="text"
                    value={form.tenure || ''}
                    onChange={(e) => setField('tenure', e.target.value)}
                    placeholder="2 yr 1d"
                    className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Activation Date
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={ddmmyyyyToIso(form.activation || '')}
                    onChange={(e) => setField('activation', isoToDdmmyyyy(e.target.value))}
                    className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setField('activation', getTodayDDMMYYYY())}
                    className="shrink-0 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Today
                  </button>
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Expiry Date
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={ddmmyyyyToIso(form.expiry || '')}
                    onChange={(e) => setField('expiry', isoToDdmmyyyy(e.target.value))}
                    className="font-mono-num w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => applyQuickYears(1)}
                    className="shrink-0 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    +1 Year
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickYears(2)}
                    className="shrink-0 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    +2 Years
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Notes
            </label>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setField('notes', e.target.value)}
              placeholder="Optional notes"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              <Calendar className="h-3.5 w-3.5" />
              {submitting ? 'Saving...' : editingRecord ? 'Save Changes' : 'Save Device'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
