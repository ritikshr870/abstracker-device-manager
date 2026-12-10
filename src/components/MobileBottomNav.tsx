import React from 'react';
import {
  Cpu,
  UserCheck,
  MessageSquare,
  Store,
  LayoutGrid,
  X,
  BookOpen,
  BarChart3,
  FileBarChart2,
  Activity,
  Users,
  FileSpreadsheet,
  Bell,
  Sun,
  Moon,
  LogOut,
} from 'lucide-react';
import type { ActiveView } from '../types/sim';

interface MobileBottomNavProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  onlineCount: number;
  unreadChatCount: number;
  isAdmin: boolean;
  isLimitedWorker: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  pushEnabled: boolean;
  onEnablePush: () => void;
  onSignOut: () => void;
  userName: string;
  userRole: string;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeView,
  onSelectView,
  onlineCount,
  unreadChatCount,
  isAdmin,
  isLimitedWorker,
  darkMode,
  onToggleDarkMode,
  pushEnabled,
  onEnablePush,
  onSignOut,
  userName,
  userRole,
}) => {
  const [moreOpen, setMoreOpen] = React.useState(false);

  const primaryTabs: { id: ActiveView; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'devices', label: 'Devices', icon: <Cpu className="h-5 w-5" /> },
    { id: 'customers', label: 'Users', icon: <UserCheck className="h-5 w-5" /> },
    {
      id: 'chat',
      label: 'Chat',
      icon: <MessageSquare className="h-5 w-5" />,
      badge: unreadChatCount > 0 ? unreadChatCount : undefined,
    },
    { id: 'dealers', label: 'Dealers', icon: <Store className="h-5 w-5" /> },
  ];

  const moreItems: {
    id: ActiveView;
    label: string;
    icon: React.ReactNode;
    show: boolean;
  }[] = [
    { id: 'ledger', label: 'Ledger & Accounts', icon: <BookOpen className="h-5 w-5 text-sky-500" />, show: !isLimitedWorker },
    { id: 'analytics', label: 'Analytics', icon: <BarChart3 className="h-5 w-5 text-indigo-500" />, show: !isLimitedWorker },
    { id: 'reports', label: 'Daily Reports', icon: <FileBarChart2 className="h-5 w-5 text-emerald-500" />, show: !isLimitedWorker },
    { id: 'logs', label: isLimitedWorker ? 'My Activity Logs' : 'Activity Logs', icon: <Activity className="h-5 w-5 text-amber-500" />, show: true },
    { id: 'users', label: 'Team & Users', icon: <Users className="h-5 w-5 text-rose-500" />, show: isAdmin },
    { id: 'import-export', label: 'Import / Export', icon: <FileSpreadsheet className="h-5 w-5 text-teal-500" />, show: !isLimitedWorker },
  ];

  const isMoreActive = ['ledger', 'analytics', 'reports', 'logs', 'users', 'import-export'].includes(activeView);

  return (
    <>
      {/* Mobile More Bottom Sheet */}
      {moreOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/50 backdrop-blur-[2px] lg:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="pb-safe rounded-t-3xl border-t border-slate-200 bg-white px-4 pt-3 pb-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-700" />

            <div className="mb-3 flex items-center justify-between px-1">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-xs font-bold text-white dark:bg-rose-600">
                  {userName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">{userName}</div>
                  <div className="text-[10px] font-bold uppercase text-slate-500">{userRole}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {moreItems
                .filter((i) => i.show)
                .map((item) => {
                  const active = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectView(item.id);
                        setMoreOpen(false);
                      }}
                      className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left text-xs font-semibold transition ${
                        active
                          ? 'border-slate-900 bg-slate-900 text-white dark:border-rose-500 dark:bg-rose-600'
                          : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-800/70 dark:text-slate-200'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
            </div>

            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  onEnablePush();
                }}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[11px] font-semibold ${
                  pushEnabled
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Bell className="h-3.5 w-3.5" />
                <span>{pushEnabled ? 'Alerts On' : 'Enable Alerts'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleDarkMode}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2 py-2.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{darkMode ? 'Light' : 'Dark'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onSignOut();
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-2 py-2.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Fixed Bottom Tab Bar */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-slate-200/90 bg-white/95 pt-1.5 backdrop-blur-md lg:hidden dark:border-slate-800 dark:bg-slate-900/95">
        {primaryTabs.map((tab) => {
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                onSelectView(tab.id);
                setMoreOpen(false);
              }}
              className={`relative flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition ${
                active
                  ? 'text-rose-600 dark:text-rose-400'
                  : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
              }`}
            >
              <div className="relative">
                {tab.icon}
                {tab.id === 'chat' && (
                  <span
                    className={`absolute -top-0.5 -right-1 h-2 w-2 rounded-full ring-2 ring-white dark:ring-slate-900 ${
                      onlineCount > 1 ? 'bg-emerald-500' : 'bg-sky-500'
                    }`}
                  />
                )}
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span className="font-mono-num absolute -top-1.5 -right-2.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold text-white">
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
              </div>
              <span>{tab.label}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen((o) => !o)}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 text-[10px] font-semibold transition ${
            moreOpen || isMoreActive
              ? 'text-rose-600 dark:text-rose-400'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
          }`}
        >
          <LayoutGrid className="h-5 w-5" />
          <span>Menu</span>
        </button>
      </nav>
    </>
  );
};
