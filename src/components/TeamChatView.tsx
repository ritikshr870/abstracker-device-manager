import React from 'react';
import {
  Send,
  Hash,
  MessageSquare,
  Search,
  Cpu,
  X,
  Reply,
  Trash2,
  Shield,
  Megaphone,
  Wrench,
  AlertCircle,
  Copy,
  Radio,
  ChevronLeft,
} from 'lucide-react';
import type {
  ChatDeviceRef,
  ChatMessage,
  ChatPresenceUser,
  ChatRoomMeta,
  PortalUser,
  SimRecord,
  UserRole,
} from '../types/sim';
import { ROOT_ADMIN_EMAILS } from '../lib/firebase';
import {
  COMPLETE_RTDB_RULES,
  buildDirectRoomId,
  deleteChatMessage,
  sendChatMessage,
  setTypingIndicator,
  subscribeChatMessages,
  subscribeTypingIndicators,
} from '../services/realtimeChatService';
import { dispatchEdgeBackgroundPush } from '../services/edgePushService';

interface TeamChatViewProps {
  currentUser: PortalUser;
  presenceUsers: ChatPresenceUser[];
  teamUsers: PortalUser[];
  chatMeta: Record<string, ChatRoomMeta>;
  records: SimRecord[];
  requestedRoomId?: string;
  mobileListResetTick?: number;
  onRoomChange?: (roomId: string) => void;
  onInspectDevice: (deviceId: string, imei?: string) => void;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

const CHANNELS = [
  {
    id: 'general',
    name: 'Team General',
    desc: 'Admin, Employees & All Staff',
    icon: <Hash className="h-4 w-4" />,
  },
  {
    id: 'support',
    name: 'Field & SIM Desk',
    desc: 'Activations, Vahan & Support',
    icon: <Wrench className="h-4 w-4" />,
  },
  {
    id: 'notices',
    name: 'Announcements',
    desc: 'Important Team Updates',
    icon: <Megaphone className="h-4 w-4" />,
  },
] as const;

const ROLE_CHIP: Record<UserRole, string> = {
  admin: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-900',
  supervisor: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-900',
  employee: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-900',
  viewer: 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
};

const QUICK_REPLIES = [
  'Activated ✓',
  'Please share IMEI',
  'Payment checked',
  'Updating vehicle info now',
];

function formatChatTime(ts: number): string {
  if (!ts) return '';
  return new Date(ts).toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDayLabel(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const today = new Date();
  const yest = new Date();
  yest.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yest.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export const TeamChatView: React.FC<TeamChatViewProps> = ({
  currentUser,
  presenceUsers,
  teamUsers,
  chatMeta,
  records,
  requestedRoomId,
  mobileListResetTick,
  onRoomChange,
  onInspectDevice,
  onToast,
}) => {
  const [activeRoomId, setActiveRoomId] = React.useState(requestedRoomId || 'general');
  const [sidebarOpenMobile, setSidebarOpenMobile] = React.useState(!requestedRoomId);

  React.useEffect(() => {
    if (requestedRoomId) {
      setActiveRoomId(requestedRoomId);
      setSidebarOpenMobile(false);
    } else {
      setSidebarOpenMobile(true);
    }
  }, [requestedRoomId, mobileListResetTick]);

  React.useEffect(() => {
    onRoomChange?.(activeRoomId);
  }, [activeRoomId, onRoomChange]);
  const [memberSearch, setMemberSearch] = React.useState('');

  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [loadingMsgs, setLoadingMsgs] = React.useState(true);
  const [chatError, setChatError] = React.useState('');
  const [typingNames, setTypingNames] = React.useState<string[]>([]);

  const [draft, setDraft] = React.useState('');
  const [sending, setSending] = React.useState(false);
  const [replyingTo, setReplyingTo] = React.useState<{ text: string; sender: string } | null>(null);
  const [attachedDevice, setAttachedDevice] = React.useState<ChatDeviceRef | null>(null);

  // Attach Device Picker state
  const [devicePickerOpen, setDevicePickerOpen] = React.useState(false);
  const [deviceQuery, setDeviceQuery] = React.useState('');

  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  const typingTimeoutRef = React.useRef<number | null>(null);

  // Merge Team Members from RTDB presence + Firestore teamUsers + Root Admins
  const directoryContacts = React.useMemo(() => {
    const map = new Map<
      string,
      {
        email: string;
        name: string;
        role: UserRole;
        department?: string;
        online: boolean;
        lastSeen: number;
      }
    >();

    for (const rootEmail of ROOT_ADMIN_EMAILS) {
      map.set(rootEmail.toLowerCase(), {
        email: rootEmail.toLowerCase(),
        name: rootEmail === 'abstracker@gmail.com' ? 'ABSTracker Admin' : 'SHR Developers Admin',
        role: 'admin',
        department: 'Management',
        online: false,
        lastSeen: 0,
      });
    }

    for (const u of teamUsers) {
      if (!u.email || !u.active) continue;
      const lower = u.email.trim().toLowerCase();
      map.set(lower, {
        email: lower,
        name: u.name || lower,
        role: u.role,
        department: u.department,
        online: map.get(lower)?.online || false,
        lastSeen: map.get(lower)?.lastSeen || 0,
      });
    }

    for (const p of presenceUsers) {
      if (!p.email) continue;
      const lower = p.email.trim().toLowerCase();
      const prev = map.get(lower);
      map.set(lower, {
        email: lower,
        name: p.name || prev?.name || lower,
        role: p.role || prev?.role || 'employee',
        department: p.department || prev?.department || '',
        online: Boolean(p.online),
        lastSeen: Number(p.lastSeen) || prev?.lastSeen || 0,
      });
    }

    const myLower = currentUser.email.trim().toLowerCase();
    const q = memberSearch.trim().toLowerCase();

    return Array.from(map.values())
      .filter((c) => c.email !== myLower)
      .filter((c) => !q || `${c.name} ${c.email} ${c.role} ${c.department || ''}`.toLowerCase().includes(q))
      .sort((a, b) => {
        if (a.online !== b.online) return a.online ? -1 : 1;
        if (a.role === 'admin' && b.role !== 'admin') return -1;
        if (b.role === 'admin' && a.role !== 'admin') return 1;
        return a.name.localeCompare(b.name);
      });
  }, [teamUsers, presenceUsers, currentUser.email, memberSearch]);

  // Subscribe to messages & typing in activeRoomId
  React.useEffect(() => {
    setLoadingMsgs(true);
    setChatError('');

    const unsubMsgs = subscribeChatMessages(
      activeRoomId,
      (list) => {
        setMessages(list);
        setLoadingMsgs(false);
      },
      (err) => {
        setChatError(err.message);
        setLoadingMsgs(false);
      }
    );

    const unsubTyping = subscribeTypingIndicators(activeRoomId, currentUser.uid, (names) => {
      setTypingNames(names);
    });

    return () => {
      unsubMsgs();
      unsubTyping();
      setTypingIndicator(activeRoomId, currentUser, false);
    };
  }, [activeRoomId, currentUser]);

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typingNames.length]);

  const activeChannel = CHANNELS.find((c) => c.id === activeRoomId);
  const activeDirectContact = React.useMemo(() => {
    if (activeChannel) return null;
    return (
      directoryContacts.find(
        (c) => buildDirectRoomId(currentUser.email, c.email) === activeRoomId
      ) || null
    );
  }, [activeChannel, directoryContacts, currentUser.email, activeRoomId]);

  const isAnnouncementsRestricted =
    activeRoomId === 'notices' &&
    currentUser.role !== 'admin' &&
    currentUser.role !== 'supervisor';

  const handleDraftChange = (val: string) => {
    setDraft(val);
    setTypingIndicator(activeRoomId, currentUser, val.trim().length > 0);
    if (typingTimeoutRef.current) window.clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = window.setTimeout(() => {
      setTypingIndicator(activeRoomId, currentUser, false);
    }, 3000);
  };

  const handleSend = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    if (isAnnouncementsRestricted) return;
    const textToSend = (overrideText !== undefined ? overrideText : draft).trim();
    if (!textToSend && !attachedDevice) return;

    setSending(true);
    try {
      await sendChatMessage(activeRoomId, currentUser, {
        text: textToSend,
        deviceRef: attachedDevice || undefined,
        replyToText: replyingTo?.text,
        replyToSender: replyingTo?.sender,
      });

      const bodyPreview =
        textToSend ||
        (attachedDevice ? `Shared device ${attachedDevice.vehicleNumber || attachedDevice.imei}` : 'New message');

      void dispatchEdgeBackgroundPush({
        category: 'chat',
        title: activeDirectContact
          ? `Direct Message from ${currentUser.name}`
          : `${currentUser.name} · #${activeChannel?.name || 'Team General'}`,
        body: bodyPreview,
        tag: `chat-${activeRoomId}-${Date.now()}`,
        actorName: currentUser.name,
        targetEmail: activeDirectContact?.email,
        view: 'chat',
        roomId: activeRoomId,
      });

      if (overrideText === undefined) setDraft('');
      setAttachedDevice(null);
      setReplyingTo(null);
      setTypingIndicator(activeRoomId, currentUser, false);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to send message', 'err');
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const deviceMatches = React.useMemo(() => {
    const q = deviceQuery.trim().toLowerCase();
    const list = q
      ? records.filter((r) =>
          `${r.vehicleNumber} ${r.imei} ${r.customerName} ${r.mobileNumber} ${r.dealerName}`
            .toLowerCase()
            .includes(q)
        )
      : records;
    return list.slice(0, 8);
  }, [records, deviceQuery]);

  const onlineCount = directoryContacts.filter((c) => c.online).length + 1;

  return (
    <div className="relative flex h-[calc(100dvh-9.25rem)] min-h-[430px] overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs lg:h-[calc(100vh-7.5rem)] dark:border-slate-800 dark:bg-slate-900">
      {/* Left Conversation Directory */}
      <aside
        className={`${
          sidebarOpenMobile
            ? 'flex absolute inset-0 z-30 w-full bg-white dark:bg-slate-900'
            : 'hidden'
        } shrink-0 flex-col border-r border-slate-200 md:static md:flex md:w-72 md:bg-slate-50 dark:border-slate-800 dark:md:bg-slate-950`}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-sky-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
              Team Chat
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              {onlineCount} Online
            </span>
            <button
              type="button"
              onClick={() => setSidebarOpenMobile(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 md:hidden dark:hover:bg-slate-800"
              title="Back to chat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Find member or channel..."
              className="w-full rounded-xl border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-xs outline-none focus:border-sky-500 dark:border-slate-800 dark:bg-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-2.5 pb-4">
          {/* Channels */}
          <div>
            <div className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Channels
            </div>
            <div className="space-y-1">
              {CHANNELS.map((ch) => {
                const active = activeRoomId === ch.id;
                const meta = chatMeta[ch.id];
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setActiveRoomId(ch.id);
                      setSidebarOpenMobile(false);
                    }}
                    className={`flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs dark:bg-rose-600'
                        : 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900'
                    }`}
                  >
                    <span className="mt-0.5 shrink-0">{ch.icon}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">{ch.name}</div>
                      <div
                        className={`truncate text-[10px] ${
                          active ? 'text-slate-200' : 'text-slate-400'
                        }`}
                      >
                        {meta?.lastMessage || ch.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Direct Messages */}
          <div>
            <div className="mb-1.5 px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Direct Messages ({directoryContacts.length})
            </div>
            <div className="space-y-1">
              {directoryContacts.map((c) => {
                const dmId = buildDirectRoomId(currentUser.email, c.email);
                const active = activeRoomId === dmId;
                const meta = chatMeta[dmId];
                return (
                  <button
                    key={c.email}
                    type="button"
                    onClick={() => {
                      setActiveRoomId(dmId);
                      setSidebarOpenMobile(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left transition ${
                      active
                        ? 'bg-slate-900 text-white shadow-xs dark:bg-rose-600'
                        : 'text-slate-700 hover:bg-white dark:text-slate-300 dark:hover:bg-slate-900'
                    }`}
                  >
                    <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-200 text-xs font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      {c.name.charAt(0).toUpperCase()}
                      <span
                        className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                          c.online ? 'bg-emerald-500' : 'bg-slate-400'
                        }`}
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate text-xs font-semibold">{c.name}</span>
                        <span
                          className={`rounded px-1 py-0.5 text-[9px] font-bold uppercase ${
                            active
                              ? 'bg-white/20 text-white'
                              : c.role === 'admin'
                                ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300'
                                : 'bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                          }`}
                        >
                          {c.role}
                        </span>
                      </div>
                      <div
                        className={`truncate text-[10px] ${
                          active ? 'text-slate-200' : 'text-slate-400'
                        }`}
                      >
                        {meta?.lastMessage || (c.online ? 'Online now' : c.email)}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </aside>

      {/* Right Active Conversation */}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Room Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2.5 sm:px-4 sm:py-3 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpenMobile(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 md:hidden dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="Switch Channel or DM"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Chats</span>
            </button>

            {activeChannel ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-rose-600">
                  {activeChannel.icon}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-slate-900 dark:text-white">
                    {activeChannel.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {activeChannel.desc}
                  </div>
                </div>
              </div>
            ) : activeDirectContact ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-white dark:bg-rose-600">
                  {activeDirectContact.name.charAt(0).toUpperCase()}
                  <span
                    className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                      activeDirectContact.online ? 'bg-emerald-500' : 'bg-slate-400'
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-900 dark:text-white">
                      {activeDirectContact.name}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase ${ROLE_CHIP[activeDirectContact.role]}`}
                    >
                      {activeDirectContact.role}
                    </span>
                  </div>
                  <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                    {activeDirectContact.online
                      ? 'Online in real time'
                      : activeDirectContact.lastSeen
                        ? `Last seen ${formatChatTime(activeDirectContact.lastSeen)}`
                        : activeDirectContact.email}
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            {!isAnnouncementsRestricted && (
              <button
                type="button"
                onClick={() => setDevicePickerOpen((o) => !o)}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  devicePickerOpen
                    ? 'border-sky-500 bg-sky-50 text-sky-700 dark:border-sky-600 dark:bg-sky-950/50 dark:text-sky-300'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Cpu className="h-3.5 w-3.5 text-sky-500" />
                <span className="hidden sm:inline">Tag Device</span>
              </button>
            )}
          </div>
        </div>

        {chatError && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            <span className="flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              {chatError}
            </span>
            {currentUser.role === 'admin' && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(COMPLETE_RTDB_RULES);
                  onToast('Copied Realtime Database rules');
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 font-semibold text-rose-700 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-300"
              >
                <Copy className="h-3 w-3" /> Copy RTDB Rules
              </button>
            )}
          </div>
        )}

        {/* Message Feed */}
        <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8FAFC] p-4 dark:bg-slate-950/50">
          {loadingMsgs ? (
            <div className="space-y-3 py-6">
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className={`flex ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
                  <div className="skeleton-shimmer h-14 w-64 rounded-2xl" />
                </div>
              ))}
            </div>
          ) : messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center text-slate-400">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-xs dark:bg-slate-900">
                <MessageSquare className="h-5 w-5 text-sky-500" />
              </div>
              <p className="mt-3 text-xs font-semibold text-slate-600 dark:text-slate-300">
                No messages yet. Say hi or share a vehicle/IMEI update!
              </p>
            </div>
          ) : (
            messages.map((msg, idx) => {
              const isMe = msg.senderEmail.toLowerCase() === currentUser.email.toLowerCase();
              const canDeleteMsg = isMe || currentUser.role === 'admin';
              const prevMsg = idx > 0 ? messages[idx - 1] : null;
              const showDateChip =
                !prevMsg || formatDayLabel(prevMsg.createdAt) !== formatDayLabel(msg.createdAt);

              return (
                <React.Fragment key={msg.id}>
                  {showDateChip && (
                    <div className="my-2 flex justify-center">
                      <span className="rounded-full border border-slate-200 bg-white px-3 py-0.5 text-[10px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
                        {formatDayLabel(msg.createdAt)}
                      </span>
                    </div>
                  )}

                  <div className={`group flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                    <div className="mb-1 flex items-center gap-1.5 px-1">
                      <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {isMe ? 'You' : msg.senderName}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.2 text-[9px] font-bold uppercase ${ROLE_CHIP[msg.senderRole]}`}
                      >
                        {msg.senderRole}
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {formatChatTime(msg.createdAt)}
                      </span>
                    </div>

                    <div className={`flex max-w-[82%] items-center gap-1.5 ${isMe ? 'flex-row-reverse' : 'flex-row'}`}>
                      <div
                        className={`rounded-2xl px-3.5 py-2.5 text-xs shadow-2xs ${
                          isMe
                            ? 'rounded-tr-sm bg-slate-900 text-white dark:bg-rose-600'
                            : 'rounded-tl-sm border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                        }`}
                      >
                        {msg.replyToText && (
                          <div
                            className={`mb-2 rounded-lg border-l-2 px-2 py-1 text-[11px] ${
                              isMe
                                ? 'border-sky-400 bg-white/10 text-slate-200'
                                : 'border-sky-500 bg-slate-50 text-slate-500 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            <div className="font-semibold">{msg.replyToSender}</div>
                            <div className="line-clamp-1">{msg.replyToText}</div>
                          </div>
                        )}

                        <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>

                        {msg.deviceRef && (
                          <button
                            type="button"
                            onClick={() => onInspectDevice(msg.deviceRef!.id, msg.deviceRef!.imei)}
                            className={`mt-2 flex w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left transition ${
                              isMe
                                ? 'border-white/20 bg-white/10 hover:bg-white/20'
                                : 'border-slate-200 bg-slate-50 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-mono-num flex items-center gap-1.5 text-[11px] font-bold">
                                <Radio className="h-3 w-3 text-emerald-400" />
                                <span>{msg.deviceRef.vehicleNumber || 'Device'}</span>
                                <span>·</span>
                                <span>{msg.deviceRef.imei || 'No IMEI'}</span>
                              </div>
                              <div className="truncate text-[10px] opacity-80">
                                {[msg.deviceRef.customerName, msg.deviceRef.dealerName]
                                  .filter(Boolean)
                                  .join(' · ') || 'Click to inspect device'}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                              {msg.deviceRef.simStatus}
                            </span>
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-0.5 opacity-100 transition md:opacity-0 md:group-hover:opacity-100">
                        {!isAnnouncementsRestricted && (
                          <button
                            type="button"
                            onClick={() => setReplyingTo({ text: msg.text, sender: msg.senderName })}
                            title="Reply"
                            className="rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800"
                          >
                            <Reply className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDeleteMsg && (
                          <button
                            type="button"
                            onClick={() => void deleteChatMessage(activeRoomId, msg.id)}
                            title="Delete"
                            className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </React.Fragment>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Typing Indicator Bar */}
        {typingNames.length > 0 && (
          <div className="border-t border-slate-100 bg-white px-4 py-1 text-[11px] font-medium text-sky-600 dark:border-slate-800 dark:bg-slate-900 dark:text-sky-400">
            {typingNames.join(', ')} {typingNames.length === 1 ? 'is' : 'are'} typing...
          </div>
        )}

        {/* Inline Device Tag Search Picker */}
        {devicePickerOpen && (
          <div className="border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  autoFocus
                  value={deviceQuery}
                  onChange={(e) => setDeviceQuery(e.target.value)}
                  placeholder="Search vehicle no, IMEI, customer, or dealer to share..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pr-3 pl-8 text-xs outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
              <button
                type="button"
                onClick={() => setDevicePickerOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid max-h-36 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
              {deviceMatches.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    setAttachedDevice({
                      id: r.id,
                      imei: r.imei || '',
                      vehicleNumber: r.vehicleNumber || '',
                      customerName: r.customerName || '',
                      dealerName: r.dealerName || '',
                      simStatus: r.simStatus || 'Provisioned',
                    });
                    setDevicePickerOpen(false);
                    setDeviceQuery('');
                  }}
                  className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-left text-xs hover:border-sky-400 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800"
                >
                  <div className="min-w-0">
                    <div className="font-mono-num truncate font-semibold text-slate-900 dark:text-white">
                      {r.vehicleNumber || 'No Vehicle'} · {r.imei || 'Pending'}
                    </div>
                    <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                      {[r.customerName, r.dealerName].filter(Boolean).join(' · ') || 'Spare Stock'}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          {isAnnouncementsRestricted ? (
            <div className="flex items-center justify-center gap-2 rounded-xl bg-slate-50 py-2.5 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <Shield className="h-3.5 w-3.5" />
              <span>Announcements channel is read-only for staff. Switch to Team General or DMs to reply.</span>
            </div>
          ) : (
            <div className="space-y-2">
              {(replyingTo || attachedDevice) && (
                <div className="flex flex-wrap items-center gap-2">
                  {replyingTo && (
                    <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] dark:border-slate-700 dark:bg-slate-800">
                      <Reply className="h-3 w-3 text-sky-500" />
                      <span className="max-w-[200px] truncate text-slate-600 dark:text-slate-300">
                        Replying to <strong>{replyingTo.sender}</strong>: {replyingTo.text}
                      </span>
                      <button type="button" onClick={() => setReplyingTo(null)}>
                        <X className="h-3 w-3 text-slate-400" />
                      </button>
                    </div>
                  )}
                  {attachedDevice && (
                    <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-[11px] font-semibold text-sky-800 dark:border-sky-800 dark:bg-sky-950/60 dark:text-sky-300">
                      <Cpu className="h-3 w-3" />
                      <span className="font-mono-num">
                        {attachedDevice.vehicleNumber || attachedDevice.imei}
                      </span>
                      <button type="button" onClick={() => setAttachedDevice(null)}>
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Quick Reply Pills */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                {QUICK_REPLIES.map((qr) => (
                  <button
                    key={qr}
                    type="button"
                    onClick={() => void handleSend(undefined, qr)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {qr}
                  </button>
                ))}
              </div>

              <form onSubmit={handleSend} className="flex items-end gap-2">
                <textarea
                  rows={1}
                  value={draft}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={
                    activeDirectContact
                      ? `Message ${activeDirectContact.name}...`
                      : `Message #${activeChannel?.name || 'team'}...`
                  }
                  className="max-h-28 min-h-[40px] flex-1 resize-none rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="submit"
                  disabled={sending || (!draft.trim() && !attachedDevice)}
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-slate-900 px-4 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-rose-600 dark:hover:bg-rose-700"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
