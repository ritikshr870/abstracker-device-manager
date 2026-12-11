import React from 'react';
import { X, Pencil, Trash2, Copy, Check, Phone, CarFront, User, Store, Cpu, CheckCircle2, Power, Activity, RotateCw } from 'lucide-react';
import type { ActivityLog, SimRecord, VahanTagStatus } from '../types/sim';
import { getExpiryHealth, isRecordActive, isValidImeiLuhn } from '../utils/simHelpers';
import { ProviderBadge, StatusBadge, BillBadge, PaymentBadge, VahanTagBadge } from './Badges';

interface SimDetailDrawerProps {
  record: SimRecord | null;
  deviceLogs: ActivityLog[];
  canEdit: boolean;
  canDelete: boolean;
  hideFinancials?: boolean;
  onClose: () => void;
  onEdit: (record: SimRecord) => void;
  onDelete: (record: SimRecord) => void;
  onMarkPaid: (record: SimRecord) => void;
  onToggleSimStatus: (record: SimRecord) => void;
  onRenewPlan?: (record: SimRecord, years: 1 | 2) => void;
  onUpdateVahanTag?: (record: SimRecord, status: VahanTagStatus, otherVehicle?: string) => Promise<void> | void;
}

export const SimDetailDrawer: React.FC<SimDetailDrawerProps> = ({
  record,
  deviceLogs,
  canEdit,
  canDelete,
  hideFinancials = false,
  onClose,
  onEdit,
  onDelete,
  onMarkPaid,
  onToggleSimStatus,
  onRenewPlan,
  onUpdateVahanTag,
}) => {
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [otherVahanVeh, setOtherVahanVeh] = React.useState('');
  const [editingOtherVahan, setEditingOtherVahan] = React.useState(false);
  const [savingVahanTag, setSavingVahanTag] = React.useState(false);

  React.useEffect(() => {
    setOtherVahanVeh(record?.vahanTaggedVehicle || '');
    setEditingOtherVahan(record?.vahanTagStatus === 'Other Vehicle');
  }, [record?.id, record?.vahanTagStatus, record?.vahanTaggedVehicle]);

  if (!record) return null;

  const applyVahanTag = async (status: VahanTagStatus, otherVeh = '') => {
    if (!onUpdateVahanTag || savingVahanTag) return;
    setSavingVahanTag(true);
    try {
      await onUpdateVahanTag(record, status, otherVeh.trim().toUpperCase());
    } finally {
      setSavingVahanTag(false);
    }
  };

  const health = getExpiryHealth(record.activation, record.expiry);
  const imeiValid = record.imei ? isValidImeiLuhn(record.imei) : null;

  const copyField = (val: string, key: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1200);
  };

  const CopyRow: React.FC<{ label: string; value: string; k: string; mono?: boolean; extra?: React.ReactNode }> = ({
    label,
    value,
    k,
    mono = false,
    extra,
  }) => (
    <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 last:border-b-0 dark:border-slate-800/80">
      <span className="text-xs text-slate-500 dark:text-slate-400">{label}</span>
      <div className="flex items-center gap-1.5 text-right">
        {extra}
        <span className={`text-xs font-semibold text-slate-900 dark:text-slate-100 ${mono ? 'font-mono-num' : ''}`}>
          {value || '—'}
        </span>
        {value && (
          <button
            type="button"
            onClick={() => copyField(value, k)}
            title={`Copy ${label}`}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            {copiedKey === k ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/45" onClick={onClose}>
      <div
        className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <ProviderBadge provider={record.esim} />
              <StatusBadge status={record.simStatus} />
              {!hideFinancials && <PaymentBadge status={record.paymentStatus} />}
            </div>
            <h2 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">
              {record.customerName || record.vehicleNumber || `IMEI ${record.imei}` || 'Device Record'}
            </h2>
            <p className="font-mono-num text-xs text-slate-500 dark:text-slate-400">
              {record.vehicleNumber ? `${record.vehicleNumber}${record.vehicleType ? ` · ${record.vehicleType}` : ''}` : 'Vehicle Unassigned'}
              {record.imei ? ` · IMEI ${record.imei}` : ' · IMEI Pending'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Customer & Payment */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <User className="h-3.5 w-3.5" /> Customer &amp; Payment
              </h3>
              <div className="flex items-center gap-1.5">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => onEdit(record)}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                )}
                {!hideFinancials && canEdit && String(record.paymentStatus || '').toLowerCase() === 'due' && (
                  <button
                    type="button"
                    onClick={() => onMarkPaid(record)}
                    className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Mark Paid
                  </button>
                )}
              </div>
            </div>
            <CopyRow label="Customer Name" value={record.customerName} k="cust" />
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">Mobile Number</span>
              <div className="flex items-center gap-1.5">
                {record.mobileNumber ? (
                  <>
                    <a
                      href={`tel:${record.mobileNumber}`}
                      className="font-mono-num inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:underline dark:text-sky-400"
                    >
                      <Phone className="h-3 w-3" />
                      {record.mobileNumber}
                    </a>
                    <button
                      type="button"
                      onClick={() => copyField(record.mobileNumber, 'mob')}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                    >
                      {copiedKey === 'mob' ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                    </button>
                  </>
                ) : (
                  <span className="text-xs text-slate-400">—</span>
                )}
              </div>
            </div>
            {record.customerAddress && (
              <CopyRow label="City / Address" value={record.customerAddress} k="addr" />
            )}
            {!hideFinancials && (
              <>
                <CopyRow
                  label="Device Rate"
                  value={record.deviceAmount ? `₹${Number(record.deviceAmount).toLocaleString('en-IN')}` : ''}
                  k="amt"
                  mono
                />
                <div className="flex items-center justify-between gap-2 pt-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">Payment Status</span>
                  <PaymentBadge status={record.paymentStatus} />
                </div>
              </>
            )}
          </section>

          {/* Vehicle & Dealer */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <CarFront className="h-3.5 w-3.5" /> Vehicle &amp; Dealer
            </h3>
            <CopyRow label="Vehicle Number" value={record.vehicleNumber} k="veh" mono />
            <CopyRow label="Vehicle Type" value={record.vehicleType} k="vtype" />
            <div className="flex items-center justify-between gap-3 py-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400">Vahan Vehicle Tag</span>
              {record.vahanTagStatus || record.vahanTaggedVehicle ? (
                <VahanTagBadge status={record.vahanTagStatus} otherVehicle={record.vahanTaggedVehicle} />
              ) : (
                <span className="text-slate-400 dark:text-slate-500">Not Set</span>
              )}
            </div>
            {record.vahanTaggedVehicle && (
              <CopyRow label="Other Vehicle (Vahan)" value={record.vahanTaggedVehicle} k="other-vahan" mono />
            )}
            {canEdit && onUpdateVahanTag && (
              <div className="mt-2 rounded-lg border border-slate-100 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40">
                <div className="mb-1.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Quick Vahan Tag Update
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    disabled={savingVahanTag}
                    onClick={() => {
                      setEditingOtherVahan(false);
                      void applyVahanTag(record.vahanTagStatus === 'Tagged' ? '' : 'Tagged', '');
                    }}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      record.vahanTagStatus === 'Tagged'
                        ? 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:border-emerald-500 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    Tagged
                  </button>
                  <button
                    type="button"
                    disabled={savingVahanTag}
                    onClick={() => {
                      setEditingOtherVahan(false);
                      void applyVahanTag(record.vahanTagStatus === 'Not Tagged' ? '' : 'Not Tagged', '');
                    }}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      record.vahanTagStatus === 'Not Tagged'
                        ? 'border-rose-500 bg-rose-50 text-rose-700 dark:border-rose-500 dark:bg-rose-950/60 dark:text-rose-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    Not Tagged
                  </button>
                  <button
                    type="button"
                    disabled={savingVahanTag}
                    onClick={() => setEditingOtherVahan(true)}
                    className={`rounded-lg border px-2 py-1.5 text-[11px] font-semibold transition ${
                      editingOtherVahan || record.vahanTagStatus === 'Other Vehicle'
                        ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-500 dark:bg-indigo-950/60 dark:text-indigo-300'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    Other Vehicle
                  </button>
                </div>
                {editingOtherVahan && (
                  <div className="mt-2 flex items-center gap-1.5">
                    <input
                      type="text"
                      value={otherVahanVeh}
                      onChange={(e) => setOtherVahanVeh(e.target.value.toUpperCase())}
                      placeholder="Other vehicle no. (optional)"
                      className="font-mono-num min-w-0 flex-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs uppercase outline-none focus:border-indigo-500 dark:border-indigo-800 dark:bg-slate-900 dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={savingVahanTag}
                      onClick={() => void applyVahanTag('Other Vehicle', otherVahanVeh)}
                      className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
                    >
                      Save
                    </button>
                  </div>
                )}
              </div>
            )}
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">Dealer / Fitted By</span>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 dark:text-white">
                <Store className="h-3.5 w-3.5 text-slate-400" />
                {record.dealerName || '—'}
              </span>
            </div>
            {record.dealerPhone && <CopyRow label="Dealer Phone" value={record.dealerPhone} k="dphone" mono />}
            {(record.assignedUserName || record.assignedUserEmail) && (
              <CopyRow label="Handled By" value={record.assignedUserName || record.assignedUserEmail || ''} k="staff" />
            )}
            <CopyRow label="Device Model" value={record.model} k="model" />
          </section>

          {/* Device & SIM */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Cpu className="h-3.5 w-3.5" /> Device, Vahan &amp; Validity
            </h3>
            <CopyRow
              label="15-Digit IMEI"
              value={record.imei}
              k="imei"
              mono
              extra={
                imeiValid !== null && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                      imeiValid
                        ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                        : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    {imeiValid ? 'Luhn Valid' : 'Custom'}
                  </span>
                )
              }
            />
            <CopyRow label="Vahan Sr No" value={record.vahanSrNo} k="vahan" mono />
            <CopyRow label="SIM Number" value={record.simNumber} k="simno" mono />
            <div className="flex items-center justify-between gap-2 py-2 border-b border-slate-100 dark:border-slate-800/80">
              <span className="text-xs text-slate-500 dark:text-slate-400">Billing &amp; Network</span>
              <BillBadge billTenure={record.billTenure} billNetwork={record.billNetwork} />
            </div>
            <CopyRow label="Activation Date" value={record.activation} k="act" mono />
            <CopyRow label="Expiry Date" value={record.expiry} k="exp" mono />
            <CopyRow label="Total Validity" value={record.tenure} k="ten" />

            {health.state !== 'none' && (
              <div className="mt-3 rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-600 dark:text-slate-300">Subscription Lifecycle</span>
                  <span className="font-semibold text-slate-900 dark:text-white">{health.label}</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                  <div
                    className={`h-full rounded-full ${
                      health.state === 'expired' || health.state === 'critical'
                        ? 'bg-rose-500'
                        : health.state === 'warning'
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                    }`}
                    style={{ width: `${health.progressPct}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {record.notes && (
            <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Notes
              </h3>
              <p className="text-xs whitespace-pre-wrap text-slate-700 dark:text-slate-300">{record.notes}</p>
            </section>
          )}

          {/* Device Activity & Audit History */}
          <section className="rounded-xl border border-slate-200 p-4 dark:border-slate-800">
            <h3 className="mb-2.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Activity className="h-3.5 w-3.5" /> Activity &amp; Audit Trail
            </h3>
            {(record.lastStatusByEmail || record.updatedByEmail) && (
              <div className="mb-3 rounded-lg bg-slate-50 p-2.5 text-[11px] text-slate-600 dark:bg-slate-800/60 dark:text-slate-300">
                {record.lastStatusByEmail && (
                  <div>
                    Last Status Change By:{' '}
                    <strong className="text-slate-900 dark:text-white">{record.lastStatusByEmail}</strong>
                  </div>
                )}
                {record.updatedByEmail && (
                  <div className="mt-0.5">
                    Last Edited By:{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {record.updatedByName || record.updatedByEmail}
                    </strong>
                  </div>
                )}
              </div>
            )}
            {deviceLogs.length === 0 ? (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                No recent operator actions recorded for this device yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                {deviceLogs.slice(0, 10).map((log) => (
                  <div
                    key={log.id}
                    className="border-l-2 border-slate-200 pl-3 text-xs dark:border-slate-700"
                  >
                    <div className="font-semibold text-slate-800 dark:text-slate-200">{log.summary}</div>
                    <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                      {log.actorName} ({log.actorEmail}) ·{' '}
                      {new Date(log.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-5 py-3.5 dark:border-slate-800">
          {canDelete ? (
            <button
              type="button"
              onClick={() => onDelete(record)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-400 dark:hover:bg-rose-950/50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          ) : (
            <span className="text-[11px] text-slate-400">
              {canEdit ? 'Editor access' : 'Read-only viewer'}
            </span>
          )}
          {canEdit && (
            <div className="flex flex-wrap items-center gap-1.5">
              {onRenewPlan && (
                <>
                  <button
                    type="button"
                    onClick={() => onRenewPlan(record, 1)}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-2 text-xs font-semibold text-sky-700 hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
                    title="Renew / Activate for 1 Year from today"
                  >
                    <RotateCw className="h-3.5 w-3.5" /> +1 Yr
                  </button>
                  <button
                    type="button"
                    onClick={() => onRenewPlan(record, 2)}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300"
                    title="Renew / Activate for 2 Years from today"
                  >
                    <RotateCw className="h-3.5 w-3.5" /> +2 Yr
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onToggleSimStatus(record)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold ${
                  isRecordActive(record)
                    ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                }`}
              >
                <Power className="h-3.5 w-3.5" />
                {isRecordActive(record) ? 'Inactive' : 'Activate'}
              </button>
              <button
                type="button"
                onClick={() => onEdit(record)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-700"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
