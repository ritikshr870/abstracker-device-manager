import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { StatusBar } from '@capacitor/status-bar';

interface AbsEdgeNavPlugin {
  consumePendingNavigation(): Promise<{ view?: string; roomId?: string }>;
}

const AbsEdgeNav = registerPlugin<AbsEdgeNavPlugin>('AbsEdgePush');

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface AppNotificationPayload {
  id?: number;
  title: string;
  body: string;
  tag: string;
  data?: {
    view?: string;
    roomId?: string;
    deviceId?: string;
  };
}

let swReg: ServiceWorkerRegistration | null = null;
let channelReady = false;
let nextNotifId = Math.floor(Date.now() % 1_000_000) + 100;
const SOUND_KEY = 'abstracker-sound-alerts';
const dispatchedTags = new Set<string>();

export function isSoundAlertEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  return localStorage.getItem(SOUND_KEY) !== 'off';
}

export function setSoundAlertEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  localStorage.setItem(SOUND_KEY, enabled ? 'on' : 'off');
}

export function consumeInitialNotificationTarget(): { view?: string; roomId?: string } | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(window.location.href);
  const view = url.searchParams.get('notifView') || undefined;
  const roomId = url.searchParams.get('notifRoom') || undefined;
  if (!view && !roomId) return null;
  url.searchParams.delete('notifView');
  url.searchParams.delete('notifRoom');
  window.history.replaceState({}, '', url.pathname + url.search + url.hash);
  return { view, roomId };
}

export function isNativeApp(): boolean {
  return Capacitor.isNativePlatform();
}

function playSubtleChime(): void {
  if (typeof window === 'undefined' || !isSoundAlertEnabled()) return;
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate([90, 40, 90]);
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(784, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1046.5, ctx.currentTime + 0.09);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay / AudioContext restrictions before user gesture
  }
}

async function ensureNativeChannel(): Promise<void> {
  if (!Capacitor.isNativePlatform() || channelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: 'abstracker_alerts',
      name: 'ABSTracker Messages & Alerts',
      description: 'Live team chat messages and fleet device notifications',
      importance: 5,
      visibility: 1,
      vibration: true,
    });
    channelReady = true;
  } catch {
    // Channel may already exist or API < 26
  }
}

export async function initNotificationEngine(
  onNotificationClick: (data: { view?: string; roomId?: string; deviceId?: string }) => void
): Promise<() => void> {
  const cleanups: (() => void)[] = [];

  if (Capacitor.isNativePlatform()) {
    try {
      await StatusBar.setOverlaysWebView({ overlay: true });
      await StatusBar.hide();
    } catch {
      // Ignore if unavailable
    }

    await ensureNativeChannel();

    try {
      const handle = await LocalNotifications.addListener(
        'localNotificationActionPerformed',
        (event) => {
          const extra = (event.notification?.extra || {}) as {
            view?: string;
            roomId?: string;
            deviceId?: string;
          };
          onNotificationClick(extra);
        }
      );
      cleanups.push(() => {
        void handle.remove();
      });

      const onNativeNav = (ev: Event) => {
        const detail = (ev as CustomEvent<{ view?: string; roomId?: string }>).detail;
        if (detail?.view) onNotificationClick(detail);
      };
      window.addEventListener('abstrackerNotifNav', onNativeNav);
      cleanups.push(() => {
        window.removeEventListener('abstrackerNotifNav', onNativeNav);
      });

      const pending = await AbsEdgeNav.consumePendingNavigation().catch(() => null);
      if (pending?.view) {
        onNotificationClick({
          view: pending.view,
          roomId: pending.roomId || undefined,
        });
      }
    } catch {
      // Ignore native setup errors
    }
  } else if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      swReg = await navigator.serviceWorker.register('/sw.js');
    } catch {
      swReg = null;
    }

    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'ABSTRACKER_NOTIF_CLICK') {
        onNotificationClick(event.data.data || {});
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    cleanups.push(() => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    });
  }

  return () => {
    for (const fn of cleanups) fn();
  };
}

export async function getNotificationPermissionState(): Promise<NotificationPermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'default';
    } catch {
      return 'unsupported';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestPushPermission(): Promise<NotificationPermissionState> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNativeChannel();
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return 'denied';
  }
}

export async function dispatchPushNotification(
  payload: AppNotificationPayload,
  forceUnique = false
): Promise<boolean> {
  if (!forceUnique && dispatchedTags.has(payload.tag)) return false;
  dispatchedTags.add(payload.tag);
  if (dispatchedTags.size > 400) {
    const first = dispatchedTags.values().next().value;
    if (first) dispatchedTags.delete(first);
  }

  playSubtleChime();

  const perm = await getNotificationPermissionState();
  if (perm !== 'granted') return false;

  if (Capacitor.isNativePlatform()) {
    try {
      await ensureNativeChannel();
      nextNotifId = (nextNotifId % 2_000_000_000) + 1;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: payload.id || nextNotifId,
            title: payload.title,
            body: payload.body,
            channelId: 'abstracker_alerts',
            smallIcon: 'ic_stat_abstracker',
            iconColor: '#E11D48',
            extra: payload.data || {},
          },
        ],
      });
      return true;
    } catch {
      return false;
    }
  }

  try {
    if ('serviceWorker' in navigator) {
      const reg = swReg || (await navigator.serviceWorker.ready.catch(() => null));
      if (reg && 'showNotification' in reg) {
        await reg.showNotification(payload.title, {
          body: payload.body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: payload.tag,
          data: payload.data || {},
        });
        return true;
      }
    }
    if ('Notification' in window) {
      const n = new Notification(payload.title, {
        body: payload.body,
        icon: '/icon-192.png',
        tag: payload.tag,
      });
      n.onclick = () => {
        window.focus();
        n.close();
      };
      return true;
    }
  } catch {
    // Ignore restricted Notification constructor on mobile WebView
  }
  return false;
}
