import { Capacitor } from '@capacitor/core';
import { auth } from '../lib/firebase';
import type { PortalUser, SimRecord } from '../types/sim';
import { getExpiryHealth } from '../utils/simHelpers';

const PROD_EDGE_ORIGIN = 'https://abstracker-device-manager.abstracker0.workers.dev';

export type EdgePushCategory = 'chat' | 'devices' | 'payments' | 'expiry' | 'broadcast';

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
  view: string;
  roomId?: string;
  createdAt: string;
  deliveredCount: number;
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
  if (host.endsWith('.workers.dev')) return '';
  return PROD_EDGE_ORIGIN;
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

export async function getBrowserPushSubscription(): Promise<PushSubscription | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    return await reg.pushManager.getSubscription();
  } catch {
    return null;
  }
}

export async function subscribeBrowserToCloudflarePush(
  user: PortalUser
): Promise<{
  ok: boolean;
  subscribed: boolean;
  myDevicesCount?: number;
  teamDevicesCount?: number;
  error?: string;
}> {
  if (!isWebPushSupported()) {
    return { ok: false, subscribed: false, error: 'Web Push requires browser Service Worker support' };
  }

  try {
    const headers = await getBearerHeaders(true);
    if (!headers) return { ok: false, subscribed: false, error: 'Sign in required' };

    const base = getPushApiBase();
    const keyRes = await fetch(`${base}/api/push/vapid-public-key`);
    if (!keyRes.ok) {
      throw new Error(`Failed to fetch VAPID public key (${keyRes.status})`);
    }
    const { publicKey } = (await keyRes.json()) as { publicKey?: string };
    if (!publicKey) throw new Error('Missing VAPID public key from Edge Worker');

    const reg =
      (await navigator.serviceWorker.getRegistration('/sw.js')) ||
      (await navigator.serviceWorker.register('/sw.js'));
    await navigator.serviceWorker.ready;

    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }

    const subJson = sub.toJSON();
    if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
      throw new Error('Browser did not return valid encryption keys');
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
      throw new Error(data.error || `Subscription failed (${saveRes.status})`);
    }

    return {
      ok: true,
      subscribed: true,
      myDevicesCount: data.myDevicesCount,
      teamDevicesCount: data.teamDevicesCount,
    };
  } catch (err) {
    return {
      ok: false,
      subscribed: false,
      error: err instanceof Error ? err.message : 'Unable to register background push',
    };
  }
}

export async function unsubscribeBrowserFromCloudflarePush(): Promise<void> {
  if (!isWebPushSupported()) return;
  try {
    const sub = await getBrowserPushSubscription();
    if (!sub) return;
    const headers = await getBearerHeaders(true);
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

export async function fetchEdgePushStatus(): Promise<EdgePushStatus | null> {
  try {
    const headers = await getBearerHeaders(false);
    if (!headers) return null;
    const res = await fetch(`${getPushApiBase()}/api/push/status`, { headers });
    if (!res.ok) return null;
    return (await res.json()) as EdgePushStatus;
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

export async function clearEdgeNotificationFeed(): Promise<boolean> {
  try {
    const headers = await getBearerHeaders(false);
    if (!headers) return false;
    const res = await fetch(`${getPushApiBase()}/api/push/feed`, {
      method: 'DELETE',
      headers,
    });
    return res.ok;
  } catch {
    return false;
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
