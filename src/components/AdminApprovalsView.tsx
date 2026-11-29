import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Users,
  AlertCircle,
  RotateCcw,
} from 'lucide-react';
import type { UserProfile, UserRole } from '../types/rag';

interface AdminApprovalsViewProps {
  authToken: string;
  currentAdminId: string;
  onApprovalsChanged: () => void;
}

const ASSIGNABLE_ROLES: UserRole[] = ['Clinician', 'HR', 'Intern', 'Admin'];

export const AdminApprovalsView: React.FC<AdminApprovalsViewProps> = ({
  authToken,
  currentAdminId,
  onApprovalsChanged,
}) => {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roleDrafts, setRoleDrafts] = useState<Record<string, UserRole>>({});
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await fetch('/api/admin/users', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Failed to load staff accounts.');
      }
      const fetched: UserProfile[] = data.users ?? [];
      setUsers(fetched);
      setRoleDrafts((prev) => {
        const next = { ...prev };
        for (const u of fetched) {
          if (!next[u.id]) {
            next[u.id] = u.approvedRole ?? u.requestedRole;
          }
        }
        return next;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch users.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  const handleDecision = async (
    targetUserId: string,
    decision: 'approve' | 'reject' | 'revoke'
  ) => {
    setBusyUserId(targetUserId);
    setError(null);
    try {
      const resp = await fetch(`/api/admin/users/${targetUserId}/decision`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          decision,
          assignedRole:
            decision === 'approve' ? roleDrafts[targetUserId] : undefined,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not update user role.');
      }
      await loadUsers();
      onApprovalsChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusyUserId(null);
    }
  };

  const pendingCount = users.filter((u) => u.roleStatus === 'pending').length;
  const approvedCount = users.filter((u) => u.roleStatus === 'approved').length;
  const rejectedCount = users.filter((u) => u.roleStatus === 'rejected').length;

  return (
    <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-[1360px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            Staff Role Approvals & Access Control
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Review new sign-ups and confirm whether each user is granted their requested organization role. Users cannot retrieve internal SOP documents until approved.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh List</span>
        </button>
      </div>

      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2.5 text-xs text-red-800">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Summary KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">Registered Accounts</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 mt-1">
            {users.length}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">All tenant staff</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Pending Confirmation</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-amber-700 mt-1">
            {pendingCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Awaiting Admin review</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Approved Staff</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-emerald-700 mt-1">
            {approvedCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Active RBAC access</div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">Declined Requests</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-700 mt-1">
            {rejectedCount}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">Blocked from SOPs</div>
        </div>
      </section>

      {/* Users Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">
              Account Role Approval Queue
            </h2>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500">
            {users.length} account{users.length === 1 ? '' : 's'}
          </span>
        </div>

        {users.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No registered staff accounts yet. When new users sign up and verify their email, their role requests will appear here for your confirmation.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 px-5">User & Email</th>
                  <th className="py-2.5 px-4">Organization</th>
                  <th className="py-2.5 px-4">Email Verified</th>
                  <th className="py-2.5 px-4">Requested / Active Role</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4">Grant Role</th>
                  <th className="py-2.5 px-5 text-right">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {users.map((u) => {
                  const isSelf = u.id === currentAdminId;
                  const isBusy = busyUserId === u.id;
                  const draftRole = roleDrafts[u.id] ?? u.requestedRole;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-5">
                        <div className="font-medium text-slate-900">
                          {u.name}
                          {isSelf && (
                            <span className="ml-1.5 text-[11px] font-mono text-blue-700">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          {u.email}
                        </div>
                      </td>

                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                        {u.orgName}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {u.emailVerified ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Unverified
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 font-mono whitespace-nowrap">
                        <div className="text-slate-900">
                          Req: {u.requestedRole}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Active: {u.approvedRole ?? 'None'}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        {u.roleStatus === 'approved' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            Approved
                          </span>
                        ) : u.roleStatus === 'rejected' ? (
                          <span className="inline-flex items-center gap-1 text-red-700 font-medium">
                            <XCircle className="w-3.5 h-3.5" />
                            Declined
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-medium">
                            <Clock className="w-3.5 h-3.5" />
                            Pending
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <select
                          aria-label={`Assign role for ${u.name}`}
                          disabled={isSelf || isBusy}
                          value={draftRole}
                          onChange={(e) =>
                            setRoleDrafts((prev) => ({
                              ...prev,
                              [u.id]: e.target.value as UserRole,
                            }))
                          }
                          className="px-2.5 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-50"
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-3 px-5 text-right whitespace-nowrap">
                        {isSelf ? (
                          <span className="text-[11px] font-mono text-slate-400">
                            Active Admin
                          </span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDecision(u.id, 'approve')}
                              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-white bg-emerald-700 rounded hover:bg-emerald-800 disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              <span>
                                {u.roleStatus === 'approved' ? 'Update Role' : 'Approve'}
                              </span>
                            </button>

                            {u.roleStatus !== 'rejected' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecision(u.id, 'reject')}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-red-700 bg-white border border-red-200 rounded hover:bg-red-50 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <XCircle className="w-3 h-3" />
                                <span>Decline</span>
                              </button>
                            )}

                            {u.roleStatus === 'approved' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecision(u.id, 'revoke')}
                                title="Reset to pending"
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 bg-white border border-slate-200 rounded hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Revoke</span>
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
