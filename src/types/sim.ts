export interface SimRecord {
  id: string;
  imei: string;
  vahanSrNo: string;
  customerName: string;
  mobileNumber: string;
  vehicleType: string;
  vehicleNumber: string;
  dealerName: string;
  simNumber: string;
  model: string;
  billNetwork: string;
  paymentStatus: string;
  esim: string;
  simStatus: string;
  activation: string; // DD-MM-YYYY or ""
  expiry: string;     // DD-MM-YYYY or ""
  tenure: string;     // Total Validity e.g. "2 yr 1d"
  billTenure: string; // e.g. "1" or "2"
  notes?: string;
  updatedAt?: string;
  updatedByEmail?: string;
  updatedByName?: string;
  lastStatusByEmail?: string;
  lastStatusAt?: string;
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
}

export type ActiveView = 'devices' | 'dealers' | 'analytics' | 'logs' | 'users' | 'import-export';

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
  | 'USER_DELETED';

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
