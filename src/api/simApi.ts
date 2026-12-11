import type { SimRecord } from '../types/sim';
import initialSnapshot from '../data/initialRecords.json';
import { cleanFieldValue } from '../utils/simHelpers';

export type StorageMode = 'server' | 'static';

export interface RecordsResponse {
  records: SimRecord[];
  meta: {
    total: number;
    seedTotal: number;
    updatedAt: string;
    storageMode: StorageMode;
  };
}

const STATIC_STORAGE_KEY = 'abstracker-static-db-v2';

type EditableTextField = keyof Omit<SimRecord, 'id' | 'updatedAt'>;

const RECORD_TEXT_FIELDS: EditableTextField[] = [
  'imei',
  'vahanSrNo',
  'customerName',
  'mobileNumber',
  'vehicleType',
  'vehicleNumber',
  'vahanTagStatus',
  'vahanTaggedVehicle',
  'dealerName',
  'simNumber',
  'model',
  'billNetwork',
  'paymentStatus',
  'esim',
  'simStatus',
  'activation',
  'expiry',
  'tenure',
  'billTenure',
  'notes',
];

const BULK_FIELDS: EditableTextField[] = [
  'dealerName',
  'paymentStatus',
  'esim',
  'simStatus',
  'activation',
  'expiry',
  'tenure',
  'billTenure',
  'billNetwork',
  'model',
  'vehicleType',
  'vahanTagStatus',
  'vahanTaggedVehicle',
];

let detectedMode: StorageMode | null = null;
let memoryFallbackDb: { seedTotal: number; updatedAt: string; records: SimRecord[] } | null = null;

async function resolveStorageMode(): Promise<StorageMode> {
  if (detectedMode) return detectedMode;
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1200);
    const res = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' });
    window.clearTimeout(timer);
    const contentType = res.headers.get('content-type') || '';
    if (res.ok && contentType.includes('application/json')) {
      const json = (await res.json()) as { ok?: boolean };
      if (json?.ok === true) {
        detectedMode = 'server';
        return detectedMode;
      }
    }
  } catch {
    // No backend available -> static hosting (e.g. Cloudflare Pages)
  }
  detectedMode = 'static';
  return detectedMode;
}

function cloneInitialDb(): { seedTotal: number; updatedAt: string; records: SimRecord[] } {
  const src = initialSnapshot as { seedTotal: number; generatedAt?: string; records: SimRecord[] };
  return {
    seedTotal: src.seedTotal ?? src.records.length,
    updatedAt: src.generatedAt ?? new Date().toISOString(),
    records: src.records.map((r) => ({ ...r })),
  };
}

function readStaticDb(): { seedTotal: number; updatedAt: string; records: SimRecord[] } {
  try {
    const raw = window.localStorage.getItem(STATIC_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { seedTotal?: number; updatedAt?: string; records?: SimRecord[] };
      if (Array.isArray(parsed.records)) {
        return {
          seedTotal: parsed.seedTotal ?? parsed.records.length,
          updatedAt: parsed.updatedAt ?? new Date().toISOString(),
          records: parsed.records,
        };
      }
    }
  } catch {
    // Fallback below if storage disabled
  }
  if (!memoryFallbackDb) {
    memoryFallbackDb = cloneInitialDb();
    writeStaticDb(memoryFallbackDb);
  }
  return memoryFallbackDb;
}

function writeStaticDb(db: { seedTotal: number; updatedAt: string; records: SimRecord[] }): void {
  memoryFallbackDb = db;
  try {
    window.localStorage.setItem(STATIC_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore storage quota errors cleanly
  }
}

function sanitizeClientRecord(input: Partial<SimRecord>): Omit<SimRecord, 'id' | 'updatedAt'> {
  const clean: Record<string, string> = {};
  for (const field of RECORD_TEXT_FIELDS) {
    clean[field] = cleanFieldValue(input[field]);
  }
  if (clean.vehicleNumber) clean.vehicleNumber = clean.vehicleNumber.toUpperCase();
  if (clean.vahanTaggedVehicle) clean.vahanTaggedVehicle = clean.vahanTaggedVehicle.toUpperCase();
  if (clean.vahanTaggedVehicle && !clean.vahanTagStatus) {
    clean.vahanTagStatus = 'Other Vehicle';
  }
  if (clean.vahanTagStatus && clean.vahanTagStatus !== 'Other Vehicle') {
    clean.vahanTaggedVehicle = '';
  }
  if (!clean.simStatus) clean.simStatus = 'Provisioned';
  return clean as Omit<SimRecord, 'id' | 'updatedAt'>;
}

function assertClientValid(record: Omit<SimRecord, 'id' | 'updatedAt'>, records: SimRecord[], ignoreId?: string): void {
  if (!record.imei && !(record.customerName || record.vehicleNumber)) {
    throw new Error('Provide either a 15-digit IMEI or Customer & Vehicle details.');
  }
  if (record.imei) {
    const dup = records.find((r) => r.id !== ignoreId && r.imei === record.imei);
    if (dup) {
      throw new Error(`Another device already uses IMEI ${record.imei}.`);
    }
  }
}

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export async function fetchRecords(): Promise<RecordsResponse> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = readStaticDb();
    return {
      records: db.records,
      meta: { total: db.records.length, seedTotal: db.seedTotal, updatedAt: db.updatedAt, storageMode: 'static' },
    };
  }
  const res = await fetch('/api/records');
  const data = await handleJson<{ records: SimRecord[]; meta: Omit<RecordsResponse['meta'], 'storageMode'> }>(res);
  return {
    records: data.records,
    meta: { ...data.meta, storageMode: 'server' },
  };
}

export async function createSimRecord(payload: Partial<SimRecord>): Promise<SimRecord> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = readStaticDb();
    const clean = sanitizeClientRecord(payload);
    assertClientValid(clean, db.records);
    const created: SimRecord = {
      id: `dev-${crypto.randomUUID().slice(0, 8)}`,
      ...clean,
      updatedAt: new Date().toISOString(),
    };
    db.records.unshift(created);
    db.updatedAt = created.updatedAt!;
    writeStaticDb(db);
    return created;
  }
  const res = await fetch('/api/records', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ record: SimRecord }>(res);
  return data.record;
}

export async function updateSimRecord(id: string, payload: Partial<SimRecord>): Promise<SimRecord> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = readStaticDb();
    const idx = db.records.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Record not found');
    const existing = db.records[idx];
    const clean = sanitizeClientRecord({ ...existing, ...payload });
    assertClientValid(clean, db.records, id);
    const updated: SimRecord = { ...existing, ...clean, id: existing.id, updatedAt: new Date().toISOString() };
    db.records[idx] = updated;
    db.updatedAt = updated.updatedAt!;
    writeStaticDb(db);
    return updated;
  }
  const res = await fetch(`/api/records/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await handleJson<{ record: SimRecord }>(res);
  return data.record;
}

export async function bulkUpdateSimRecords(
  ids: string[],
  patch: Partial<SimRecord>
): Promise<{ count: number; records: SimRecord[] }> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = readStaticDb();
    const idSet = new Set(ids);
    const now = new Date().toISOString();
    const normalizedPatch: Record<string, string> = {};
    for (const field of BULK_FIELDS) {
      if (patch[field] !== undefined) {
        const raw = patch[field];
        const clean = cleanFieldValue(raw);
        if (raw === '__CLEAR__') {
          normalizedPatch[field] = '';
        } else if (clean !== '') {
          normalizedPatch[field] = clean;
        }
      }
    }
    if (normalizedPatch.vahanTaggedVehicle) {
      normalizedPatch.vahanTaggedVehicle = normalizedPatch.vahanTaggedVehicle.toUpperCase();
      if (normalizedPatch.vahanTagStatus === undefined) {
        normalizedPatch.vahanTagStatus = 'Other Vehicle';
      }
    }
    if (
      normalizedPatch.vahanTagStatus !== undefined &&
      normalizedPatch.vahanTagStatus !== 'Other Vehicle'
    ) {
      normalizedPatch.vahanTaggedVehicle = '';
    }
    let count = 0;
    db.records = db.records.map((rec) => {
      if (!idSet.has(rec.id)) return rec;
      count++;
      return { ...rec, ...(normalizedPatch as Partial<SimRecord>), updatedAt: now };
    });
    db.updatedAt = now;
    writeStaticDb(db);
    return { count, records: db.records };
  }
  const res = await fetch('/api/records/bulk', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids, patch }),
  });
  return handleJson<{ count: number; records: SimRecord[] }>(res);
}

export async function deleteSimRecord(id: string): Promise<void> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = readStaticDb();
    db.records = db.records.filter((r) => r.id !== id);
    db.updatedAt = new Date().toISOString();
    writeStaticDb(db);
    return;
  }
  const res = await fetch(`/api/records/${encodeURIComponent(id)}`, { method: 'DELETE' });
  await handleJson<{ ok: boolean }>(res);
}

export async function bulkDeleteSimRecords(ids: string[]): Promise<number> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = readStaticDb();
    const delSet = new Set(ids);
    const before = db.records.length;
    db.records = db.records.filter((r) => !delSet.has(r.id));
    const deleted = before - db.records.length;
    db.updatedAt = new Date().toISOString();
    writeStaticDb(db);
    return deleted;
  }
  const res = await fetch('/api/records/bulk-delete', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ids }),
  });
  const data = await handleJson<{ deleted: number }>(res);
  return data.deleted;
}

export async function importSimRecords(
  rows: Partial<SimRecord>[],
  modeType: 'append' | 'upsert' | 'replace'
): Promise<RecordsResponse> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = readStaticDb();
    const now = new Date().toISOString();
    const normalized = rows
      .map((r) => sanitizeClientRecord(r))
      .filter((r) => r.imei || r.vahanSrNo || r.customerName || r.vehicleNumber || r.dealerName);

    if (modeType === 'replace') {
      db.records = normalized.map((r, i) => ({
        id: r.imei ? `dev-${r.imei}` : `dev-imp-${i + 1}-${crypto.randomUUID().slice(0, 4)}`,
        ...r,
        updatedAt: now,
      }));
    } else if (modeType === 'upsert') {
      const byImei = new Map<string, number>();
      const byVehicle = new Map<string, number>();
      db.records.forEach((r, i) => {
        if (r.imei) byImei.set(r.imei, i);
        if (r.vehicleNumber) byVehicle.set(r.vehicleNumber, i);
      });
      for (const item of normalized) {
        const idx =
          (item.imei ? byImei.get(item.imei) : undefined) ??
          (!item.imei && item.vehicleNumber ? byVehicle.get(item.vehicleNumber) : undefined);
        if (idx !== undefined) {
          const existing = db.records[idx];
          const merged: SimRecord = { ...existing, updatedAt: now };
          const mergedMap = merged as unknown as Record<string, string | undefined>;
          for (const field of RECORD_TEXT_FIELDS) {
            if (item[field]) mergedMap[field] = item[field];
          }
          db.records[idx] = merged;
        } else {
          const created: SimRecord = {
            id: item.imei ? `dev-${item.imei}` : `dev-${crypto.randomUUID().slice(0, 8)}`,
            ...item,
            updatedAt: now,
          };
          const newIdx = db.records.push(created) - 1;
          if (created.imei) byImei.set(created.imei, newIdx);
          if (created.vehicleNumber) byVehicle.set(created.vehicleNumber, newIdx);
        }
      }
    } else {
      const created: SimRecord[] = normalized.map((r) => ({
        id: `dev-${crypto.randomUUID().slice(0, 8)}`,
        ...r,
        updatedAt: now,
      }));
      db.records = [...created, ...db.records];
    }

    db.updatedAt = now;
    writeStaticDb(db);
    return {
      records: db.records,
      meta: { total: db.records.length, seedTotal: db.seedTotal, updatedAt: db.updatedAt, storageMode: 'static' },
    };
  }
  const res = await fetch('/api/records/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rows, mode: modeType }),
  });
  const data = await handleJson<{ records: SimRecord[]; meta: Omit<RecordsResponse['meta'], 'storageMode'> }>(res);
  return {
    records: data.records,
    meta: { ...data.meta, storageMode: 'server' },
  };
}

export async function resetSeedRecords(): Promise<RecordsResponse> {
  const mode = await resolveStorageMode();
  if (mode === 'static') {
    const db = cloneInitialDb();
    writeStaticDb(db);
    return {
      records: db.records,
      meta: { total: db.records.length, seedTotal: db.seedTotal, updatedAt: db.updatedAt, storageMode: 'static' },
    };
  }
  const res = await fetch('/api/records/reset', { method: 'POST' });
  const data = await handleJson<{ records: SimRecord[]; meta: Omit<RecordsResponse['meta'], 'storageMode'> }>(res);
  return {
    records: data.records,
    meta: { ...data.meta, storageMode: 'server' },
  };
}
