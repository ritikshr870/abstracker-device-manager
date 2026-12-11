import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { auth, db, getSecondaryAuth, isRootAdminEmail } from '../lib/firebase';
import initialSnapshot from '../data/initialRecords.json';
import type {
  ActivityAction,
  ActivityLog,
  DealerLedgerEntry,
  DealerProfile,
  LedgerEntryType,
  LedgerPaymentMode,
  PortalUser,
  SimRecord,
  UserRole,
} from '../types/sim';
import { cleanFieldValue } from '../utils/simHelpers';

const DEVICES_COL = 'devices';
const DEALERS_COL = 'dealers';
const LEDGER_COL = 'dealerLedger';
const USERS_COL = 'users';
const LOGS_COL = 'activityLogs';

export const COMPLETE_FIRESTORE_RULES = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() {
      return request.auth != null;
    }

    function userEmail() {
      return isSignedIn() && request.auth.token.email != null
        ? request.auth.token.email.lower()
        : '';
    }

    function isRootAdmin() {
      return userEmail() == 'abstracker@gmail.com'
        || userEmail() == 'shrdevlopers@gmail.com';
    }

    function userDocExists() {
      return isSignedIn() && exists(/databases/$(database)/documents/users/$(request.auth.uid));
    }

    function userData() {
      return get(/databases/$(database)/documents/users/$(request.auth.uid)).data;
    }

    function isActiveUser() {
      return isRootAdmin() || (userDocExists() && userData().active == true);
    }

    function isAdmin() {
      return isRootAdmin() || (isActiveUser() && userData().role == 'admin');
    }

    function isSupervisor() {
      return isAdmin() || (isActiveUser() && userData().role == 'supervisor');
    }

    function isEditor() {
      return isAdmin() || (
        isActiveUser() &&
        userData().role in ['employee', 'supervisor']
      );
    }

    match /users/{uid} {
      allow read: if isSignedIn() && (request.auth.uid == uid || isAdmin());
      allow create: if isSignedIn() && (
        isAdmin() ||
        (request.auth.uid == uid && isRootAdmin())
      );
      allow update: if isSignedIn() && (
        isAdmin() ||
        (
          request.auth.uid == uid &&
          request.resource.data.role == resource.data.role &&
          request.resource.data.active == resource.data.active
        )
      );
      allow delete: if isAdmin() && request.auth.uid != uid;
    }

    match /devices/{deviceId} {
      allow read: if isActiveUser();
      allow create, update: if isEditor();
      allow delete: if isAdmin();
    }

    match /dealers/{dealerId} {
      allow read: if isActiveUser();
      allow create, update: if isSupervisor();
      allow delete: if isAdmin();
    }

    match /dealerLedger/{entryId} {
      allow read: if isSupervisor();
      allow create: if isSupervisor();
      allow update, delete: if isAdmin();
    }

    match /activityLogs/{logId} {
      allow read: if isSupervisor() || (isActiveUser() && resource.data.actorUid == request.auth.uid);
      allow create: if isActiveUser() && request.resource.data.actorUid == request.auth.uid;
      allow update, delete: if false;
    }

    match /{document=**} {
      allow read, write: if false;
    }
  }
}`;

const EDITABLE_FIELDS: (keyof Omit<SimRecord, 'id' | 'updatedAt'>)[] = [
  'imei',
  'vahanSrNo',
  'customerName',
  'mobileNumber',
  'customerAddress',
  'vehicleType',
  'vehicleNumber',
  'vahanTagStatus',
  'vahanTaggedVehicle',
  'dealerName',
  'dealerPhone',
  'simNumber',
  'model',
  'billNetwork',
  'paymentStatus',
  'deviceAmount',
  'esim',
  'simStatus',
  'activation',
  'expiry',
  'tenure',
  'billTenure',
  'notes',
  'assignedUserEmail',
  'assignedUserName',
];

const BULK_FIELDS: (keyof Omit<SimRecord, 'id' | 'updatedAt'>)[] = [
  'dealerName',
  'dealerPhone',
  'paymentStatus',
  'deviceAmount',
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
  'assignedUserEmail',
  'assignedUserName',
];

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export function sanitizeDeviceInput(input: Partial<SimRecord>): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const field of EDITABLE_FIELDS) {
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
  return clean;
}

function assertDeviceValid(
  record: Record<string, string>,
  existingRecords: SimRecord[],
  ignoreId?: string
): void {
  if (!record.imei && !(record.customerName || record.vehicleNumber)) {
    throw new Error('Provide either a 15-digit IMEI or Customer & Vehicle details.');
  }
  if (record.imei) {
    const dup = existingRecords.find((r) => r.id !== ignoreId && r.imei === record.imei);
    if (dup) {
      throw new Error(`Another device already uses IMEI ${record.imei}.`);
    }
  }
}

export async function recordActivityLog(
  actor: PortalUser,
  entry: {
    action: ActivityAction;
    summary: string;
    targetId?: string;
    targetImei?: string;
    targetVehicle?: string;
    targetCustomer?: string;
    targetDealer?: string;
    changes?: string[];
  }
): Promise<void> {
  const payload = stripUndefined({
    ...entry,
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorName: actor.name,
    actorRole: actor.role,
    createdAt: new Date().toISOString(),
  });
  await addDoc(collection(db, LOGS_COL), payload);
}

export function getBundledInitialRecords(): SimRecord[] {
  return (initialSnapshot as { records: SimRecord[] }).records;
}

/**
 * Resolve & authorize the signed-in Firebase user against the `users` directory.
 * Root admins (`abstracker@gmail.com` & `shrdevlopers@gmail.com`) auto-provision on first login
 * and remain allowed to enter even if Firestore Rules have not been published yet.
 */
export async function resolvePortalUser(fbUser: FirebaseUser): Promise<PortalUser> {
  const email = (fbUser.email || '').trim().toLowerCase();
  const isRoot = isRootAdminEmail(email);
  const now = new Date().toISOString();
  const defaultName =
    email === 'abstracker@gmail.com'
      ? 'ABSTracker Admin'
      : email === 'shrdevlopers@gmail.com'
        ? 'SHR Developers Admin'
        : email.split('@')[0] || 'Portal User';

  const fallbackAdminProfile: PortalUser = {
    uid: fbUser.uid,
    email,
    name: fbUser.displayName || defaultName,
    role: 'admin',
    department: 'Management',
    active: true,
    createdAt: now,
    createdByEmail: 'system',
    lastLoginAt: now,
  };

  try {
    const userRef = doc(db, USERS_COL, fbUser.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      if (!isRoot) {
        throw new Error('Your account is not provisioned in ABSTracker Users. Contact an Administrator.');
      }
      await setDoc(userRef, stripUndefined({ ...fallbackAdminProfile }));
      return fallbackAdminProfile;
    }

    const data = snap.data() as Partial<PortalUser>;
    if (!isRoot && data.active === false) {
      throw new Error('Your ABSTracker portal access has been disabled by an Admin.');
    }

    const resolved: PortalUser = {
      uid: fbUser.uid,
      email: data.email || email,
      name: data.name || defaultName,
      phone: data.phone || '',
      role: isRoot ? 'admin' : ((data.role as UserRole) || 'employee'),
      department: data.department || '',
      active: isRoot ? true : Boolean(data.active),
      createdAt: data.createdAt || now,
      createdByEmail: data.createdByEmail || '',
      lastLoginAt: now,
    };

    await updateDoc(
      userRef,
      stripUndefined({
        lastLoginAt: now,
        ...(isRoot ? { role: 'admin', active: true } : {}),
      })
    );

    return resolved;
  } catch (err) {
    if (isRoot) {
      // Do not lock out root admins when Firestore rules or database are still being configured
      return fallbackAdminProfile;
    }
    throw err;
  }
}

export function subscribeDevices(
  onData: (records: SimRecord[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, DEVICES_COL),
    (snapshot) => {
      const list = snapshot.docs.map((d) => {
        const raw = d.data() as Partial<SimRecord>;
        return {
          ...raw,
          id: d.id,
          imei: raw.imei || '',
          vahanSrNo: raw.vahanSrNo || '',
          customerName: raw.customerName || '',
          mobileNumber: raw.mobileNumber || '',
          customerAddress: raw.customerAddress || '',
          vehicleType: raw.vehicleType || '',
          vehicleNumber: raw.vehicleNumber || '',
          vahanTagStatus: (raw.vahanTagStatus as SimRecord['vahanTagStatus']) || '',
          vahanTaggedVehicle: raw.vahanTaggedVehicle || '',
          dealerName: raw.dealerName || '',
          dealerPhone: raw.dealerPhone || '',
          simNumber: raw.simNumber || '',
          model: raw.model || '',
          billNetwork: raw.billNetwork || '',
          paymentStatus: raw.paymentStatus || '',
          deviceAmount: raw.deviceAmount || '',
          esim: raw.esim || '',
          simStatus: raw.simStatus || 'Provisioned',
          activation: raw.activation || '',
          expiry: raw.expiry || '',
          tenure: raw.tenure || '',
          billTenure: raw.billTenure || '',
          notes: raw.notes || '',
          assignedUserEmail: raw.assignedUserEmail || '',
          assignedUserName: raw.assignedUserName || '',
        } as SimRecord;
      });
      onData(list);
    },
    (error) => {
      onError(error instanceof Error ? error : new Error('Failed to load fleet database.'));
    }
  );
}

export async function seedInitialDevicesToFirestore(
  actor: PortalUser,
  onProgress?: (done: number, total: number) => void
): Promise<number> {
  const src = (initialSnapshot as { records: SimRecord[] }).records;
  const BATCH_LIMIT = 400;

  // Ensure current Admin user profile is persisted cleanly
  await setDoc(doc(db, USERS_COL, actor.uid), stripUndefined({ ...actor }), { merge: true });

  // Push all 795 devices in batches
  for (let i = 0; i < src.length; i += BATCH_LIMIT) {
    const chunk = src.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const rec of chunk) {
      const ref = doc(db, DEVICES_COL, rec.id);
      const { id: _ignoreId, ...rest } = rec;
      batch.set(ref, stripUndefined({ ...rest }), { merge: true });
    }
    await batch.commit();
    onProgress?.(Math.min(src.length, i + chunk.length), src.length);
  }

  // Also ensure every dealer discovered in initial records has a dealer directory doc
  const existingDealersSnap = await getDocs(collection(db, DEALERS_COL));
  const existingDealerIds = new Set(existingDealersSnap.docs.map((d) => d.id));
  const uniqueNames = Array.from(new Set(src.map((r) => cleanFieldValue(r.dealerName)).filter(Boolean)));
  const missingDealers = uniqueNames.filter((name) => !existingDealerIds.has(makeDealerDocId(name)));
  const now = new Date().toISOString();
  for (let i = 0; i < missingDealers.length; i += BATCH_LIMIT) {
    const chunk = missingDealers.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const name of chunk) {
      const dId = makeDealerDocId(name);
      batch.set(
        doc(db, DEALERS_COL, dId),
        {
          name,
          phone: '',
          city: '',
          rate1Year: 0,
          rate2Year: 0,
          openingBalance: 0,
          updatedAt: now,
          updatedByEmail: actor.email,
          updatedByName: actor.name,
        },
        { merge: true }
      );
    }
    await batch.commit();
  }

  await recordActivityLog(actor, {
    action: 'SEED_SYNCED',
    summary: `Pushed ${src.length} devices and ${uniqueNames.length} dealers to Cloud Database`,
  });

  return src.length;
}

export async function checkDevicesEmpty(): Promise<boolean> {
  const q = query(collection(db, DEVICES_COL), limit(1));
  const snap = await getDocs(q);
  return snap.empty;
}

export async function createDeviceRecord(
  payload: Partial<SimRecord>,
  actor: PortalUser,
  existingRecords: SimRecord[]
): Promise<SimRecord> {
  const clean = sanitizeDeviceInput(payload);
  assertDeviceValid(clean, existingRecords);
  const now = new Date().toISOString();
  const id = `dev-${crypto.randomUUID().slice(0, 8)}`;
  const statusActive = clean.simStatus.toLowerCase() === 'active';

  const recordData = stripUndefined({
    ...clean,
    updatedAt: now,
    updatedByEmail: actor.email,
    updatedByName: actor.name,
    lastStatusByEmail: actor.email,
    lastStatusAt: now,
  });

  await setDoc(doc(db, DEVICES_COL, id), recordData);

  await recordActivityLog(actor, {
    action: statusActive ? 'DEVICE_ACTIVATED' : 'DEVICE_CREATED',
    summary: `Added device ${clean.imei || '(IMEI Pending)'}${clean.vehicleNumber ? ` · ${clean.vehicleNumber}` : ''}${clean.customerName ? ` (${clean.customerName})` : ''} as ${clean.simStatus}`,
    targetId: id,
    targetImei: clean.imei,
    targetVehicle: clean.vehicleNumber,
    targetCustomer: clean.customerName,
    targetDealer: clean.dealerName,
  });

  return { id, ...clean, ...recordData } as SimRecord;
}

export async function updateDeviceRecord(
  existing: SimRecord,
  patch: Partial<SimRecord>,
  actor: PortalUser,
  existingRecords: SimRecord[]
): Promise<SimRecord> {
  const mergedClean = sanitizeDeviceInput({ ...existing, ...patch });
  assertDeviceValid(mergedClean, existingRecords, existing.id);

  const now = new Date().toISOString();
  const statusChanged =
    mergedClean.simStatus.toLowerCase() !== (existing.simStatus || '').toLowerCase();
  const paymentMarkedPaid =
    mergedClean.paymentStatus.toLowerCase() === 'paid' &&
    (existing.paymentStatus || '').toLowerCase() !== 'paid';

  const changes: string[] = [];
  for (const field of EDITABLE_FIELDS) {
    const prevVal = String(existing[field] || '');
    const nextVal = mergedClean[field];
    if (prevVal !== nextVal) {
      changes.push(`${field}: ${prevVal || '—'} -> ${nextVal || '—'}`);
    }
  }

  const updateFields = stripUndefined({
    ...mergedClean,
    updatedAt: now,
    updatedByEmail: actor.email,
    updatedByName: actor.name,
    ...(statusChanged
      ? {
          lastStatusByEmail: actor.email,
          lastStatusAt: now,
        }
      : {}),
  });

  await setDoc(doc(db, DEVICES_COL, existing.id), updateFields, { merge: true });

  let action: ActivityAction = 'DEVICE_UPDATED';
  if (statusChanged) {
    action =
      mergedClean.simStatus.toLowerCase() === 'active'
        ? 'DEVICE_ACTIVATED'
        : 'DEVICE_INACTIVATED';
  } else if (paymentMarkedPaid && changes.length === 1) {
    action = 'PAYMENT_MARKED_PAID';
  }

  const targetLabel =
    mergedClean.vehicleNumber || mergedClean.customerName || mergedClean.imei || existing.id;
  let summary = `Updated ${targetLabel}`;
  if (action === 'DEVICE_ACTIVATED') {
    summary = `Activated device ${targetLabel}${mergedClean.imei ? ` (IMEI ${mergedClean.imei})` : ''}`;
  } else if (action === 'DEVICE_INACTIVATED') {
    summary = `Marked ${targetLabel} as ${mergedClean.simStatus}`;
  } else if (action === 'PAYMENT_MARKED_PAID') {
    summary = `Marked payment Paid for ${targetLabel}`;
  }

  await recordActivityLog(actor, {
    action,
    summary,
    targetId: existing.id,
    targetImei: mergedClean.imei,
    targetVehicle: mergedClean.vehicleNumber,
    targetCustomer: mergedClean.customerName,
    targetDealer: mergedClean.dealerName,
    changes,
  });

  return {
    ...existing,
    ...updateFields,
  } as SimRecord;
}

export async function bulkUpdateDeviceRecords(
  selectedRecords: SimRecord[],
  patch: Partial<SimRecord>,
  actor: PortalUser
): Promise<number> {
  if (selectedRecords.length === 0) return 0;
  const now = new Date().toISOString();

  const normalizedPatch: Record<string, string> = {};
  for (const field of BULK_FIELDS) {
    if (patch[field] !== undefined) {
      const raw = patch[field];
      const clean = cleanFieldValue(raw);
      if (raw === '__CLEAR__') normalizedPatch[field] = '';
      else if (clean !== '') normalizedPatch[field] = clean;
    }
  }
  if (normalizedPatch.vehicleNumber) normalizedPatch.vehicleNumber = normalizedPatch.vehicleNumber.toUpperCase();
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
  if (Object.keys(normalizedPatch).length === 0) return 0;

  const statusChanged = Boolean(normalizedPatch.simStatus);
  const BATCH_LIMIT = 400;
  for (let i = 0; i < selectedRecords.length; i += BATCH_LIMIT) {
    const chunk = selectedRecords.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const rec of chunk) {
      batch.update(
        doc(db, DEVICES_COL, rec.id),
        stripUndefined({
          ...normalizedPatch,
          updatedAt: now,
          updatedByEmail: actor.email,
          updatedByName: actor.name,
          ...(statusChanged ? { lastStatusByEmail: actor.email, lastStatusAt: now } : {}),
        })
      );
    }
    await batch.commit();
  }

  const changes = Object.entries(normalizedPatch).map(([k, v]) => `${k} -> ${v || '(cleared)'}`);
  const action: ActivityAction =
    normalizedPatch.simStatus?.toLowerCase() === 'active'
      ? 'DEVICE_ACTIVATED'
      : normalizedPatch.paymentStatus?.toLowerCase() === 'paid' && changes.length === 1
        ? 'PAYMENT_MARKED_PAID'
        : 'BULK_UPDATE';

  await recordActivityLog(actor, {
    action,
    summary: `Bulk updated ${selectedRecords.length} devices (${changes.join(', ')})`,
    changes,
  });

  return selectedRecords.length;
}

export async function deleteDeviceRecord(record: SimRecord, actor: PortalUser): Promise<void> {
  await deleteDoc(doc(db, DEVICES_COL, record.id));
  await recordActivityLog(actor, {
    action: 'DEVICE_DELETED',
    summary: `Deleted device ${record.imei || record.vehicleNumber || record.customerName || record.id}`,
    targetId: record.id,
    targetImei: record.imei,
    targetVehicle: record.vehicleNumber,
    targetCustomer: record.customerName,
    targetDealer: record.dealerName,
  });
}

export async function bulkDeleteDeviceRecords(
  selectedRecords: SimRecord[],
  actor: PortalUser
): Promise<number> {
  if (selectedRecords.length === 0) return 0;
  const BATCH_LIMIT = 400;
  for (let i = 0; i < selectedRecords.length; i += BATCH_LIMIT) {
    const chunk = selectedRecords.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const rec of chunk) {
      batch.delete(doc(db, DEVICES_COL, rec.id));
    }
    await batch.commit();
  }

  await recordActivityLog(actor, {
    action: 'BULK_DELETE',
    summary: `Deleted ${selectedRecords.length} selected devices`,
  });

  return selectedRecords.length;
}

export async function importDeviceRecords(
  incomingRows: Partial<SimRecord>[],
  mode: 'append' | 'upsert' | 'replace',
  existingRecords: SimRecord[],
  actor: PortalUser
): Promise<number> {
  const now = new Date().toISOString();
  const normalized = incomingRows
    .map((r) => sanitizeDeviceInput(r))
    .filter((r) => r.imei || r.vahanSrNo || r.customerName || r.vehicleNumber || r.dealerName);

  const ops: { type: 'set' | 'delete'; id: string; data?: Record<string, string> }[] = [];

  if (mode === 'replace') {
    for (const old of existingRecords) {
      ops.push({ type: 'delete', id: old.id });
    }
    normalized.forEach((r, idx) => {
      const id = r.imei ? `dev-${r.imei}` : `dev-imp-${idx + 1}-${crypto.randomUUID().slice(0, 4)}`;
      ops.push({
        type: 'set',
        id,
        data: { ...r, updatedAt: now, updatedByEmail: actor.email, updatedByName: actor.name },
      });
    });
  } else if (mode === 'upsert') {
    const byImei = new Map<string, SimRecord>();
    const byVehicle = new Map<string, SimRecord>();
    for (const r of existingRecords) {
      if (r.imei) byImei.set(r.imei, r);
      if (r.vehicleNumber) byVehicle.set(r.vehicleNumber, r);
    }
    for (const item of normalized) {
      const match =
        (item.imei ? byImei.get(item.imei) : undefined) ??
        (!item.imei && item.vehicleNumber ? byVehicle.get(item.vehicleNumber) : undefined);

      if (match) {
        const merged: Record<string, string> = {};
        for (const f of EDITABLE_FIELDS) {
          merged[f] = item[f] || String(match[f] || '');
        }
        ops.push({
          type: 'set',
          id: match.id,
          data: {
            ...merged,
            updatedAt: now,
            updatedByEmail: actor.email,
            updatedByName: actor.name,
          },
        });
      } else {
        const id = item.imei ? `dev-${item.imei}` : `dev-${crypto.randomUUID().slice(0, 8)}`;
        ops.push({
          type: 'set',
          id,
          data: { ...item, updatedAt: now, updatedByEmail: actor.email, updatedByName: actor.name },
        });
      }
    }
  } else {
    for (const item of normalized) {
      const id = `dev-${crypto.randomUUID().slice(0, 8)}`;
      ops.push({
        type: 'set',
        id,
        data: { ...item, updatedAt: now, updatedByEmail: actor.email, updatedByName: actor.name },
      });
    }
  }

  const BATCH_LIMIT = 400;
  for (let i = 0; i < ops.length; i += BATCH_LIMIT) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + BATCH_LIMIT)) {
      const ref = doc(db, DEVICES_COL, op.id);
      if (op.type === 'delete') batch.delete(ref);
      else if (op.data) batch.set(ref, stripUndefined(op.data));
    }
    await batch.commit();
  }

  await recordActivityLog(actor, {
    action: 'IMPORT_EXCEL',
    summary: `Imported ${normalized.length} spreadsheet rows using ${mode.toUpperCase()} mode`,
  });

  return normalized.length;
}

export function subscribeActivityLogs(
  actor: PortalUser,
  onData: (logs: ActivityLog[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const isLimited = actor.role === 'employee' || actor.role === 'viewer';
  const q = isLimited
    ? query(collection(db, LOGS_COL), where('actorUid', '==', actor.uid), limit(250))
    : query(collection(db, LOGS_COL), orderBy('createdAt', 'desc'), limit(400));

  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<ActivityLog, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      onData(list);
    },
    (error) => {
      onError(error instanceof Error ? error : new Error('Failed to load activity logs.'));
    }
  );
}

export function subscribeUsers(
  onData: (users: PortalUser[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, USERS_COL), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as PortalUser),
        uid: d.id,
      }));
      onData(list);
    },
    (error) => {
      onError(error instanceof Error ? error : new Error('Failed to load team users.'));
    }
  );
}

export async function createTeamUser(
  input: {
    name: string;
    email: string;
    password: string;
    phone?: string;
    role: UserRole;
    department?: string;
  },
  actor: PortalUser
): Promise<PortalUser> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  if (!name || !email || !input.password) {
    throw new Error('Full Name, Email, and Password are required.');
  }
  if (input.password.length < 6) {
    throw new Error('Password must be at least 6 characters.');
  }

  const secondaryAuth = getSecondaryAuth();
  let createdUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, email, input.password);
    createdUid = cred.user.uid;
  } finally {
    await signOut(secondaryAuth).catch(() => {});
  }

  const now = new Date().toISOString();
  const newUser: PortalUser = {
    uid: createdUid,
    email,
    name,
    phone: input.phone?.trim() || '',
    role: isRootAdminEmail(email) ? 'admin' : input.role,
    department: input.department?.trim() || '',
    active: true,
    createdAt: now,
    createdByEmail: actor.email,
  };

  await setDoc(doc(db, USERS_COL, createdUid), stripUndefined({ ...newUser }));

  await recordActivityLog(actor, {
    action: 'USER_CREATED',
    summary: `Created ${newUser.role} account for ${newUser.name} (${newUser.email})`,
    targetId: createdUid,
  });

  return newUser;
}

export async function updateTeamUser(
  target: PortalUser,
  patch: Partial<Pick<PortalUser, 'name' | 'phone' | 'role' | 'department' | 'active'>>,
  actor: PortalUser
): Promise<void> {
  if (isRootAdminEmail(target.email) && (patch.role && patch.role !== 'admin' || patch.active === false)) {
    throw new Error('Root administrator access cannot be downgraded or disabled.');
  }

  await updateDoc(doc(db, USERS_COL, target.uid), stripUndefined({ ...patch }));

  const changes: string[] = [];
  if (patch.role !== undefined && patch.role !== target.role) {
    changes.push(`role: ${target.role} -> ${patch.role}`);
  }
  if (patch.active !== undefined && patch.active !== target.active) {
    changes.push(`access: ${target.active ? 'Enabled' : 'Disabled'} -> ${patch.active ? 'Enabled' : 'Disabled'}`);
  }

  await recordActivityLog(actor, {
    action: 'USER_UPDATED',
    summary: `Updated team member ${target.name} (${target.email})${changes.length ? ` · ${changes.join(', ')}` : ''}`,
    targetId: target.uid,
    changes,
  });
}

export async function deleteTeamUser(target: PortalUser, actor: PortalUser): Promise<void> {
  if (target.uid === actor.uid || isRootAdminEmail(target.email)) {
    throw new Error('You cannot delete a root administrator or your own active account.');
  }
  await deleteDoc(doc(db, USERS_COL, target.uid));
  await recordActivityLog(actor, {
    action: 'USER_DELETED',
    summary: `Removed portal access for ${target.name} (${target.email})`,
    targetId: target.uid,
  });
}

export async function sendTeamPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export function makeDealerDocId(dealerName: string): string {
  const slug = dealerName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return slug ? `dlr-${slug}` : `dlr-${crypto.randomUUID().slice(0, 8)}`;
}

export function subscribeDealers(
  onData: (dealers: DealerProfile[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, DEALERS_COL), orderBy('name', 'asc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<DealerProfile, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (error) => {
      onError(error instanceof Error ? error : new Error('Failed to load dealer directory.'));
    }
  );
}

export async function saveDealerProfile(
  input: {
    id?: string;
    name: string;
    phone?: string;
    city?: string;
    rate1Year: number;
    rate2Year: number;
    openingBalance?: number;
    notes?: string;
  },
  actor: PortalUser,
  renameDevices?: { previousName: string; matchingRecords: SimRecord[] }
): Promise<DealerProfile> {
  const cleanName = cleanFieldValue(input.name);
  if (!cleanName) throw new Error('Dealer name is required.');

  const id = input.id || makeDealerDocId(cleanName);
  const now = new Date().toISOString();

  const data = stripUndefined({
    name: cleanName,
    phone: cleanFieldValue(input.phone),
    city: cleanFieldValue(input.city),
    rate1Year: Number.isFinite(input.rate1Year) ? Math.max(0, Number(input.rate1Year)) : 0,
    rate2Year: Number.isFinite(input.rate2Year) ? Math.max(0, Number(input.rate2Year)) : 0,
    openingBalance: Number.isFinite(input.openingBalance) ? Number(input.openingBalance) : 0,
    notes: cleanFieldValue(input.notes),
    updatedAt: now,
    updatedByEmail: actor.email,
    updatedByName: actor.name,
  });

  await setDoc(doc(db, DEALERS_COL, id), data, { merge: true });

  const nameChanged =
    Boolean(renameDevices?.previousName) && renameDevices!.previousName !== cleanName;
  const matching = renameDevices?.matchingRecords || [];

  if (matching.length > 0 && (nameChanged || Boolean(data.phone))) {
    const BATCH_LIMIT = 400;
    for (let i = 0; i < matching.length; i += BATCH_LIMIT) {
      const chunk = matching.slice(i, i + BATCH_LIMIT);
      const batch = writeBatch(db);
      for (const rec of chunk) {
        const sanitized = sanitizeDeviceInput(rec);
        batch.set(
          doc(db, DEVICES_COL, rec.id),
          stripUndefined({
            ...sanitized,
            dealerName: cleanName,
            ...(data.phone ? { dealerPhone: data.phone } : {}),
            updatedAt: now,
            updatedByEmail: actor.email,
            updatedByName: actor.name,
          }),
          { merge: true }
        );
      }
      await batch.commit();
    }
  }

  await recordActivityLog(actor, {
    action: 'DEALER_UPDATED',
    summary: `Saved dealer ${cleanName} (1Y: ₹${data.rate1Year}, 2Y: ₹${data.rate2Year})`,
    targetId: id,
    targetDealer: cleanName,
  });

  return { id, ...data } as DealerProfile;
}

export async function deleteDealerAndClearDevices(
  dealerName: string,
  matchingRecords: SimRecord[],
  actor: PortalUser,
  dealerId?: string
): Promise<void> {
  const docId = dealerId || makeDealerDocId(dealerName);
  await deleteDoc(doc(db, DEALERS_COL, docId)).catch(() => {});

  const now = new Date().toISOString();
  const BATCH_LIMIT = 400;
  for (let i = 0; i < matchingRecords.length; i += BATCH_LIMIT) {
    const chunk = matchingRecords.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    for (const rec of chunk) {
      batch.update(doc(db, DEVICES_COL, rec.id), {
        dealerName: '',
        dealerPhone: '',
        updatedAt: now,
        updatedByEmail: actor.email,
        updatedByName: actor.name,
      });
    }
    await batch.commit();
  }

  await recordActivityLog(actor, {
    action: 'DEALER_DELETED',
    summary: `Deleted dealer ${dealerName}${matchingRecords.length ? ` (cleared ${matchingRecords.length} devices)` : ''}`,
    targetId: docId,
    targetDealer: dealerName,
  });
}

export function subscribeLedgerEntries(
  onData: (entries: DealerLedgerEntry[]) => void,
  onError: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, LEDGER_COL), orderBy('date', 'desc'), limit(1000));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => ({
        ...(d.data() as Omit<DealerLedgerEntry, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (error) => {
      onError(error instanceof Error ? error : new Error('Failed to load dealer ledger.'));
    }
  );
}

export async function createLedgerEntry(
  input: {
    dealerId: string;
    dealerName: string;
    date: string;
    type: LedgerEntryType;
    amount: number;
    paymentMode?: LedgerPaymentMode;
    referenceNo?: string;
    vehicleOrImei?: string;
    notes?: string;
  },
  actor: PortalUser
): Promise<DealerLedgerEntry> {
  const dealerName = cleanFieldValue(input.dealerName);
  const amount = Number(input.amount);
  if (!dealerName) throw new Error('Select a dealer for this ledger entry.');
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Enter a valid amount greater than 0.');

  const id = `led-${crypto.randomUUID().slice(0, 10)}`;
  const now = new Date().toISOString();
  const payload: Omit<DealerLedgerEntry, 'id'> = stripUndefined({
    dealerId: input.dealerId || makeDealerDocId(dealerName),
    dealerName,
    date: input.date || now.slice(0, 10),
    type: input.type,
    amount,
    paymentMode: input.paymentMode || 'Cash',
    referenceNo: cleanFieldValue(input.referenceNo),
    vehicleOrImei: cleanFieldValue(input.vehicleOrImei),
    notes: cleanFieldValue(input.notes),
    createdAt: now,
    createdByEmail: actor.email,
    createdByName: actor.name,
  });

  await setDoc(doc(db, LEDGER_COL, id), payload);

  await recordActivityLog(actor, {
    action: 'LEDGER_ADDED',
    summary: `Ledger ${input.type.replace('_', ' ')} ₹${amount.toLocaleString('en-IN')} for ${dealerName}`,
    targetId: id,
    targetDealer: dealerName,
  });

  return { id, ...payload };
}

export async function deleteLedgerEntry(entry: DealerLedgerEntry, actor: PortalUser): Promise<void> {
  await deleteDoc(doc(db, LEDGER_COL, entry.id));
  await recordActivityLog(actor, {
    action: 'LEDGER_DELETED',
    summary: `Deleted ledger entry ₹${entry.amount.toLocaleString('en-IN')} for ${entry.dealerName}`,
    targetId: entry.id,
    targetDealer: entry.dealerName,
  });
}
