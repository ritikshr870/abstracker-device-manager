import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { StatusBar, Style } from '@capacitor/status-bar';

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
const dispatchedTags = new Set<string>();

function playSubtleChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(988, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    // Ignore autoplay AudioContext restrictions before user interaction
  }
}

export async function initNotificationEngine(
  onNotificationClick: (data: { view?: string; roomId?: string; deviceId?: string }) => void
): Promise<() => void> {
  const cleanups: (() => void)[] = [];

  if (Capacitor.isNativePlatform()) {
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      await StatusBar.setBackgroundColor({ color: '#0f172a' });
    } catch {
      // Ignore if unavailable
    }

    try {
      await LocalNotifications.createChannel({
        id: 'abstracker_alerts',
        name: 'ABSTracker Alerts & Chat',
        description: 'Live team chat messages and device activation alerts',
        importance: 5,
        visibility: 1,
        vibration: true,
      });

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

export async function dispatchPushNotification(payload: AppNotificationPayload): Promise<void> {
  if (dispatchedTags.has(payload.tag)) return;
  dispatchedTags.add(payload.tag);
  if (dispatchedTags.size > 300) {
    const first = dispatchedTags.values().next().value;
    if (first) dispatchedTags.delete(first);
  }

  playSubtleChime();

  const perm = await getNotificationPermissionState();
  if (perm !== 'granted') return;

  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.schedule({
        notifications: [
          {
            id: payload.id || Math.floor(Date.now() % 2_000_000_000),
            title: payload.title,
            body: payload.body,
            channelId: 'abstracker_alerts',
            extra: payload.data || {},
          },
        ],
      });
    } catch {
      // Ignore native scheduling error
    }
    return;
  }

  try {
    if (swReg && 'showNotification' in swReg) {
      await swReg.showNotification(payload.title, {
        body: payload.body,
        icon: '/icon-192.png',
        badge: '/icon-192.png',
        tag: payload.tag,
        data: payload.data || {},
      });
      return;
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
    }
  } catch {
    // Ignore restricted Notification fallback
  }
}
