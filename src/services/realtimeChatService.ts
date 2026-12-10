import {
  limitToLast,
  onDisconnect,
  onValue,
  orderByChild,
  push,
  query,
  ref,
  remove,
  serverTimestamp,
  set,
  update,
  type Unsubscribe,
} from 'firebase/database';
import { rtdb } from '../lib/firebase';
import type {
  ChatDeviceRef,
  ChatMessage,
  ChatPresenceUser,
  ChatRoomMeta,
  PortalUser,
} from '../types/sim';

export const COMPLETE_RTDB_RULES = `{
  "rules": {
    "presence": {
      ".read": "auth != null",
      "$uid": {
        ".write": "auth != null && auth.uid === $uid"
      }
    },
    "chatMessages": {
      "$roomId": {
        ".read": "auth != null",
        ".indexOn": ["createdAt"],
        "$msgId": {
          ".write": "auth != null && ((newData.exists() && newData.child('senderUid').val() === auth.uid) || (!newData.exists() && (data.child('senderUid').val() === auth.uid || auth.token.email == 'abstracker@gmail.com' || auth.token.email == 'shrdevlopers@gmail.com')))"
        }
      }
    },
    "chatMeta": {
      ".read": "auth != null",
      "$roomId": {
        ".write": "auth != null"
      }
    },
    "typing": {
      "$roomId": {
        ".read": "auth != null",
        "$uid": {
          ".write": "auth != null && auth.uid === $uid"
        }
      }
    }
  }
}`;

export function buildDirectRoomId(emailA: string, emailB: string): string {
  const norm = (val: string) =>
    val
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
  const a = norm(emailA);
  const b = norm(emailB);
  return `dm_${[a, b].sort().join('__')}`;
}

export function registerUserPresence(user: PortalUser): () => void {
  const uidKey = user.uid.replace(/[.#$/[\]]/g, '_');
  const presRef = ref(rtdb, `presence/${uidKey}`);
  const connRef = ref(rtdb, '.info/connected');

  const unsubConn = onValue(
    connRef,
    (snap) => {
      if (snap.val() !== true) return;
      void onDisconnect(presRef)
        .update({
          online: false,
          lastSeen: serverTimestamp(),
        })
        .catch(() => {});

      void set(presRef, {
        uid: user.uid,
        email: user.email,
        name: user.name,
        role: user.role,
        department: user.department || '',
        online: true,
        lastSeen: serverTimestamp(),
      }).catch(() => {});
    },
    () => {}
  );

  return () => {
    unsubConn();
    void update(presRef, {
      online: false,
      lastSeen: serverTimestamp(),
    }).catch(() => {});
  };
}

export function subscribePresence(
  onData: (users: ChatPresenceUser[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, 'presence'),
    (snap) => {
      const val = snap.val() as Record<string, Partial<ChatPresenceUser>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.entries(val).map(([key, item]) => ({
        uid: item.uid || key,
        email: item.email || '',
        name: item.name || item.email || 'User',
        role: item.role || 'employee',
        department: item.department || '',
        online: Boolean(item.online),
        lastSeen: Number(item.lastSeen) || 0,
      })) as ChatPresenceUser[];
      onData(list);
    },
    (err) => {
      onError?.(err instanceof Error ? err : new Error('Failed to connect to live presence.'));
    }
  );
}

export function subscribeChatMessages(
  roomId: string,
  onData: (messages: ChatMessage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const safeRoom = roomId.replace(/[.#$/[\]]/g, '_');
  const q = query(
    ref(rtdb, `chatMessages/${safeRoom}`),
    orderByChild('createdAt'),
    limitToLast(200)
  );
  return onValue(
    q,
    (snap) => {
      const val = snap.val() as Record<string, Partial<ChatMessage>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: ChatMessage[] = Object.entries(val)
        .map(([id, m]) => ({
          id,
          roomId: m.roomId || safeRoom,
          senderUid: m.senderUid || '',
          senderEmail: m.senderEmail || '',
          senderName: m.senderName || m.senderEmail || 'User',
          senderRole: m.senderRole || 'employee',
          text: m.text || '',
          deviceRef: m.deviceRef,
          replyToText: m.replyToText,
          replyToSender: m.replyToSender,
          createdAt: Number(m.createdAt) || 0,
        }))
        .sort((a, b) => a.createdAt - b.createdAt);
      onData(list);
    },
    (err) => {
      onError?.(err instanceof Error ? err : new Error('Failed to load messages.'));
    }
  );
}

export function subscribeChatMeta(
  onData: (metaMap: Record<string, ChatRoomMeta>) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, 'chatMeta'),
    (snap) => {
      const val = snap.val() as Record<string, Partial<ChatRoomMeta>> | null;
      if (!val) {
        onData({});
        return;
      }
      const out: Record<string, ChatRoomMeta> = {};
      for (const [k, v] of Object.entries(val)) {
        out[k] = {
          roomId: k,
          lastMessage: v.lastMessage || '',
          lastSenderEmail: v.lastSenderEmail || '',
          lastSenderName: v.lastSenderName || '',
          lastAt: Number(v.lastAt) || 0,
        };
      }
      onData(out);
    },
    () => {}
  );
}

export async function sendChatMessage(
  roomId: string,
  sender: PortalUser,
  payload: {
    text: string;
    deviceRef?: ChatDeviceRef;
    replyToText?: string;
    replyToSender?: string;
  }
): Promise<void> {
  const trimmed = payload.text.trim();
  if (!trimmed && !payload.deviceRef) return;

  const safeRoom = roomId.replace(/[.#$/[\]]/g, '_');
  const msgRef = push(ref(rtdb, `chatMessages/${safeRoom}`));
  const msgData: Record<string, unknown> = {
    roomId: safeRoom,
    senderUid: sender.uid,
    senderEmail: sender.email,
    senderName: sender.name,
    senderRole: sender.role,
    text: trimmed || (payload.deviceRef ? `Shared device ${payload.deviceRef.vehicleNumber || payload.deviceRef.imei}` : ''),
    createdAt: Date.now(),
  };

  if (payload.deviceRef) msgData.deviceRef = payload.deviceRef;
  if (payload.replyToText) msgData.replyToText = payload.replyToText;
  if (payload.replyToSender) msgData.replyToSender = payload.replyToSender;

  await set(msgRef, msgData);

  await set(ref(rtdb, `chatMeta/${safeRoom}`), {
    roomId: safeRoom,
    lastMessage: String(msgData.text).slice(0, 120),
    lastSenderEmail: sender.email,
    lastSenderName: sender.name,
    lastAt: Number(msgData.createdAt),
  }).catch(() => {});
}

export async function deleteChatMessage(roomId: string, messageId: string): Promise<void> {
  const safeRoom = roomId.replace(/[.#$/[\]]/g, '_');
  await remove(ref(rtdb, `chatMessages/${safeRoom}/${messageId}`));
}

export function setTypingIndicator(
  roomId: string,
  user: PortalUser,
  isTyping: boolean
): void {
  const safeRoom = roomId.replace(/[.#$/[\]]/g, '_');
  const uidKey = user.uid.replace(/[.#$/[\]]/g, '_');
  const tRef = ref(rtdb, `typing/${safeRoom}/${uidKey}`);
  if (!isTyping) {
    void remove(tRef).catch(() => {});
    return;
  }
  void onDisconnect(tRef).remove().catch(() => {});
  void set(tRef, {
    name: user.name,
    at: Date.now(),
  }).catch(() => {});
}

export function subscribeTypingIndicators(
  roomId: string,
  currentUid: string,
  onData: (typingNames: string[]) => void
): Unsubscribe {
  const safeRoom = roomId.replace(/[.#$/[\]]/g, '_');
  const myKey = currentUid.replace(/[.#$/[\]]/g, '_');
  return onValue(
    ref(rtdb, `typing/${safeRoom}`),
    (snap) => {
      const val = snap.val() as Record<string, { name?: string; at?: number }> | null;
      if (!val) {
        onData([]);
        return;
      }
      const cutoff = Date.now() - 12000;
      const names = Object.entries(val)
        .filter(([key, item]) => key !== myKey && item?.name && (Number(item.at) || 0) > cutoff)
        .map(([, item]) => String(item.name));
      onData(names);
    },
    () => {}
  );
}
