import { Capacitor, registerPlugin } from '@capacitor/core';
import { auth } from '../lib/firebase';
import type { PortalUser, SimRecord } from '../types/sim';
import { getExpiryHealth } from '../utils/simHelpers';

const PROD_EDGE_ORIGIN = 'https://device-management.abstracker.in';
const CLIENT_ID_KEY = 'abstracker-push-client-id';
const APK_TOKEN_KEY = 'abstracker-apk-device-token';
const PUSH_MODE_KEY = 'abstracker-push-mode';

export type EdgePushCategory = 'chat' | 'devices' | 'payments' | 'expiry' | 'broadcast';
export type PushRegistrationMode = 'webpush' | 'edge-sync' | 'android-apk' | 'none';

interface AbsEdgePushPlugin {
  saveConfig(opts: { edgeUrl: string; deviceToken: string; lastSeenMs: number }): Promise<{ ok: boolean }>;
  updateLastSeen(opts: { lastSeenMs: number }): Promise<{ ok: boolean }>;
  clearConfig(): Promise<{ ok: boolean }>;
  triggerSyncNow(): Promise<{ ok: boolean }>;
  requestBackgroundPermissions(opts?: { force?: boolean }): Promise<{ batteryUnrestricted: boolean; serviceRunning?: boolean }>;
  getBackgroundStatus(): Promise<{ batteryUnrestricted: boolean; serviceRunning?: boolean; notificationsGranted?: boolean }>;
}

const NOTIF_WATERMARK_PREFIX = 'abstracker-notif-watermarks-';

export interface UserNotifWatermarks {
  clearedBeforeMs: number;
  readBeforeMs: number;
}

export function getLocalNotifWatermarks(email?: string): UserNotifWatermarks {
  if (typeof window === 'undefined' || !email) return { clearedBeforeMs: 0, readBeforeMs: 0 };
  try {
    const raw = localStorage.getItem(`${NOTIF_WATERMARK_PREFIX}${email.toLowerCase()}`);
    if (!raw) return { clearedBeforeMs: 0, readBeforeMs: 0 };
    const parsed = JSON.parse(raw) as Partial<UserNotifWatermarks>;
    return {
      clearedBeforeMs: Number(parsed.clearedBeforeMs) || 0,
      readBeforeMs: Number(parsed.readBeforeMs) || 0,
    };
  } catch {
    return { clearedBeforeMs: 0, readBeforeMs: 0 };
  }
}

export function saveLocalNotifWatermarks(
  email: string | undefined,
  patch: Partial<UserNotifWatermarks>
): UserNotifWatermarks {
  const prev = getLocalNotifWatermarks(email);
  const next: UserNotifWatermarks = {
    clearedBeforeMs: Math.max(prev.clearedBeforeMs, Number(patch.clearedBeforeMs) || 0),
    readBeforeMs: Math.max(prev.readBeforeMs, Number(patch.readBeforeMs) || 0),
  };
  if (typeof window !== 'undefined' && email) {
    try {
      localStorage.setItem(`${NOTIF_WATERMARK_PREFIX}${email.toLowerCase()}`, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

const AbsEdgePush = registerPlugin<AbsEdgePushPlugin>('AbsEdgePush');

export interface EdgePushPrefs {
  chat: boolean;
  devices: boolean;
  payments: boolean;
  expiry: boolean;
  broadcasts: boolean;
  sound: boolean;
  updatedAt?: string;
}

export interface EdgeSubscribedDevice {
  id: string;
  uid: string;
  email: string;
  name: string;
  role: string;
  channel?: 'webpush' | 'edge-sync' | 'android-apk';
  deviceLabel: string;
  endpointOrigin: string;
  createdAt: string;
  updatedAt: string;
}

export interface EdgeFeedItem {
  id: string;
  category: EdgePushCategory;
  title: string;
  body: string;
  actorEmail: string;
  actorName: string;
  targetEmail?: string;
  targetRoles?: string[];
  includeSelf?: boolean;
  view: string;
  roomId?: string;
  createdAt: string;
  deliveredCount: number;
  unread?: boolean;
}

export interface EdgeCronRunInfo {
  ranAt: string;
  cron?: string;
  status: string;
  attempted?: number;
  delivered?: number;
}

export interface EdgePushStatus {
  ok: boolean;
  userEmail: string;
  myDevices: EdgeSubscribedDevice[];
  teamDevicesCount: number;
  teamSubscribedUsersCount: number;
  prefs: EdgePushPrefs;
  feed: EdgeFeedItem[];
  clearedBeforeMs?: number;
  readBeforeMs?: number;
  lastCron?: EdgeCronRunInfo | null;
}

export const DEFAULT_EDGE_PREFS: EdgePushPrefs = {
  chat: true,
  devices: true,
  payments: true,
  expiry: true,
  broadcasts: true,
  sound: true,
};

export function getPushApiBase(): string {
  if (typeof window === 'undefined') return PROD_EDGE_ORIGIN;
  if (Capacitor.isNativePlatform()) return PROD_EDGE_ORIGIN;
  const host = window.location.hostname;
  if (host.endsWith('.workers.dev') || host.endsWith('.abstracker.in')) return '';
  if (window.location.protocol === 'https:' && !/^localhost$|^127\.0\.0\.1$/.test(host)) {
    return '';
  }
  return PROD_EDGE_ORIGIN;
}

function getOrCreateClientId(): string {
  if (typeof window === 'undefined') return 'server';
  let id = localStorage.getItem(CLIENT_ID_KEY);
  if (!id) {
    id = typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_ID_KEY, id);
  }
  return id;
}

export function getSavedPushMode(): PushRegistrationMode {
  if (typeof window === 'undefined') return 'none';
  const saved = localStorage.getItem(PUSH_MODE_KEY);
  if (saved === 'webpush' || saved === 'edge-sync' || saved === 'android-apk') return saved;
  return 'none';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) {
    out[i] = raw.charCodeAt(i);
  }
  return out;
}

async function getBearerHeaders(includeJson = true): Promise<Record<string, string> | null> {
  const token = await auth.currentUser?.getIdToken().catch(() => null);
  if (!token) return null;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
  };
  if (includeJson) headers['Content-Type'] = 'application/json';
  return headers;
}

export function isWebPushSupported(): boolean {
  if (typeof window === 'undefined' || Capacitor.isNativePlatform()) return false;
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

async function waitForServiceWorkerReady(timeoutMs = 6000): Promise<ServiceWorkerRegistration> {
  let reg = await navigator.serviceWorker.getRegistration('/');
  if (!reg) {
    reg = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  }
  await Promise.race([
    navigator.serviceWorker.ready,
    new Promise<never>((_, reject) =>
      window.setTimeout(() => reject(new Error('Service Worker activation timed out')), timeoutMs)
    ),
  ]);
  return (await navigator.serviceWorker.getRegistration('/')) || reg;
}

export async function getBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    if (!reg) return null;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

async function registerClientSyncFallback(
  user: PortalUser,
  headers: Record<string, string>,
  channel: 'android-apk' | 'edge-sync'
): Promise<{
  ok: boolean;
  deviceToken?: string;
  myDevicesCount?: number;
  teamDevicesCount?: number;
  error?: string;
}> {
  const base = getPushApiBase();
  const res = await fetch(`${base}/api/push/subscribe-client`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      clientId: getOrCreateClientId(),
      channel,
      userName: user.name,
      userRole: user.role,
      existingDeviceToken:
        channel === 'android-apk' ? localStorage.getItem(APK_TOKEN_KEY) || undefined : undefined,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    deviceToken?: string;
    myDevicesCount?: number;
    teamDevicesCount?: number;
  };
  if (!res.ok || !data.ok) {
    return { ok: false, error: data.error || `HTTP ${res.status}` };
  }
  return {
    ok: true,
    deviceToken: data.deviceToken,
    myDevicesCount: data.myDevicesCount,
    teamDevicesCount: data.teamDevicesCount,
  };
}

export async function subscribeBrowserToCloudflarePush(
  user: PortalUser
): Promise<{
  ok: boolean;
  subscribed: boolean;
  mode: PushRegistrationMode;
  diagnostic?: string;
  myDevicesCount?: number;
  teamDevicesCount?: number;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders(true);
    if (!headers) {
      return { ok: false, subscribed: false, mode: 'none', error: 'Sign in required first.' };
    }

    // 1. Native Android APK Path: Issue scoped device token + configure WorkManager background sync
    if (Capacitor.isNativePlatform()) {
      const apkRes = await registerClientSyncFallback(user, headers, 'android-apk');
      if (!apkRes.ok) {
        return {
          ok: false,
          subscribed: false,
          mode: 'none',
          error: apkRes.error || 'Could not register Android device with Cloudflare Edge',
        };
      }
      if (apkRes.deviceToken) {
        localStorage.setItem(APK_TOKEN_KEY, apkRes.deviceToken);
        await AbsEdgePush.saveConfig({
          edgeUrl: PROD_EDGE_ORIGIN,
          deviceToken: apkRes.deviceToken,
          lastSeenMs: Date.now(),
        }).catch(() => {});
      }
      localStorage.setItem(PUSH_MODE_KEY, 'android-apk');
      return {
        ok: true,
        subscribed: true,
        mode: 'android-apk',
        diagnostic: 'Android native background WorkManager & live alerts synced to Cloudflare Edge.',
        myDevicesCount: apkRes.myDevicesCount,
        teamDevicesCount: apkRes.teamDevicesCount,
      };
    }

    // 2. Web Browser VAPID Web Push Path
    if (!isWebPushSupported()) {
      const syncRes = await registerClientSyncFallback(user, headers, 'edge-sync');
      if (!syncRes.ok) {
        return {
          ok: false,
          subscribed: false,
          mode: 'none',
          error: syncRes.error || 'Push API not supported in this browser.',
        };
      }
      localStorage.setItem(PUSH_MODE_KEY, 'edge-sync');
      return {
        ok: true,
        subscribed: true,
        mode: 'edge-sync',
        diagnostic: 'Live Cloudflare Edge Sync active (browser lacks Web PushManager).',
        myDevicesCount: syncRes.myDevicesCount,
        teamDevicesCount: syncRes.teamDevicesCount,
      };
    }

    if (Notification.permission === 'denied') {
      return {
        ok: false,
        subscribed: false,
        mode: 'none',
        error: 'Browser notification permission is Blocked. Open Site Settings in the address bar and set Notifications to Allow.',
      };
    }

    const base = getPushApiBase();
    try {
      const keyRes = await fetch(`${base}/api/push/vapid-public-key`);
      if (!keyRes.ok) {
        throw new Error(`Failed to load VAPID public key (${keyRes.status})`);
      }
      const { publicKey } = (await keyRes.json()) as { publicKey?: string };
      if (!publicKey) throw new Error('Missing VAPID public key from Cloudflare Worker');

      const reg = await waitForServiceWorkerReady(6000);
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      const subJson = sub.toJSON();
      if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
        throw new Error('Browser PushManager did not return valid encryption keys');
      }

      const saveRes = await fetch(`${base}/api/push/subscribe`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          subscription: subJson,
          userName: user.name,
          userRole: user.role,
        }),
      });

      const data = (await saveRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        myDevicesCount?: number;
        teamDevicesCount?: number;
      };

      if (!saveRes.ok || !data.ok) {
        throw new Error(data.error || `Subscription rejected (${saveRes.status})`);
      }

      localStorage.setItem(PUSH_MODE_KEY, 'webpush');
      return {
        ok: true,
        subscribed: true,
        mode: 'webpush',
        diagnostic: 'Closed-tab Cloudflare Web Push (VAPID) is active on this browser.',
        myDevicesCount: data.myDevicesCount,
        teamDevicesCount: data.teamDevicesCount,
      };
    } catch (webPushErr) {
      // Browser/WebView rejected Google/Mozilla Push Service (common in Brave default, Incognito, or embedded preview panes):
      // seamlessly fall back to Cloudflare Edge Live Sync so notifications still work reliably.
      const reason =
        webPushErr instanceof Error ? webPushErr.message : 'Browser push service unavailable';
      const syncRes = await registerClientSyncFallback(user, headers, 'edge-sync');
      if (syncRes.ok) {
        localStorage.setItem(PUSH_MODE_KEY, 'edge-sync');
        return {
          ok: true,
          subscribed: true,
          mode: 'edge-sync',
          diagnostic: `Edge Live Sync active (${reason}). For closed-tab push, open the HTTPS portal in standard Chrome/Edge.`,
          myDevicesCount: syncRes.myDevicesCount,
          teamDevicesCount: syncRes.teamDevicesCount,
        };
      }
      return {
        ok: false,
        subscribed: false,
        mode: 'none',
        error: reason,
      };
    }
  } catch (err) {
    return {
      ok: false,
      subscribed: false,
      mode: 'none',
      error: err instanceof Error ? err.message : 'Unable to enable background notifications',
    };
  }
}

export async function unsubscribeBrowserFromCloudflarePush(): Promise<void> {
  try {
    const headers = await getBearerHeaders(true);
    if (Capacitor.isNativePlatform()) {
      const apkTok = localStorage.getItem(APK_TOKEN_KEY);
      if (apkTok && headers) {
        await fetch(`${getPushApiBase()}/api/push/apk-unregister`, {
          method: 'POST',
          headers,
          body: JSON.stringify({ deviceToken: apkTok }),
        }).catch(() => {});
      }
      localStorage.removeItem(APK_TOKEN_KEY);
      localStorage.removeItem(PUSH_MODE_KEY);
      await AbsEdgePush.clearConfig().catch(() => {});
      return;
    }

    localStorage.removeItem(PUSH_MODE_KEY);
    if (!isWebPushSupported()) return;
    const sub = await getBrowserPushSubscription();
    if (!sub) return;
    if (headers) {
      await fetch(`${getPushApiBase()}/api/push/unsubscribe`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
    }
    await sub.unsubscribe().catch(() => {});
  } catch {
    // Ignore unsubscribe cleanup issues
  }
}

export async function triggerNativeBackgroundSyncNow(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  await AbsEdgePush.triggerSyncNow().catch(() => {});
}

export async function requestAndroidBackgroundPermissions(force = false): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await AbsEdgePush.requestBackgroundPermissions({ force });
    return Boolean(res?.batteryUnrestricted);
  } catch {
    return false;
  }
}

export async function getAndroidBatteryUnrestricted(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const res = await AbsEdgePush.getBackgroundStatus();
    return Boolean(res?.batteryUnrestricted);
  } catch {
    return true;
  }
}

export function connectEdgeRealtimeSocket(
  onAlert: (alert: EdgeFeedItem) => void,
  onConnectionChange?: (connected: boolean) => void,
  options?: {
    userRole?: string;
    onInboxSync?: (sync: { clearedBeforeMs?: number; readBeforeMs?: number }) => void;
  }
): () => void {
  if (typeof window === 'undefined') return () => {};
  let ws: WebSocket | null = null;
  let pingTimer: number | null = null;
  let reconnectTimer: number | null = null;
  let closed = false;
  let attempt = 0;

  const cleanupTimers = () => {
    if (pingTimer) {
      window.clearInterval(pingTimer);
      pingTimer = null;
    }
    if (reconnectTimer) {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const connect = async () => {
    if (closed) return;
    const apkTok = Capacitor.isNativePlatform() ? localStorage.getItem(APK_TOKEN_KEY) : null;
    const token = apkTok || (await auth.currentUser?.getIdToken().catch(() => null));
    if (!token || closed) return;

    const base = getPushApiBase() || window.location.origin;
    const wsBase = base.replace(/^https:\/\//, 'wss://').replace(/^http:\/\//, 'ws://');
    const roleParam = options?.userRole ? `&role=${encodeURIComponent(options.userRole)}` : '';
    const wsUrl = `${wsBase}/api/push/ws?token=${encodeURIComponent(token)}&clientId=${encodeURIComponent(getOrCreateClientId())}${roleParam}`;

    try {
      ws = new WebSocket(wsUrl);
      ws.onopen = () => {
        attempt = 0;
        onConnectionChange?.(true);
        cleanupTimers();
        pingTimer = window.setInterval(() => {
          if (ws && ws.readyState === WebSocket.OPEN) {
            ws.send('ping');
          }
        }, 25000);
      };
      ws.onmessage = (ev) => {
        if (ev.data === 'pong') return;
        try {
          const parsed = JSON.parse(String(ev.data)) as {
            type?: string;
            alert?: EdgeFeedItem;
            clearedBeforeMs?: number;
            readBeforeMs?: number;
          };
          if (parsed.type === 'alert' && parsed.alert) {
            onAlert(parsed.alert);
          } else if (parsed.type === 'inbox_sync') {
            options?.onInboxSync?.({
              clearedBeforeMs: parsed.clearedBeforeMs,
              readBeforeMs: parsed.readBeforeMs,
            });
          }
        } catch {
          // Ignore non-JSON frames
        }
      };
      ws.onerror = () => {
        onConnectionChange?.(false);
      };
      ws.onclose = () => {
        onConnectionChange?.(false);
        cleanupTimers();
        if (!closed) {
          attempt = Math.min(attempt + 1, 5);
          const delay = Math.min(20000, Math.pow(2, attempt) * 1000);
          reconnectTimer = window.setTimeout(() => {
            void connect();
          }, delay);
        }
      };
    } catch {
      onConnectionChange?.(false);
    }
  };

  void connect();

  return () => {
    closed = true;
    cleanupTimers();
    onConnectionChange?.(false);
    if (ws) {
      try {
        ws.close(1000, 'signout');
      } catch {
        // Ignore close error
      }
      ws = null;
    }
  };
}

export async function fetchEdgePushStatus(userRole?: string): Promise<EdgePushStatus | null> {
  try {
    const headers = await getBearerHeaders(false);
    if (!headers) return null;
    const roleQuery = userRole ? `?role=${encodeURIComponent(userRole)}` : '';
    const res = await fetch(`${getPushApiBase()}/api/push/status${roleQuery}`, { headers });
    if (!res.ok) return null;
    return (await res.json()) as EdgePushStatus;
  } catch {
    return null;
  }
}

export async function pollEdgeFeedSince(
  sinceMs: number
): Promise<{ serverTimeMs: number; items: EdgeFeedItem[] } | null> {
  try {
    const headers = await getBearerHeaders(false);
    if (!headers) return null;
    const res = await fetch(`${getPushApiBase()}/api/push/apk-feed?since=${sinceMs}`, { headers });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      ok?: boolean;
      serverTimeMs?: number;
      items?: EdgeFeedItem[];
    };
    if (!data.ok) return null;
    return {
      serverTimeMs: data.serverTimeMs || Date.now(),
      items: Array.isArray(data.items) ? data.items : [],
    };
  } catch {
    return null;
  }
}

export async function updateEdgePushPrefs(
  patch: Partial<EdgePushPrefs>
): Promise<EdgePushPrefs | null> {
  try {
    const headers = await getBearerHeaders(true);
    if (!headers) return null;
    const res = await fetch(`${getPushApiBase()}/api/push/preferences`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { prefs?: EdgePushPrefs };
    return data.prefs || null;
  } catch {
    return null;
  }
}

export async function dispatchEdgeBackgroundPush(input: {
  category: EdgePushCategory;
  title: string;
  body: string;
  tag?: string;
  actorName?: string;
  targetEmail?: string;
  targetRoles?: string[];
  view?: string;
  roomId?: string;
  includeSelf?: boolean;
}): Promise<{ ok: boolean; targetedDevices?: number }> {
  try {
    const headers = await getBearerHeaders(true);
    if (!headers) return { ok: false };
    const res = await fetch(`${getPushApiBase()}/api/push/dispatch`, {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    if (!res.ok) return { ok: false };
    return (await res.json()) as { ok: boolean; targetedDevices?: number };
  } catch {
    return { ok: false };
  }
}

export async function sendEdgeTestPush(): Promise<{
  ok: boolean;
  attempted: number;
  delivered: number;
  wsSent?: number;
  results?: Array<{ id: string; deviceLabel: string; status: number; ok: boolean; error?: string }>;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders(true);
    if (!headers) return { ok: false, attempted: 0, delivered: 0, error: 'Sign in required' };
    const res = await fetch(`${getPushApiBase()}/api/push/test`, {
      method: 'POST',
      headers,
    });
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      attempted?: number;
      delivered?: number;
      wsSent?: number;
      results?: Array<{ id: string; deviceLabel: string; status: number; ok: boolean; error?: string }>;
      error?: string;
    };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        attempted: 0,
        delivered: 0,
        error: data.error || `HTTP ${res.status}`,
      };
    }
    return {
      ok: true,
      attempted: data.attempted || 0,
      delivered: data.delivered || 0,
      wsSent: data.wsSent || 0,
      results: data.results || [],
    };
  } catch (err) {
    return {
      ok: false,
      attempted: 0,
      delivered: 0,
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function clearEdgeNotificationFeed(
  userEmail?: string
): Promise<{ ok: boolean; clearedBeforeMs: number }> {
  const fallbackMs = Date.now();
  saveLocalNotifWatermarks(userEmail, { clearedBeforeMs: fallbackMs, readBeforeMs: fallbackMs });
  if (Capacitor.isNativePlatform()) {
    void AbsEdgePush.updateLastSeen({ lastSeenMs: fallbackMs }).catch(() => {});
  }
  try {
    const headers = await getBearerHeaders(true);
    if (!headers) return { ok: false, clearedBeforeMs: fallbackMs };
    const res = await fetch(`${getPushApiBase()}/api/push/inbox/clear`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    if (!res.ok) return { ok: false, clearedBeforeMs: fallbackMs };
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      clearedBeforeMs?: number;
      readBeforeMs?: number;
    };
    const clearedMs = Number(data.clearedBeforeMs) || fallbackMs;
    saveLocalNotifWatermarks(userEmail, {
      clearedBeforeMs: clearedMs,
      readBeforeMs: Number(data.readBeforeMs) || clearedMs,
    });
    return { ok: Boolean(data.ok), clearedBeforeMs: clearedMs };
  } catch {
    return { ok: false, clearedBeforeMs: fallbackMs };
  }
}

export async function markAllEdgeNotificationsRead(
  userEmail?: string
): Promise<{ ok: boolean; readBeforeMs: number }> {
  const fallbackMs = Date.now();
  saveLocalNotifWatermarks(userEmail, { readBeforeMs: fallbackMs });
  try {
    const headers = await getBearerHeaders(true);
    if (!headers) return { ok: false, readBeforeMs: fallbackMs };
    const res = await fetch(`${getPushApiBase()}/api/push/inbox/read-all`, {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
    if (!res.ok) return { ok: false, readBeforeMs: fallbackMs };
    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      readBeforeMs?: number;
    };
    const readMs = Number(data.readBeforeMs) || fallbackMs;
    saveLocalNotifWatermarks(userEmail, { readBeforeMs: readMs });
    return { ok: Boolean(data.ok), readBeforeMs: readMs };
  } catch {
    return { ok: false, readBeforeMs: fallbackMs };
  }
}

export async function syncFleetSnapshotToEdge(records: SimRecord[]): Promise<void> {
  if (!records || records.length === 0) return;
  try {
    const headers = await getBearerHeaders(true);
    if (!headers) return;

    let expiredCount = 0;
    let soon30Count = 0;
    let dueCount = 0;
    let activeCount = 0;

    for (const r of records) {
      const status = String(r.simStatus || '').toLowerCase();
      if (status.includes('active') && !status.includes('inactive')) activeCount += 1;
      const health = getExpiryHealth(r.activation, r.expiry).state;
      if (health === 'expired') expiredCount += 1;
      else if (health === 'critical') soon30Count += 1;
      if (String(r.paymentStatus || '').toLowerCase() === 'due') dueCount += 1;
    }

    await fetch(`${getPushApiBase()}/api/push/fleet-snapshot`, {
      method: 'PUT',
      headers,
      body: JSON.stringify({
        totalCount: records.length,
        activeCount,
        inactiveCount: records.length - activeCount,
        expiredCount,
        soon30Count,
        dueCount,
      }),
    });
  } catch {
    // Non-critical background cron sync
  }
}
