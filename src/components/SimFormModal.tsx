import React from 'react';
import { X, Calendar, CheckCircle2, AlertCircle } from 'lucide-react';
import type { SimRecord } from '../types/sim';
import {
  addYearsDDMMYYYY,
  computeTenure,
  ddmmyyyyToIso,
  getTodayDDMMYYYY,
  isoToDdmmyyyy,
  isValidImeiLuhn,
} from '../utils/simHelpers';

interface SimFormModalProps {
  isOpen: boolean;
  editingRecord: SimRecord | null;
  dealerSuggestions: string[];
  onClose: () => void;
  onSubmit: (payload: Partial<SimRecord>, editingId?: string) => Promise<void>;
}

const EMPTY_FORM: Partial<SimRecord> = {
  customerName: '',
  mobileNumber: '',
  vehicleNumber: '',
  vehicleType: '',
  dealerName: '',
  imei: '',
  vahanSrNo: '',
  simNumber: '',
  model: 'AIS140',
  billNetwork: 'A+B',
  paymentStatus: '',
  esim: 'Growspace',
  simStatus: 'Active',
  activation: '',
  expiry: '',
  tenure: '',
  billTenure: '2',
  notes: '',
};

export const SimFormModal: React.FC<SimFormModalProps> = ({
  isOpen,
  editingRecord,
  dealerSuggestions,
  onClose,
  onSubmit,
}) => {
  const [form, setForm] = React.useState<Partial<SimRecord>>(EMPTY_FORM);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (editingRecord) {
      setForm({ ...editingRecord });
    } else {
      setForm({ ...EMPTY_FORM });
    }
  }, [isOpen, editingRecord]);

  if (!isOpen) return null;

  const setField = (key: keyof SimRecord, val: string) => {
    setForm((prev) => {
      const next = { ...prev, [key]: val };
      if ((key === 'activation' || key === 'expiry') && next.activation && next.expiry) {
        const calc = computeTenure(next.activation, next.expiry);
        if (calc) next.tenure = calc;
      }
      return next;
    });
  };

  const applyQuickYears = (years: number) => {
    const start = form.activation || getTodayDDMMYYYY();
    const end = addYearsDDMMYYYY(start, years, 0);
    setForm((prev) => ({
      ...prev,
      activation: start,
      expiry: end,
      tenure: computeTenure(start, end),
      billTenure: String(years),
      simStatus: 'Active',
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
        className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-2xl bg-white shadow-2xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              {editingRecord ? 'Edit Device & Customer Details' : 'Add New Device & Customer'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Manage customer owner, vehicle number, dealer assignment, IMEI, and SIM validity
            </p>
          </div>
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
            <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {/* Customer, Vehicle & Dealer Section */}
          <div>
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              1. Customer, Vehicle &amp; Dealer Details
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
                  placeholder="e.g. VIJAY KUMAR"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={form.mobileNumber || ''}
                  onChange={(e) => setField('mobileNumber', e.target.value)}
                  placeholder="10-digit mobile"
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm uppercase outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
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
                  placeholder="e.g. Truck, Bus, Car"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <datalist id="vehicle-type-options">
                  <option value="Truck" />
                  <option value="Bus" />
                  <option value="Car" />
                  <option value="Pickup" />
                  <option value="Tractor" />
                </datalist>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Dealer / Fitted By
                </label>
                <input
                  type="text"
                  list="dealer-name-options"
                  value={form.dealerName || ''}
                  onChange={(e) => setField('dealerName', e.target.value)}
                  placeholder="Select or type dealer name"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <datalist id="dealer-name-options">
                  {dealerSuggestions.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Payment Status
                </label>
                <select
                  value={form.paymentStatus || ''}
                  onChange={(e) => setField('paymentStatus', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">Not Set / Standard</option>
                  <option value="Due">Due</option>
                  <option value="Paid">Paid</option>
                  <option value="Partial">Partial</option>
                </select>
              </div>
            </div>
          </div>

          {/* Device, Vahan & SIM Section */}
          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              2. Device, Vahan &amp; SIM Plan
            </h3>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">15-Digit IMEI</label>
                  {imeiDigits && (
                    <span className={`inline-flex items-center gap-0.5 text-[10px] font-medium ${imeiOk ? 'text-emerald-600' : 'text-amber-600'}`}>
                      {imeiOk && <CheckCircle2 className="h-3 w-3" />}
                      {imeiOk ? 'Valid IMEI' : `${imeiDigits.length} digits`}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  value={form.imei || ''}
                  onChange={(e) => setField('imei', e.target.value)}
                  placeholder="86619207..."
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Vahan Sr No</label>
                <input
                  type="text"
                  value={form.vahanSrNo || ''}
                  onChange={(e) => setField('vahanSrNo', e.target.value)}
                  placeholder="GPSB4GA..."
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">SIM Number</label>
                <input
                  type="text"
                  value={form.simNumber || ''}
                  onChange={(e) => setField('simNumber', e.target.value)}
                  placeholder="Optional SIM no"
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">eSIM Provider</label>
                <select
                  value={form.esim || ''}
                  onChange={(e) => setField('esim', e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">Pending eSIM</option>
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
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="Active">Active</option>
                  <option value="Provisioned">Provisioned</option>
                  <option value="Inactive">Inactive</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Bill Tenure</label>
                  <select
                    value={form.billTenure || ''}
                    onChange={(e) => setField('billTenure', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">—</option>
                    <option value="1">1 Year</option>
                    <option value="2">2 Years</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Billing Network</label>
                  <select
                    value={form.billNetwork || ''}
                    onChange={(e) => setField('billNetwork', e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="">—</option>
                    <option value="A+B">A+B</option>
                    <option value="V+B">V+B</option>
                  </select>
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
                    className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => setField('activation', getTodayDDMMYYYY())}
                    className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Today
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Expiry Date
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="date"
                    value={ddmmyyyyToIso(form.expiry || '')}
                    onChange={(e) => setField('expiry', isoToDdmmyyyy(e.target.value))}
                    className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={() => applyQuickYears(1)}
                    className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    +1 Year
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickYears(2)}
                    className="shrink-0 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
                  >
                    +2 Years
                  </button>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Model / Total Validity
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={form.model || ''}
                    onChange={(e) => setField('model', e.target.value)}
                    placeholder="AIS140"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                  <input
                    type="text"
                    value={form.tenure || ''}
                    onChange={(e) => setField('tenure', e.target.value)}
                    placeholder="2 yr 1d"
                    className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Remarks / Notes
            </label>
            <textarea
              rows={2}
              value={form.notes || ''}
              onChange={(e) => setField('notes', e.target.value)}
              placeholder="Optional installation or payment notes..."
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              <Calendar className="h-3.5 w-3.5" />
              {submitting ? 'Saving...' : editingRecord ? 'Save Changes' : 'Create Record'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
