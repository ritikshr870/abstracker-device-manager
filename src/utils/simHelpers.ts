import * as XLSX from 'xlsx';
import type {
  DealerLedgerEntry,
  DealerProfile,
  ExpiryFilter,
  SimRecord,
  SortDirection,
  SortField,
  VahanTagStatus,
} from '../types/sim';

/** Clean raw spreadsheet or user string values, stripping Excel NaN/null artifacts. */
export function cleanFieldValue(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s || /^nan$/i.test(s) || /^null$/i.test(s) || /^undefined$/i.test(s)) return '';
  return s.replace(/\s+/g, ' ');
}

/** Shared Vahan tag/untag status options displayed across forms, filters, and drawers. */
export const VAHAN_TAG_OPTIONS: {
  value: Exclude<VahanTagStatus, ''>;
  label: string;
  shortLabel: string;
}[] = [
  { value: 'Not Tagged', label: 'Not Tagged / Fresh', shortLabel: 'Fresh / Not Tagged' },
  { value: 'Tagged', label: 'Tagged (New)', shortLabel: 'Tagged (New)' },
  { value: 'Previously Tagged', label: 'Previously Tagged', shortLabel: 'Prev. Tagged' },
  { value: 'Other Company Tagged', label: 'Other Company Tagged', shortLabel: 'Other Co. Tag' },
  { value: 'Untag Done', label: 'Untag Done', shortLabel: 'Untag Done' },
];

/** Clean numeric INR currency strings, returning '' if empty or invalid/negative. */
export function cleanAmountString(val: unknown): string {
  const cleaned = cleanFieldValue(val).replace(/[₹,\s]/g, '');
  if (!cleaned) return '';
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return '';
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

/** Normalize raw spreadsheet/UI Vahan tag strings into canonical VahanTagStatus values. */
export function normalizeVahanTagStatus(val: unknown): VahanTagStatus {
  const raw = cleanFieldValue(val).toLowerCase();
  if (!raw) return '';
  if (raw.includes('untag') && (raw.includes('done') || raw.includes('complete') || raw.includes('clear'))) {
    return 'Untag Done';
  }
  if (
    raw.includes('other company') ||
    raw.includes('othervehicle') ||
    raw === 'other vehicle' ||
    raw.includes('other co') ||
    raw.includes('another company') ||
    raw === 'other'
  ) {
    return 'Other Company Tagged';
  }
  if (
    raw.includes('previous') ||
    raw.includes('prev') ||
    raw.includes('pehle') ||
    raw.includes('already') ||
    raw.includes('old tag')
  ) {
    return 'Previously Tagged';
  }
  if (
    raw === 'not tagged' ||
    raw === 'not tag' ||
    raw === 'untagged' ||
    raw === 'fresh' ||
    raw === 'no' ||
    raw === 'false' ||
    raw.includes('not tag') ||
    raw.includes('fresh')
  ) {
    return 'Not Tagged';
  }
  if (
    raw === 'tagged' ||
    raw === 'tag' ||
    raw === 'yes' ||
    raw === 'true' ||
    raw.includes('tagged')
  ) {
    return 'Tagged';
  }
  return '';
}

export function cleanDigitField(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'number' && Number.isFinite(val)) return String(Math.round(val));
  const s = cleanFieldValue(val);
  if (!s) return '';
  if (/^\d+(\.0+)?$/.test(s)) return s.replace(/\.0+$/, '');
  return s.replace(/\D/g, '');
}

/** Parse DD-MM-YYYY string into UTC timestamp (ms), or null if invalid/empty. */
export function parseDDMMYYYYToUtc(value: string = ''): number | null {
  const trimmed = String(value || '').trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const ms = Date.UTC(year, month - 1, day);
  const check = new Date(ms);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return ms;
}

/** Convert DD-MM-YYYY -> YYYY-MM-DD for HTML date inputs. */
export function ddmmyyyyToIso(value: string = ''): string {
  const match = String(value || '').trim().match(/^(\d{2})-(\d{2})-(\d{4})$/);
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** Convert YYYY-MM-DD -> DD-MM-YYYY. */
export function isoToDdmmyyyy(iso: string = ''): string {
  const match = String(iso || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

/** Format today's local date as DD-MM-YYYY. */
export function getTodayDDMMYYYY(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = String(now.getFullYear());
  return `${dd}-${mm}-${yyyy}`;
}

/** Add N years (calendar-aligned) to DD-MM-YYYY and return DD-MM-YYYY. */
export function addYearsDDMMYYYY(activationStr: string, years: number, extraDays = 0): string {
  const ms = parseDDMMYYYYToUtc(activationStr);
  if (ms === null) return '';
  const d = new Date(ms);
  const targetUtc = Date.UTC(d.getUTCFullYear() + years, d.getUTCMonth(), d.getUTCDate() + extraDays);
  const out = new Date(targetUtc);
  const dd = String(out.getUTCDate()).padStart(2, '0');
  const mm = String(out.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = String(out.getUTCFullYear());
  return `${dd}-${mm}-${yyyy}`;
}

/** Compute Validity string e.g. "2 yr 1d". */
export function computeTenure(activationStr: string, expiryStr: string): string {
  const start = parseDDMMYYYYToUtc(activationStr);
  const end = parseDDMMYYYYToUtc(expiryStr);
  if (start === null || end === null || end <= start) return '';
  const totalDays = Math.round((end - start) / 86_400_000);
  const years = Math.floor(totalDays / 365);
  const remDays = totalDays % 365;
  if (years === 0) return `${totalDays}d`;
  if (remDays === 0) return `${years} yr`;
  return `${years} yr ${remDays}d`;
}

export function tenureToDays(tenure: string): number {
  if (!tenure) return -1;
  const yrMatch = tenure.match(/(\d+)\s*yr/i);
  const dMatch = tenure.match(/(\d+)\s*d/i);
  const yrs = yrMatch ? Number(yrMatch[1]) : 0;
  const days = dMatch ? Number(dMatch[1]) : 0;
  return yrs * 365 + days;
}

/** Check whether a 15-digit IMEI passes Luhn validation. */
export function isValidImeiLuhn(imei: string): boolean {
  if (!/^\d{15}$/.test(imei)) return false;
  let sum = 0;
  for (let i = 0; i < 15; i++) {
    let digit = Number(imei[i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

export interface ExpiryHealth {
  state: 'none' | 'expired' | 'critical' | 'warning' | 'healthy';
  daysRemaining: number | null;
  progressPct: number;
  label: string;
}

/** Compute expiry urgency & lifecycle progress relative to today's calendar date. */
export function getExpiryHealth(activationStr: string, expiryStr: string): ExpiryHealth {
  const expMs = parseDDMMYYYYToUtc(expiryStr);
  if (expMs === null) {
    return { state: 'none', daysRemaining: null, progressPct: 0, label: 'Not Activated' };
  }
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const daysRemaining = Math.round((expMs - todayUtc) / 86_400_000);

  let progressPct = 0;
  const actMs = parseDDMMYYYYToUtc(activationStr);
  if (actMs !== null && expMs > actMs) {
    progressPct = Math.min(100, Math.max(0, Math.round(((todayUtc - actMs) / (expMs - actMs)) * 100)));
  }

  if (daysRemaining < 0) {
    return {
      state: 'expired',
      daysRemaining,
      progressPct: 100,
      label: `Expired ${Math.abs(daysRemaining)}d ago`,
    };
  }
  if (daysRemaining <= 30) {
    return { state: 'critical', daysRemaining, progressPct, label: `${daysRemaining}d left` };
  }
  if (daysRemaining <= 90) {
    return { state: 'warning', daysRemaining, progressPct, label: `${daysRemaining}d left` };
  }
  return { state: 'healthy', daysRemaining, progressPct, label: `${daysRemaining}d left` };
}

export function isRecordAssigned(r: SimRecord): boolean {
  return Boolean(r.customerName || r.vehicleNumber || r.dealerName || r.mobileNumber);
}

export function isRecordActive(r: SimRecord): boolean {
  return String(r.simStatus || '').trim().toLowerCase() === 'active';
}

export function matchesExpiryWindow(record: SimRecord, window: ExpiryFilter): boolean {
  if (window === 'all') return true;
  if (window === 'none') return !record.expiry;
  const expMs = parseDDMMYYYYToUtc(record.expiry);
  if (expMs === null) return false;
  const health = getExpiryHealth(record.activation, record.expiry);
  if (window === 'expired') return health.state === 'expired';
  if (window === 'soon30') return health.daysRemaining !== null && health.daysRemaining >= 0 && health.daysRemaining <= 30;
  if (window === 'soon90') return health.daysRemaining !== null && health.daysRemaining >= 0 && health.daysRemaining <= 90;
  const year = new Date(expMs).getUTCFullYear();
  if (window === 'year2027') return year === 2027;
  if (window === 'year2028') return year === 2028;
  return true;
}

export function sortRecords(records: SimRecord[], field: SortField, dir: SortDirection): SimRecord[] {
  const mult = dir === 'asc' ? 1 : -1;
  return [...records].sort((a, b) => {
    switch (field) {
      case 'billTenure': {
        const ba = Number(a.billTenure) || -1;
        const bb = Number(b.billTenure) || -1;
        if (ba === -1 && bb === -1) return (a.imei || a.customerName).localeCompare(b.imei || b.customerName) * mult;
        if (ba === -1) return 1;
        if (bb === -1) return -1;
        return (ba - bb) * mult;
      }
      case 'activation':
      case 'expiry': {
        const da = parseDDMMYYYYToUtc(a[field]);
        const db = parseDDMMYYYYToUtc(b[field]);
        if (da === null && db === null) return (a.imei || a.customerName).localeCompare(b.imei || b.customerName) * mult;
        if (da === null) return 1;
        if (db === null) return -1;
        return (da - db) * mult;
      }
      case 'tenure': {
        const ta = tenureToDays(a.tenure);
        const tb = tenureToDays(b.tenure);
        if (ta === -1 && tb === -1) return 0;
        if (ta === -1) return 1;
        if (tb === -1) return -1;
        return (ta - tb) * mult;
      }
      default: {
        const va = a[field] || '';
        const vb = b[field] || '';
        if (!va && !vb) return 0;
        if (!va) return 1; // push blanks to bottom cleanly
        if (!vb) return -1;
        return va.localeCompare(vb, undefined, { numeric: true, sensitivity: 'base' }) * mult;
      }
    }
  });
}

export function isBillTenureMismatch(tenure: string, billTenure: string): boolean {
  if (!tenure || !billTenure) return false;
  const yrMatch = tenure.match(/^(\d+)\s*yr/i);
  const billNum = Number(billTenure);
  if (!yrMatch || !Number.isFinite(billNum)) return false;
  return Number(yrMatch[1]) !== billNum;
}

const EXPORT_COLUMNS: { header: string; get: (r: SimRecord) => string; textFormat?: boolean; width: number }[] = [
  { header: 'Customer Name', get: (r) => r.customerName, width: 24 },
  { header: 'Mobile Number', get: (r) => r.mobileNumber, textFormat: true, width: 15 },
  { header: 'Vehicle Number', get: (r) => r.vehicleNumber, width: 18 },
  { header: 'Vehicle Type', get: (r) => r.vehicleType, width: 13 },
  { header: 'Vahan Tag', get: (r) => r.vahanTagStatus || '', width: 20 },
  { header: 'Vahan Tag Charge (INR)', get: (r) => r.vahanTagCharge || '', width: 20 },
  { header: 'Dealer Name', get: (r) => r.dealerName, width: 20 },
  { header: 'IMEI', get: (r) => r.imei, textFormat: true, width: 19 },
  { header: 'Vahan Sr No', get: (r) => r.vahanSrNo, textFormat: true, width: 23 },
  { header: 'SIM Number', get: (r) => r.simNumber, textFormat: true, width: 18 },
  { header: 'Model', get: (r) => r.model, width: 11 },
  { header: 'Bill NW', get: (r) => r.billNetwork, width: 10 },
  { header: 'Payment Status', get: (r) => r.paymentStatus, width: 15 },
  { header: 'eSIM Provider', get: (r) => r.esim, width: 14 },
  { header: 'SIM Status', get: (r) => r.simStatus, width: 13 },
  { header: 'Activation', get: (r) => r.activation, width: 13 },
  { header: 'Expiry', get: (r) => r.expiry, width: 13 },
  { header: 'Total Validity', get: (r) => r.tenure, width: 14 },
  { header: 'Bill Tenure (Yr)', get: (r) => r.billTenure, width: 14 },
  { header: 'Notes', get: (r) => r.notes || '', width: 28 },
];

export function exportRecordsToCsv(records: SimRecord[], filename = 'abstracker-portal-export.csv'): void {
  const escapeCell = (val: string) => (/[,"\n\r]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val);
  const lines = [
    EXPORT_COLUMNS.map((c) => c.header).join(','),
    ...records.map((r) => EXPORT_COLUMNS.map((c) => escapeCell(c.get(r))).join(',')),
  ];
  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRecordsToExcel(records: SimRecord[], filename = 'abstracker-portal-export.xlsx'): void {
  const rows = records.map((r) => {
    const obj: Record<string, string> = {};
    for (const col of EXPORT_COLUMNS) {
      obj[col.header] = col.get(r);
    }
    return obj;
  });
  const ws = XLSX.utils.json_to_sheet(rows);
  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  const textColIndices = EXPORT_COLUMNS.map((c, idx) => (c.textFormat ? idx : -1)).filter((i) => i >= 0);

  for (let R = 1; R <= range.e.r; R++) {
    for (const C of textColIndices) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      if (ws[addr]) {
        ws[addr].t = 's';
        ws[addr].v = String(ws[addr].v);
        ws[addr].z = '@';
      }
    }
  }
  ws['!cols'] = EXPORT_COLUMNS.map((c) => ({ wch: c.width }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'ABSTracker Devices');
  XLSX.writeFile(wb, filename);
}

function normalizeHeaderKey(key: string): string {
  return key.trim().toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizeSpreadsheetDate(val: unknown): string {
  if (val === null || val === undefined || val === '') return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    const dd = String(val.getDate()).padStart(2, '0');
    const mm = String(val.getMonth() + 1).padStart(2, '0');
    const yyyy = String(val.getFullYear());
    return `${dd}-${mm}-${yyyy}`;
  }
  if (typeof val === 'number') {
    const parsed = XLSX.SSF.parse_date_code(val);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      return `${String(parsed.d).padStart(2, '0')}-${String(parsed.m).padStart(2, '0')}-${parsed.y}`;
    }
  }
  return cleanFieldValue(val);
}

export async function parseSpreadsheetFile(file: File): Promise<Partial<SimRecord>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: 'array', raw: false, cellDates: true });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) throw new Error('The uploaded file contains no worksheets.');
  const ws = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '', raw: false });

  const results: Partial<SimRecord>[] = [];
  for (const row of rawRows) {
    const m: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      m[normalizeHeaderKey(k)] = v;
    }

    const imei = cleanDigitField(m.imei ?? m.emiidnumber ?? m.imei15digit);
    const customerName = cleanFieldValue(m.customername ?? m.customer);
    const mobileNumber = cleanDigitField(m.mobilenumber ?? m.mobile ?? m.phone ?? m.phonenumber);
    const vehicleType = cleanFieldValue(m.vehicletype ?? m.whichvehicle);
    const vehicleNumber = cleanFieldValue(m.vehiclenumber ?? m.carnumber ?? m.vehicleno).toUpperCase();
    const vahanTagStatus = normalizeVahanTagStatus(
      m.vahantagstatus ?? m.vahantag ?? m.vehicletagstatus ?? m.vehicletag ?? m.untagstatus
    );
    const vahanTagCharge = cleanAmountString(
      m.vahantagchargeinr ?? m.vahantagcharge ?? m.tagchargeinr ?? m.tagcharge ?? m.untagcharge ?? m.vahancharge
    );
    // Handles shifted Coupon/Fiting By header cleanly
    const dealerName = cleanFieldValue(m.dealername ?? m.fitingby ?? m.fittingby ?? m.dealer ?? m.coupon);
    const simNumber = cleanDigitField(m.simnumber ?? m.simno);
    const vahanSrNo = cleanFieldValue(m.vahansrno ?? m.vahansr ?? m.vahan);
    const billNetwork = cleanFieldValue(m.billnw ?? m.billnetwork);
    const model = cleanFieldValue(m.model);
    const paymentStatus = cleanFieldValue(m.paymentstatus ?? m.payment);
    const esim = cleanFieldValue(m.esim ?? m.esimprovider ?? m.provider);
    const simStatus = cleanFieldValue(m.simstatus ?? m.status);
    const activation = normalizeSpreadsheetDate(m.activation ?? m.activationdate);
    const expiry = normalizeSpreadsheetDate(m.expiry ?? m.expirydate);
    const tenure = cleanFieldValue(m.totalvalidity ?? m.tenure ?? m.validity);
    const billTenure = cleanFieldValue(m.billtenure ?? m.billingtenure ?? m['1yrya2yr']).replace(/\s*year/i, '');
    const notes = cleanFieldValue(m.notes);

    const hasAnyData = Boolean(
      imei || vahanSrNo || customerName || mobileNumber || vehicleNumber || dealerName || simNumber || paymentStatus
    );
    if (!hasAnyData) continue;

    results.push({
      imei,
      vahanSrNo,
      customerName,
      mobileNumber,
      vehicleType,
      vehicleNumber,
      vahanTagStatus,
      vahanTagCharge,
      dealerName,
      simNumber,
      model,
      billNetwork,
      paymentStatus,
      esim,
      simStatus: simStatus || '',
      activation,
      expiry,
      tenure,
      billTenure,
      notes,
    });
  }
  return results;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function getLocalIsoDate(offsetDays = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function resolveDeviceBillAmount(
  record: SimRecord,
  dealerMap: Map<string, DealerProfile>
): number {
  const custom = Number(record.deviceAmount);
  if (record.deviceAmount !== undefined && record.deviceAmount !== '' && Number.isFinite(custom) && custom >= 0) {
    return custom;
  }
  const dealer = record.dealerName ? dealerMap.get(record.dealerName.toLowerCase()) : undefined;
  if (!dealer) return 0;
  if (record.billTenure === '1') return Number(dealer.rate1Year) || 0;
  if (record.billTenure === '2') return Number(dealer.rate2Year) || 0;
  return 0;
}

export interface DailyReportRowExport {
  date: string;
  customerName: string;
  mobileNumber: string;
  vehicleNumber: string;
  imei: string;
  dealerName: string;
  dealerPhone: string;
  userHandledBy: string;
  planTenure: string;
  rateAmount: number;
  paymentStatus: string;
  simStatus: string;
  activation: string;
  expiry: string;
  vahanTagStatus: string;
  vahanTagCharge: number;
  actionSummary: string;
}

export function exportDailyReportExcel(
  rows: DailyReportRowExport[],
  meta: {
    startDate: string;
    endDate: string;
    dealerLabel: string;
    userLabel: string;
    totalBilled: number;
    ledgerCollected: number;
  },
  filename: string
): void {
  const summaryRows = [
    { Metric: 'Report Period', Value: `${meta.startDate} to ${meta.endDate}` },
    { Metric: 'Dealer Filter', Value: meta.dealerLabel },
    { Metric: 'User / Staff Filter', Value: meta.userLabel },
    { Metric: 'Total Devices Matched', Value: String(rows.length) },
    { Metric: 'Total Billed Value (INR)', Value: String(meta.totalBilled) },
    { Metric: 'Ledger Payments Collected (INR)', Value: String(meta.ledgerCollected) },
  ];

  const detailRows = rows.map((r) => ({
    Date: r.date,
    'Customer Name': r.customerName,
    'Customer Phone': r.mobileNumber,
    'Vehicle No': r.vehicleNumber,
    IMEI: r.imei,
    Dealer: r.dealerName,
    'Dealer Phone': r.dealerPhone,
    'User / Staff': r.userHandledBy,
    Plan: r.planTenure,
    'Amount (INR)': r.rateAmount,
    Payment: r.paymentStatus,
    'SIM Status': r.simStatus,
    Activation: r.activation,
    Expiry: r.expiry,
    'Vahan Tag': r.vahanTagStatus,
    'Tag Charge (INR)': r.vahanTagCharge || '',
    Notes: r.actionSummary,
  }));

  const wb = XLSX.utils.book_new();
  const wsSummary = XLSX.utils.json_to_sheet(summaryRows);
  wsSummary['!cols'] = [{ wch: 30 }, { wch: 34 }];
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Summary');

  const wsDetails = XLSX.utils.json_to_sheet(detailRows);
  wsDetails['!cols'] = [
    { wch: 13 },
    { wch: 22 },
    { wch: 14 },
    { wch: 16 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 22 },
    { wch: 10 },
    { wch: 13 },
    { wch: 11 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 20 },
    { wch: 15 },
    { wch: 28 },
  ];
  const range = XLSX.utils.decode_range(wsDetails['!ref'] || 'A1');
  for (let R = 1; R <= range.e.r; R++) {
    for (const C of [2, 4, 6]) {
      const addr = XLSX.utils.encode_cell({ r: R, c: C });
      if (wsDetails[addr]) {
        wsDetails[addr].t = 's';
        wsDetails[addr].v = String(wsDetails[addr].v);
        wsDetails[addr].z = '@';
      }
    }
  }
  XLSX.utils.book_append_sheet(wb, wsDetails, 'Daily Report');
  XLSX.writeFile(wb, filename);
}

export interface DealerStatementLine {
  date: string;
  particulars: string;
  kind: string;
  modeOrRate: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

export function exportDealerLedgerExcel(
  dealerName: string,
  lines: DealerStatementLine[],
  filename: string
): void {
  const rows = lines.map((l) => ({
    Date: l.date,
    Particulars: l.particulars,
    Type: l.kind,
    'Rate / Mode': l.modeOrRate,
    'Debit (INR)': l.debit || 0,
    'Credit (INR)': l.credit || 0,
    'Balance (INR)': l.runningBalance,
  }));
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 13 },
    { wch: 36 },
    { wch: 18 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 15 },
  ];
  const wb = XLSX.utils.book_new();
  const safeSheet = dealerName.slice(0, 28).replace(/[\\/?*[\]]/g, '') || 'Dealer Ledger';
  XLSX.utils.book_append_sheet(wb, ws, safeSheet);
  XLSX.writeFile(wb, filename);
}

export function computeDealerAccountStats(
  dealerName: string,
  profile: DealerProfile | undefined,
  records: SimRecord[],
  ledgerEntries: DealerLedgerEntry[]
) {
  const lower = dealerName.toLowerCase();
  const matchingDevices = records.filter((r) => (r.dealerName || '').toLowerCase() === lower);
  const bill1Count = matchingDevices.filter((r) => r.billTenure === '1').length;
  const bill2Count = matchingDevices.filter((r) => r.billTenure === '2').length;

  const rate1 = Number(profile?.rate1Year) || 0;
  const rate2 = Number(profile?.rate2Year) || 0;
  const openingBalance = Number(profile?.openingBalance) || 0;

  let deviceBillingTotal = 0;
  for (const r of matchingDevices) {
    const custom = Number(r.deviceAmount);
    if (r.deviceAmount !== undefined && r.deviceAmount !== '' && Number.isFinite(custom) && custom >= 0) {
      deviceBillingTotal += custom;
    } else if (r.billTenure === '1') {
      deviceBillingTotal += rate1;
    } else if (r.billTenure === '2') {
      deviceBillingTotal += rate2;
    }
  }

  const matchingLedger = ledgerEntries.filter(
    (e) => e.dealerName.toLowerCase() === lower || (profile && e.dealerId === profile.id)
  );
  let manualDebits = 0;
  let totalPaid = 0;
  for (const e of matchingLedger) {
    if (e.type === 'PAYMENT_RECEIVED' || e.type === 'CREDIT_NOTE') {
      totalPaid += Number(e.amount) || 0;
    } else {
      manualDebits += Number(e.amount) || 0;
    }
  }

  const totalBilled = openingBalance + deviceBillingTotal + manualDebits;
  const closingBalance = totalBilled - totalPaid;

  return {
    matchingDevices,
    bill1Count,
    bill2Count,
    rate1,
    rate2,
    openingBalance,
    deviceBillingTotal,
    manualDebits,
    totalBilled,
    totalPaid,
    closingBalance,
    matchingLedger,
  };
}
