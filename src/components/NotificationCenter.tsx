import React from 'react';
import {
  AlertCircle,
  Bell,
  BellRing,
  CheckCheck,
  Cloud,
  Cpu,
  CreditCard,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Send,
  Settings2,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type { ActiveView, PortalUser } from '../types/sim';
import type { NotificationPermissionState } from '../services/notificationService';
import type {
  EdgeFeedItem,
  EdgePushCategory,
  EdgePushPrefs,
  EdgePushStatus,
  PushRegistrationMode,
} from '../services/edgePushService';
import { DEFAULT_EDGE_PREFS } from '../services/edgePushService';

export interface LocalNotificationFeedItem {
  id: string;
  category?: EdgePushCategory;
  title: string;
  body: string;
  time: string;
  createdAt?: string;
  view?: ActiveView;
  roomId?: string;
  unread?: boolean;
}

interface NotificationCenterProps {
  isOpen: boolean;
  onClose: () => void;
  pushPermission: NotificationPermissionState;
  edgeSubscribed: boolean;
  pushMode: PushRegistrationMode;
  pushDiagnostic?: string;
  edgeStatus: EdgePushStatus | null;
  edgeLoading: boolean;
  localFeed: LocalNotificationFeedItem[];
  expiredCount: number;
  soon30Count: number;
  dueCount: number;
  isAdmin: boolean;
  isLimitedWorker: boolean;
  teamUsers: PortalUser[];
  onEnablePush: () => Promise<void>;
  onSendTestPush: () => Promise<void>;
  onRefreshEdge: () => Promise<void>;
  onUpdatePrefs: (patch: Partial<EdgePushPrefs>) => Promise<void>;
  onSendBroadcast: (payload: { title: string; body: string; targetEmail?: string }) => Promise<void>;
  onClearAll: () => Promise<void>;
  onMarkAllRead: () => void;
  onSelectAlert: (view: ActiveView, roomId?: string) => void;
  onSelectFleetFilter: (preset: 'expired' | 'soon30' | 'due') => void;
}

function formatRelativeTime(isoOrTime: string): string {
  const ts = Date.parse(isoOrTime);
  if (Number.isNaN(ts)) return isoOrTime;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return new Date(ts).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
}

const CATEGORY_META: Record<
  EdgePushCategory,
  { label: string; icon: React.ReactNode; badgeCls: string }
> = {
  chat: {
    label: 'Message',
    icon: <MessageSquare className="h-4 w-4" />,
    badgeCls: 'bg-sky-100 text-sky-600 dark:bg-sky-950/60 dark:text-sky-400',
  },
  devices: {
    label: 'Device & SIM',
    icon: <Cpu className="h-4 w-4" />,
    badgeCls: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400',
  },
  payments: {
    label: 'Payment',
    icon: <CreditCard className="h-4 w-4" />,
    badgeCls: 'bg-indigo-100 text-indigo-600 dark:bg-indigo-950/60 dark:text-indigo-400',
  },
  expiry: {
    label: 'Expiry Monitor',
    icon: <BellRing className="h-4 w-4" />,
    badgeCls: 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400',
  },
  broadcast: {
    label: 'Broadcast',
    icon: <Megaphone className="h-4 w-4" />,
    badgeCls: 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400',
  },
};

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  isOpen,
  onClose,
  pushPermission,
  edgeSubscribed,
  pushMode,
  pushDiagnostic,
  edgeStatus,
  edgeLoading,
  localFeed,
  expiredCount,
  soon30Count,
  dueCount,
  isAdmin,
  isLimitedWorker,
  teamUsers,
  onEnablePush,
  onSendTestPush,
  onRefreshEdge,
  onUpdatePrefs,
  onSendBroadcast,
  onClearAll,
  onMarkAllRead,
  onSelectAlert,
  onSelectFleetFilter,
}) => {
  const [tab, setTab] = React.useState<'all' | 'chat' | 'devices' | 'alerts'>('all');
  const [prefsOpen, setPrefsOpen] = React.useState(false);
  const [broadcastOpen, setBroadcastOpen] = React.useState(false);
  const [bTitle, setBTitle] = React.useState('');
  const [bBody, setBBody] = React.useState('');
  const [bTarget, setBTarget] = React.useState('');
  const [sendingBroadcast, setSendingBroadcast] = React.useState(false);
  const [busyPush, setBusyPush] = React.useState(false);
  const [testingPush, setTestingPush] = React.useState(false);

  const prefs = edgeStatus?.prefs || DEFAULT_EDGE_PREFS;

  const mergedFeed = React.useMemo(() => {
    const map = new Map<
      string,
      {
        id: string;
        category: EdgePushCategory;
        title: string;
        body: string;
        timeLabel: string;
        sortMs: number;
        view: ActiveView;
        roomId?: string;
        unread?: boolean;
        actorName?: string;
        deliveredCount?: number;
      }
    >();

    for (const item of localFeed) {
      const cat: EdgePushCategory =
        item.category || (item.view === 'chat' ? 'chat' : 'devices');
      const ms = item.createdAt ? Date.parse(item.createdAt) : Date.now();
      map.set(item.id, {
        id: item.id,
        category: cat,
        title: item.title,
        body: item.body,
        timeLabel: item.createdAt ? formatRelativeTime(item.createdAt) : item.time,
        sortMs: Number.isNaN(ms) ? Date.now() : ms,
        view: item.view || 'devices',
        roomId: item.roomId,
        unread: item.unread,
      });
    }

    const remoteList: EdgeFeedItem[] = edgeStatus?.feed || [];
    for (const r of remoteList) {
      const ms = Date.parse(r.createdAt);
      const prev = map.get(r.id);
      map.set(r.id, {
        id: r.id,
        category: r.category,
        title: r.title,
        body: r.body,
        timeLabel: formatRelativeTime(r.createdAt),
        sortMs: Number.isNaN(ms) ? prev?.sortMs || Date.now() : ms,
        view: (r.view as ActiveView) || 'devices',
        roomId: r.roomId,
        unread: prev?.unread,
        actorName: r.actorName,
        deliveredCount: r.deliveredCount,
      });
    }

    return Array.from(map.values())
      .sort((a, b) => b.sortMs - a.sortMs)
      .filter((item) => {
        if (tab === 'chat') return item.category === 'chat';
        if (tab === 'devices') return item.category === 'devices' || item.category === 'payments';
        if (tab === 'alerts') return item.category === 'expiry' || item.category === 'broadcast';
        return true;
      });
  }, [localFeed, edgeStatus?.feed, tab]);

  if (!isOpen) return null;

  const teamDevicesCount = edgeStatus?.teamDevicesCount || 0;
  const isBackgroundConnected = edgeSubscribed || pushMode !== 'none';

  const statusHeadline =
    pushMode === 'webpush'
      ? 'Cloudflare Web Push Active'
      : pushMode === 'android-apk'
        ? 'Android Background Worker Active'
        : pushMode === 'edge-sync'
          ? 'Cloudflare Edge Sync Active'
          : pushPermission === 'denied'
            ? 'Browser Blocked Notifications'
            : 'Enable Background Push Alerts';

  const handleEnable = async () => {
    setBusyPush(true);
    try {
      await onEnablePush();
    } finally {
      setBusyPush(false);
    }
  };

  const handleTest = async () => {
    setTestingPush(true);
    try {
      await onSendTestPush();
    } finally {
      setTestingPush(false);
    }
  };

  const handleBroadcastSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bTitle.trim() || !bBody.trim()) return;
    setSendingBroadcast(true);
    try {
      await onSendBroadcast({
        title: bTitle.trim(),
        body: bBody.trim(),
        targetEmail: bTarget || undefined,
      });
      setBTitle('');
      setBBody('');
      setBTarget('');
      setBroadcastOpen(false);
    } finally {
      setSendingBroadcast(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/55 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        className="pb-safe flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Drawer Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs dark:bg-rose-600">
              <Bell className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Notification Center
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] font-medium">
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isBackgroundConnected
                      ? 'bg-emerald-500'
                      : pushPermission === 'denied'
                        ? 'bg-rose-500'
                        : 'bg-amber-500'
                  }`}
                />
                <span className="text-slate-500 dark:text-slate-400">
                  {isBackgroundConnected
                    ? `Cloudflare Edge Connected${teamDevicesCount > 0 ? ` · ${teamDevicesCount} active` : ''}`
                    : 'Setup Required'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => void onRefreshEdge()}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              title="Sync alerts"
            >
              <RefreshCw className={`h-4 w-4 ${edgeLoading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => setPrefsOpen((o) => !o)}
              className={`rounded-xl p-2 transition ${
                prefsOpen
                  ? 'bg-slate-900 text-white dark:bg-rose-600'
                  : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
              }`}
              title="Preferences"
            >
              <Settings2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              title="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3.5">
          {/* Cloudflare Edge Background Push Status Card */}
          <div className="rounded-2xl border border-slate-200/90 bg-linear-to-br from-slate-50 to-white p-3.5 shadow-2xs dark:border-slate-800 dark:from-slate-800/70 dark:to-slate-900">
            <div className="flex items-start gap-2.5">
              <div
                className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                  isBackgroundConnected
                    ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : pushPermission === 'denied'
                      ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                      : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {pushPermission === 'denied' ? (
                  <AlertCircle className="h-4 w-4" />
                ) : (
                  <Cloud className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {statusHeadline}
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {pushDiagnostic ||
                    (isBackgroundConnected
                      ? 'Subscribed to Cloudflare Workers Edge for instant Team Chat, SIM activation, and renewal digests.'
                      : 'Tap Enable Background Push to register this device on Cloudflare Workers Edge.')}
                </p>
              </div>
            </div>

            {edgeStatus?.myDevices && edgeStatus.myDevices.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {edgeStatus.myDevices.map((d) => (
                  <span
                    key={d.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Smartphone className="h-3 w-3 text-emerald-500" />
                    <span>{d.deviceLabel}</span>
                    {d.channel && (
                      <span className="rounded bg-slate-100 px-1 text-[9px] uppercase text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                        {d.channel === 'webpush'
                          ? 'VAPID'
                          : d.channel === 'android-apk'
                            ? 'APK'
                            : 'SYNC'}
                      </span>
                    )}
                  </span>
                ))}
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-2">
              {!isBackgroundConnected ? (
                <button
                  type="button"
                  disabled={busyPush}
                  onClick={() => void handleEnable()}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-rose-600 dark:hover:bg-rose-700"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  <span>{busyPush ? 'Connecting...' : 'Enable Background Push'}</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={testingPush}
                    onClick={() => void handleTest()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60 dark:bg-rose-600 dark:hover:bg-rose-700"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>{testingPush ? 'Sending...' : 'Send Test Alert'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyPush}
                    onClick={() => void handleEnable()}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    title="Re-register device subscription"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busyPush ? 'animate-spin' : ''}`} />
                  </button>
                </>
              )}

              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setBroadcastOpen((o) => !o)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    broadcastOpen
                      ? 'border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <Megaphone className="h-3.5 w-3.5" />
                  <span>Broadcast</span>
                </button>
              )}
            </div>

            {edgeStatus?.lastCron && (
              <div className="mt-2.5 flex items-center justify-between border-t border-slate-100 pt-2 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3 text-emerald-500" />
                  Scheduled Cron ({edgeStatus.lastCron.status})
                </span>
                <span>{formatRelativeTime(edgeStatus.lastCron.ranAt)}</span>
              </div>
            )}
          </div>

          {/* Expandable Preferences */}
          {prefsOpen && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Alert Categories
                </span>
                <span className="text-[10px] text-slate-400">Synced to Cloudflare</span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { key: 'chat', label: 'Team Chat', icon: <MessageSquare className="h-3.5 w-3.5" /> },
                    { key: 'devices', label: 'Device Edits', icon: <Cpu className="h-3.5 w-3.5" /> },
                    { key: 'payments', label: 'Payments', icon: <CreditCard className="h-3.5 w-3.5" /> },
                    { key: 'expiry', label: 'SIM Expiry', icon: <BellRing className="h-3.5 w-3.5" /> },
                    { key: 'broadcasts', label: 'Broadcasts', icon: <Megaphone className="h-3.5 w-3.5" /> },
                    { key: 'sound', label: 'Chime & Vibe', icon: <Volume2 className="h-3.5 w-3.5" /> },
                  ] as const
                ).map((item) => {
                  const enabled = Boolean(prefs[item.key]);
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => void onUpdatePrefs({ [item.key]: !enabled })}
                      className={`flex items-center justify-between rounded-xl border px-2.5 py-2 text-xs font-semibold transition ${
                        enabled
                          ? 'border-emerald-200 bg-white text-slate-800 dark:border-emerald-900 dark:bg-slate-900 dark:text-slate-100'
                          : 'border-slate-200 bg-slate-100/80 text-slate-400 dark:border-slate-800 dark:bg-slate-900/40'
                      }`}
                    >
                      <span className="flex items-center gap-1.5 truncate">
                        {item.icon}
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          enabled ? 'bg-emerald-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Admin Quick Team Broadcast Composer */}
          {isAdmin && broadcastOpen && (
            <form
              onSubmit={handleBroadcastSubmit}
              className="space-y-2.5 rounded-2xl border border-rose-200 bg-rose-50/50 p-3 dark:border-rose-900/60 dark:bg-rose-950/20"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-rose-700 dark:text-rose-300">
                  Send Team Push Broadcast
                </span>
                <button
                  type="button"
                  onClick={() => setBroadcastOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-white dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <input
                type="text"
                required
                value={bTitle}
                onChange={(e) => setBTitle(e.target.value)}
                placeholder="Alert heading (e.g. Renewal Cutoff Today)"
                className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <textarea
                rows={2}
                required
                value={bBody}
                onChange={(e) => setBBody(e.target.value)}
                placeholder="Message to push to background phones & browsers..."
                className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-900 dark:text-white"
              />
              <div className="flex items-center gap-2">
                <select
                  value={bTarget}
                  onChange={(e) => setBTarget(e.target.value)}
                  className="flex-1 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                >
                  <option value="">All Subscribed Staff</option>
                  {teamUsers
                    .filter((u) => u.active && u.email)
                    .map((u) => (
                      <option key={u.email} value={u.email}>
                        {u.name} ({u.role})
                      </option>
                    ))}
                </select>
                <button
                  type="submit"
                  disabled={sendingBroadcast}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{sendingBroadcast ? 'Sending...' : 'Push'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Fleet Attention Quick Chips */}
          <div className={`grid gap-2 ${isLimitedWorker ? 'grid-cols-2' : 'grid-cols-3'}`}>
            <button
              type="button"
              onClick={() => onSelectFleetFilter('expired')}
              className="rounded-xl border border-rose-200/80 bg-rose-50/70 px-2.5 py-2 text-left transition hover:bg-rose-100/70 dark:border-rose-900/50 dark:bg-rose-950/30"
            >
              <div className="font-mono-num text-sm font-bold text-rose-700 dark:text-rose-300">
                {expiredCount}
              </div>
              <div className="text-[10px] font-semibold text-rose-600/90 dark:text-rose-400">
                Expired SIMs
              </div>
            </button>
            <button
              type="button"
              onClick={() => onSelectFleetFilter('soon30')}
              className="rounded-xl border border-amber-200/80 bg-amber-50/70 px-2.5 py-2 text-left transition hover:bg-amber-100/70 dark:border-amber-900/50 dark:bg-amber-950/30"
            >
              <div className="font-mono-num text-sm font-bold text-amber-700 dark:text-amber-300">
                {soon30Count}
              </div>
              <div className="text-[10px] font-semibold text-amber-600/90 dark:text-amber-400">
                Expiring &le;30d
              </div>
            </button>
            {!isLimitedWorker && (
              <button
                type="button"
                onClick={() => onSelectFleetFilter('due')}
                className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-left transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/60"
              >
                <div className="font-mono-num text-sm font-bold text-slate-800 dark:text-slate-100">
                  {dueCount}
                </div>
                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  Accounts Due
                </div>
              </button>
            )}
          </div>

          {/* Category Filter Tabs + Mark Read */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'chat', label: 'Messages' },
                  { id: 'devices', label: 'Devices' },
                  { id: 'alerts', label: 'Alerts' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                    tab === t.id
                      ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-900 dark:text-white'
                      : 'text-slate-500 hover:text-slate-800 dark:text-slate-400'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onMarkAllRead}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                title="Mark all read"
              >
                <CheckCheck className="h-3.5 w-3.5" />
              </button>
              {(localFeed.length > 0 || (isAdmin && (edgeStatus?.feed?.length || 0) > 0)) && (
                <button
                  type="button"
                  onClick={() => void onClearAll()}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                  title="Clear notifications"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Live & Edge Persisted Notification Feed */}
          {mergedFeed.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 py-10 text-center dark:border-slate-800">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800">
                <Bell className="h-5 w-5" />
              </div>
              <p className="mt-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
                All caught up!
              </p>
              <p className="mt-0.5 max-w-[230px] text-[11px] text-slate-400">
                Incoming Team Chat messages, SIM activations, and scheduled alerts appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2 pb-4">
              {mergedFeed.map((item) => {
                const meta = CATEGORY_META[item.category] || CATEGORY_META.devices;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelectAlert(item.view, item.roomId)}
                    className={`group flex w-full items-start gap-3 rounded-2xl border p-3 text-left transition ${
                      item.unread
                        ? 'border-sky-200 bg-sky-50/40 hover:bg-sky-50 dark:border-sky-900/60 dark:bg-sky-950/20'
                        : 'border-slate-200/80 bg-white hover:border-slate-300 hover:bg-slate-50/70 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div
                      className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${meta.badgeCls}`}
                    >
                      {meta.icon}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-slate-900 dark:text-white">
                          {item.title}
                        </span>
                        <span className="shrink-0 text-[10px] font-medium text-slate-400">
                          {item.timeLabel}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300">
                        {item.body}
                      </p>
                      <div className="mt-1.5 flex items-center gap-2 text-[10px] font-medium text-slate-400">
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {meta.label}
                        </span>
                        {item.actorName && <span>by {item.actorName}</span>}
                        {typeof item.deliveredCount === 'number' && item.deliveredCount > 0 && (
                          <span>· {item.deliveredCount} pushed</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
};
