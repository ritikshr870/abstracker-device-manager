import React from 'react';
import {
  UserPlus,
  Users,
  Shield,
  CheckCircle2,
  Ban,
  KeyRound,
  Trash2,
  Eye,
  EyeOff,
  RefreshCw,
  AlertCircle,
  Copy,
  Check,
  Pencil,
  X,
} from 'lucide-react';
import type { PortalUser, UserRole } from '../types/sim';
import { formatAuthError, isRootAdminEmail } from '../lib/firebase';
import {
  createTeamUser,
  deleteTeamUser,
  sendTeamPasswordReset,
  updateTeamUser,
} from '../services/firestorePortalService';

interface TeamUsersViewProps {
  users: PortalUser[];
  currentUser: PortalUser;
  onToast: (msg: string, tone?: 'ok' | 'err') => void;
}

const ROLE_LABELS: Record<UserRole, { label: string; style: string }> = {
  admin: {
    label: 'Admin',
    style: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300',
  },
  supervisor: {
    label: 'Supervisor',
    style: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-900 dark:bg-indigo-950/60 dark:text-indigo-300',
  },
  employee: {
    label: 'Employee',
    style: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-900 dark:bg-sky-950/60 dark:text-sky-300',
  },
  viewer: {
    label: 'Viewer',
    style: 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#$';
  let pass = '';
  for (let i = 0; i < 10; i++) {
    pass += chars[Math.floor(Math.random() * chars.length)];
  }
  return pass;
}

export const TeamUsersView: React.FC<TeamUsersViewProps> = ({ users, currentUser, onToast }) => {
  const [name, setName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [role, setRole] = React.useState<UserRole>('employee');
  const [department, setDepartment] = React.useState('');
  const [showPass, setShowPass] = React.useState(false);

  const [creating, setCreating] = React.useState(false);
  const [formError, setFormError] = React.useState('');
  const [busyUid, setBusyUid] = React.useState<string | null>(null);
  const [copiedCreds, setCopiedCreds] = React.useState('');

  // Delete Confirmation State
  const [confirmRemoveUser, setConfirmRemoveUser] = React.useState<PortalUser | null>(null);
  const [userSearch, setUserSearch] = React.useState('');

  // Edit User Profile Modal
  const [editingUser, setEditingUser] = React.useState<PortalUser | null>(null);
  const [editName, setEditName] = React.useState('');
  const [editPhone, setEditPhone] = React.useState('');
  const [editDept, setEditDept] = React.useState('');
  const [editRole, setEditRole] = React.useState<UserRole>('employee');
  const [editBusy, setEditBusy] = React.useState(false);

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreating(true);
    try {
      const created = await createTeamUser(
        { name, email, password, phone, role, department },
        currentUser
      );
      setCopiedCreds(`Email: ${created.email} | Password: ${password}`);
      onToast(`Created ${created.role} account for ${created.email}`);
      setName('');
      setEmail('');
      setPassword('');
      setPhone('');
      setDepartment('');
      setRole('employee');
    } catch (err) {
      setFormError(formatAuthError(err));
    } finally {
      setCreating(false);
    }
  };

  const openEditUser = (u: PortalUser) => {
    setEditingUser(u);
    setEditName(u.name || '');
    setEditPhone(u.phone || '');
    setEditDept(u.department || '');
    setEditRole(u.role);
  };

  const handleSaveEditUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    setEditBusy(true);
    try {
      const isRoot = isRootAdminEmail(editingUser.email);
      await updateTeamUser(
        editingUser,
        {
          name: editName.trim() || editingUser.name,
          phone: editPhone.trim(),
          department: editDept.trim(),
          role: isRoot ? 'admin' : editRole,
        },
        currentUser
      );
      onToast(`Updated user ${editName.trim() || editingUser.email}`);
      setEditingUser(null);
    } catch (err) {
      onToast(formatAuthError(err), 'err');
    } finally {
      setEditBusy(false);
    }
  };

  const handleRoleChange = async (target: PortalUser, nextRole: UserRole) => {
    setBusyUid(target.uid);
    try {
      await updateTeamUser(target, { role: nextRole }, currentUser);
      onToast(`Updated ${target.name} to ${ROLE_LABELS[nextRole].label}`);
    } catch (err) {
      onToast(formatAuthError(err), 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleToggleActive = async (target: PortalUser) => {
    setBusyUid(target.uid);
    try {
      await updateTeamUser(target, { active: !target.active }, currentUser);
      onToast(`${target.name} ${target.active ? 'disabled' : 'enabled'}`);
    } catch (err) {
      onToast(formatAuthError(err), 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleResetPass = async (target: PortalUser) => {
    setBusyUid(target.uid);
    try {
      await sendTeamPasswordReset(target.email);
      onToast(`Password reset email sent to ${target.email}`);
    } catch (err) {
      onToast(formatAuthError(err), 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const handleDelete = async (target: PortalUser) => {
    setBusyUid(target.uid);
    try {
      await deleteTeamUser(target, currentUser);
      onToast(`Removed ${target.email}`);
      setConfirmRemoveUser(null);
    } catch (err) {
      onToast(formatAuthError(err), 'err');
    } finally {
      setBusyUid(null);
    }
  };

  const mergedUsers = React.useMemo(() => {
    const map = new Map<string, PortalUser>();
    if (currentUser?.uid) map.set(currentUser.uid, currentUser);
    for (const u of users) {
      map.set(u.uid, u);
    }
    const q = userSearch.trim().toLowerCase();
    return Array.from(map.values()).filter((u) => {
      if (!q) return true;
      return `${u.name} ${u.email} ${u.phone || ''} ${u.department || ''} ${u.role}`.toLowerCase().includes(q);
    });
  }, [users, currentUser, userSearch]);

  const copyText = (text: string) => {
    navigator.clipboard.writeText(text);
    onToast('Credentials copied');
  };

  const activeCount = users.filter((u) => u.active).length;
  const adminCount = users.filter((u) => u.role === 'admin').length;
  const employeeCount = users.filter((u) => u.role !== 'admin').length;

  return (
    <div className="space-y-4">
      {/* Compact Stats Row */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Total Accounts</span>
            <Users className="h-4 w-4 text-slate-500" />
          </div>
          <div className="font-mono-num mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900 dark:text-white">{users.length}</span>
            <span className="text-xs text-slate-500 dark:text-slate-400">{activeCount} active</span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Administrators</span>
            <Shield className="h-4 w-4 text-rose-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {adminCount}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
            <span>Staff Accounts</span>
            <UserPlus className="h-4 w-4 text-sky-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-white">
            {employeeCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Create User Form */}
        <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-4">
          <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3 dark:border-slate-800">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-rose-600">
              <UserPlus className="h-4 w-4" />
            </span>
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Create User</h2>
          </div>

          {formError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {copiedCreds && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300">
              <div className="flex items-center justify-between font-semibold">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" /> User Created
                </span>
                <button
                  type="button"
                  onClick={() => copyText(copiedCreds)}
                  className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 shadow-2xs dark:bg-slate-800 dark:text-emerald-300"
                >
                  <Copy className="h-3 w-3" /> Copy
                </button>
              </div>
              <p className="font-mono-num mt-1 break-all text-[11px]">{copiedCreds}</p>
            </div>
          )}

          <form onSubmit={handleCreateUser} className="mt-4 space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Full Name *
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Rahul Kumar"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Email *
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="user@abstracker.in"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password *
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setPassword(generateStrongPassword());
                    setShowPass(true);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400"
                >
                  <RefreshCw className="h-3 w-3" /> Generate
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Min 6 characters"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pr-9 pl-3 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((s) => !s)}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Role
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                >
                  <option value="employee">Employee</option>
                  <option value="supervisor">Supervisor</option>
                  <option value="viewer">Viewer</option>
                  <option value="admin">Admin</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Phone
                </label>
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Mobile"
                  className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Branch / Area
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="Patna, Support Desk"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <button
              type="submit"
              disabled={creating}
              className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600 dark:hover:bg-rose-700"
            >
              {creating ? 'Creating...' : 'Create User'}
            </button>
          </form>
        </div>

        {/* Users Directory */}
        <div className="rounded-2xl border border-slate-200/90 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">
              Team Directory ({mergedUsers.length})
            </h2>
            <input
              type="text"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              placeholder="Search user name, email, role..."
              className="w-56 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs outline-none focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Mobile User Cards */}
          <div className="divide-y divide-slate-100 md:hidden dark:divide-slate-800/80">
            {mergedUsers.map((u) => {
              const isRoot = isRootAdminEmail(u.email);
              const isSelf = u.uid === currentUser.uid;
              const busy = busyUid === u.uid;
              return (
                <div key={`mu-${u.uid}`} className="space-y-2 p-4 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-bold text-slate-900 dark:text-white">{u.name}</span>
                        {isRoot && (
                          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-rose-600">
                            Root
                          </span>
                        )}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400">{u.email}</div>
                    </div>
                    <span className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${ROLE_LABELS[u.role].style}`}>
                      {ROLE_LABELS[u.role].label}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className={`text-[11px] font-semibold ${u.active ? 'text-emerald-600' : 'text-rose-600'}`}>
                      {u.active ? '● Active' : '○ Disabled'}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => openEditUser(u)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200"
                      >
                        Edit
                      </button>
                      {!isRoot && !isSelf && (
                        <>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleActive(u)}
                            className="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-amber-700 dark:border-slate-700 dark:text-amber-300"
                          >
                            {u.active ? 'Disable' : 'Enable'}
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => setConfirmRemoveUser(u)}
                            className="rounded-lg border border-rose-200 p-1.5 text-rose-600 dark:border-rose-900"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="table-scroll-area hidden overflow-x-auto md:block">
            <table className="w-full min-w-[680px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                  <th className="px-4 py-3">User &amp; Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Last Active</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {mergedUsers.map((u) => {
                  const isRoot = isRootAdminEmail(u.email);
                  const isSelf = u.uid === currentUser.uid;
                  const busy = busyUid === u.uid;
                  return (
                    <tr key={u.uid} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">{u.name}</span>
                          {isRoot && (
                            <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white dark:bg-rose-600">
                              Root
                            </span>
                          )}
                          {isSelf && (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                              You
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-slate-500 dark:text-slate-400">{u.email}</div>
                        {(u.phone || u.department) && (
                          <div className="mt-0.5 text-[11px] text-slate-400">
                            {[u.phone, u.department].filter(Boolean).join(' · ')}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {isRoot ? (
                          <span
                            className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-semibold ${ROLE_LABELS.admin.style}`}
                          >
                            Admin
                          </span>
                        ) : (
                          <select
                            disabled={busy}
                            value={u.role}
                            onChange={(e) => void handleRoleChange(u, e.target.value as UserRole)}
                            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                          >
                            <option value="employee">Employee</option>
                            <option value="supervisor">Supervisor</option>
                            <option value="viewer">Viewer</option>
                            <option value="admin">Admin</option>
                          </select>
                        )}
                      </td>

                      <td className="px-4 py-3">
                        {u.active ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300">
                            <Check className="h-3 w-3" /> Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300">
                            <Ban className="h-3 w-3" /> Disabled
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                        {u.lastLoginAt
                          ? new Date(u.lastLoginAt).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '—'}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => openEditUser(u)}
                            title="Edit user details"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleResetPass(u)}
                            title="Send password reset link"
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                          </button>

                          {!isRoot && !isSelf && (
                            <>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => void handleToggleActive(u)}
                                className={`rounded-md px-2 py-1 text-[11px] font-semibold ${
                                  u.active
                                    ? 'text-amber-700 hover:bg-amber-50 dark:text-amber-300'
                                    : 'text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300'
                                }`}
                              >
                                {u.active ? 'Disable' : 'Enable'}
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setConfirmRemoveUser(u)}
                                title="Delete user"
                                className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Edit User Modal */}
      {editingUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setEditingUser(null)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">Edit User</h3>
              <button
                type="button"
                onClick={() => setEditingUser(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEditUser} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Phone
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="font-mono-num w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Role
                  </label>
                  <select
                    disabled={isRootAdminEmail(editingUser.email)}
                    value={editRole}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-2 text-sm font-semibold outline-none focus:border-sky-500 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                  >
                    <option value="employee">Employee</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="viewer">Viewer</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Branch / Area
                </label>
                <input
                  type="text"
                  value={editDept}
                  onChange={(e) => setEditDept(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editBusy}
                  className="rounded-xl bg-slate-900 px-5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 dark:bg-rose-600"
                >
                  {editBusy ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete User Confirmation */}
      {confirmRemoveUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setConfirmRemoveUser(null)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl dark:border-slate-800 dark:bg-slate-900"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Delete User</h3>
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400">
              Remove portal access for <strong>{confirmRemoveUser.name}</strong> ({confirmRemoveUser.email})?
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRemoveUser(null)}
                className="rounded-xl border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyUid === confirmRemoveUser.uid}
                onClick={() => void handleDelete(confirmRemoveUser)}
                className="rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busyUid === confirmRemoveUser.uid ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
