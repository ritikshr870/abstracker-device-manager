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
  UserCheck,
  LogOut,
  Database,
  BookOpen,
  FileBarChart2,
  Menu,
  Copy,
  ShieldCheck,
  MessageSquare,
  Bell,
  BellRing,
} from 'lucide-react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { auth, formatAuthError } from './lib/firebase';
import {
  COMPLETE_FIRESTORE_RULES,
  bulkDeleteDeviceRecords,
  bulkUpdateDeviceRecords,
  checkDevicesEmpty,
  createDeviceRecord,
  deleteDealerAndClearDevices,
  deleteDeviceRecord,
  getBundledInitialRecords,
  importDeviceRecords,
  makeDealerDocId,
  recordActivityLog,
  resolvePortalUser,
  saveDealerProfile,
  seedInitialDevicesToFirestore,
  subscribeActivityLogs,
  subscribeDealers,
  subscribeDevices,
  subscribeLedgerEntries,
  subscribeUsers,
  updateDeviceRecord,
} from './services/firestorePortalService';
import {
  registerUserPresence,
  subscribeChatMeta,
  subscribePresence,
} from './services/realtimeChatService';
import type {
  ActiveView,
  ActivityLog,
  ChatPresenceUser,
  ChatRoomMeta,
  DealerLedgerEntry,
  DealerProfile,
  FilterState,
  PortalUser,
  SimRecord,
  SortDirection,
  SortField,
} from './types/sim';
import {
  addYearsDDMMYYYY,
  computeTenure,
  exportRecordsToExcel,
  getExpiryHealth,
  getTodayDDMMYYYY,
  isRecordActive,
  isRecordAssigned,
  matchesExpiryWindow,
  sortRecords,
} from './utils/simHelpers';
import { KpiCards } from './components/KpiCards';
import { SimTable } from './components/SimTable';
import { CustomersView } from './components/CustomersView';
import { DealersView } from './components/DealersView';
import { LedgerView } from './components/LedgerView';
import { DailyReportView } from './components/DailyReportView';
import { TeamChatView } from './components/TeamChatView';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { ActivityLogsView } from './components/ActivityLogsView';
import { TeamUsersView } from './components/TeamUsersView';
import { ImportExportView } from './components/ImportExportView';
import { SimDetailDrawer } from './components/SimDetailDrawer';
import { SimFormModal } from './components/SimFormModal';
import { BulkEditModal } from './components/BulkEditModal';
import { DealerModal, type DealerModalState } from './components/DealerModal';
import { AuthScreen } from './components/AuthScreen';
import { DashboardSkeletonLoader, WorkspaceSplashLoader } from './components/LoadingStates';
import { MobileBottomNav } from './components/MobileBottomNav';
import {
  NotificationCenter,
  type LocalNotificationFeedItem,
} from './components/NotificationCenter';
import {
  type NotificationPermissionState,
  consumeInitialNotificationTarget,
  dispatchPushNotification,
  getNotificationPermissionState,
  initNotificationEngine,
  isNativeApp,
  requestPushPermission,
  setSoundAlertEnabled,
} from './services/notificationService';
import {
  type EdgePushPrefs,
  type EdgePushStatus,
  type PushRegistrationMode,
  clearEdgeNotificationFeed,
  dispatchEdgeBackgroundPush,
  fetchEdgePushStatus,
  getBrowserPushSubscription,
  getSavedPushMode,
  pollEdgeFeedSince,
  sendEdgeTestPush,
  subscribeBrowserToCloudflarePush,
  syncFleetSnapshotToEdge,
  triggerNativeBackgroundSyncNow,
  unsubscribeBrowserFromCloudflarePush,
  updateEdgePushPrefs,
} from './services/edgePushService';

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

const VIEW_TITLES: Record<ActiveView, string> = {
  devices: 'Devices & Fleet',
  customers: 'Customers & Users',
  dealers: 'Dealers Directory',
  ledger: 'Dealer Ledger & Accounts',
  analytics: 'Active & Analytics',
  reports: 'Daily Reports',
  chat: 'Team Chat',
  logs: 'Activity Logs',
  users: 'Team & Users',
  'import-export': 'Import & Export',
};

export function App() {
  const [portalUser, setPortalUser] = React.useState<PortalUser | null>(null);
  const [authReady, setAuthReady] = React.useState(false);
  const [authError, setAuthError] = React.useState('');

  const [records, setRecords] = React.useState<SimRecord[]>([]);
  const [dealers, setDealers] = React.useState<DealerProfile[]>([]);
  const [ledgerEntries, setLedgerEntries] = React.useState<DealerLedgerEntry[]>([]);
  const [activityLogs, setActivityLogs] = React.useState<ActivityLog[]>([]);
  const [teamUsers, setTeamUsers] = React.useState<PortalUser[]>([]);
  const [presenceUsers, setPresenceUsers] = React.useState<ChatPresenceUser[]>([]);
  const [chatMeta, setChatMeta] = React.useState<Record<string, ChatRoomMeta>>({});
  const [alertsOpen, setAlertsOpen] = React.useState(false);
  const [pushPermission, setPushPermission] = React.useState<NotificationPermissionState>('default');
  const [edgeSubscribed, setEdgeSubscribed] = React.useState(false);
  const [pushMode, setPushMode] = React.useState<PushRegistrationMode>(() => getSavedPushMode());
  const [pushDiagnostic, setPushDiagnostic] = React.useState('');
  const [edgeStatus, setEdgeStatus] = React.useState<EdgePushStatus | null>(null);
  const [edgeLoading, setEdgeLoading] = React.useState(false);
  const [unreadChatCount, setUnreadChatCount] = React.useState(0);
  const [requestedChatRoom, setRequestedChatRoom] = React.useState<string | undefined>(undefined);
  const [dismissedPushBanner, setDismissedPushBanner] = React.useState(false);
  const [liveBanner, setLiveBanner] = React.useState<{
    id: string;
    title: string;
    body: string;
    view: ActiveView;
    roomId?: string;
  } | null>(null);
  const [recentAlerts, setRecentAlerts] = React.useState<LocalNotificationFeedItem[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState('');
  const [cloudNeedsSync, setCloudNeedsSync] = React.useState(false);
  const [rulesModalOpen, setRulesModalOpen] = React.useState(false);
  const [seedProgress, setSeedProgress] = React.useState<{ done: number; total: number } | null>(null);

  const [activeView, setActiveView] = React.useState<ActiveView>('devices');
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [selectedLedgerDealer, setSelectedLedgerDealer] = React.useState('');
  const [customerDealerFilter, setCustomerDealerFilter] = React.useState('');
  const [presetDealerForNew, setPresetDealerForNew] = React.useState('');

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
  const [dealerModalState, setDealerModalState] = React.useState<DealerModalState | null>(null);
  const [dealerModalOpen, setDealerModalOpen] = React.useState(false);

  const [confirmDelete, setConfirmDelete] = React.useState<{
    title: string;
    message: string;
    onConfirm: () => Promise<void>;
  } | null>(null);

  const autoSeededRef = React.useRef(false);
  const seenChatMsgRef = React.useRef<Record<string, number>>({});
  const chatMetaPrimedRef = React.useRef(false);
  const seenLogIdsRef = React.useRef<Set<string>>(new Set());
  const logsPrimedRef = React.useRef(false);
  const activeViewRef = React.useRef<ActiveView>('devices');
  const activeChatRoomRef = React.useRef<string>('general');
  const bannerTimeoutRef = React.useRef<number | null>(null);
  const lastFleetSyncAtRef = React.useRef<number>(0);
  const lastEdgePollMsRef = React.useRef<number>(Date.now());
  const seenEdgeFeedIdsRef = React.useRef<Set<string>>(new Set());

  const refreshEdgeStatus = React.useCallback(async () => {
    setEdgeLoading(true);
    try {
      const [status, sub] = await Promise.all([
        fetchEdgePushStatus(),
        getBrowserPushSubscription(),
      ]);
      if (status) {
        setEdgeStatus(status);
        setSoundAlertEnabled(status.prefs.sound !== false);
        const myFirstChannel = status.myDevices?.[0]?.channel;
        if (sub) {
          setPushMode('webpush');
        } else if (myFirstChannel) {
          setPushMode(myFirstChannel);
        }
      }
      setEdgeSubscribed(Boolean(sub) || (status?.myDevices?.length || 0) > 0);
    } finally {
      setEdgeLoading(false);
    }
  }, []);

  const showLiveBanner = React.useCallback(
    (payload: { id: string; title: string; body: string; view: ActiveView; roomId?: string }) => {
      setLiveBanner(payload);
      if (bannerTimeoutRef.current) window.clearTimeout(bannerTimeoutRef.current);
      bannerTimeoutRef.current = window.setTimeout(() => {
        setLiveBanner(null);
      }, 4800);
    },
    []
  );

  React.useEffect(() => {
    activeViewRef.current = activeView;
    if (activeView === 'chat') {
      setUnreadChatCount(0);
    }
  }, [activeView]);

  React.useEffect(() => {
    const unreadAlerts = recentAlerts.filter((a) => a.unread).length;
    const totalUnread = unreadChatCount + unreadAlerts;
    document.title = totalUnread > 0 ? `(${totalUnread}) ABSTracker Portal` : 'ABSTracker Portal';
  }, [unreadChatCount, recentAlerts]);

  React.useEffect(() => {
    let cleanup: (() => void) | undefined;
    let active = true;

    const launchTarget = consumeInitialNotificationTarget();
    if (launchTarget?.view) {
      setActiveView(launchTarget.view as ActiveView);
      if (launchTarget.view === 'chat' && launchTarget.roomId) {
        setRequestedChatRoom(launchTarget.roomId);
      }
    }

    void getNotificationPermissionState().then((state) => {
      if (active) setPushPermission(state);
    });
    void initNotificationEngine((data) => {
      if (data?.view) {
        setActiveView(data.view as ActiveView);
        if (data.view === 'chat') {
          if (data.roomId) setRequestedChatRoom(data.roomId);
          setUnreadChatCount(0);
        }
      }
    }).then((fn) => {
      if (active) cleanup = fn;
      else fn();
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, []);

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

  React.useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setPortalUser(null);
        setRecords([]);
        setDealers([]);
        setLedgerEntries([]);
        setActivityLogs([]);
        setTeamUsers([]);
        setSelectedIds(new Set());
        setDrawerRecordId(null);
        autoSeededRef.current = false;
        seenChatMsgRef.current = {};
        chatMetaPrimedRef.current = false;
        seenLogIdsRef.current = new Set();
        logsPrimedRef.current = false;
        setUnreadChatCount(0);
        setRecentAlerts([]);
        setLiveBanner(null);
        setEdgeStatus(null);
        setEdgeSubscribed(false);
        setPushMode('none');
        setPushDiagnostic('');
        lastFleetSyncAtRef.current = 0;
        seenEdgeFeedIdsRef.current = new Set();
        setAuthReady(true);
        return;
      }

      seenChatMsgRef.current = {};
      chatMetaPrimedRef.current = false;
      seenLogIdsRef.current = new Set();
      logsPrimedRef.current = false;

      setAuthReady(false);
      setAuthError('');
      try {
        const resolved = await resolvePortalUser(fbUser);
        setPortalUser(resolved);
        await recordActivityLog(resolved, {
          action: 'LOGIN',
          summary: `Signed in (${resolved.role})`,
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

  React.useEffect(() => {
    if (!portalUser) return;

    setLoading(true);
    setLoadError('');

    const unsubDevices = subscribeDevices(
      (list) => {
        setRecords(list);
        setCloudNeedsSync(list.length === 0);
        if (list.length > 0) setLoadError('');
        setLoading(false);
      },
      (err) => {
        setLoadError(formatAuthError(err));
        setCloudNeedsSync(true);
        setRecords((prev) => (prev.length > 0 ? prev : getBundledInitialRecords()));
        setLoading(false);
      }
    );

    const unsubDealers = subscribeDealers(
      (list) => setDealers(list),
      (err) => {
        setLoadError((prev) => prev || formatAuthError(err));
      }
    );

    const isLimited = portalUser.role === 'employee' || portalUser.role === 'viewer';
    const unsubLedger = !isLimited
      ? subscribeLedgerEntries(
          (list) => setLedgerEntries(list),
          (err) => {
            setLoadError((prev) => prev || formatAuthError(err));
          }
        )
      : undefined;

    const unsubLogs = subscribeActivityLogs(
      portalUser,
      (logs) => setActivityLogs(logs),
      () => {}
    );

    let unsubUsers: (() => void) | undefined;
    if (portalUser.role === 'admin') {
      unsubUsers = subscribeUsers(
        (users) => setTeamUsers(users),
        () => {}
      );
    }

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
            showToast(`Synced ${syncedCount} devices to Cloud Database`);
          }
        } catch (err) {
          setSeedProgress(null);
          setLoadError(formatAuthError(err));
        }
      })();
    }

    const unsubPresenceCleanup = registerUserPresence(portalUser);
    const unsubPresenceList = subscribePresence((list) => setPresenceUsers(list));
    const unsubChatMeta = subscribeChatMeta((meta) => setChatMeta(meta));

    return () => {
      unsubDevices();
      unsubDealers();
      if (unsubLedger) unsubLedger();
      unsubLogs();
      if (unsubUsers) unsubUsers();
      unsubPresenceCleanup();
      unsubPresenceList();
      unsubChatMeta();
    };
  }, [portalUser, showToast]);

  React.useEffect(() => {
    if (!portalUser) return;
    const logsTimer = window.setTimeout(() => {
      logsPrimedRef.current = true;
    }, 2500);
    const chatTimer = window.setTimeout(() => {
      chatMetaPrimedRef.current = true;
    }, 1500);
    const permTimer = window.setTimeout(() => {
      void getNotificationPermissionState().then(async (state) => {
        setPushPermission(state);
        if (isNativeApp()) {
          if (state === 'default') {
            const res = await requestPushPermission();
            setPushPermission(res);
          }
          const apkSub = await subscribeBrowserToCloudflarePush(portalUser);
          if (apkSub.ok) {
            setEdgeSubscribed(true);
            setPushMode(apkSub.mode);
            if (apkSub.diagnostic) setPushDiagnostic(apkSub.diagnostic);
          }
        } else if (state === 'granted' || getSavedPushMode() === 'edge-sync') {
          const subRes = await subscribeBrowserToCloudflarePush(portalUser);
          if (subRes.ok) {
            setEdgeSubscribed(true);
            setPushMode(subRes.mode);
            if (subRes.diagnostic) setPushDiagnostic(subRes.diagnostic);
          }
        }
        await refreshEdgeStatus();
      });
    }, 800);
    return () => {
      window.clearTimeout(logsTimer);
      window.clearTimeout(chatTimer);
      window.clearTimeout(permTimer);
    };
  }, [portalUser, refreshEdgeStatus]);

  React.useEffect(() => {
    if (!portalUser) return;
    if (pushMode !== 'edge-sync' && pushMode !== 'android-apk' && !isNativeApp()) return;

    let stopped = false;
    const runPoll = async () => {
      if (stopped) return;
      const res = await pollEdgeFeedSince(lastEdgePollMsRef.current);
      if (!res || stopped) return;
      lastEdgePollMsRef.current = res.serverTimeMs;
      for (const item of res.items) {
        if (seenEdgeFeedIdsRef.current.has(item.id)) continue;
        seenEdgeFeedIdsRef.current.add(item.id);
        const tagKey = `${item.category}-${item.id}`;
        const view = (item.view as ActiveView) || 'devices';
        setRecentAlerts((prev) => {
          if (prev.some((x) => x.id === item.id)) return prev;
          return [
            {
              id: item.id,
              category: item.category,
              title: item.title,
              body: item.body,
              time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              createdAt: item.createdAt,
              view,
              roomId: item.roomId,
              unread: true,
            },
            ...prev.slice(0, 24),
          ];
        });
        showLiveBanner({
          id: tagKey,
          title: item.title,
          body: item.body,
          view,
          roomId: item.roomId,
        });
        void dispatchPushNotification({
          title: item.title,
          body: item.body,
          tag: item.id,
          data: { view, roomId: item.roomId },
        });
      }
    };

    const intervalId = window.setInterval(() => {
      void runPoll();
    }, 15000);
    const onFocusOrVis = () => {
      if (document.visibilityState === 'visible') void runPoll();
    };
    window.addEventListener('focus', onFocusOrVis);
    document.addEventListener('visibilitychange', onFocusOrVis);

    return () => {
      stopped = true;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocusOrVis);
      document.removeEventListener('visibilitychange', onFocusOrVis);
    };
  }, [portalUser, pushMode, showLiveBanner]);

  React.useEffect(() => {
    if (!portalUser || records.length === 0) return;
    const now = Date.now();
    if (now - lastFleetSyncAtRef.current < 5 * 60 * 1000) return;
    lastFleetSyncAtRef.current = now;
    void syncFleetSnapshotToEdge(records);
  }, [portalUser, records]);

  React.useEffect(() => {
    if (!portalUser) return;
    const entries = Object.entries(chatMeta || {});
    if (!chatMetaPrimedRef.current) {
      for (const [roomId, meta] of entries) {
        if (meta?.lastAt) seenChatMsgRef.current[roomId] = meta.lastAt;
      }
      if (entries.length > 0) {
        chatMetaPrimedRef.current = true;
      }
      return;
    }

    let newUnread = 0;
    for (const [roomId, meta] of entries) {
      if (!meta || !meta.lastAt) continue;
      const prevSeen = seenChatMsgRef.current[roomId] || 0;
      if (meta.lastAt > prevSeen) {
        seenChatMsgRef.current[roomId] = meta.lastAt;
        const senderEmail = (meta.lastSenderEmail || '').toLowerCase();
        if (senderEmail && senderEmail !== portalUser.email.toLowerCase()) {
          const isReadingThisRoom =
            activeViewRef.current === 'chat' && activeChatRoomRef.current === roomId;
          if (activeViewRef.current !== 'chat') newUnread += 1;
          const roomLabel =
            roomId === 'general'
              ? 'Team General'
              : roomId === 'support'
                ? 'Field & SIM Desk'
                : roomId === 'notices'
                  ? 'Announcements'
                  : 'Direct Message';
          const title = `${meta.lastSenderName || 'Team Member'} (${roomLabel})`;
          const body = meta.lastMessage || 'Sent a device update in Team Chat';
          const time = new Date().toLocaleTimeString([], {
            hour: '2-digit',
            minute: '2-digit',
          });
          const createdAt = new Date().toISOString();
          setRecentAlerts((prev) => [
            {
              id: `${roomId}-${meta.lastAt}`,
              category: 'chat',
              title,
              body,
              time,
              createdAt,
              view: 'chat',
              roomId,
              unread: !isReadingThisRoom,
            },
            ...prev.slice(0, 24),
          ]);
          if (!isReadingThisRoom) {
            showLiveBanner({
              id: `chat-${roomId}-${meta.lastAt}`,
              title,
              body,
              view: 'chat',
              roomId,
            });
          }
          void dispatchPushNotification({
            title,
            body,
            tag: `chat-${roomId}-${meta.lastAt}`,
            data: { view: 'chat', roomId },
          });
        }
      }
    }
    if (newUnread > 0) {
      setUnreadChatCount((c) => c + newUnread);
    }
  }, [chatMeta, portalUser, showLiveBanner]);

  React.useEffect(() => {
    if (!portalUser) return;
    if (!logsPrimedRef.current) {
      for (const l of activityLogs) {
        seenLogIdsRef.current.add(l.id);
      }
      if (activityLogs.length > 0) {
        logsPrimedRef.current = true;
      }
      return;
    }

    const ACTION_TITLES: Partial<Record<ActivityLog['action'], string>> = {
      DEVICE_CREATED: 'New Device Added',
      DEVICE_UPDATED: 'Device Updated',
      DEVICE_ACTIVATED: 'Device Activated',
      DEVICE_INACTIVATED: 'Device Inactivated',
      PAYMENT_MARKED_PAID: 'Payment Settled',
      BULK_UPDATE: 'Bulk Device Update',
      DEVICE_DELETED: 'Device Deleted',
      BULK_DELETE: 'Bulk Device Delete',
      IMPORT_EXCEL: 'Excel Import Complete',
      DEALER_UPDATED: 'Dealer Updated',
      DEALER_DELETED: 'Dealer Deleted',
      LEDGER_ADDED: 'Ledger Entry Added',
      USER_CREATED: 'Team User Created',
      USER_UPDATED: 'Team User Updated',
    };

    for (const l of activityLogs.slice(0, 8)) {
      if (seenLogIdsRef.current.has(l.id)) continue;
      seenLogIdsRef.current.add(l.id);
      if ((l.actorEmail || '').toLowerCase() === portalUser.email.toLowerCase()) continue;
      const title = ACTION_TITLES[l.action];
      if (!title) continue;
      const targetRef = l.targetVehicle || l.targetImei || l.targetCustomer || l.targetDealer || '';
      const body = `${l.actorName}: ${l.summary}${targetRef ? ` (${targetRef})` : ''}`;
      const time = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const category = l.action === 'PAYMENT_MARKED_PAID' ? 'payments' : 'devices';
      const createdAt = new Date().toISOString();
      setRecentAlerts((prev) => [
        {
          id: l.id,
          category,
          title,
          body,
          time,
          createdAt,
          view: 'logs',
          unread: true,
        },
        ...prev.slice(0, 24),
      ]);
      showLiveBanner({
        id: `log-${l.id}`,
        title,
        body,
        view: 'logs',
      });
      void dispatchPushNotification({
        title,
        body,
        tag: `log-${l.id}`,
        data: { view: 'logs' },
      });
    }
  }, [activityLogs, portalUser, showLiveBanner]);

  const handleSignOut = async () => {
    await unsubscribeBrowserFromCloudflarePush();
    if (portalUser) {
      await recordActivityLog(portalUser, {
        action: 'LOGOUT',
        summary: 'Signed out',
      }).catch(() => {});
    }
    await signOut(auth);
  };

  const isAdmin = portalUser?.role === 'admin';
  const isSupervisor = portalUser?.role === 'admin' || portalUser?.role === 'supervisor';
  const isLimitedWorker = portalUser?.role === 'employee' || portalUser?.role === 'viewer';
  const canEdit = portalUser ? portalUser.role !== 'viewer' : false;

  const uniqueDealers = React.useMemo(() => {
    const set = new Set<string>();
    for (const d of dealers) {
      if (d.name) set.add(d.name);
    }
    for (const r of records) {
      if (r.dealerName) set.add(r.dealerName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [records, dealers]);

  const filteredRecords = React.useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const filtered = records.filter((r) => {
      if (q) {
        const hay = `${r.customerName} ${r.mobileNumber} ${r.customerAddress || ''} ${r.vehicleNumber} ${r.vehicleType} ${r.dealerName} ${r.dealerPhone || ''} ${r.imei} ${r.vahanSrNo} ${r.simNumber} ${r.esim} ${r.paymentStatus} ${r.billNetwork} ${r.model}`.toLowerCase();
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

  const handleOpenDealerLedger = (dealerName: string) => {
    setSelectedLedgerDealer(dealerName);
    setActiveView('ledger');
  };

  const handleOpenDealerCustomers = (dealerName: string) => {
    setCustomerDealerFilter(dealerName);
    setActiveView('customers');
  };

  const handleDeleteDealerRequest = (dealer: { id?: string; name: string; count: number }) => {
    if (!portalUser || !isAdmin) return;
    const matching = records.filter(
      (r) => (r.dealerName || '').toLowerCase() === dealer.name.toLowerCase()
    );
    setConfirmDelete({
      title: 'Delete Dealer',
      message: `Delete dealer "${dealer.name}"${matching.length > 0 ? ` and clear dealer assignment from ${matching.length} device(s)` : ''}?`,
      onConfirm: async () => {
        await deleteDealerAndClearDevices(dealer.name, matching, portalUser, dealer.id);
        if (selectedLedgerDealer.toLowerCase() === dealer.name.toLowerCase()) {
          setSelectedLedgerDealer('');
        }
        showToast(`Deleted dealer ${dealer.name}`);
      },
    });
  };

  const handleSaveDealer = async (
    payload: {
      id?: string;
      name: string;
      phone?: string;
      city?: string;
      rate1Year: number;
      rate2Year: number;
      openingBalance?: number;
      notes?: string;
    },
    previousName?: string
  ) => {
    if (!portalUser || !canEdit) return;
    const matching = previousName
      ? records.filter((r) => (r.dealerName || '').toLowerCase() === previousName.toLowerCase())
      : [];
    await saveDealerProfile(
      payload,
      portalUser,
      previousName ? { previousName, matchingRecords: matching } : undefined
    );
    showToast(`Saved dealer ${payload.name}`);
    void dispatchEdgeBackgroundPush({
      category: 'devices',
      title: 'Dealer Updated',
      body: `${portalUser.name} saved dealer ${payload.name}`,
      actorName: portalUser.name,
      view: 'dealers',
    });
  };

  const handleSaveBulkPricing = async (rate1: number, rate2: number, onlyUnpriced: boolean) => {
    if (!portalUser || !canEdit) return;
    const profileMap = new Map<string, DealerProfile>();
    for (const d of dealers) profileMap.set(d.name.toLowerCase(), d);

    let count = 0;
    for (const name of uniqueDealers) {
      const existing = profileMap.get(name.toLowerCase());
      if (onlyUnpriced && existing && (existing.rate1Year > 0 || existing.rate2Year > 0)) continue;
      await saveDealerProfile(
        {
          id: existing?.id || makeDealerDocId(name),
          name,
          phone: existing?.phone || '',
          city: existing?.city || '',
          rate1Year: rate1,
          rate2Year: rate2,
          openingBalance: existing?.openingBalance || 0,
          notes: existing?.notes || '',
        },
        portalUser
      );
      count++;
    }
    showToast(`Applied 1Y/2Y pricing to ${count} dealers`);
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
      showToast('Device saved');
      const label = payload.vehicleNumber || existing.vehicleNumber || existing.imei;
      void dispatchEdgeBackgroundPush({
        category: payload.paymentStatus === 'Paid' ? 'payments' : 'devices',
        title: payload.simStatus === 'Active' ? 'Device Activated' : 'Device Updated',
        body: `${portalUser.name} updated ${label}`,
        actorName: portalUser.name,
        view: 'devices',
      });
    } else {
      await createDeviceRecord(payload, portalUser, records);
      showToast('Device created');
      void dispatchEdgeBackgroundPush({
        category: 'devices',
        title: 'New Device Added',
        body: `${portalUser.name} added ${payload.vehicleNumber || payload.imei || 'a device'}`,
        actorName: portalUser.name,
        view: 'devices',
      });
    }
  };

  const handleMarkPaid = async (record: SimRecord) => {
    if (!portalUser || !canEdit) return;
    try {
      await updateDeviceRecord(record, { paymentStatus: 'Paid' }, portalUser, records);
      const label = record.customerName || record.vehicleNumber || record.imei;
      showToast(`Marked ${label} Paid`);
      void dispatchEdgeBackgroundPush({
        category: 'payments',
        title: 'Payment Settled',
        body: `${portalUser.name} marked ${label} Paid`,
        actorName: portalUser.name,
        view: 'devices',
      });
    } catch (err) {
      showToast(formatAuthError(err), 'err');
    }
  };

  const handleToggleSimStatus = async (record: SimRecord) => {
    if (!portalUser || !canEdit) return;
    const nextStatus = isRecordActive(record) ? 'Inactive' : 'Active';
    try {
      await updateDeviceRecord(record, { simStatus: nextStatus }, portalUser, records);
      const label = record.vehicleNumber || record.customerName || record.imei;
      showToast(`${label} marked ${nextStatus}`);
      void dispatchEdgeBackgroundPush({
        category: 'devices',
        title: nextStatus === 'Active' ? 'Device Activated' : 'Device Inactivated',
        body: `${portalUser.name} set ${label} to ${nextStatus}`,
        actorName: portalUser.name,
        view: 'devices',
      });
    } catch (err) {
      showToast(formatAuthError(err), 'err');
    }
  };

  const handleRenewPlan = async (record: SimRecord, years: 1 | 2) => {
    if (!portalUser || !canEdit) return;
    const start = getTodayDDMMYYYY();
    const end = addYearsDDMMYYYY(start, years, 0);
    const tenure = computeTenure(start, end);
    try {
      await updateDeviceRecord(
        record,
        {
          activation: start,
          expiry: end,
          tenure,
          billTenure: String(years),
          simStatus: 'Active',
        },
        portalUser,
        records
      );
      const label = record.vehicleNumber || record.imei;
      showToast(`Renewed ${label} for ${years} Year(s)`);
      void dispatchEdgeBackgroundPush({
        category: 'devices',
        title: 'Device Plan Renewed',
        body: `${portalUser.name} renewed ${label} (${years}Y)`,
        actorName: portalUser.name,
        view: 'devices',
      });
    } catch (err) {
      showToast(formatAuthError(err), 'err');
    }
  };

  const handleInspectChatDevice = (deviceId: string, imei?: string) => {
    const match =
      records.find((r) => r.id === deviceId) ||
      (imei ? records.find((r) => r.imei === imei) : undefined);
    if (match) {
      setDrawerRecordId(match.id);
    } else if (imei) {
      setActiveView('devices');
      updateFilter('search', imei);
    }
  };

  const handleDeleteRequest = (record: SimRecord) => {
    if (!portalUser || !isAdmin) return;
    setConfirmDelete({
      title: 'Delete Device',
      message: `Remove ${record.customerName || record.vehicleNumber || record.imei || 'this device'} permanently?`,
      onConfirm: async () => {
        await deleteDeviceRecord(record, portalUser);
        setSelectedIds((prev) => {
          const next = new Set(prev);
          next.delete(record.id);
          return next;
        });
        if (drawerRecordId === record.id) setDrawerRecordId(null);
        showToast('Device deleted');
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
    showToast(`Updated ${count} devices`);
  };

  const handleBulkMarkPaid = async () => {
    if (!portalUser || !canEdit || selectedRecordsList.length === 0) return;
    const count = await bulkUpdateDeviceRecords(selectedRecordsList, { paymentStatus: 'Paid' }, portalUser);
    setSelectedIds(new Set());
    showToast(`Marked ${count} devices Paid`);
  };

  const handleBulkDeleteRequest = () => {
    if (!portalUser || !isAdmin || selectedRecordsList.length === 0) return;
    setConfirmDelete({
      title: `Delete ${selectedRecordsList.length} Devices`,
      message: `Permanently delete ${selectedRecordsList.length} selected devices?`,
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
      throw new Error('Only Administrators can replace the database.');
    }
    const count = await importDeviceRecords(rows, mode, records, portalUser);
    showToast(`Imported ${count} rows`);
  };

  const handleResetSeed = async () => {
    if (!portalUser || !isAdmin) return;
    setSeedProgress({ done: 0, total: 795 });
    setLoadError('');
    try {
      const count = await seedInitialDevicesToFirestore(portalUser, (done, total) => {
        setSeedProgress({ done, total });
      });
      setSelectedIds(new Set());
      setCloudNeedsSync(false);
      showToast(`Pushed ${count} devices & dealers to Cloud Database`);
    } catch (err) {
      const msg = formatAuthError(err);
      setLoadError(msg);
      showToast(msg, 'err');
      throw err;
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

  const navGroups: {
    group: string;
    items: {
      id: ActiveView;
      label: string;
      icon: React.ReactNode;
      badge?: number;
      adminOnly?: boolean;
      hiddenForLimited?: boolean;
    }[];
  }[] = [
    {
      group: 'Workspace',
      items: [
        { id: 'devices', label: 'Devices', icon: <Cpu className="h-4 w-4" />, badge: records.length },
        { id: 'customers', label: 'Customers & Users', icon: <UserCheck className="h-4 w-4" /> },
        { id: 'dealers', label: 'Dealers', icon: <Store className="h-4 w-4" />, badge: uniqueDealers.length },
        { id: 'ledger', label: 'Ledger & Accounts', icon: <BookOpen className="h-4 w-4" />, hiddenForLimited: true },
        { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" />, hiddenForLimited: true },
      ],
    },
    {
      group: 'Communication & Audit',
      items: [
        {
          id: 'chat',
          label: 'Team Chat',
          icon: <MessageSquare className="h-4 w-4" />,
          badge: presenceUsers.filter((u) => u.online).length || 1,
        },
        { id: 'reports', label: 'Daily Reports', icon: <FileBarChart2 className="h-4 w-4" />, hiddenForLimited: true },
        {
          id: 'logs',
          label: isLimitedWorker ? 'My Activity Logs' : 'Activity Logs',
          icon: <Activity className="h-4 w-4" />,
          badge: activityLogs.length,
        },
      ],
    },
    {
      group: 'System',
      items: [
        { id: 'users', label: 'Team & Users', icon: <Users className="h-4 w-4" />, badge: teamUsers.length, adminOnly: true },
        { id: 'import-export', label: 'Import / Export', icon: <FileSpreadsheet className="h-4 w-4" />, hiddenForLimited: true },
      ],
    },
  ];

  const selectView = (viewId: ActiveView) => {
    setActiveView(viewId);
    if (viewId === 'ledger') setSelectedLedgerDealer('');
    if (viewId === 'customers') setCustomerDealerFilter('');
    if (viewId === 'chat') setUnreadChatCount(0);
    setAlertsOpen(false);
    setMobileMenuOpen(false);
  };

  const handleEnablePush = async () => {
    if (!portalUser) return;
    let perm = await getNotificationPermissionState();
    if (perm === 'default') {
      perm = await requestPushPermission();
    }
    setPushPermission(perm);

    if (perm === 'denied') {
      const blockedMsg =
        'Notifications are blocked in your browser/app settings. Allow notifications in Site/App settings, then retry.';
      setPushDiagnostic(blockedMsg);
      showToast(blockedMsg, 'err');
      return;
    }

    const subRes = await subscribeBrowserToCloudflarePush(portalUser);
    if (subRes.ok) {
      setEdgeSubscribed(true);
      setPushMode(subRes.mode);
      setPushDiagnostic(subRes.diagnostic || '');
      await refreshEdgeStatus();

      const okLabel =
        subRes.mode === 'webpush'
          ? 'Background Web Push enabled via Cloudflare'
          : subRes.mode === 'android-apk'
            ? 'Android Background Sync enabled via Cloudflare'
            : 'Cloudflare Edge Live Sync enabled';
      showToast(okLabel);

      await dispatchPushNotification(
        {
          title: 'ABSTracker Alerts Enabled',
          body: subRes.diagnostic || 'Real-time messages and fleet alerts are now active.',
          tag: `abstracker-push-enabled-${Date.now()}`,
          data: { view: activeView },
        },
        true
      );
    } else {
      const errMsg = subRes.error || 'Could not enable background push on this browser';
      setPushDiagnostic(errMsg);
      showToast(errMsg, 'err');
    }
  };

  const handleSendTestPush = async () => {
    const res = await sendEdgeTestPush();
    await triggerNativeBackgroundSyncNow();
    await refreshEdgeStatus();

    showLiveBanner({
      id: `test-${Date.now()}`,
      title: 'ABSTracker Test Notification',
      body:
        res.delivered > 0
          ? `Cloudflare Web Push delivered to ${res.delivered} device(s).`
          : 'Live notification center, sound, and Edge feed verified.',
      view: 'chat',
      roomId: 'general',
    });

    await dispatchPushNotification(
      {
        title: 'ABSTracker Test Notification',
        body:
          res.delivered > 0
            ? `Delivered via Cloudflare Workers to ${res.delivered} device(s).`
            : 'Real-time notifications are working cleanly on this device.',
        tag: `local-test-${Date.now()}`,
        data: { view: 'chat', roomId: 'general' },
      },
      true
    );

    if (res.ok && res.delivered > 0) {
      showToast(`Cloudflare background push delivered (${res.delivered})`);
    } else if (res.ok) {
      showToast('Edge Inbox & live alert delivered');
    } else {
      showToast(res.error || 'Test alert shown locally', 'err');
    }
  };

  const handleUpdatePrefs = async (patch: Partial<EdgePushPrefs>) => {
    if (typeof patch.sound === 'boolean') {
      setSoundAlertEnabled(patch.sound);
    }
    const updated = await updateEdgePushPrefs(patch);
    if (updated) {
      setEdgeStatus((prev) => (prev ? { ...prev, prefs: updated } : prev));
    }
  };

  const handleSendBroadcast = async (payload: {
    title: string;
    body: string;
    targetEmail?: string;
  }) => {
    if (!portalUser) return;
    const res = await dispatchEdgeBackgroundPush({
      category: 'broadcast',
      title: payload.title,
      body: payload.body,
      actorName: portalUser.name,
      targetEmail: payload.targetEmail,
      view: 'devices',
      includeSelf: true,
    });
    await refreshEdgeStatus();
    if (res.ok) {
      showToast(`Pushed broadcast to ${res.targetedDevices ?? 0} subscribed device(s)`);
    } else {
      showToast('Failed to send broadcast', 'err');
    }
  };

  const handleClearNotifications = async () => {
    setRecentAlerts([]);
    if (isAdmin) {
      await clearEdgeNotificationFeed();
      await refreshEdgeStatus();
    }
  };

  const handleMarkAllRead = () => {
    setRecentAlerts((prev) => prev.map((x) => ({ ...x, unread: false })));
  };

  if (!authReady) {
    return <WorkspaceSplashLoader label="Loading workspace..." />;
  }

  if (!portalUser) {
    return <AuthScreen externalError={authError} />;
  }

  const sidebarInner = (
    <div className="flex h-full flex-col justify-between bg-white dark:bg-slate-900">
      {/* Brand Block with Larger Clean Logo */}
      <div>
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-slate-200/90 bg-white p-1 shadow-xs dark:border-slate-700">
              <img
                src="/abstracker-logo.svg"
                alt="ABSTracker"
                className="h-full w-full rounded-xl object-contain"
              />
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900 dark:text-white">
              ABSTracker
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 lg:hidden dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav className="space-y-5 px-3 py-4">
          {navGroups.map((grp) => {
            const visibleItems = grp.items.filter(
              (i) => (!i.adminOnly || isAdmin) && (!i.hiddenForLimited || !isLimitedWorker)
            );
            if (visibleItems.length === 0) return null;
            return (
              <div key={grp.group}>
                <div className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {grp.group}
                </div>
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const active = activeView === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectView(item.id)}
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-xs font-semibold transition ${
                          active
                            ? 'bg-slate-900 text-white shadow-xs dark:bg-rose-600'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-2.5">
                          {item.icon}
                          <span>{item.label}</span>
                        </span>
                        {item.badge !== undefined && (
                          <span
                            className={`font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                              active
                                ? 'bg-white/15 text-white'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>
      </div>

      {/* Sidebar Profile Footer */}
      <div className="border-t border-slate-100 p-3 dark:border-slate-800">
        <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800/70">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold text-white dark:bg-rose-600">
              {portalUser.name.charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                {portalUser.name}
              </div>
              <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                {portalUser.role}
              </div>
            </div>
          </div>

          <div className="mt-2.5 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? 'Light' : 'Dark'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-rose-600 hover:bg-rose-50 dark:border-slate-700 dark:bg-slate-900 dark:text-rose-400"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F4F6FA] text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Desktop Permanent Left Navigation Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-slate-200/90 lg:block dark:border-slate-800">
        {sidebarInner}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-slate-950/50 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside className="h-full w-64 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            {sidebarInner}
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Clean Single-Row Top Command Header */}
        <header className="sticky top-0 z-30 flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200/90 bg-white/95 px-3 backdrop-blur-sm sm:h-16 sm:gap-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="shrink-0 rounded-xl border border-slate-200 p-2 text-slate-600 hover:bg-slate-50 lg:hidden dark:border-slate-700 dark:text-slate-300"
              aria-label="Open menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <img
              src="/abstracker-logo.svg"
              alt="ABSTracker"
              className="h-8 w-8 shrink-0 rounded-xl border border-slate-200 bg-white object-contain p-0.5 sm:h-9 sm:w-9 lg:hidden dark:border-slate-700"
            />
            <h1 className="truncate text-sm font-bold tracking-tight text-slate-900 sm:text-base dark:text-white">
              {VIEW_TITLES[activeView]}
            </h1>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {/* Quick Live Team Chat (Desktop / Tablet; Mobile uses Bottom Nav) */}
            <button
              type="button"
              onClick={() => selectView('chat')}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                activeView === 'chat'
                  ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
              title="Open Team Chat"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <MessageSquare className="h-3.5 w-3.5 text-sky-500" />
              <span className="hidden sm:inline">Chat</span>
              {unreadChatCount > 0 && (
                <span className="font-mono-num flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                  {unreadChatCount > 9 ? '9+' : unreadChatCount}
                </span>
              )}
            </button>

            {/* Notification Center Trigger Bell */}
            {(() => {
              const expiredCnt = records.filter((r) => getExpiryHealth(r.activation, r.expiry).state === 'expired').length;
              const soon30Cnt = records.filter((r) => getExpiryHealth(r.activation, r.expiry).state === 'critical').length;
              const unreadCnt = recentAlerts.filter((a) => a.unread).length;
              const badgeCount = unreadCnt > 0 ? unreadCnt : expiredCnt + soon30Cnt;
              return (
                <button
                  type="button"
                  onClick={() => {
                    setAlertsOpen(true);
                    void refreshEdgeStatus();
                  }}
                  className="relative rounded-xl border border-slate-200 bg-white p-2 text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  title="Open Notification Center"
                >
                  <Bell className="h-4 w-4" />
                  {badgeCount > 0 && (
                    <span
                      className={`font-mono-num absolute -top-1 -right-1 flex h-4 min-w-[16px] items-center justify-center rounded-full px-1 text-[9px] font-bold text-white ${
                        unreadCnt > 0 ? 'bg-rose-600' : 'bg-amber-600'
                      }`}
                    >
                      {badgeCount > 99 ? '99+' : badgeCount}
                    </span>
                  )}
                </button>
              );
            })()}

            {!isLimitedWorker && (
              <>
                <button
                  type="button"
                  onClick={() => selectView('reports')}
                  className={`hidden sm:inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    activeView === 'reports'
                      ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  <FileBarChart2 className="h-3.5 w-3.5 text-sky-500" />
                  <span>Daily Report</span>
                </button>

                <button
                  type="button"
                  onClick={() => exportRecordsToExcel(filteredRecords, 'abstracker-devices.xlsx')}
                  className="hidden md:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export</span>
                </button>
              </>
            )}

            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  setEditingRecord(null);
                  setPresetDealerForNew('');
                  setFormOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 sm:gap-1.5 sm:px-3.5 dark:bg-rose-600 dark:hover:bg-rose-700"
              >
                <Plus className="h-4 w-4" />
                <span className="sm:hidden">Add</span>
                <span className="hidden sm:inline">Add Device</span>
              </button>
            )}
          </div>
        </header>

        {/* Main Workspace Body */}
        <main className="mx-auto w-full max-w-[1520px] flex-1 space-y-4 px-3 pt-3.5 pb-24 sm:px-6 sm:py-5 lg:pb-6">
          {pushPermission === 'default' && !edgeSubscribed && pushMode === 'none' && !dismissedPushBanner && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50/90 px-3.5 py-2.5 text-xs dark:border-amber-900/60 dark:bg-amber-950/30">
              <div className="flex items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
                <BellRing className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>Turn on alerts to receive instant notifications for Team Chat & device updates.</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleEnablePush()}
                  className="rounded-xl bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800 dark:bg-rose-600"
                >
                  Enable Alerts
                </button>
                <button
                  type="button"
                  onClick={() => setDismissedPushBanner(true)}
                  className="rounded-lg p-1 text-amber-700 hover:bg-amber-100 dark:text-amber-300 dark:hover:bg-amber-900/40"
                  aria-label="Dismiss alert prompt"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
          {seedProgress && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs font-semibold text-sky-800 dark:border-sky-900 dark:bg-sky-950/50 dark:text-sky-300">
              <div className="flex items-center gap-2.5">
                <Database className="h-4 w-4 animate-pulse shrink-0" />
                <span>
                  Syncing records ({seedProgress.done} / {seedProgress.total})
                </span>
              </div>
              <div className="h-1.5 w-32 overflow-hidden rounded-full bg-sky-200 dark:bg-sky-900">
                <div
                  className="h-full rounded-full bg-sky-600 transition-all"
                  style={{ width: `${Math.round((seedProgress.done / seedProgress.total) * 100)}%` }}
                />
              </div>
            </div>
          )}

          {(loadError || (cloudNeedsSync && isAdmin)) && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>
                  {loadError || 'Cloud Database has 0 live records. Push master data to begin syncing.'}
                </span>
              </div>
              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(COMPLETE_FIRESTORE_RULES);
                      setRulesModalOpen(true);
                      showToast('Copied complete security rules');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white px-3 py-1.5 font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>View / Copy Rules Code</span>
                  </button>
                  <button
                    type="button"
                    disabled={Boolean(seedProgress)}
                    onClick={() => void handleResetSeed().catch(() => {})}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600"
                  >
                    <Database className="h-3.5 w-3.5" />
                    <span>Push All Data (795 Devices &amp; Dealers)</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {(activeView === 'devices' || (activeView === 'analytics' && !isLimitedWorker)) && (
            <KpiCards
              records={records}
              activePreset={activeKpiPreset}
              hideFinancials={isLimitedWorker}
              onQuickFilter={handleQuickFilter}
            />
          )}

          {loading ? (
            <DashboardSkeletonLoader />
          ) : activeView === 'devices' ? (
            <div className="space-y-3">
              {/* Search & Filter Controls */}
              <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="relative min-w-[240px] flex-1">
                    <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={filters.search}
                      onChange={(e) => updateFilter('search', e.target.value)}
                      placeholder="Search customer, phone, vehicle, dealer, IMEI..."
                      className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-8 pl-9 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:bg-slate-900"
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
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="all">All ({records.length})</option>
                    <option value="assigned">Assigned</option>
                    <option value="unassigned">Spare Stock</option>
                  </select>

                  <select
                    value={filters.dealerName}
                    onChange={(e) => updateFilter('dealerName', e.target.value)}
                    className="max-w-[170px] rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="">All Dealers</option>
                    {uniqueDealers.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                    <option value="__NONE__">Unassigned</option>
                  </select>

                  {!isLimitedWorker && (
                    <select
                      value={filters.paymentStatus}
                      onChange={(e) => updateFilter('paymentStatus', e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <option value="">All Payments</option>
                      <option value="Due">Due</option>
                      <option value="Paid">Paid</option>
                      <option value="Partial">Partial</option>
                      <option value="__NONE__">Unset</option>
                    </select>
                  )}

                  <select
                    value={filters.esim}
                    onChange={(e) => updateFilter('esim', e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="">All Providers</option>
                    <option value="Growspace">Growspace</option>
                    <option value="Taisys">Taisys</option>
                    <option value="Sensorise">Sensorise</option>
                  </select>

                  <select
                    value={filters.simStatus}
                    onChange={(e) => updateFilter('simStatus', e.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="">All Statuses</option>
                    <option value="Active">Active</option>
                    <option value="__INACTIVE__">Inactive &amp; Provisioned</option>
                    <option value="Provisioned">Provisioned</option>
                    <option value="Inactive">Inactive</option>
                  </select>

                  <select
                    value={filters.expiryWindow}
                    onChange={(e) => updateFilter('expiryWindow', e.target.value as FilterState['expiryWindow'])}
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <option value="all">All Expiry</option>
                    <option value="expired">Expired</option>
                    <option value="soon30">Expiring 30d</option>
                    <option value="soon90">Expiring 90d</option>
                    <option value="year2027">2027</option>
                    <option value="year2028">2028</option>
                    <option value="none">Not Activated</option>
                  </select>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
                    >
                      <X className="h-3.5 w-3.5" /> Reset
                    </button>
                  )}
                </div>

                {selectedIds.size > 0 && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/70">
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
                          {!isLimitedWorker && (
                            <button
                              type="button"
                              onClick={handleBulkMarkPaid}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" /> Mark Paid
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setBulkOpen(true)}
                            className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-700"
                          >
                            <Layers className="h-3.5 w-3.5" /> Bulk Update
                          </button>
                        </>
                      )}
                      {!isLimitedWorker && (
                        <button
                          type="button"
                          onClick={() => exportRecordsToExcel(selectedRecordsList, 'abstracker-selected.xlsx')}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                        >
                          <Download className="h-3.5 w-3.5" /> Export
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={handleBulkDeleteRequest}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:border-rose-900 dark:bg-slate-800 dark:text-rose-400"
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
                  <strong className="text-slate-900 dark:text-white">Cloud Database is empty.</strong>
                  <button
                    type="button"
                    onClick={() => void handleResetSeed()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 font-semibold text-white hover:bg-slate-800 dark:bg-rose-600"
                  >
                    <Database className="h-3.5 w-3.5" /> Sync 795 Records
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
                  setPresetDealerForNew('');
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
                hideFinancials={isLimitedWorker}
              />
            </div>
          ) : activeView === 'customers' ? (
            <CustomersView
              records={records}
              dealerFilter={customerDealerFilter}
              onDealerFilterChange={setCustomerDealerFilter}
              dealerSuggestions={uniqueDealers}
              canEdit={canEdit}
              canDelete={Boolean(isAdmin)}
              hideFinancials={isLimitedWorker}
              onAddCustomer={(presetDealer) => {
                setEditingRecord(null);
                setPresetDealerForNew(presetDealer || '');
                setFormOpen(true);
              }}
              onView={(r) => setDrawerRecordId(r.id)}
              onEdit={(r) => {
                setEditingRecord(r);
                setPresetDealerForNew('');
                setFormOpen(true);
              }}
              onDelete={handleDeleteRequest}
            />
          ) : activeView === 'dealers' ? (
            <DealersView
              records={records}
              dealers={dealers}
              ledgerEntries={ledgerEntries}
              canManageDealers={Boolean(isSupervisor)}
              canDeleteDealers={Boolean(isAdmin)}
              hideFinancials={isLimitedWorker}
              onOpenDealerDevices={handleFilterByDealer}
              onOpenDealerCustomers={handleOpenDealerCustomers}
              onOpenDealerLedger={handleOpenDealerLedger}
              onEditDealer={(d) => {
                setDealerModalState(d);
                setDealerModalOpen(true);
              }}
              onDeleteDealer={handleDeleteDealerRequest}
              onAddDealer={() => {
                setDealerModalState({ name: '', rate1Year: 0, rate2Year: 0 });
                setDealerModalOpen(true);
              }}
            />
          ) : activeView === 'ledger' && !isLimitedWorker ? (
            <LedgerView
              records={records}
              dealers={dealers}
              ledgerEntries={ledgerEntries}
              currentUser={portalUser}
              canEdit={Boolean(isSupervisor)}
              isAdmin={Boolean(isAdmin)}
              selectedDealerName={selectedLedgerDealer}
              onSelectDealerName={setSelectedLedgerDealer}
              onEditDealer={(d) => {
                setDealerModalState(d);
                setDealerModalOpen(true);
              }}
              onDeleteDealer={isAdmin ? handleDeleteDealerRequest : undefined}
              onSaveBulkPricing={isSupervisor ? handleSaveBulkPricing : undefined}
              onToast={showToast}
            />
          ) : activeView === 'analytics' && !isLimitedWorker ? (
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
          ) : activeView === 'reports' && !isLimitedWorker ? (
            <DailyReportView
              records={records}
              dealers={dealers}
              logs={activityLogs}
              teamUsers={teamUsers}
              ledgerEntries={ledgerEntries}
            />
          ) : activeView === 'chat' ? (
            <TeamChatView
              currentUser={portalUser}
              presenceUsers={presenceUsers}
              teamUsers={teamUsers}
              chatMeta={chatMeta}
              records={records}
              requestedRoomId={requestedChatRoom}
              onRoomChange={(roomId) => {
                activeChatRoomRef.current = roomId;
              }}
              onInspectDevice={handleInspectChatDevice}
              onToast={showToast}
            />
          ) : activeView === 'logs' ? (
            <ActivityLogsView
              logs={activityLogs}
              records={records}
              isLimitedWorker={isLimitedWorker}
              currentUserEmail={portalUser.email}
              onInspectImei={handleInspectImeiFromLog}
            />
          ) : activeView === 'users' && isAdmin ? (
            <TeamUsersView users={teamUsers} currentUser={portalUser} onToast={showToast} />
          ) : activeView === 'import-export' && !isLimitedWorker ? (
            <ImportExportView
              allRecords={records}
              filteredRecords={filteredRecords}
              canImport={canEdit}
              isAdmin={Boolean(isAdmin)}
              onImport={handleImport}
              onResetSeed={handleResetSeed}
            />
          ) : (
            <CustomersView
              records={records}
              dealerFilter={customerDealerFilter}
              onDealerFilterChange={setCustomerDealerFilter}
              dealerSuggestions={uniqueDealers}
              canEdit={canEdit}
              canDelete={Boolean(isAdmin)}
              hideFinancials={isLimitedWorker}
              onAddCustomer={(presetDealer) => {
                setEditingRecord(null);
                setPresetDealerForNew(presetDealer || '');
                setFormOpen(true);
              }}
              onView={(r) => setDrawerRecordId(r.id)}
              onEdit={(r) => {
                setEditingRecord(r);
                setPresetDealerForNew('');
                setFormOpen(true);
              }}
              onDelete={handleDeleteRequest}
            />
          )}
        </main>
      </div>

      {/* Modals & Drawers */}
      <SimDetailDrawer
        record={drawerRecord}
        deviceLogs={drawerLogs}
        canEdit={canEdit}
        canDelete={Boolean(isAdmin)}
        hideFinancials={isLimitedWorker}
        onClose={() => setDrawerRecordId(null)}
        onEdit={(r) => {
          setDrawerRecordId(null);
          setEditingRecord(r);
          setPresetDealerForNew('');
          setFormOpen(true);
        }}
        onDelete={handleDeleteRequest}
        onMarkPaid={handleMarkPaid}
        onToggleSimStatus={handleToggleSimStatus}
        onRenewPlan={handleRenewPlan}
      />

      {canEdit && (
        <>
          <SimFormModal
            isOpen={formOpen}
            editingRecord={editingRecord}
            presetDealerName={presetDealerForNew}
            dealerSuggestions={uniqueDealers}
            dealers={dealers}
            teamUsers={teamUsers}
            currentUser={portalUser}
            hideFinancials={isLimitedWorker}
            onClose={() => {
              setFormOpen(false);
              setEditingRecord(null);
              setPresetDealerForNew('');
            }}
            onSubmit={handleSaveRecord}
          />

          <BulkEditModal
            isOpen={bulkOpen}
            selectedCount={selectedIds.size}
            dealerSuggestions={uniqueDealers}
            teamUsers={teamUsers}
            hideFinancials={isLimitedWorker}
            onClose={() => setBulkOpen(false)}
            onApply={handleBulkApply}
          />

          {isSupervisor && (
            <DealerModal
              isOpen={dealerModalOpen}
              initialDealer={dealerModalState}
              onClose={() => {
                setDealerModalOpen(false);
                setDealerModalState(null);
              }}
              onSave={handleSaveDealer}
            />
          )}
        </>
      )}

      {confirmDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setConfirmDelete(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{confirmDelete.title}</h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">{confirmDelete.message}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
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
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {rulesModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
          onClick={() => setRulesModalOpen(false)}
        >
          <div
            className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-emerald-500" />
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Complete Cloud Security Rules
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(COMPLETE_FIRESTORE_RULES);
                    showToast('Rules copied to clipboard');
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-rose-600"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy Code
                </button>
                <button
                  type="button"
                  onClick={() => setRulesModalOpen(false)}
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <pre className="mt-3 flex-1 overflow-auto rounded-xl border border-slate-200 bg-slate-950 p-4 font-mono text-[11px] leading-relaxed text-emerald-300 dark:border-slate-800">
              {COMPLETE_FIRESTORE_RULES}
            </pre>
          </div>
        </div>
      )}

      {liveBanner && (
        <div className="fixed inset-x-3 top-3 z-50 sm:inset-x-auto sm:top-4 sm:right-5 sm:w-96">
          <div className="flex items-start gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
            <button
              type="button"
              onClick={() => {
                if (liveBanner.roomId) setRequestedChatRoom(liveBanner.roomId);
                selectView(liveBanner.view);
                setLiveBanner(null);
              }}
              className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white">
                <BellRing className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-slate-900 dark:text-white">
                  {liveBanner.title}
                </div>
                <p className="line-clamp-2 text-[11px] text-slate-600 dark:text-slate-300">
                  {liveBanner.body}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() => setLiveBanner(null)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Close notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div
          className={`fixed right-4 bottom-24 z-50 flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-semibold shadow-lg lg:right-5 lg:bottom-5 ${
            toast.tone === 'ok'
              ? 'border-emerald-200 bg-white text-emerald-700 dark:border-emerald-900 dark:bg-slate-900 dark:text-emerald-300'
              : 'border-rose-200 bg-white text-rose-700 dark:border-rose-900 dark:bg-slate-900 dark:text-rose-300'
          }`}
        >
          {toast.tone === 'ok' ? <CheckCircle2 className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          <span>{toast.text}</span>
        </div>
      )}

      <NotificationCenter
        isOpen={alertsOpen}
        onClose={() => setAlertsOpen(false)}
        pushPermission={pushPermission}
        edgeSubscribed={edgeSubscribed}
        pushMode={pushMode}
        pushDiagnostic={pushDiagnostic}
        edgeStatus={edgeStatus}
        edgeLoading={edgeLoading}
        localFeed={recentAlerts}
        expiredCount={records.filter((r) => getExpiryHealth(r.activation, r.expiry).state === 'expired').length}
        soon30Count={records.filter((r) => getExpiryHealth(r.activation, r.expiry).state === 'critical').length}
        dueCount={
          !isLimitedWorker
            ? records.filter((r) => String(r.paymentStatus || '').toLowerCase() === 'due').length
            : 0
        }
        isAdmin={Boolean(isAdmin)}
        isLimitedWorker={isLimitedWorker}
        teamUsers={teamUsers}
        onEnablePush={handleEnablePush}
        onSendTestPush={handleSendTestPush}
        onRefreshEdge={refreshEdgeStatus}
        onUpdatePrefs={handleUpdatePrefs}
        onSendBroadcast={handleSendBroadcast}
        onClearAll={handleClearNotifications}
        onMarkAllRead={handleMarkAllRead}
        onSelectAlert={(view, roomId) => {
          if (roomId) setRequestedChatRoom(roomId);
          selectView(view);
          setAlertsOpen(false);
        }}
        onSelectFleetFilter={(preset) => {
          setAlertsOpen(false);
          setActiveView('devices');
          if (preset === 'expired') setFilters({ ...INITIAL_FILTERS, expiryWindow: 'expired' });
          else if (preset === 'soon30') setFilters({ ...INITIAL_FILTERS, expiryWindow: 'soon30' });
          else setFilters({ ...INITIAL_FILTERS, paymentStatus: 'Due' });
          setPage(1);
        }}
      />

      <MobileBottomNav
        activeView={activeView}
        onSelectView={selectView}
        onlineCount={presenceUsers.filter((u) => u.online).length || 1}
        unreadChatCount={unreadChatCount}
        isAdmin={isAdmin}
        isLimitedWorker={isLimitedWorker}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode((d) => !d)}
        pushEnabled={edgeSubscribed || pushMode !== 'none' || pushPermission === 'granted'}
        onEnablePush={() => void handleEnablePush()}
        onSignOut={() => void handleSignOut()}
        userName={portalUser.name}
        userRole={portalUser.role}
      />
    </div>
  );
}

export default App;
