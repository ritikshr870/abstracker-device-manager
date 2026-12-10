import React from 'react';
import { X, Store, AlertCircle } from 'lucide-react';
import type { DealerProfile } from '../types/sim';
import { formatAuthError } from '../lib/firebase';

interface DealerModalProps {
  isOpen: boolean;
  initialDealer: {
    id?: string;
    name: string;
    phone?: string;
    city?: string;
    rate1Year: number;
    rate2Year: number;
    openingBalance?: number;
    notes?: string;
  } | null;
  onClose: () => void;
  onSave: (
    payload: {
      id?: string;
      name: string;
      phone?: string;
      city?: string;
      rate1Year: number;
      rate2Year: number;
      openingBalance?: number;
      notes?: string;
    },
    previousName?: string
  ) => Promise<void>;
}

export const DealerModal: React.FC<DealerModalProps> = ({
  isOpen,
  initialDealer,
  onClose,
  onSave,
}) => {
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [city, setCity] = React.useState('');
  const [rate1Year, setRate1Year] = React.useState('');
  const [rate2Year, setRate2Year] = React.useState('');
  const [openingBalance, setOpeningBalance] = React.useState('');
  const [notes, setNotes] = React.useState('');
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (!isOpen) return;
    setError('');
    if (initialDealer) {
      setName(initialDealer.name || '');
      setPhone(initialDealer.phone || '');
      setCity(initialDealer.city || '');
      setRate1Year(initialDealer.rate1Year ? String(initialDealer.rate1Year) : '');
      setRate2Year(initialDealer.rate2Year ? String(initialDealer.rate2Year) : '');
      setOpeningBalance(initialDealer.openingBalance ? String(initialDealer.openingBalance) : '');
      setNotes(initialDealer.notes || '');
    } else {
      setName('');
      setPhone('');
      setCity('');
      setRate1Year('');
      setRate2Year('');
      setOpeningBalance('');
      setNotes('');
    }
  }, [isOpen, initialDealer]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Dealer name is required.');
      return;
    }
    setSaving(true);
    try {
      await onSave(
        {
          id: initialDealer?.id,
          name: trimmed,
          phone: phone.trim(),
          city: city.trim(),
          rate1Year: Number(rate1Year) || 0,
          rate2Year: Number(rate2Year) || 0,
          openingBalance: Number(openingBalance) || 0,
          notes: notes.trim(),
        },
        initialDealer?.name
      );
      onClose();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-rose-600">
              <Store className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                {initialDealer?.name ? 'Edit Dealer & Device Pricing' : 'Add Dealer & Set Pricing'}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Dealer Name *
            </label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Amarjeet Jee"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Dealer Phone
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                City / Region
              </label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Patna, Gaya"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                1 Year Price (₹)
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={rate1Year}
                onChange={(e) => setRate1Year(e.target.value)}
                placeholder="0"
                className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                2 Years Price (₹)
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={rate2Year}
                onChange={(e) => setRate2Year(e.target.value)}
                placeholder="0"
                className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Opening Balance (₹)
              </label>
              <input
                type="number"
                step="1"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(e.target.value)}
                placeholder="0"
                className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional payment terms or remarks"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          <div className="flex justify-end gap-2.5 border-t border-slate-100 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              {saving ? 'Saving...' : 'Save Dealer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export type DealerModalState = Partial<DealerProfile> & { name: string; rate1Year: number; rate2Year: number };
