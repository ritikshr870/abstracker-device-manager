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

export type ActiveView = 'devices' | 'dealers' | 'analytics' | 'import-export';
