import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Users,
  AlertCircle,
  RotateCcw,
  Loader2,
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
  const isInitialLoading = loading && users.length === 0;

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 sm:p-6 space-y-5 max-w-[1360px] w-full mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#dce4d8] bg-[#edf2e9] text-[#315b47]">
            <Users className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#718071]">
              Account administration One
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#24372d]">
              Access approvals
            </h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#68746d]">
              Verify staff accounts and assign the right level of access. Internal SOPs remain restricted until approval.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadUsers()}
          disabled={loading}
          className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-[#dfe3d9] bg-[#fffefa] px-3.5 py-2.5 text-xs font-semibold text-[#405447] shadow-sm transition-colors hover:bg-[#f4f5ef] disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{loading && users.length > 0 ? 'Refreshing…' : 'Refresh list'}</span>
        </button>
      </header>

      {error && (
        <div role="alert" className="flex items-center gap-2.5 rounded-lg border border-[#efd2cc] bg-[#fff5f2] p-3.5 text-sm text-[#8d3f32]">
          <AlertCircle className="h-4 w-4 shrink-0 text-[#b44f3d]" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <section aria-label="Account overview" className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-[#e5e5dc] bg-[#fffefa] p-4 shadow-[0_1px_2px_rgba(35,52,40,0.03)]">
          <div className="text-xs font-medium text-[#748076]">Registered accounts</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-[#24372d]">
            {isInitialLoading ? '—' : users.length}
          </div>
          <div className="mt-1 text-xs text-[#879087]">Accounts on file</div>
        </div>
        <div className="rounded-xl border border-[#e9dfc9] bg-[#fffdf7] p-4 shadow-[0_1px_2px_rgba(35,52,40,0.03)]">
          <div className="text-xs font-medium text-[#82714d]">Awaiting review</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-[#986c25]">
            {isInitialLoading ? '—' : pendingCount}
          </div>
          <div className="mt-1 text-xs text-[#93876f]">Require a decision</div>
        </div>
        <div className="rounded-xl border border-[#dce5d8] bg-[#fbfdf9] p-4 shadow-[0_1px_2px_rgba(35,52,40,0.03)]">
          <div className="text-xs font-medium text-[#617565]">Approved staff</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-[#315b47]">
            {isInitialLoading ? '—' : approvedCount}
          </div>
          <div className="mt-1 text-xs text-[#829084]">Access currently enabled</div>
        </div>
        <div className="rounded-xl border border-[#e5e5dc] bg-[#fffefa] p-4 shadow-[0_1px_2px_rgba(35,52,40,0.03)]">
          <div className="text-xs font-medium text-[#748076]">Declined requests</div>
          <div className="mt-2 text-2xl font-semibold tabular-nums tracking-tight text-[#5b655e]">
            {isInitialLoading ? '—' : rejectedCount}
          </div>
          <div className="mt-1 text-xs text-[#879087]">Access not granted</div>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-[#e3e4db] bg-[#fffefa] shadow-[0_2px_8px_rgba(35,52,40,0.035)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e9e9e1] px-5 py-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-[#26382e]">
              Staff access
            </h2>
            <p className="mt-0.5 text-xs text-[#7a857c]">
              Review requests, confirm identity, and manage assigned roles.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {pendingCount > 0 && !isInitialLoading && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#eadcbf] bg-[#fff9eb] px-2.5 py-1 text-[11px] font-semibold text-[#8f6828]">
                <Clock className="h-3 w-3" aria-hidden="true" />
                {pendingCount} to review
              </span>
            )}
            <span className="text-xs tabular-nums text-[#7a857c]">
              {isInitialLoading ? 'Loading…' : `${users.length} ${users.length === 1 ? 'account' : 'accounts'}`}
            </span>
          </div>
        </div>

        {isInitialLoading ? (
          <div role="status" className="flex min-h-52 flex-col items-center justify-center gap-3 px-6 py-10 text-sm text-[#718071]">
            <Loader2 className="h-5 w-5 animate-spin text-[#52725b]" aria-hidden="true" />
            <span>Loading staff accounts…</span>
          </div>
        ) : error && users.length === 0 ? (
          <div className="flex min-h-52 flex-col items-center justify-center px-6 py-10 text-center">
            <p className="text-sm font-medium text-[#344a3a]">Account list unavailable</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-[#7a857c]">
              We couldn’t load the staff accounts. Check your connection and try again.
            </p>
            <button
              type="button"
              onClick={() => void loadUsers()}
              disabled={loading}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-[#dfe3d9] bg-white px-3 py-2 text-xs font-semibold text-[#405447] transition-colors hover:bg-[#f4f5ef] disabled:opacity-60"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Try again
            </button>
          </div>
        ) : users.length === 0 ? (
          <div className="flex min-h-52 flex-col items-center justify-center px-6 py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[#f0f2eb] text-[#617565]">
              <Users className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-medium text-[#344a3a]">No staff accounts yet</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-[#7a857c]">
              New sign-ups will appear here after their email address has been verified.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1080px] border-collapse text-left">
              <thead>
                <tr className="border-b border-[#e9e9e1] bg-[#f7f7f1] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#78837a]">
                  <th scope="col" className="px-5 py-3">Staff member</th>
                  <th scope="col" className="px-4 py-3">Organization</th>
                  <th scope="col" className="px-4 py-3">Email status</th>
                  <th scope="col" className="px-4 py-3">Requested / active role</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3">Assign role</th>
                  <th scope="col" className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#eeeee8] text-xs">
                {users.map((u) => {
                  const isSelf = u.id === currentAdminId;
                  const isBusy = busyUserId === u.id;
                  const draftRole = roleDrafts[u.id] ?? u.requestedRole;
                  const initials = u.name
                    .trim()
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join('')
                    .toUpperCase();
                  return (
                    <tr key={u.id} className="transition-colors hover:bg-[#f8f8f3]">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#e1e6dc] bg-[#f0f3ec] text-[11px] font-semibold text-[#49644f]">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-[#26382e]">
                              {u.name}
                              {isSelf && (
                                <span className="ml-1.5 rounded bg-[#eef1e9] px-1.5 py-0.5 text-[10px] font-medium text-[#617565]">
                                  You
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 max-w-[230px] truncate text-[11px] text-[#7c877e]" title={u.email}>
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5 text-[#47584d]">
                        {u.orgName}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        {u.emailVerified ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf4eb] px-2 py-1 font-medium text-[#386247]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fbf3e3] px-2 py-1 font-medium text-[#8b6829]">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Unverified
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="font-medium text-[#344a3a]">
                          {u.requestedRole}
                        </div>
                        <div className="mt-0.5 text-[11px] text-[#828b83]">
                          Active: {u.approvedRole ?? '—'}
                        </div>
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
                        {u.roleStatus === 'approved' ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#edf4eb] px-2 py-1 font-medium text-[#386247]">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Approved
                          </span>
                        ) : u.roleStatus === 'rejected' ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fbefec] px-2 py-1 font-medium text-[#9b4a3c]">
                            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                            Declined
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#fbf3e3] px-2 py-1 font-medium text-[#8b6829]">
                            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                            Pending
                          </span>
                        )}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3.5">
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
                          className="rounded-lg border border-[#dfe3d9] bg-[#f8f8f3] px-2.5 py-1.5 text-xs text-[#344a3a] transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#52725b]/30 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        {isSelf ? (
                          <span className="text-[11px] font-medium text-[#859087]">
                            Your account
                          </span>
                        ) : (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleDecision(u.id, 'approve')}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-[#315b47] px-2.5 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#244635] disabled:cursor-wait disabled:opacity-55"
                            >
                              {isBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              )}
                              {isBusy
                                ? 'Saving…'
                                : u.roleStatus === 'approved'
                                  ? 'Update role'
                                  : 'Approve'}
                            </button>

                            {u.roleStatus !== 'rejected' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecision(u.id, 'reject')}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#ead8d3] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#914d40] transition-colors hover:bg-[#fbf3f0] disabled:cursor-wait disabled:opacity-50"
                              >
                                <XCircle className="h-3 w-3" aria-hidden="true" />
                                Decline
                              </button>
                            )}

                            {u.roleStatus === 'approved' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleDecision(u.id, 'revoke')}
                                aria-label={`Reset ${u.name}'s approval to pending`}
                                title="Reset approval to pending"
                                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[#dfe3d9] bg-white text-[#66736b] transition-colors hover:bg-[#f4f5ef] disabled:cursor-wait disabled:opacity-50"
                              >
                                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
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
