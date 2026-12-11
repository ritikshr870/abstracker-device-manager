import { DurableObject } from 'cloudflare:workers';
import {
  type PushSubscriptionRecord,
  type VapidKeyBundle,
  type WebPushPayload,
  generateVapidKeys,
  sendEncryptedWebPush,
} from './webpush';

type NotificationCategory = 'chat' | 'devices' | 'payments' | 'expiry' | 'broadcast';

interface StoredSubscriptionMeta {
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

interface ApkDeviceTokenRecord {
  id: string;
  uid: string;
  email: string;
  name: string;
  role: string;
  createdAt: string;
}

interface StoredSubscriptionFull {
  meta: StoredSubscriptionMeta;
  subscription: PushSubscriptionRecord;
}

interface NotificationPrefs {
  chat: boolean;
  devices: boolean;
  payments: boolean;
  expiry: boolean;
  broadcasts: boolean;
  sound: boolean;
  updatedAt?: string;
}

interface FeedItem {
  id: string;
  category: NotificationCategory;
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

interface FleetSnapshot {
  totalCount: number;
  activeCount: number;
  inactiveCount: number;
  expiredCount: number;
  soon30Count: number;
  dueCount: number;
  updatedBy: string;
  updatedAt: string;
}

const DEFAULT_PREFS: NotificationPrefs = {
  chat: true,
  devices: true,
  payments: true,
  expiry: true,
  broadcasts: true,
  sound: true,
};

const KV_VAPID_KEY = 'vapid:keys';
const KV_SUBS_INDEX = 'subs:index';
const KV_FLEET_SNAPSHOT = 'fleet:snapshot';
const KV_CRON_LAST_RUN = 'cron:last_run';
const KV_CRON_LAST_ALERT = 'cron:last_alert_ms';
const ROOT_ADMINS = new Set(['abstracker@gmail.com', 'shrdevlopers@gmail.com']);

function isOriginAllowed(origin: string | null): string | null {
  if (!origin) return null;
  if (
    origin === 'https://device-management.abstracker.in' ||
    origin === 'https://abstracker-device-manager.abstracker0.workers.dev' ||
    /^https:\/\/([a-z0-9-]+\.)?abstracker\.in$/.test(origin) ||
    /^https:\/\/([a-z0-9-]+\.)?workers\.dev$/.test(origin) ||
    origin === 'https://localhost' ||
    origin === 'capacitor://localhost' ||
    origin === 'ionic://localhost' ||
    /^http:\/\/localhost(:\d+)?$/.test(origin) ||
    /^http:\/\/127\.0\.0\.1(:\d+)?$/.test(origin)
  ) {
    return origin;
  }
  return null;
}

function buildCorsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get('Origin');
  const allowed = isOriginAllowed(origin);
  if (!allowed) return {};
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function jsonResponse(
  request: Request,
  body: unknown,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...buildCorsHeaders(request),
    },
  });
}

async function hashEndpoint(endpoint: string): Promise<string> {
  const bytes = new TextEncoder().encode(endpoint);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getOrCreateVapidKeys(env: Env): Promise<VapidKeyBundle> {
  const cached = await env.PUSH_KV.get<VapidKeyBundle>(KV_VAPID_KEY, 'json');
  if (cached?.publicKey && cached?.privateJwk) {
    return cached;
  }
  const fresh = await generateVapidKeys();
  await env.PUSH_KV.put(KV_VAPID_KEY, JSON.stringify(fresh));
  console.log(JSON.stringify({ event: 'vapid_keys_initialized', createdAt: fresh.createdAt }));
  return fresh;
}

async function verifyFirebaseAuth(
  request: Request,
  env: Env
): Promise<{ uid: string; email: string; displayName: string } | null> {
  const authHeader = request.headers.get('Authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken || idToken.length > 8192) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        displayName?: string;
        disabled?: boolean;
      }>;
    };
    const u = data.users?.[0];
    if (!u || u.disabled || !u.localId || !u.email) return null;
    return {
      uid: u.localId,
      email: u.email.trim().toLowerCase(),
      displayName: u.displayName || u.email.split('@')[0],
    };
  } catch {
    return null;
  }
}

async function getSubsIndex(env: Env): Promise<StoredSubscriptionMeta[]> {
  const list = await env.PUSH_KV.get<StoredSubscriptionMeta[]>(KV_SUBS_INDEX, 'json');
  return Array.isArray(list) ? list : [];
}

async function getUserPrefs(env: Env, email: string): Promise<NotificationPrefs> {
  const saved = await env.PUSH_KV.get<Partial<NotificationPrefs>>(`prefs:${email.toLowerCase()}`, 'json');
  return { ...DEFAULT_PREFS, ...(saved || {}) };
}

function isFeedVisibleToUser(
  item: {
    actorEmail: string;
    targetEmail?: string;
    targetRoles?: string[];
    includeSelf?: boolean;
  },
  userEmail: string,
  userRole: string
): boolean {
  const myEmail = userEmail.trim().toLowerCase();
  const myRole = (userRole || 'employee').trim().toLowerCase();
  const targetEmail = (item.targetEmail || '').trim().toLowerCase();
  const actorEmail = (item.actorEmail || '').trim().toLowerCase();

  if (targetEmail) {
    return targetEmail === myEmail;
  }

  if (!item.includeSelf && actorEmail === myEmail) {
    return false;
  }

  if (Array.isArray(item.targetRoles) && item.targetRoles.length > 0) {
    const allowed = item.targetRoles.map((r) => r.trim().toLowerCase());
    if (!allowed.includes(myRole)) {
      return false;
    }
  }

  return true;
}

function isCategoryEnabled(prefs: NotificationPrefs, cat: NotificationCategory): boolean {
  if (cat === 'chat') return prefs.chat;
  if (cat === 'payments') return prefs.payments;
  if (cat === 'expiry') return prefs.expiry;
  if (cat === 'broadcast') return prefs.broadcasts;
  return prefs.devices;
}

async function fanoutWebPush(
  env: Env,
  targets: StoredSubscriptionMeta[],
  payload: WebPushPayload
): Promise<{
  attempted: number;
  delivered: number;
  removedExpired: number;
  results: Array<{ id: string; deviceLabel: string; status: number; ok: boolean; error?: string }>;
}> {
  const webpushTargets = targets.filter((m) => !m.channel || m.channel === 'webpush');
  if (webpushTargets.length === 0) {
    return { attempted: 0, delivered: 0, removedExpired: 0, results: [] };
  }

  const vapid = await getOrCreateVapidKeys(env);
  const expiredIds = new Set<string>();
  const results: Array<{ id: string; deviceLabel: string; status: number; ok: boolean; error?: string }> = [];
  let delivered = 0;

  await Promise.allSettled(
    webpushTargets.map(async (meta) => {
      const full = await env.PUSH_KV.get<StoredSubscriptionFull>(`sub:${meta.id}`, 'json');
      if (!full?.subscription?.endpoint || !full.subscription.keys?.p256dh) {
        expiredIds.add(meta.id);
        return;
      }

      const sendRes = await sendEncryptedWebPush(
        full.subscription,
        payload,
        vapid,
        env.VAPID_SUBJECT
      );

      results.push({
        id: meta.id,
        deviceLabel: meta.deviceLabel,
        status: sendRes.status,
        ok: sendRes.ok,
        error: sendRes.error,
      });

      if (sendRes.ok) delivered += 1;
      if (sendRes.gone) expiredIds.add(meta.id);
    })
  );

  if (expiredIds.size > 0) {
    const currentIndex = await getSubsIndex(env);
    const cleaned = currentIndex.filter((item) => !expiredIds.has(item.id));
    await env.PUSH_KV.put(KV_SUBS_INDEX, JSON.stringify(cleaned));
    await Promise.allSettled(
      Array.from(expiredIds).map((id) => env.PUSH_KV.delete(`sub:${id}`))
    );
  }

  console.log(
    JSON.stringify({
      event: 'webpush_fanout',
      category: payload.category || 'general',
      attempted: targets.length,
      delivered,
      removedExpired: expiredIds.size,
    })
  );

  return {
    attempted: targets.length,
    delivered,
    removedExpired: expiredIds.size,
    results,
  };
}

function summarizeDeviceLabel(ua: string, hint?: string): string {
  if (hint && hint.trim()) return hint.trim().slice(0, 64);
  if (/Android/i.test(ua)) return 'Android Browser';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS Safari';
  if (/Edg\//i.test(ua)) return 'Desktop Edge';
  if (/Chrome/i.test(ua)) return 'Desktop Chrome';
  if (/Firefox/i.test(ua)) return 'Firefox';
  return 'Web Device';
}

interface FeedRow extends Record<string, SqlStorageValue> {
  id: string;
  category: string;
  title: string;
  body: string;
  actor_email: string;
  actor_name: string;
  target_email: string;
  target_roles: string;
  include_self: number;
  view: string;
  room_id: string;
  created_at: string;
  created_ms: number;
  delivered_count: number;
}

interface WatermarkRow extends Record<string, SqlStorageValue> {
  email: string;
  role: string;
  cleared_before_ms: number;
  read_before_ms: number;
}

interface WsAttachment {
  email: string;
  role: string;
  clientId: string;
  connectedAt: number;
}

function rowToFeedItem(row: FeedRow, readBeforeMs = 0): FeedItem {
  const targetRoles = row.target_roles
    ? row.target_roles
        .split(',')
        .map((r) => r.trim())
        .filter(Boolean)
    : undefined;
  return {
    id: row.id,
    category: row.category as NotificationCategory,
    title: row.title,
    body: row.body,
    actorEmail: row.actor_email,
    actorName: row.actor_name,
    targetEmail: row.target_email || undefined,
    targetRoles,
    includeSelf: row.include_self === 1,
    view: row.view,
    roomId: row.room_id || undefined,
    createdAt: row.created_at,
    deliveredCount: Number(row.delivered_count) || 0,
    unread: Number(row.created_ms) > readBeforeMs,
  };
}

export class NotificationHub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS feed_items (
          id TEXT PRIMARY KEY,
          category TEXT NOT NULL,
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          actor_email TEXT NOT NULL,
          actor_name TEXT NOT NULL,
          target_email TEXT NOT NULL DEFAULT '',
          target_roles TEXT NOT NULL DEFAULT '',
          include_self INTEGER NOT NULL DEFAULT 0,
          view TEXT NOT NULL DEFAULT 'devices',
          room_id TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL,
          created_ms INTEGER NOT NULL,
          delivered_count INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_feed_created_ms ON feed_items(created_ms DESC);
        CREATE TABLE IF NOT EXISTS user_watermarks (
          email TEXT PRIMARY KEY,
          role TEXT NOT NULL DEFAULT 'employee',
          cleared_before_ms INTEGER NOT NULL DEFAULT 0,
          read_before_ms INTEGER NOT NULL DEFAULT 0
        );
      `);
    });
  }

  private getWatermark(email: string): { role: string; clearedBeforeMs: number; readBeforeMs: number } {
    const clean = email.trim().toLowerCase();
    const rows = this.ctx.storage.sql
      .exec<WatermarkRow>(
        'SELECT email, role, cleared_before_ms, read_before_ms FROM user_watermarks WHERE email = ?',
        clean
      )
      .toArray();
    const row = rows[0];
    return {
      role: row?.role || 'employee',
      clearedBeforeMs: Number(row?.cleared_before_ms) || 0,
      readBeforeMs: Number(row?.read_before_ms) || 0,
    };
  }

  private upsertRole(email: string, role: string): void {
    const clean = email.trim().toLowerCase();
    const cleanRole = (role || 'employee').trim().toLowerCase();
    this.ctx.storage.sql.exec(
      `INSERT INTO user_watermarks (email, role, cleared_before_ms, read_before_ms)
       VALUES (?, ?, 0, 0)
       ON CONFLICT(email) DO UPDATE SET role = excluded.role`,
      clean,
      cleanRole
    );
  }

  private pushSyncFrameToUser(email: string, frame: Record<string, unknown>): void {
    const clean = email.trim().toLowerCase();
    const packet = JSON.stringify(frame);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws.readyState !== WebSocket.OPEN) continue;
      const att = ws.deserializeAttachment() as WsAttachment | null;
      if (!att || att.email !== clean) continue;
      try {
        ws.send(packet);
      } catch {
        // Ignore closed socket
      }
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/stats' && request.method === 'GET') {
      return Response.json({ connections: this.ctx.getWebSockets().length });
    }

    if (url.pathname === '/user-role' && request.method === 'POST') {
      const body = (await request.json()) as { email?: string; role?: string };
      if (body.email && body.role) {
        this.upsertRole(body.email, body.role);
      }
      return Response.json({ ok: true });
    }

    if (url.pathname === '/inbox' && request.method === 'GET') {
      const email = (url.searchParams.get('email') || '').trim().toLowerCase();
      if (!email) return new Response('Missing email', { status: 400 });
      const wm = this.getWatermark(email);
      const role = ROOT_ADMINS.has(email)
        ? 'admin'
        : (url.searchParams.get('role') || wm.role || 'employee').trim().toLowerCase();
      const sinceParam = Number(url.searchParams.get('since') || '0') || 0;
      const effectiveSince = Math.max(sinceParam, wm.clearedBeforeMs);

      const rows = this.ctx.storage.sql
        .exec<FeedRow>(
          `SELECT id, category, title, body, actor_email, actor_name, target_email, target_roles,
                  include_self, view, room_id, created_at, created_ms, delivered_count
           FROM feed_items
           WHERE created_ms > ?
           ORDER BY created_ms DESC
           LIMIT 100`,
          effectiveSince
        )
        .toArray();

      const visible = rows
        .filter((r) => {
          const itemRoles = r.target_roles
            ? r.target_roles
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean)
            : undefined;
          return isFeedVisibleToUser(
            {
              actorEmail: r.actor_email,
              targetEmail: r.target_email || undefined,
              targetRoles: itemRoles,
              includeSelf: r.include_self === 1,
            },
            email,
            role
          );
        })
        .slice(0, 40)
        .map((r) => rowToFeedItem(r, wm.readBeforeMs));

      return Response.json({
        ok: true,
        serverTimeMs: Date.now(),
        clearedBeforeMs: wm.clearedBeforeMs,
        readBeforeMs: wm.readBeforeMs,
        items: visible,
      });
    }

    if (url.pathname === '/inbox/clear' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { email?: string; clearGlobal?: boolean };
      const email = (body.email || '').trim().toLowerCase();
      if (!email) return new Response('Missing email', { status: 400 });
      const nowMs = Date.now();
      this.ctx.storage.sql.exec(
        `INSERT INTO user_watermarks (email, role, cleared_before_ms, read_before_ms)
         VALUES (?, 'employee', ?, ?)
         ON CONFLICT(email) DO UPDATE SET
           cleared_before_ms = MAX(user_watermarks.cleared_before_ms, excluded.cleared_before_ms),
           read_before_ms = MAX(user_watermarks.read_before_ms, excluded.read_before_ms)`,
        email,
        nowMs,
        nowMs
      );
      this.pushSyncFrameToUser(email, {
        type: 'inbox_sync',
        clearedBeforeMs: nowMs,
        readBeforeMs: nowMs,
      });
      return Response.json({ ok: true, clearedBeforeMs: nowMs, readBeforeMs: nowMs });
    }

    if (url.pathname === '/inbox/read-all' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as { email?: string };
      const email = (body.email || '').trim().toLowerCase();
      if (!email) return new Response('Missing email', { status: 400 });
      const nowMs = Date.now();
      this.ctx.storage.sql.exec(
        `INSERT INTO user_watermarks (email, role, cleared_before_ms, read_before_ms)
         VALUES (?, 'employee', 0, ?)
         ON CONFLICT(email) DO UPDATE SET
           read_before_ms = MAX(user_watermarks.read_before_ms, excluded.read_before_ms)`,
        email,
        nowMs
      );
      this.pushSyncFrameToUser(email, {
        type: 'inbox_sync',
        readBeforeMs: nowMs,
      });
      return Response.json({ ok: true, readBeforeMs: nowMs });
    }

    if (url.pathname === '/broadcast' && request.method === 'POST') {
      const alert = (await request.json()) as FeedItem;
      const createdMs = Date.parse(alert.createdAt) || Date.now();
      const targetEmail = (alert.targetEmail || '').trim().toLowerCase();
      const targetRolesStr = Array.isArray(alert.targetRoles)
        ? alert.targetRoles.map((r) => r.trim().toLowerCase()).filter(Boolean).join(',')
        : '';

      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO feed_items
         (id, category, title, body, actor_email, actor_name, target_email, target_roles,
          include_self, view, room_id, created_at, created_ms, delivered_count)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        alert.id,
        alert.category,
        alert.title,
        alert.body,
        alert.actorEmail.toLowerCase(),
        alert.actorName,
        targetEmail,
        targetRolesStr,
        alert.includeSelf ? 1 : 0,
        alert.view || 'devices',
        alert.roomId || '',
        alert.createdAt,
        createdMs,
        Number(alert.deliveredCount) || 0
      );

      this.ctx.storage.sql.exec(
        `DELETE FROM feed_items
         WHERE id NOT IN (SELECT id FROM feed_items ORDER BY created_ms DESC LIMIT 150)`
      );

      const sockets = this.ctx.getWebSockets();
      const packet = JSON.stringify({ type: 'alert', alert: { ...alert, unread: true } });
      let sent = 0;

      for (const ws of sockets) {
        if (ws.readyState !== WebSocket.OPEN) continue;
        const att = ws.deserializeAttachment() as WsAttachment | null;
        if (!att) continue;
        if (!isFeedVisibleToUser(alert, att.email, att.role)) {
          continue;
        }
        try {
          ws.send(packet);
          sent += 1;
        } catch {
          // Ignore closed socket during broadcast
        }
      }
      return Response.json({ ok: true, sent, totalSockets: sockets.length });
    }

    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const email = (url.searchParams.get('email') || '').toLowerCase();
      const wm = email ? this.getWatermark(email) : null;
      const role = ROOT_ADMINS.has(email)
        ? 'admin'
        : (url.searchParams.get('role') || wm?.role || 'employee').toLowerCase();
      const clientId = url.searchParams.get('clientId') || 'client';
      if (!email) {
        return new Response('Missing verified email', { status: 401 });
      }

      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];

      this.ctx.acceptWebSocket(server);
      const attachment: WsAttachment = {
        email,
        role,
        clientId,
        connectedAt: Date.now(),
      };
      server.serializeAttachment(attachment);
      server.send(JSON.stringify({ type: 'connected', email, role, ts: Date.now() }));

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message === 'string' && message === 'ping') {
      ws.send('pong');
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) {
        ws.close(code, reason);
      } else {
        ws.close();
      }
    } catch {
      // Already closed
    }
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request) });
    }

    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    try {
      // 1. Public Health Check
      if (request.method === 'GET' && url.pathname === '/api/push/health') {
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        const [subs, lastCron, hubStats] = await Promise.all([
          getSubsIndex(env),
          env.PUSH_KV.get<Record<string, unknown>>(KV_CRON_LAST_RUN, 'json'),
          hub.fetch(new Request('https://hub/stats')).then((r) => r.json() as Promise<{ connections: number }>).catch(() => ({ connections: 0 })),
        ]);
        return jsonResponse(request, {
          ok: true,
          worker: 'abstracker-device-manager',
          subscriptionCount: subs.length,
          wsConnections: hubStats.connections || 0,
          lastCron,
          timestamp: new Date().toISOString(),
        });
      }

      // 1b. Zero-Latency Hibernating WebSocket Hub Upgrade (Android Service & Web Tabs)
      if (request.method === 'GET' && url.pathname === '/api/push/ws') {
        if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
          return jsonResponse(request, { error: 'Expected WebSocket upgrade' }, 426);
        }
        const tokenParam = (url.searchParams.get('token') || '').trim();
        const authHdr = request.headers.get('Authorization') || '';
        const rawTok = tokenParam || (authHdr.startsWith('Device ') ? authHdr.slice(7).trim() : authHdr.startsWith('Bearer ') ? authHdr.slice(7).trim() : '');
        if (!rawTok) {
          return jsonResponse(request, { error: 'Auth token required' }, 401);
        }

        let wsEmail = '';
        let wsRole = 'employee';
        if (rawTok.startsWith('apk_')) {
          const rec = await env.PUSH_KV.get<ApkDeviceTokenRecord>(`apk_tok:${rawTok}`, 'json');
          if (rec?.email) {
            wsEmail = rec.email.toLowerCase();
            wsRole = rec.role || 'employee';
          }
        } else {
          const fbReq = new Request(request.url, {
            headers: { Authorization: `Bearer ${rawTok}` },
          });
          const fbUser = await verifyFirebaseAuth(fbReq, env);
          if (fbUser?.email) {
            wsEmail = fbUser.email;
            wsRole = ROOT_ADMINS.has(fbUser.email) ? 'admin' : 'employee';
          }
        }

        if (!wsEmail) {
          return jsonResponse(request, { error: 'Invalid WebSocket auth token' }, 401);
        }

        const clientId = url.searchParams.get('clientId') || 'client';
        const roleOverride = (url.searchParams.get('role') || '').trim().toLowerCase();
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        const hubUrl = new URL('https://hub/ws');
        hubUrl.searchParams.set('email', wsEmail);
        if (ROOT_ADMINS.has(wsEmail)) {
          hubUrl.searchParams.set('role', 'admin');
        } else if (roleOverride && ['admin', 'supervisor', 'employee', 'viewer'].includes(roleOverride)) {
          hubUrl.searchParams.set('role', roleOverride);
        } else {
          hubUrl.searchParams.set('role', wsRole);
        }
        hubUrl.searchParams.set('clientId', clientId);

        const forwardReq = new Request(hubUrl.toString(), request);
        return hub.fetch(forwardReq);
      }

      // 2. Public VAPID Public Key
      if (request.method === 'GET' && url.pathname === '/api/push/vapid-public-key') {
        const keys = await getOrCreateVapidKeys(env);
        return jsonResponse(request, {
          publicKey: keys.publicKey,
          subject: env.VAPID_SUBJECT,
        });
      }

      // 2b. Device-Token OR Bearer Feed Poller (Used by Android Service & Catch-up Sync)
      if (request.method === 'GET' && url.pathname === '/api/push/apk-feed') {
        const authHdr = request.headers.get('Authorization') || '';
        let feedUserEmail = '';
        let feedUserRole = '';
        if (authHdr.startsWith('Device ')) {
          const tok = authHdr.slice(7).trim();
          const rec = tok ? await env.PUSH_KV.get<ApkDeviceTokenRecord>(`apk_tok:${tok}`, 'json') : null;
          if (rec?.email) {
            feedUserEmail = rec.email.toLowerCase();
            feedUserRole = rec.role || 'employee';
          }
        } else if (authHdr.startsWith('Bearer ')) {
          const fb = await verifyFirebaseAuth(request, env);
          if (fb?.email) {
            feedUserEmail = fb.email;
            feedUserRole = ROOT_ADMINS.has(fb.email) ? 'admin' : '';
          }
        }
        if (!feedUserEmail) {
          return jsonResponse(request, { error: 'Unauthorized device token' }, 401);
        }

        const sinceMs = Number(url.searchParams.get('since') || '0') || 0;
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        const inboxUrl = new URL('https://hub/inbox');
        inboxUrl.searchParams.set('email', feedUserEmail);
        if (feedUserRole) inboxUrl.searchParams.set('role', feedUserRole);
        inboxUrl.searchParams.set('since', String(sinceMs));

        const [inboxData, prefs] = await Promise.all([
          hub.fetch(new Request(inboxUrl.toString())).then((r) => r.json() as Promise<{ ok?: boolean; serverTimeMs?: number; items?: FeedItem[] }>),
          getUserPrefs(env, feedUserEmail),
        ]);

        const items = (Array.isArray(inboxData?.items) ? inboxData.items : []).filter((item) =>
          isCategoryEnabled(prefs, item.category)
        );

        return jsonResponse(request, {
          ok: true,
          serverTimeMs: inboxData?.serverTimeMs || Date.now(),
          items: items.slice(0, 20),
        });
      }

      // All remaining /api/push/* routes require verified Firebase token
      const user = await verifyFirebaseAuth(request, env);
      if (!user) {
        return jsonResponse(request, { error: 'Authentication required' }, 401);
      }

      // 3. Get Push Status, Devices, Preferences & Per-User Inbox
      if (request.method === 'GET' && url.pathname === '/api/push/status') {
        const requestedRole = (url.searchParams.get('role') || '').trim().toLowerCase();
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        const inboxUrl = new URL('https://hub/inbox');
        inboxUrl.searchParams.set('email', user.email);
        if (ROOT_ADMINS.has(user.email)) {
          inboxUrl.searchParams.set('role', 'admin');
        } else if (requestedRole) {
          inboxUrl.searchParams.set('role', requestedRole);
        }

        const [subs, prefs, inboxData, lastCron, snapshot] = await Promise.all([
          getSubsIndex(env),
          getUserPrefs(env, user.email),
          hub.fetch(new Request(inboxUrl.toString())).then((r) => r.json() as Promise<{ items?: FeedItem[]; clearedBeforeMs?: number; readBeforeMs?: number }>),
          env.PUSH_KV.get<Record<string, unknown>>(KV_CRON_LAST_RUN, 'json'),
          env.PUSH_KV.get<FleetSnapshot>(KV_FLEET_SNAPSHOT, 'json'),
        ]);

        const myDevices = subs.filter((s) => s.email === user.email);
        const visibleFeed = Array.isArray(inboxData?.items) ? inboxData.items : [];

        return jsonResponse(request, {
          ok: true,
          userEmail: user.email,
          myDevices,
          teamDevicesCount: subs.length,
          teamSubscribedUsersCount: new Set(subs.map((s) => s.email)).size,
          prefs,
          feed: visibleFeed.slice(0, 40),
          clearedBeforeMs: inboxData?.clearedBeforeMs || 0,
          readBeforeMs: inboxData?.readBeforeMs || 0,
          lastCron,
          fleetSnapshot: snapshot,
        });
      }

      // 4. Register / Refresh PushSubscription in Cloudflare KV
      if (request.method === 'POST' && url.pathname === '/api/push/subscribe') {
        const body = (await request.json()) as {
          subscription?: PushSubscriptionRecord;
          userName?: string;
          userRole?: string;
          deviceLabel?: string;
        };
        const sub = body.subscription;
        if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
          return jsonResponse(request, { error: 'Invalid PushSubscription payload' }, 400);
        }

        const id = await hashEndpoint(sub.endpoint);
        const now = new Date().toISOString();
        const ua = request.headers.get('User-Agent') || '';
        const endpointOrigin = new URL(sub.endpoint).origin;

        const existingIndex = await getSubsIndex(env);
        const prevMeta = existingIndex.find((item) => item.id === id);

        const meta: StoredSubscriptionMeta = {
          id,
          uid: user.uid,
          email: user.email,
          name: (body.userName || user.displayName).slice(0, 64),
          role: (body.userRole || (ROOT_ADMINS.has(user.email) ? 'admin' : 'employee')).slice(0, 24),
          channel: 'webpush',
          deviceLabel: summarizeDeviceLabel(ua, body.deviceLabel),
          endpointOrigin,
          createdAt: prevMeta?.createdAt || now,
          updatedAt: now,
        };

        await env.PUSH_KV.put(
          `sub:${id}`,
          JSON.stringify({ meta, subscription: sub } satisfies StoredSubscriptionFull)
        );

        const nextIndex = [meta, ...existingIndex.filter((item) => item.id !== id)].slice(0, 250);
        await env.PUSH_KV.put(KV_SUBS_INDEX, JSON.stringify(nextIndex));

        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        ctx.waitUntil(
          hub.fetch(new Request('https://hub/user-role', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: user.email, role: meta.role }),
          })).catch(() => {})
        );

        return jsonResponse(request, {
          ok: true,
          id,
          channel: 'webpush',
          deviceLabel: meta.deviceLabel,
          myDevicesCount: nextIndex.filter((x) => x.email === user.email).length,
          teamDevicesCount: nextIndex.length,
        });
      }

      // 4b. Register Native Android APK or Edge-Sync Browser Device + Issue Scoped APK Sync Token
      if (request.method === 'POST' && url.pathname === '/api/push/subscribe-client') {
        const body = (await request.json().catch(() => ({}))) as {
          clientId?: string;
          channel?: 'android-apk' | 'edge-sync';
          userName?: string;
          userRole?: string;
          deviceLabel?: string;
          existingDeviceToken?: string;
        };

        const rawId = String(body.clientId || crypto.randomUUID()).trim().slice(0, 96);
        const channel: 'android-apk' | 'edge-sync' =
          body.channel === 'android-apk' ? 'android-apk' : 'edge-sync';
        const id = await hashEndpoint(`${channel}:${user.email}:${rawId}`);
        const now = new Date().toISOString();
        const ua = request.headers.get('User-Agent') || '';

        const existingIndex = await getSubsIndex(env);
        const prevMeta = existingIndex.find((item) => item.id === id);

        const meta: StoredSubscriptionMeta = {
          id,
          uid: user.uid,
          email: user.email,
          name: (body.userName || user.displayName).slice(0, 64),
          role: (body.userRole || (ROOT_ADMINS.has(user.email) ? 'admin' : 'employee')).slice(0, 24),
          channel,
          deviceLabel: summarizeDeviceLabel(
            ua,
            body.deviceLabel || (channel === 'android-apk' ? 'ABSTracker Android App' : undefined)
          ),
          endpointOrigin: channel,
          createdAt: prevMeta?.createdAt || now,
          updatedAt: now,
        };

        const nextIndex = [meta, ...existingIndex.filter((item) => item.id !== id)].slice(0, 250);
        const shouldUpdateIndex =
          !prevMeta ||
          prevMeta.role !== meta.role ||
          prevMeta.name !== meta.name ||
          Date.now() - Date.parse(prevMeta.updatedAt) > 6 * 3600 * 1000;
        if (shouldUpdateIndex) {
          await env.PUSH_KV.put(KV_SUBS_INDEX, JSON.stringify(nextIndex));
        }

        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        ctx.waitUntil(
          hub.fetch(new Request('https://hub/user-role', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: user.email, role: meta.role }),
          })).catch(() => {})
        );

        let deviceToken: string | undefined;
        if (channel === 'android-apk') {
          const candidate = (body.existingDeviceToken || '').trim();
          if (candidate.startsWith('apk_')) {
            const existingTok = await env.PUSH_KV.get<ApkDeviceTokenRecord>(`apk_tok:${candidate}`, 'json');
            if (existingTok && existingTok.email.toLowerCase() === user.email && existingTok.role === meta.role) {
              deviceToken = candidate;
            }
          }
          if (!deviceToken) {
            const rand = crypto.getRandomValues(new Uint8Array(24));
            const hex = Array.from(rand).map((b) => b.toString(16).padStart(2, '0')).join('');
            deviceToken = `apk_${hex}`;
            const tokRecord: ApkDeviceTokenRecord = {
              id,
              uid: user.uid,
              email: user.email,
              name: meta.name,
              role: meta.role,
              createdAt: now,
            };
            await env.PUSH_KV.put(`apk_tok:${deviceToken}`, JSON.stringify(tokRecord), {
              expirationTtl: 60 * 24 * 3600,
            });
          }
        }

        return jsonResponse(request, {
          ok: true,
          id,
          channel,
          deviceLabel: meta.deviceLabel,
          deviceToken,
          myDevicesCount: nextIndex.filter((x) => x.email === user.email).length,
          teamDevicesCount: nextIndex.length,
        });
      }

      // 4c. Revoke APK Sync Token on Sign Out
      if (request.method === 'POST' && url.pathname === '/api/push/apk-unregister') {
        const body = (await request.json().catch(() => ({}))) as { deviceToken?: string };
        if (body.deviceToken) {
          const tok = await env.PUSH_KV.get<ApkDeviceTokenRecord>(`apk_tok:${body.deviceToken}`, 'json');
          await env.PUSH_KV.delete(`apk_tok:${body.deviceToken}`);
          if (tok?.id) {
            const idx = await getSubsIndex(env);
            await env.PUSH_KV.put(KV_SUBS_INDEX, JSON.stringify(idx.filter((x) => x.id !== tok.id)));
          }
        }
        return jsonResponse(request, { ok: true });
      }

      // 5. Unsubscribe Push Endpoint
      if (request.method === 'POST' && url.pathname === '/api/push/unsubscribe') {
        const body = (await request.json().catch(() => ({}))) as { endpoint?: string; id?: string };
        const id = body.id || (body.endpoint ? await hashEndpoint(body.endpoint) : '');
        if (!id) {
          return jsonResponse(request, { error: 'Missing endpoint or id' }, 400);
        }
        const index = await getSubsIndex(env);
        const target = index.find((x) => x.id === id);
        if (target && target.email !== user.email && !ROOT_ADMINS.has(user.email)) {
          return jsonResponse(request, { error: 'Forbidden' }, 403);
        }
        const nextIndex = index.filter((x) => x.id !== id);
        await env.PUSH_KV.put(KV_SUBS_INDEX, JSON.stringify(nextIndex));
        await env.PUSH_KV.delete(`sub:${id}`);
        return jsonResponse(request, { ok: true });
      }

      // 6. Save User Notification Category Preferences
      if (request.method === 'PATCH' && url.pathname === '/api/push/preferences') {
        const patch = (await request.json()) as Partial<NotificationPrefs>;
        const current = await getUserPrefs(env, user.email);
        const updated: NotificationPrefs = {
          chat: typeof patch.chat === 'boolean' ? patch.chat : current.chat,
          devices: typeof patch.devices === 'boolean' ? patch.devices : current.devices,
          payments: typeof patch.payments === 'boolean' ? patch.payments : current.payments,
          expiry: typeof patch.expiry === 'boolean' ? patch.expiry : current.expiry,
          broadcasts: typeof patch.broadcasts === 'boolean' ? patch.broadcasts : current.broadcasts,
          sound: typeof patch.sound === 'boolean' ? patch.sound : current.sound,
          updatedAt: new Date().toISOString(),
        };
        await env.PUSH_KV.put(`prefs:${user.email}`, JSON.stringify(updated));
        return jsonResponse(request, { ok: true, prefs: updated });
      }

      // 7. Dispatch Background Push Notification + Record in Durable Object Inbox
      if (request.method === 'POST' && url.pathname === '/api/push/dispatch') {
        const body = (await request.json()) as {
          category?: NotificationCategory;
          title?: string;
          body?: string;
          tag?: string;
          actorName?: string;
          targetEmail?: string;
          targetRoles?: string[];
          view?: string;
          roomId?: string;
          includeSelf?: boolean;
        };

        const category: NotificationCategory = body.category || 'devices';
        const title = String(body.title || 'ABSTracker Alert').trim().slice(0, 120);
        const msgBody = String(body.body || '').trim().slice(0, 320);
        if (!title || !msgBody) {
          return jsonResponse(request, { error: 'Title and body are required' }, 400);
        }

        const targetEmail = body.targetEmail ? body.targetEmail.trim().toLowerCase() : undefined;
        const targetRoles = Array.isArray(body.targetRoles) && body.targetRoles.length > 0
          ? body.targetRoles.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
          : undefined;
        const includeSelf = Boolean(body.includeSelf);
        const subs = await getSubsIndex(env);

        const uniqueEmails = Array.from(new Set(subs.map((s) => s.email)));
        const prefsMap = new Map<string, NotificationPrefs>();
        await Promise.all(
          uniqueEmails.map(async (em) => {
            prefsMap.set(em, await getUserPrefs(env, em));
          })
        );

        const eligible = subs.filter((s) => {
          if (
            !isFeedVisibleToUser(
              { actorEmail: user.email, targetEmail, targetRoles, includeSelf },
              s.email,
              s.role
            )
          ) {
            return false;
          }
          const prefs = prefsMap.get(s.email) || DEFAULT_PREFS;
          return isCategoryEnabled(prefs, category);
        });

        const feedItem: FeedItem = {
          id: body.tag || `edge-${crypto.randomUUID()}`,
          category,
          title,
          body: msgBody,
          actorEmail: user.email,
          actorName: (body.actorName || user.displayName).slice(0, 64),
          targetEmail,
          targetRoles,
          includeSelf,
          view: body.view || 'devices',
          roomId: body.roomId,
          createdAt: new Date().toISOString(),
          deliveredCount: eligible.length,
        };

        const payload: WebPushPayload = {
          title,
          body: msgBody,
          tag: feedItem.id,
          category,
          data: {
            view: feedItem.view,
            roomId: feedItem.roomId,
            url: `/?notifView=${encodeURIComponent(feedItem.view)}${feedItem.roomId ? `&notifRoom=${encodeURIComponent(feedItem.roomId)}` : ''}`,
          },
        };

        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        ctx.waitUntil(
          Promise.all([
            hub
              .fetch(
                new Request('https://hub/broadcast', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify(feedItem),
                })
              )
              .catch(() => {}),
            fanoutWebPush(env, eligible, payload),
          ])
        );

        return jsonResponse(request, {
          ok: true,
          feedId: feedItem.id,
          targetedDevices: eligible.length,
        }, 202);
      }

      // 8. Clear Authenticated User's Notification Inbox (Allowed for ALL users, persisted per user in DO SQLite)
      if (
        (request.method === 'DELETE' && url.pathname === '/api/push/feed') ||
        (request.method === 'POST' && url.pathname === '/api/push/inbox/clear')
      ) {
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        const res = await hub
          .fetch(
            new Request('https://hub/inbox/clear', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: user.email }),
            })
          )
          .then((r) => r.json() as Promise<{ ok: boolean; clearedBeforeMs: number; readBeforeMs: number }>);
        return jsonResponse(request, res);
      }

      // 8b. Mark All Read for Authenticated User in DO SQLite
      if (request.method === 'POST' && url.pathname === '/api/push/inbox/read-all') {
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        const res = await hub
          .fetch(
            new Request('https://hub/inbox/read-all', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: user.email }),
            })
          )
          .then((r) => r.json() as Promise<{ ok: boolean; readBeforeMs: number }>);
        return jsonResponse(request, res);
      }

      // 9. Send Synchronous Real Push Test ONLY to Caller's Devices
      if (request.method === 'POST' && url.pathname === '/api/push/test') {
        const subs = await getSubsIndex(env);
        const mine = subs.filter((s) => s.email === user.email);
        const testPayload: WebPushPayload = {
          title: 'ABSTracker Edge Push Verified',
          body: `Instant alert delivered via Cloudflare at ${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}.`,
          tag: `test-${Date.now()}`,
          category: 'broadcast',
          data: {
            view: 'chat',
            roomId: 'general',
            url: '/?notifView=chat&notifRoom=general',
          },
        };

        const result = await fanoutWebPush(env, mine, testPayload);
        const testFeed: FeedItem = {
          id: testPayload.tag,
          category: 'broadcast',
          title: testPayload.title,
          body: testPayload.body,
          actorEmail: user.email,
          actorName: user.displayName,
          targetEmail: user.email,
          includeSelf: true,
          view: 'chat',
          roomId: 'general',
          createdAt: new Date().toISOString(),
          deliveredCount: result.delivered,
        };
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        const hubRes = await hub
          .fetch(
            new Request('https://hub/broadcast', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(testFeed),
            })
          )
          .then((r) => r.json() as Promise<{ sent?: number }>)
          .catch(() => ({ sent: 0 }));

        return jsonResponse(request, {
          ok: true,
          ...result,
          wsSent: hubRes.sent || 0,
        });
      }

      // 10. Sync Lightweight Fleet Expiry Snapshot for Automated Cron Background Alerts
      if (request.method === 'PUT' && url.pathname === '/api/push/fleet-snapshot') {
        const snap = (await request.json()) as Partial<FleetSnapshot>;
        const record: FleetSnapshot = {
          totalCount: Number(snap.totalCount) || 0,
          activeCount: Number(snap.activeCount) || 0,
          inactiveCount: Number(snap.inactiveCount) || 0,
          expiredCount: Number(snap.expiredCount) || 0,
          soon30Count: Number(snap.soon30Count) || 0,
          dueCount: Number(snap.dueCount) || 0,
          updatedBy: user.email,
          updatedAt: new Date().toISOString(),
        };
        await env.PUSH_KV.put(KV_FLEET_SNAPSHOT, JSON.stringify(record));
        return jsonResponse(request, { ok: true, snapshot: record });
      }

      return jsonResponse(request, { error: 'API route not found' }, 404);
    } catch (err) {
      console.error(
        JSON.stringify({
          event: 'worker_error',
          path: url.pathname,
          message: err instanceof Error ? err.message : 'Unexpected failure',
        })
      );
      return jsonResponse(request, { error: 'Internal Worker error' }, 500);
    }
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const snapshot = await env.PUSH_KV.get<FleetSnapshot>(KV_FLEET_SNAPSHOT, 'json');
        const nowMs = Date.now();
        const lastAlertMs = Number((await env.PUSH_KV.get(KV_CRON_LAST_ALERT)) || '0');

        if (!snapshot || (snapshot.expiredCount === 0 && snapshot.soon30Count === 0)) {
          await env.PUSH_KV.put(
            KV_CRON_LAST_RUN,
            JSON.stringify({
              ranAt: new Date(nowMs).toISOString(),
              cron: controller.cron,
              status: 'idle_no_expiry_alerts',
              delivered: 0,
            })
          );
          return;
        }

        // Send automated scheduled alert at most once every 11 hours to avoid repeat spam
        if (nowMs - lastAlertMs < 11 * 3600 * 1000) {
          await env.PUSH_KV.put(
            KV_CRON_LAST_RUN,
            JSON.stringify({
              ranAt: new Date(nowMs).toISOString(),
              cron: controller.cron,
              status: 'cooldown_skipped',
              delivered: 0,
            })
          );
          return;
        }

        const subs = await getSubsIndex(env);
        const eligible: StoredSubscriptionMeta[] = [];
        for (const sub of subs) {
          const prefs = await getUserPrefs(env, sub.email);
          if (prefs.expiry) eligible.push(sub);
        }

        const summaryParts: string[] = [];
        if (snapshot.expiredCount > 0) summaryParts.push(`${snapshot.expiredCount} expired SIMs`);
        if (snapshot.soon30Count > 0) summaryParts.push(`${snapshot.soon30Count} expiring within 30d`);
        if (snapshot.dueCount > 0) summaryParts.push(`${snapshot.dueCount} due accounts`);

        const payload: WebPushPayload = {
          title: 'Fleet Renewal Digest — ABSTracker',
          body: summaryParts.join(' · ') || 'Review SIM renewals in Devices dashboard.',
          tag: `cron-expiry-${Math.floor(nowMs / (6 * 3600 * 1000))}`,
          category: 'expiry',
          data: {
            view: 'devices',
            url: '/?notifView=devices',
          },
        };

        const out = await fanoutWebPush(env, eligible, payload);
        await env.PUSH_KV.put(KV_CRON_LAST_ALERT, String(nowMs));
        const cronFeed: FeedItem = {
          id: payload.tag,
          category: 'expiry',
          title: payload.title,
          body: payload.body,
          actorEmail: 'system@abstracker.in',
          actorName: 'Scheduled Monitor',
          includeSelf: true,
          view: 'devices',
          createdAt: new Date(nowMs).toISOString(),
          deliveredCount: out.delivered,
        };
        const hub = env.NOTIF_HUB.get(env.NOTIF_HUB.idFromName('global-hub'));
        await hub
          .fetch(
            new Request('https://hub/broadcast', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(cronFeed),
            })
          )
          .catch(() => {});
        await env.PUSH_KV.put(
          KV_CRON_LAST_RUN,
          JSON.stringify({
            ranAt: new Date(nowMs).toISOString(),
            cron: controller.cron,
            status: 'dispatched',
            attempted: out.attempted,
            delivered: out.delivered,
          })
        );
      })()
    );
  },
} satisfies ExportedHandler<Env>;
