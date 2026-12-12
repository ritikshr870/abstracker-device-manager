import React from 'react';
import { X, Layers } from 'lucide-react';
import type { PortalUser, SimRecord } from '../types/sim';
import { VAHAN_TAG_OPTIONS } from '../utils/simHelpers';

interface BulkEditModalProps {
  isOpen: boolean;
  selectedCount: number;
  dealerSuggestions: string[];
  teamUsers?: PortalUser[];
  hideFinancials?: boolean;
  onClose: () => void;
  onApply: (patch: Partial<SimRecord>) => Promise<void>;
}

export const BulkEditModal: React.FC<BulkEditModalProps> = ({
  isOpen,
  selectedCount,
  dealerSuggestions,
  teamUsers = [],
  hideFinancials = false,
  onClose,
  onApply,
}) => {
  const [dealerName, setDealerName] = React.useState('');
  const [assignedEmail, setAssignedEmail] = React.useState('');
  const [paymentStatus, setPaymentStatus] = React.useState('');
  const [esim, setEsim] = React.useState('');
  const [simStatus, setSimStatus] = React.useState('');
  const [billTenure, setBillTenure] = React.useState('');
  const [billNetwork, setBillNetwork] = React.useState('');
  const [vahanTagStatus, setVahanTagStatus] = React.useState('');
  const [vahanTagCharge, setVahanTagCharge] = React.useState('');
  const [saving, setSaving] = React.useState(false);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const patch: Partial<SimRecord> = {};
    if (dealerName) patch.dealerName = dealerName;
    if (assignedEmail) {
      const staff = teamUsers.find((u) => u.email.toLowerCase() === assignedEmail.toLowerCase());
      patch.assignedUserEmail = assignedEmail;
      patch.assignedUserName = staff?.name || assignedEmail;
    }
    if (paymentStatus) patch.paymentStatus = paymentStatus;
    if (esim) patch.esim = esim;
    if (simStatus) patch.simStatus = simStatus;
    if (billTenure) patch.billTenure = billTenure;
    if (billNetwork) patch.billNetwork = billNetwork;
    if (vahanTagStatus) {
      patch.vahanTagStatus = vahanTagStatus as SimRecord['vahanTagStatus'];
    }
    if (!hideFinancials && vahanTagCharge.trim() !== '') {
      patch.vahanTagCharge = vahanTagCharge.trim();
    }

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setSaving(true);
    try {
      await onApply(patch);
      setDealerName('');
      setAssignedEmail('');
      setPaymentStatus('');
      setEsim('');
      setSimStatus('');
      setBillTenure('');
      setBillNetwork('');
      setVahanTagStatus('');
      setVahanTagCharge('');
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" onClick={onClose}>
      <div
        className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white">
              <Layers className="h-4 w-4 text-rose-500" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Bulk Update ({selectedCount} selected)
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Leave fields blank to keep existing values
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Assign Dealer Name</label>
            <input
              type="text"
              list="bulk-dealer-options"
              value={dealerName}
              onChange={(e) => setDealerName(e.target.value)}
              placeholder="No change"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
            <datalist id="bulk-dealer-options">
              {dealerSuggestions.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>

          {teamUsers.length > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Handled By (User)</label>
              <select
                value={assignedEmail}
                onChange={(e) => setAssignedEmail(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">No change</option>
                {teamUsers.map((u) => (
                  <option key={u.uid} value={u.email}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            {!hideFinancials && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Payment Status</label>
                <select
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="">No change</option>
                  <option value="Paid">Paid</option>
                  <option value="Due">Due</option>
                  <option value="Partial">Partial</option>
                  <option value="__CLEAR__">Clear status</option>
                </select>
              </div>
            )}

            <div className={hideFinancials ? 'col-span-2' : ''}>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">SIM Status</label>
              <select
                value={simStatus}
                onChange={(e) => setSimStatus(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">No change</option>
                <option value="Active">Active</option>
                <option value="Provisioned">Provisioned</option>
                <option value="Inactive">Inactive</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">eSIM</label>
              <select
                value={esim}
                onChange={(e) => setEsim(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Keep</option>
                <option value="Growspace">Growspace</option>
                <option value="Taisys">Taisys</option>
                <option value="Sensorise">Sensorise</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Bill Tenure</label>
              <select
                value={billTenure}
                onChange={(e) => setBillTenure(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Keep</option>
                <option value="1">1 Year</option>
                <option value="2">2 Years</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Billing Network</label>
              <select
                value={billNetwork}
                onChange={(e) => setBillNetwork(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">Keep</option>
                <option value="A+B">A+B</option>
                <option value="V+B">V+B</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className={hideFinancials ? 'col-span-2' : ''}>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Vahan Tag / Untag</label>
              <select
                value={vahanTagStatus}
                onChange={(e) => setVahanTagStatus(e.target.value)}
                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">No change</option>
                {VAHAN_TAG_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
                <option value="__CLEAR__">Clear Vahan tag</option>
              </select>
            </div>
            {!hideFinancials && (
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">Tag / Untag Charge (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={vahanTagCharge}
                  onChange={(e) => setVahanTagCharge(e.target.value)}
                  placeholder="No change"
                  className="font-mono-num w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              {saving ? 'Updating...' : 'Apply Updates'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
