import React from 'react';
import {
  Search,
  Plus,
  Download,
  Moon,
  Sun,
  X,
  Trash2,
  Layers,
  CheckCircle2,
  AlertCircle,
  Cpu,
  Store,
  BarChart3,
  FileSpreadsheet,
  Activity,
  Users,
  LogOut,
  Loader2,
  Shield,
  Database,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth, formatAuthError } from './lib/firebase';
import {
  bulkDeleteDeviceRecords,
  bulkUpdateDeviceRecords,
  checkDevicesEmpty,
  createDeviceRecord,
  deleteDeviceRecord,
  getBundledInitialRecords,
  importDeviceRecords,
  recordActivityLog,
  resolvePortalUser,
  seedInitialDevicesToFirestore,
  subscribeActivityLogs,
  subscribeDevices,
  subscribeUsers,
  updateDeviceRecord,
} from './services/firestorePortalService';
import type {
  ActiveView,
  ActivityLog,
  FilterState,
  PortalUser,
  SimRecord,
  SortDirection,
  SortField,
} from './types/sim';
import {
  exportRecordsToExcel,
  isRecordActive,
  isRecordAssigned,
  matchesExpiryWindow,
  sortRecords,
} from './utils/simHelpers';
import { KpiCards } from './components/KpiCards';
import { SimTable } from './components/SimTable';
import { DealersView } from './components/DealersView';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { ActivityLogsView } from './components/ActivityLogsView';
import { TeamUsersView } from './components/TeamUsersView';
import { ImportExportView } from './components/ImportExportView';
import { SimDetailDrawer } from './components/SimDetailDrawer';
import { SimFormModal } from './components/SimFormModal';
import { BulkEditModal } from './components/BulkEditModal';
import { AuthScreen } from './components/AuthScreen';

const INITIAL_FILTERS: FilterState = {
  search: '',
  dealerName: '',
  esim: '',
  simStatus: '',
  paymentStatus: '',
  assignment: 'all',
  billTenure: '',
  expiryWindow: 'all',
};

export function App() {
  const [portalUser, setPortalUser] = React.useState<PortalUser | null>(null);
  const [authReady, setAuthReady] = React.useState(false);
  const [authError, setAuthError] = React.useState('');

  const [records, setRecords] = React.useState<SimRecord[]>([]);
  const [activityLogs, setActivityLogs] = React.useState<ActivityLog[]>([]);
  const [teamUsers, setTeamUsers] = React.useState<PortalUser[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');
  const [seedProgress, setSeedProgress] = React.useState<{ done: number; total: number } | null>(null);

  const [activeView, setActiveView] = React.useState<ActiveView>('devices');
  const [filters, setFilters] = React.useState<FilterState>(INITIAL_FILTERS);
  const [sortField, setSortField] = React.useState<SortField>('customerName');
  const [sortDirection, setSortDirection] = React.useState<SortDirection>('asc');
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(25);

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());
  const [drawerRecordId, setDrawerRecordId] = React.useState<string | null>(null);
  const [formOpen, setFormOpen] = React.useState(false);
  const [editingRecord, setEditingRecord] = React.useState<SimRecord | null>(null);
  const [bulkOpen, setBulkOpen] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const autoSeededRef = React.useRef(false);

  const [darkMode, setDarkMode] = React.useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('abstracker-theme') === 'dark';
  });

  const [toast, setToast] = React.useState<{ text: string; tone: 'ok' | 'err' } | null>(null);

  const showToast = React.useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    setToast({ text, tone });
    window.setTimeout(() => setToast(null), 3400);
  }, []);

  React.useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('abstracker-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Listen to Firebase Auth state and authorize user against Firestore directory
  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setPortalUser(null);
        setRecords([]);
        setActivityLogs([]);
        setTeamUsers([]);
        setSelectedIds(new Set());
        setDrawerRecordId(null);
        autoSeededRef.current = false;
        setAuthReady(true);
        return;
      }

      setAuthReady(false);
      setAuthError('');
      try {
        const resolved = await resolvePortalUser(fbUser);
        setPortalUser(resolved);
        await recordActivityLog(resolved, {
          action: 'LOGIN',
          summary: `Signed in to ABSTracker Portal (${resolved.role})`,
        }).catch(() => {});
      } catch (err) {
        setAuthError(formatAuthError(err));
        setPortalUser(null);
        await signOut(auth).catch(() => {});
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  // Subscribe to Firestore Devices, Activity Logs & (for Admins) Team Users
  React.useEffect(() => {
    if (!portalUser) return;

    setLoading(true);
    setLoadError('');

    const unsubDevices = subscribeDevices(
      (list) => {
        setRecords(list);
        setLoading(false);
      },
      (err) => {
        setLoadError(formatAuthError(err));
        setRecords((prev) => (prev.length > 0 ? prev : getBundledInitialRecords()));
        setLoading(false);
      }
    );

    const unsubLogs = subscribeActivityLogs(
      (logs) => setActivityLogs(logs),
      (err) => {
        console.error('Logs subscription error:', err);
      }
    );

    let unsubUsers: (() => void) | undefined;
    if (portalUser.role === 'admin') {
      unsubUsers = subscribeUsers(
        (users) => setTeamUsers(users),
        (err) => console.error('Users subscription error:', err)
      );
    }

    // Automatically seed Cloud Firestore once on first Admin sign-in if empty
    if (portalUser.role === 'admin' && !autoSeededRef.current) {
      autoSeededRef.current = true;
      void (async () => {
        try {
          const isEmpty = await checkDevicesEmpty();
          if (isEmpty) {
            setSeedProgress({ done: 0, total: 795 });
            const syncedCount = await seedInitialDevicesToFirestore(portalUser, (done, total) => {
              setSeedProgress({ done, total });
            });
            setSeedProgress(null);
            showToast(`Synced ${syncedCount} initial records to Cloud Firestore`);
          }
        } catch (err) {
          setSeedProgress(null);
          setLoadError(formatAuthError(err));
        }
      })();
    }

    return () => {
      unsubDevices();
      unsubLogs();
      if (unsubUsers) unsubUsers();
    };
  }, [portalUser, showToast]);

  const handleSignOut = async () => {
    if (portalUser) {
      await recordActivityLog(portalUser, {
        action: 'LOGOUT',
        summary: 'Signed out of ABSTracker Portal',
      }).catch(() => {});
    }
    await signOut(auth);
  };

  const isAdmin = portalUser?.role === 'admin';
  const canEdit = portalUser ? portalUser.role !== 'viewer' : false;

  const uniqueDealers = React.useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.dealerName) set.add(r.dealerName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records]);

  const filteredRecords = React.useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const filtered = records.filter((r) => {
      if (q) {
        const hay = `${r.customerName} ${r.mobileNumber} ${r.vehicleNumber} ${r.vehicleType} ${r.dealerName} ${r.imei} ${r.vahanSrNo} ${r.simNumber} ${r.esim} ${r.paymentStatus} ${r.billNetwork} ${r.model}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (filters.assignment === 'assigned' && !isRecordAssigned(r)) return false;
      if (filters.assignment === 'unassigned' && isRecordAssigned(r)) return false;
      if (filters.dealerName === '__NONE__' && r.dealerName !== '') return false;
      if (filters.dealerName && filters.dealerName !== '__NONE__' && r.dealerName !== filters.dealerName) return false;
      if (filters.esim && r.esim !== filters.esim) return false;
      if (filters.simStatus === '__INACTIVE__' && isRecordActive(r)) return false;
      if (filters.simStatus && filters.simStatus !== '__INACTIVE__' && r.simStatus !== filters.simStatus) return false;
      if (filters.paymentStatus === '__NONE__' && r.paymentStatus !== '') return false;
      if (
        filters.paymentStatus &&
        filters.paymentStatus !== '__NONE__' &&
        r.paymentStatus.toLowerCase() !== filters.paymentStatus.toLowerCase()
      ) {
        return false;
      }
      if (filters.billTenure && r.billTenure !== filters.billTenure) return false;
      if (!matchesExpiryWindow(r, filters.expiryWindow)) return false;
      return true;
    });
    return sortRecords(filtered, sortField, sortDirection);
  }, [records, filters, sortField, sortDirection]);

  const totalPages = Math.max(1, Math.ceil(filteredRecords.length / pageSize));
  const safePage = Math.min(page, totalPages);

  const visibleRecords = React.useMemo(() => {
    const start = (safePage - 1) * pageSize;
    return filteredRecords.slice(start, start + pageSize);
  }, [filteredRecords, safePage, pageSize]);

  const drawerRecord = React.useMemo(
    () => (drawerRecordId ? records.find((r) => r.id === drawerRecordId) || null : null),
    [records, drawerRecordId]
  );

  const drawerLogs = React.useMemo(() => {
    if (!drawerRecord) return [];
    return activityLogs.filter(
      (l) => l.targetId === drawerRecord.id || (drawerRecord.imei && l.targetImei === drawerRecord.imei)
    );
  }, [activityLogs, drawerRecord]);

  const hasActiveFilters =
    filters.search !== '' ||
    filters.dealerName !== '' ||
    filters.esim !== '' ||
    filters.simStatus !== '' ||
    filters.paymentStatus !== '' ||
    filters.assignment !== 'all' ||
    filters.billTenure !== '' ||
    filters.expiryWindow !== 'all';

  const updateFilter = <K extends keyof FilterState>(key: K, val: FilterState[K]) => {
    setFilters((prev) => ({ ...prev, [key]: val }));
    setPage(1);
  };

  const resetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPage(1);
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDirection('asc');
    }
    setPage(1);
  };

  const handleQuickFilter = (preset: 'all' | 'active' | 'inactive' | 'assigned' | 'due') => {
    setActiveView('devices');
    setPage(1);
    if (preset === 'all') setFilters(INITIAL_FILTERS);
    else if (preset === 'active') setFilters({ ...INITIAL_FILTERS, simStatus: 'Active' });
    else if (preset === 'inactive') setFilters({ ...INITIAL_FILTERS, simStatus: '__INACTIVE__' });
    else if (preset === 'assigned') setFilters({ ...INITIAL_FILTERS, assignment: 'assigned' });
    else if (preset === 'due') setFilters({ ...INITIAL_FILTERS, paymentStatus: 'Due' });
  };

  const activeKpiPreset = React.useMemo(() => {
    if (!hasActiveFilters) return 'all';
    if (filters.simStatus === 'Active' && filters.assignment === 'all' && !filters.paymentStatus) return 'active';
    if (filters.simStatus === '__INACTIVE__' && filters.assignment === 'all' && !filters.paymentStatus) return 'inactive';
    if (filters.assignment === 'assigned' && !filters.simStatus && !filters.paymentStatus) return 'assigned';
    if (filters.paymentStatus === 'Due' && !filters.simStatus && filters.assignment === 'all') return 'due';
    return '';
  }, [hasActiveFilters, filters]);

  const handleFilterByDealer = (dealerName: string) => {
    setActiveView('devices');
    setFilters({ ...INITIAL_FILTERS, dealerName });
    setPage(1);
  };

  const handleToggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleToggleSelectAllVisible = () => {
    const allSel = visibleRecords.length > 0 && visibleRecords.every((r) => selectedIds.has(r.id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const r of visibleRecords) {
        if (allSel) next.delete(r.id);
        else next.add(r.id);
      }
      return next;
    });
  };

  const handleSaveRecord = async (payload: Partial<SimRecord>, editingId?: string) => {
    if (!portalUser || !canEdit) return;
    if (editingId) {
      const existing = records.find((r) => r.id === editingId);
      if (!existing) throw new Error('Record no longer exists.');
      await updateDeviceRecord(existing, payload, portalUser, records);
      showToast('Device & customer record saved to Firestore');
    } else {
      await createDeviceRecord(payload, portalUser, records);
      showToast('New device record created in Firestore');
    }
  };

  const handleMarkPaid = async (record: SimRecord) => {
    if (!portalUser || !canEdit) return;
    try {
      await updateDeviceRecord(record, { paymentStatus: 'Paid' }, portalUser, records);
      showToast(`Marked ${record.customerName || record.vehicleNumber || record.imei} as Paid`);
    } catch (err) {
      showToast(formatAuthError(err), 'err');
    }
  };

  const handleToggleSimStatus = async (record: SimRecord) => {
    if (!portalUser || !canEdit) return;
    const nextStatus = isRecordActive(record) ? 'Inactive' : 'Active';
    try {
      await updateDeviceRecord(record, { simStatus: nextStatus }, portalUser, records);
      showToast(`${record.vehicleNumber || record.customerName || record.imei} marked ${nextStatus}`);
    } catch (err) {
      showToast(formatAuthError(err), 'err');
    }
  };

  const handleDeleteRequest = (record: SimRecord) => {
    if (!portalUser || !isAdmin) return;
    setConfirmDelete({
      title: 'Delete Device Record',
      message: `Remove ${record.customerName || record.vehicleNumber || record.imei || 'this device'} from Cloud Firestore? This action is logged and cannot be undone.`,
      onConfirm: async () => {
        await deleteDeviceRecord(record, portalUser);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(record.id);
          return next;
        });
        if (drawerRecordId === record.id) setDrawerRecordId(null);
        showToast('Device deleted from Firestore');
      },
    });
  };

  const selectedRecordsList = React.useMemo(
    () => records.filter((r) => selectedIds.has(r.id)),
    [records, selectedIds]
  );

  const handleBulkApply = async (patch: Partial<SimRecord>) => {
    if (!portalUser || !canEdit) return;
    const count = await bulkUpdateDeviceRecords(selectedRecordsList, patch, portalUser);
    setSelectedIds(new Set());
    showToast(`Updated ${count} selected devices`);
  };

  const handleBulkMarkPaid = async () => {
    if (!portalUser || !canEdit || selectedRecordsList.length === 0) return;
    const count = await bulkUpdateDeviceRecords(selectedRecordsList, { paymentStatus: 'Paid' }, portalUser);
    setSelectedIds(new Set());
    showToast(`Marked ${count} devices as Paid`);
  };

  const handleBulkDeleteRequest = () => {
    if (!portalUser || !isAdmin || selectedRecordsList.length === 0) return;
    setConfirmDelete({
      title: `Delete ${selectedRecordsList.length} Selected Records`,
      message: `Permanently delete ${selectedRecordsList.length} selected devices from Cloud Firestore?`,
      onConfirm: async () => {
        const deleted = await bulkDeleteDeviceRecords(selectedRecordsList, portalUser);
        setSelectedIds(new Set());
        showToast(`Deleted ${deleted} devices`);
      },
    });
  };

  const handleImport = async (rows: Partial<SimRecord>[], mode: 'append' | 'upsert' | 'replace') => {
    if (!portalUser || !canEdit) return;
    if (mode === 'replace' && !isAdmin) {
      throw new Error('Only Administrators can replace the full database.');
    }
    const count = await importDeviceRecords(rows, mode, records, portalUser);
    showToast(`Synced ${count} rows to Cloud Firestore`);
  };

  const handleResetSeed = async () => {
    if (!portalUser || !isAdmin) return;
    setSeedProgress({ done: 0, total: 795 });
    try {
      const count = await seedInitialDevicesToFirestore(portalUser, (done, total) => {
        setSeedProgress({ done, total });
      });
      setSelectedIds(new Set());
      showToast(`Synced ${count} seed records to Cloud Firestore`);
    } finally {
      setSeedProgress(null);
    }
  };

  const handleInspectImeiFromLog = (imei: string) => {
    const match = records.find((r) => r.imei === imei);
    if (match) {
      setDrawerRecordId(match.id);
    } else {
      setActiveView('devices');
      updateFilter('search', imei);
    }
  };

  const navItems: { id: ActiveView; label: string; icon: React.ReactNode; badge?: number; adminOnly?: boolean }[] = [
    { id: 'devices', label: 'Devices & Customers', icon: <Cpu className="h-4 w-4" />, badge: records.length },
    { id: 'dealers', label: 'Dealers Directory', icon: <Store className="h-4 w-4" />, badge: uniqueDealers.length },
    { id: 'analytics', label: 'Active & Analytics', icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'logs', label: 'Activity Logs', icon: <Activity className="h-4 w-4" />, badge: activityLogs.length },
    { id: 'users', label: 'Team & Users', icon: <Users className="h-4 w-4" />, badge: teamUsers.length, adminOnly: true },
    { id: 'import-export', label: 'Import / Export', icon: <FileSpreadsheet className="h-4 w-4" /> },
  ];

  if (!authReady) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F5F6F8] text-slate-700 dark:bg-slate-950 dark:text-slate-300">
        <img
          src="/abstracker-logo.jpg"
          alt="ABSTracker Logo"
          className="h-14 w-14 rounded-2xl border border-slate-200 bg-white object-contain p-1 shadow-xs dark:border-slate-800"
        />
        <div className="mt-4 flex items-center gap-2 text-xs font-semibold">
          <Loader2 className="h-4 w-4 animate-spin text-rose-600" />
          <span>Authenticating workspace...</span>
        </div>
      </div>
    );
  }

  if (!portalUser) {
    return (
      <AuthScreen
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        externalError={authError}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Crisp Opaque Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          {/* Brand + Logo */}
          <div className="flex items-center gap-3">
            <img
              src="/abstracker-logo.jpg"
              alt="ABSTracker Logo"
              className="h-10 w-10 rounded-lg border border-slate-200 bg-white object-contain p-0.5 dark:border-slate-700"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
                ABSTracker Portal
              </h1>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Device, Customer, Vehicle &amp; Dealer Management
              </p>
            </div>
          </div>

          {/* Portal Navigation */}
          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
            {navItems
              .filter((item) => !item.adminOnly || isAdmin)
              .map((item) => {
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveView(item.id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      active
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {item.icon}
                    <span className="hidden lg:inline">{item.label}</span>
                    {item.badge !== undefined && (
                      <span
                        className={`font-mono-num rounded px-1.5 py-0.5 text-[10px] ${
                          active
                            ? 'bg-slate-100 text-slate-800 dark:bg-slate-700 dark:text-slate-200'
                            : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
          </nav>

          {/* Header Actions & Signed-in User */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportRecordsToExcel(filteredRecords, 'abstracker-devices.xlsx')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export</span>
            </button>

            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-rose-600 dark:hover:bg-rose-700"
              >
                <Plus className="h-4 w-4" />
                <span>Add Device</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              title="Toggle Dark Mode"
              className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden xl:flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800">
              <Shield className="h-3.5 w-3.5 text-rose-500" />
              <span className="max-w-[140px] truncate font-semibold text-slate-800 dark:text-slate-100" title={portalUser.email}>
                {portalUser.name}
              </span>
              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 dark:bg-slate-700 dark:text-slate-200">
                {portalUser.role}
              </span>
            </div>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              title={`Sign out (${portalUser.email})`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-700 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-rose-900 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-[1600px] space-y-4 px-4 py-5 sm:px-6">
        {seedProgress && (
          <div className="flex items-center gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-semibold text-sky-800 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300">
            <Database className="h-4 w-4 animate-pulse shrink-0" />
            <span>
              Syncing initial Excel fleet devices to Cloud Firestore ({seedProgress.done} / {seedProgress.total})...
            </span>
          </div>
        )}

        {loadError && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            <span>{loadError}</span>
          </div>
        )}

        <KpiCards records={records} activePreset={activeKpiPreset} onQuickFilter={handleQuickFilter} />

        {loading ? (
          <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-rose-600" />
            Loading Cloud Firestore database...
          </div>
        ) : activeView === 'devices' ? (
          <div className="space-y-3">
            {/* Search & Filters Bar */}
            <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-2.5">
                <div className="relative min-w-[260px] flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={filters.search}
                    onChange={(e) => updateFilter('search', e.target.value)}
                    placeholder="Search by customer name, phone, vehicle number, dealer, IMEI, or Vahan Sr No..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-sm outline-none focus:border-rose-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900"
                  />
                  {filters.search && (
                    <button
                      type="button"
                      onClick={() => updateFilter('search', '')}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <select
                  value={filters.assignment}
                  onChange={(e) => updateFilter('assignment', e.target.value as FilterState['assignment'])}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Records ({records.length})</option>
                  <option value="assigned">Customer or Vehicle Assigned</option>
                  <option value="unassigned">Unassigned Spare Stock</option>
                </select>

                <select
                  value={filters.dealerName}
                  onChange={(e) => updateFilter('dealerName', e.target.value)}
                  className="max-w-[175px] rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="">All Dealers</option>
                  {uniqueDealers.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                  <option value="__NONE__">No Dealer Assigned</option>
                </select>

                <select
                  value={filters.paymentStatus}
                  onChange={(e) => updateFilter('paymentStatus', e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="">All Payments</option>
                  <option value="Due">Payment Due</option>
                  <option value="Paid">Paid</option>
                  <option value="Partial">Partial</option>
                  <option value="__NONE__">Payment Not Updated</option>
                </select>

                <select
                  value={filters.esim}
                  onChange={(e) => updateFilter('esim', e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="">All SIM Providers</option>
                  <option value="Growspace">Growspace</option>
                  <option value="Taisys">Taisys</option>
                  <option value="Sensorise">Sensorise</option>
                </select>

                <select
                  value={filters.simStatus}
                  onChange={(e) => updateFilter('simStatus', e.target.value)}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="">All Device Statuses</option>
                  <option value="Active">Active Devices</option>
                  <option value="__INACTIVE__">Inactive &amp; Provisioned</option>
                  <option value="Provisioned">Provisioned Stock</option>
                  <option value="Inactive">Marked Inactive</option>
                </select>

                <select
                  value={filters.expiryWindow}
                  onChange={(e) => updateFilter('expiryWindow', e.target.value as FilterState['expiryWindow'])}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <option value="all">All Expiry Dates</option>
                  <option value="expired">Expired</option>
                  <option value="soon30">Expiring Within 30 Days</option>
                  <option value="soon90">Expiring Within 90 Days</option>
                  <option value="year2027">Expiring in 2027</option>
                  <option value="year2028">Expiring in 2028</option>
                  <option value="none">Not Activated</option>
                </select>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                  >
                    <X className="h-3.5 w-3.5" /> Reset
                  </button>
                )}
              </div>

              {selectedIds.size > 0 && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/70">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-white">
                    <span className="font-mono-num rounded bg-slate-900 px-2 py-0.5 text-white dark:bg-rose-600">
                      {selectedIds.size}
                    </span>
                    <span>selected</span>
                    <button
                      type="button"
                      onClick={() => setSelectedIds(new Set())}
                      className="text-slate-500 underline hover:text-slate-800 dark:text-slate-400"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={handleBulkMarkPaid}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                        </button>
                        <button
                          type="button"
                          onClick={() => setBulkOpen(true)}
                          className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
                        >
                          <Layers className="h-3.5 w-3.5" /> Bulk Update
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => exportRecordsToExcel(selectedRecordsList, 'abstracker-selected.xlsx')}
                      className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" /> Export
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={handleBulkDeleteRequest}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Delete
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>

            {records.length === 0 && isAdmin && !seedProgress && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4 text-xs dark:border-amber-900 dark:bg-amber-950/30">
                <div>
                  <strong className="text-slate-900 dark:text-white">Cloud Firestore database is empty.</strong>
                  <p className="text-slate-600 dark:text-slate-400">
                    Upload the 795 pre-merged Excel devices &amp; customer records to initialize Firestore.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleResetSeed()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-rose-600"
                >
                  <Database className="h-3.5 w-3.5" /> Sync 795 Records Now
                </button>
              </div>
            )}

            <SimTable
              records={visibleRecords}
              totalFiltered={filteredRecords.length}
              selectedIds={selectedIds}
              onToggleSelect={handleToggleSelect}
              onToggleSelectAllVisible={handleToggleSelectAllVisible}
              sortField={sortField}
              sortDirection={sortDirection}
              onSort={handleSort}
              onView={(r) => setDrawerRecordId(r.id)}
              onEdit={(r) => {
                setEditingRecord(r);
                setFormOpen(true);
              }}
              onDelete={handleDeleteRequest}
              onFilterByDealer={handleFilterByDealer}
              page={safePage}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(sz) => {
                setPageSize(sz);
                setPage(1);
              }}
              canEdit={canEdit}
              canDelete={Boolean(isAdmin)}
            />
          </div>
        ) : activeView === 'dealers' ? (
          <DealersView records={records} onOpenDealerDevices={handleFilterByDealer} />
        ) : activeView === 'analytics' ? (
          <AnalyticsPanel
            records={records}
            onFilterByDealer={handleFilterByDealer}
            onFilterByPayment={(pay) => {
              setActiveView('devices');
              setFilters({ ...INITIAL_FILTERS, paymentStatus: pay });
              setPage(1);
            }}
            onSelectStatusFilter={(simStatus, assignment = 'all') => {
              setActiveView('devices');
              setFilters({ ...INITIAL_FILTERS, simStatus, assignment });
              setPage(1);
            }}
            onSelectProviderFilter={(esim) => {
              setActiveView('devices');
              setFilters({ ...INITIAL_FILTERS, esim });
              setPage(1);
            }}
            onSelectExpiring={() => {
              setActiveView('devices');
              setFilters({ ...INITIAL_FILTERS, expiryWindow: 'soon90' });
              setPage(1);
            }}
          />
        ) : activeView === 'logs' ? (
          <ActivityLogsView
            logs={activityLogs}
            records={records}
            onInspectImei={handleInspectImeiFromLog}
          />
        ) : activeView === 'users' && isAdmin ? (
          <TeamUsersView users={teamUsers} currentUser={portalUser} onToast={showToast} />
        ) : (
          <ImportExportView
            allRecords={records}
            filteredRecords={filteredRecords}
            canImport={canEdit}
            isAdmin={Boolean(isAdmin)}
            onImport={handleImport}
            onResetSeed={handleResetSeed}
          />
        )}
      </main>

      {/* Modals & Drawers */}
      <SimDetailDrawer
        record={drawerRecord}
        deviceLogs={drawerLogs}
        canEdit={canEdit}
        canDelete={Boolean(isAdmin)}
        onClose={() => setDrawerRecordId(null)}
        onEdit={(r) => {
          setDrawerRecordId(null);
          setEditingRecord(r);
          setFormOpen(true);
        }}
        onDelete={handleDeleteRequest}
        onMarkPaid={handleMarkPaid}
        onToggleSimStatus={handleToggleSimStatus}
      />

      {canEdit && (
        <>
          <SimFormModal
            isOpen={formOpen}
            editingRecord={editingRecord}
            dealerSuggestions={uniqueDealers}
            onClose={() => {
              setFormOpen(false);
              setEditingRecord(null);
            }}
            onSubmit={handleSaveRecord}
          />

          <BulkEditModal
            isOpen={bulkOpen}
            selectedCount={selectedIds.size}
            dealerSuggestions={uniqueDealers}
            onClose={() => setBulkOpen(false)}
            onApply={handleBulkApply}
          />
        </>
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{confirmDelete.title}</h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{confirmDelete.message}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const fn = confirmDelete.onConfirm;
                  setConfirmDelete(null);
                  await fn();
                }}
                className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-lg ${
            toast.tone === 'ok'
              ? 'border-emerald-200 bg-white text-emerald-700 dark:border-emerald-900 dark:bg-slate-900 dark:text-emerald-300'
              : 'border-rose-200 bg-white text-rose-700 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300'
          }`}
        >
          {toast.tone === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}

export default App;
