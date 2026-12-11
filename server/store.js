import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, '../data');
const SEED_CSV_PATH = path.join(DATA_DIR, 'seed.csv');
const DB_JSON_PATH = path.join(DATA_DIR, 'sim-records.json');

const TEXT_FIELDS = [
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

const BULK_UPDATABLE_FIELDS = [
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

/**
 * Parse a single CSV line handling optional quoted fields cleanly.
 */
function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

function cleanVal(val) {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s || /^nan$/i.test(s) || /^null$/i.test(s) || /^undefined$/i.test(s)) return '';
  return s;
}

export function loadSeedRecords() {
  const raw = fs.readFileSync(SEED_CSV_PATH, 'utf8').trim();
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];

  const records = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const imei = cleanVal(cols[0]);
    const vehicleNumber = cleanVal(cols[5]).toUpperCase();
    records.push({
      id: imei ? `dev-${imei}` : `dev-row-${i}`,
      imei,
      vahanSrNo: cleanVal(cols[1]),
      customerName: cleanVal(cols[2]),
      mobileNumber: cleanVal(cols[3]),
      vehicleType: cleanVal(cols[4]),
      vehicleNumber,
      dealerName: cleanVal(cols[6]),
      simNumber: cleanVal(cols[7]),
      model: cleanVal(cols[8]),
      billNetwork: cleanVal(cols[9]),
      paymentStatus: cleanVal(cols[10]),
      esim: cleanVal(cols[11]),
      simStatus: cleanVal(cols[12]) || 'Provisioned',
      activation: cleanVal(cols[13]),
      expiry: cleanVal(cols[14]),
      tenure: cleanVal(cols[15]),
      billTenure: cleanVal(cols[16]),
      notes: cleanVal(cols[17]),
      updatedAt: '2026-12-09T12:00:00.000Z',
    });
  }
  return records;
}

function writeDb(payload) {
  const tmpPath = `${DB_JSON_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmpPath, DB_JSON_PATH);
}

export function readDb() {
  if (fs.existsSync(DB_JSON_PATH)) {
    const raw = fs.readFileSync(DB_JSON_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed.schemaVersion === 2 && Array.isArray(parsed.records)) {
      return {
        schemaVersion: 2,
        seedTotal: parsed.seedTotal ?? 795,
        updatedAt: parsed.updatedAt ?? new Date().toISOString(),
        records: parsed.records,
      };
    }
  }
  const seeded = loadSeedRecords();
  const initial = {
    schemaVersion: 2,
    seedTotal: seeded.length,
    updatedAt: new Date().toISOString(),
    records: seeded,
  };
  writeDb(initial);
  return initial;
}

export function sanitizeRecordInput(input) {
  const out = {};
  for (const key of TEXT_FIELDS) {
    out[key] = cleanVal(input?.[key]);
  }
  if (out.vehicleNumber) {
    out.vehicleNumber = out.vehicleNumber.toUpperCase();
  }
  if (out.vahanTaggedVehicle) {
    out.vahanTaggedVehicle = out.vahanTaggedVehicle.toUpperCase();
    if (!out.vahanTagStatus) out.vahanTagStatus = 'Other Vehicle';
  }
  if (out.vahanTagStatus && out.vahanTagStatus !== 'Other Vehicle') {
    out.vahanTaggedVehicle = '';
  }
  if (!out.simStatus) {
    out.simStatus = 'Provisioned';
  }
  return out;
}

function assertRecordValid(record, records, ignoreId = null) {
  if (!record.imei && !(record.customerName || record.vehicleNumber)) {
    throw new Error('Provide either a 15-digit IMEI or Customer & Vehicle details.');
  }
  if (record.imei) {
    const dupImei = records.find((r) => r.id !== ignoreId && r.imei === record.imei);
    if (dupImei) {
      throw new Error(`Another device already uses IMEI ${record.imei}.`);
    }
  }
}

export function createRecord(input) {
  const db = readDb();
  const clean = sanitizeRecordInput(input);
  assertRecordValid(clean, db.records);

  const newRecord = {
    id: `dev-${crypto.randomUUID().slice(0, 8)}`,
    ...clean,
    updatedAt: new Date().toISOString(),
  };

  db.records.unshift(newRecord);
  db.updatedAt = newRecord.updatedAt;
  writeDb(db);
  return newRecord;
}

export function updateRecord(id, patch) {
  const db = readDb();
  const idx = db.records.findIndex((r) => r.id === id);
  if (idx === -1) return null;

  const existing = db.records[idx];
  const merged = sanitizeRecordInput({ ...existing, ...patch });
  assertRecordValid(merged, db.records, id);

  const updated = {
    ...existing,
    ...merged,
    id: existing.id,
    updatedAt: new Date().toISOString(),
  };

  db.records[idx] = updated;
  db.updatedAt = updated.updatedAt;
  writeDb(db);
  return updated;
}

export function bulkUpdateRecords(ids, patch) {
  const db = readDb();
  const idSet = new Set(ids);
  const now = new Date().toISOString();
  let count = 0;

  const normalizedPatch = {};
  for (const field of BULK_UPDATABLE_FIELDS) {
    if (patch[field] !== undefined) {
      const val = cleanVal(patch[field]);
      if (val !== '' || patch[field] === '__CLEAR__') {
        normalizedPatch[field] = patch[field] === '__CLEAR__' ? '' : val;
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

  db.records = db.records.map((rec) => {
    if (!idSet.has(rec.id)) return rec;
    count++;
    return {
      ...rec,
      ...normalizedPatch,
      updatedAt: now,
    };
  });

  db.updatedAt = now;
  writeDb(db);
  return { count, records: db.records };
}

export function deleteRecord(id) {
  const db = readDb();
  const before = db.records.length;
  db.records = db.records.filter((r) => r.id !== id);
  if (db.records.length === before) return false;
  db.updatedAt = new Date().toISOString();
  writeDb(db);
  return true;
}

export function bulkDeleteRecords(ids) {
  const db = readDb();
  const idSet = new Set(ids);
  const before = db.records.length;
  db.records = db.records.filter((r) => !idSet.has(r.id));
  const deleted = before - db.records.length;
  db.updatedAt = new Date().toISOString();
  writeDb(db);
  return deleted;
}

export function importRecords(incomingRows, mode = 'upsert') {
  const db = readDb();
  const now = new Date().toISOString();

  const normalized = incomingRows
    .map((row) => sanitizeRecordInput(row))
    .filter((r) => r.imei || r.vahanSrNo || r.customerName || r.vehicleNumber || r.dealerName);

  if (mode === 'replace') {
    db.records = normalized.map((r, i) => ({
      id: r.imei ? `dev-${r.imei}` : `dev-imp-${i + 1}-${crypto.randomUUID().slice(0, 4)}`,
      ...r,
      updatedAt: now,
    }));
  } else if (mode === 'upsert') {
    const byImei = new Map();
    const byVehicle = new Map();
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
        const merged = { ...existing, updatedAt: now };
        for (const field of TEXT_FIELDS) {
          if (item[field]) {
            merged[field] = item[field];
          }
        }
        db.records[idx] = merged;
      } else {
        const created = {
          id: item.imei ? `dev-${item.imei}` : `dev-${crypto.randomUUID().slice(0, 8)}`,
          ...item,
          updatedAt: now,
        };
        const newIndex = db.records.push(created) - 1;
        if (created.imei) byImei.set(created.imei, newIndex);
        if (created.vehicleNumber) byVehicle.set(created.vehicleNumber, newIndex);
      }
    }
  } else {
    const created = normalized.map((r) => ({
      id: `dev-${crypto.randomUUID().slice(0, 8)}`,
      ...r,
      updatedAt: now,
    }));
    db.records = [...created, ...db.records];
  }

  db.updatedAt = now;
  writeDb(db);
  return db;
}

export function resetToSeed() {
  const seeded = loadSeedRecords();
  const db = {
    schemaVersion: 2,
    seedTotal: seeded.length,
    updatedAt: new Date().toISOString(),
    records: seeded,
  };
  writeDb(db);
  return db;
}
