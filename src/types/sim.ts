export type VahanTagStatus =
  | ''
  | 'Not Tagged'
  | 'Tagged'
  | 'Previously Tagged'
  | 'Other Company Tagged'
  | 'Untag Done';

export interface SimRecord {
  id: string;
  imei: string;
  vahanSrNo: string;
  customerName: string;
  mobileNumber: string;
  customerAddress?: string;
  vehicleType: string;
  vehicleNumber: string;
  vahanTagStatus?: VahanTagStatus;
  vahanTagCharge?: string;
  dealerName: string;
  dealerPhone?: string;
  simNumber: string;
  model: string;
  billNetwork: string;
  paymentStatus: string;
  deviceAmount?: string;
  esim: string;
  simStatus: string;
  activation: string; // DD-MM-YYYY or ""
  expiry: string;     // DD-MM-YYYY or ""
  tenure: string;     // Total Validity e.g. "2 yr 1d"
  billTenure: string; // e.g. "1" or "2"
  notes?: string;
  assignedUserEmail?: string;
  assignedUserName?: string;
  updatedAt?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  lastStatusByEmail?: string;
  lastStatusAt?: string;
}

export interface DealerProfile {
  id: string;
  name: string;
  phone?: string;
  city?: string;
  rate1Year: number;
  rate2Year: number;
  openingBalance?: number;
  notes?: string;
  updatedAt?: string;
  updatedByEmail?: string;
  updatedByName?: string;
}

export type LedgerEntryType = 'PAYMENT_RECEIVED' | 'DEBIT_CHARGE' | 'CREDIT_NOTE' | 'OPENING_BALANCE';

export type LedgerPaymentMode = 'Cash' | 'UPI' | 'Bank Transfer' | 'Cheque' | 'Adjustment';

export interface DealerLedgerEntry {
  id: string;
  dealerId: string;
  dealerName: string;
  date: string; // YYYY-MM-DD
  type: LedgerEntryType;
  amount: number;
  paymentMode?: LedgerPaymentMode;
  referenceNo?: string;
  vehicleOrImei?: string;
  notes?: string;
  createdAt: string;
  createdByEmail: string;
  createdByName: string;
}

export type SortField =
  | 'customerName'
  | 'vehicleNumber'
  | 'dealerName'
  | 'imei'
  | 'vahanSrNo'
  | 'esim'
  | 'simStatus'
  | 'activation'
  | 'expiry'
  | 'tenure'
  | 'billTenure'
  | 'paymentStatus';

export type SortDirection = 'asc' | 'desc';

export type ExpiryFilter =
  | 'all'
  | 'expired'
  | 'soon30'
  | 'soon90'
  | 'year2027'
  | 'year2028'
  | 'none';

export type AssignmentFilter = 'all' | 'assigned' | 'unassigned';

export interface FilterState {
  search: string;
  dealerName: string;
  esim: string;
  simStatus: string;
  paymentStatus: string;
  assignment: AssignmentFilter;
  billTenure: string;
  expiryWindow: ExpiryFilter;
  vahanTag: string;
}

export type ActiveView =
  | 'devices'
  | 'customers'
  | 'dealers'
  | 'ledger'
  | 'analytics'
  | 'reports'
  | 'chat'
  | 'logs'
  | 'users'
  | 'import-export';

export type UserRole = 'admin' | 'supervisor' | 'employee' | 'viewer';

export interface PortalUser {
  uid: string;
  email: string;
  name: string;
  phone?: string;
  role: UserRole;
  department?: string;
  active: boolean;
  createdAt: string;
  createdByEmail?: string;
  lastLoginAt?: string;
}

export type ActivityAction =
  | 'LOGIN'
  | 'LOGOUT'
  | 'DEVICE_CREATED'
  | 'DEVICE_UPDATED'
  | 'DEVICE_ACTIVATED'
  | 'DEVICE_INACTIVATED'
  | 'PAYMENT_MARKED_PAID'
  | 'BULK_UPDATE'
  | 'DEVICE_DELETED'
  | 'BULK_DELETE'
  | 'IMPORT_EXCEL'
  | 'SEED_SYNCED'
  | 'USER_CREATED'
  | 'USER_UPDATED'
  | 'USER_DELETED'
  | 'DEALER_UPDATED'
  | 'DEALER_DELETED'
  | 'LEDGER_ADDED'
  | 'LEDGER_DELETED';

export interface ActivityLog {
  id: string;
  action: ActivityAction;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRole;
  summary: string;
  targetId?: string;
  targetImei?: string;
  targetVehicle?: string;
  targetCustomer?: string;
  targetDealer?: string;
  changes?: string[];
  createdAt: string;
}

export interface ChatDeviceRef {
  id: string;
  imei: string;
  vehicleNumber: string;
  customerName: string;
  dealerName: string;
  simStatus: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderUid: string;
  senderEmail: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  deviceRef?: ChatDeviceRef;
  replyToText?: string;
  replyToSender?: string;
  createdAt: number;
}

export interface ChatPresenceUser {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  department?: string;
  online: boolean;
  lastSeen: number;
}

export interface ChatRoomMeta {
  roomId: string;
  lastMessage: string;
  lastSenderEmail: string;
  lastSenderName: string;
  lastAt: number;
}
