import React, { useState } from 'react';
import {
  BadgeCheck,
  CalendarDays,
  Building2,
  CheckCircle2,
  Clock,
  LockKeyhole,
  Mail,
  ShieldCheck,
  UserRoundCog,
  RefreshCw,
  AlertCircle,
  XCircle,
} from 'lucide-react';
import type { Organization, UserProfile, UserRole } from '../types/rag';

interface ProfileViewProps {
  user: UserProfile;
  organizations: Organization[];
  authToken: string;
  onUserUpdated: (user: UserProfile) => void;
  onRefreshStatus: () => void;
  refreshing?: boolean;
}

const ALL_ROLES: UserRole[] = ['Clinician', 'HR', 'Intern', 'Admin'];

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  organizations,
  authToken,
  onUserUpdated,
  onRefreshStatus,
  refreshing,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>(user.requestedRole);
  const [selectedOrgId, setSelectedOrgId] = useState<string>(user.orgId);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRequestRole = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      const resp = await fetch('/api/auth/request-role', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          requestedRole: selectedRole,
          orgId: selectedOrgId,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data.error || 'Could not update role request.');
      }
      if (data.user) {
        onUserUpdated(data.user);
        setMessage(
          `Role request updated to ${data.user.requestedRole} (${data.user.orgName}). An Administrator must confirm this role before it takes effect.`
        );
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-4 py-5 sm:p-6">
      <div className="mx-auto w-full max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#718071]">
            Account settings
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-[#24372d]">
            Profile
          </h1>
          <p className="mt-1 text-sm leading-6 text-[#68746d]">
            Manage your identity and access permissions.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshStatus}
          disabled={refreshing}
          className="inline-flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg border border-[#dfe4dc] bg-[#fffefa] px-3.5 py-2.5 text-xs font-semibold text-[#405447] shadow-sm transition-all hover:border-[#cfd7cf] hover:bg-[#f7f8f3] disabled:cursor-wait disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh status'}</span>
        </button>
      </header>

      <section className="overflow-hidden rounded-2xl border border-[#e2e6df] bg-[#fffefa] shadow-[0_8px_24px_rgba(35,52,40,0.055)]">
        <div className="relative h-32 overflow-hidden bg-[#dfe8df] sm:h-40">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_18%_30%,rgba(255,255,255,0.75),transparent_18%),radial-gradient(circle_at_78%_20%,rgba(255,255,255,0.45),transparent_22%),linear-gradient(135deg,#b9cbb9_0%,#dce4d5_48%,#b8c5af_100%)]" />
          <div className="absolute -bottom-14 -right-10 h-44 w-44 rounded-full border border-white/40 bg-white/10" />
          <div className="absolute bottom-5 right-7 hidden h-16 w-16 rounded-full border border-white/50 sm:block" />
        </div>

        <div className="px-5 pb-5 sm:px-7">
          <div className="-mt-10 flex flex-col gap-4 sm:-mt-12 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex items-end gap-4">
              <div className="grid h-20 w-20 shrink-0 place-items-center rounded-2xl border-4 border-[#fffefa] bg-[#315b47] text-xl font-bold text-white shadow-[0_8px_20px_rgba(49,91,71,0.18)] sm:h-24 sm:w-24 sm:text-2xl">
                {user.name
                  .split(' ')
                  .map((part) => part[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div className="pb-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-tight text-[#24372d] sm:text-2xl">
                    {user.name}
                  </h2>
                  {user.emailVerified && (
                    <BadgeCheck className="h-5 w-5 fill-[#52775f] text-white" aria-label="Verified account" />
                  )}
                </div>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-[#6e7971]">
                  <Mail className="h-3.5 w-3.5" />
                  {user.email}
                </p>
              </div>
            </div>

            <div className="pb-1 sm:pb-2">
              {user.roleStatus === 'approved' && user.approvedRole ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#cfe0d1] bg-[#edf6ef] px-3 py-1.5 text-xs font-semibold text-[#315b47]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Approved · {user.approvedRole}
                </span>
              ) : user.roleStatus === 'rejected' ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#efd2cc] bg-[#fff5f2] px-3 py-1.5 text-xs font-semibold text-[#974735]">
                  <XCircle className="h-3.5 w-3.5" />
                  Request declined
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#eadcbf] bg-[#fff9eb] px-3 py-1.5 text-xs font-semibold text-[#8f6828]">
                  <Clock className="h-3.5 w-3.5" />
                  Pending approval
                </span>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          <section className="rounded-2xl border border-[#e2e6df] bg-[#fffefa] shadow-[0_2px_8px_rgba(35,52,40,0.035)]">
            <div className="border-b border-[#e9eae3] px-5 py-4 sm:px-6">
              <h2 className="text-base font-semibold tracking-tight text-[#26382e]">
                Account details
              </h2>
              <p className="mt-0.5 text-xs text-[#7a857c]">
                Your organization and role information
              </p>
            </div>

            <div className="divide-y divide-[#eceee7]">
              <div className="grid gap-3 px-5 py-4 sm:grid-cols-[44px_minmax(0,1fr)_auto] sm:items-center sm:px-6">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#edf2e9] text-[#315b47]">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-[#879087]">Organization</div>
                  <div className="mt-0.5 text-sm font-semibold text-[#26382e]">{user.orgName}</div>
                </div>
                <span className="hidden rounded-md bg-[#f4f5ef] px-2 py-1 font-mono text-[10px] text-[#7a857c] sm:inline">
                  {user.orgId}
                </span>
              </div>

              <div className="grid gap-3 px-5 py-4 sm:grid-cols-[44px_minmax(0,1fr)_auto] sm:items-center sm:px-6">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#edf2e9] text-[#315b47]">
                  <UserRoundCog className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-[#879087]">Requested role</div>
                  <div className="mt-0.5 text-sm font-semibold text-[#26382e]">{user.requestedRole}</div>
                </div>
                <span className="text-xs text-[#879087]">Chosen at sign up</span>
              </div>

              <div className="grid gap-3 px-5 py-4 sm:grid-cols-[44px_minmax(0,1fr)_auto] sm:items-center sm:px-6">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#edf2e9] text-[#315b47]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-[#879087]">Active access</div>
                  <div className={`mt-0.5 text-sm font-semibold ${user.approvedRole ? 'text-[#315b47]' : 'text-[#986c25]'}`}>
                    {user.approvedRole ?? 'Awaiting admin approval'}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs text-[#879087]">
                  {user.approvedRole ? <CheckCircle2 className="h-3.5 w-3.5 text-[#4f8061]" /> : <LockKeyhole className="h-3.5 w-3.5 text-[#987d4e]" />}
                  {user.approvedRole ? 'Enabled' : 'Restricted'}
                </span>
              </div>

              <div className="grid gap-3 px-5 py-4 sm:grid-cols-[44px_minmax(0,1fr)_auto] sm:items-center sm:px-6">
                <div className="grid h-9 w-9 place-items-center rounded-lg bg-[#edf2e9] text-[#315b47]">
                  <CalendarDays className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-xs font-medium text-[#879087]">Member since</div>
                  <div className="mt-0.5 text-sm font-semibold text-[#26382e]">
                    {new Date(user.createdAt).toLocaleDateString(undefined, {
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </div>
                </div>
                <span className="text-xs text-[#879087]">
                  {user.emailVerified ? 'Email verified' : 'Email unverified'}
                </span>
              </div>
            </div>
          </section>

          {user.roleReviewedBy && (
            <section className="rounded-2xl border border-[#e2e6df] bg-[#fffefa] px-5 py-4 sm:px-6">
              <div className="flex items-start gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[#edf2e9] text-[#315b47]">
                  <ShieldCheck className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#879087]">Admin review</div>
                  <div className="mt-1 truncate text-sm font-semibold text-[#26382e]">
                    {user.roleReviewedBy}
                  </div>
                  {user.roleReviewedAt && (
                    <div className="mt-0.5 text-xs text-[#879087]">
                      {new Date(user.roleReviewedAt).toLocaleString()}
                    </div>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>

        {user.approvedRole !== 'Admin' && (
          <aside className="h-fit rounded-2xl border border-[#e2e6df] bg-[#fffefa] shadow-[0_2px_8px_rgba(35,52,40,0.035)]">
            <div className="border-b border-[#e9eae3] px-5 py-4">
              <h2 className="text-base font-semibold tracking-tight text-[#26382e]">
                Request a change
              </h2>
              <p className="mt-1 text-xs leading-5 text-[#7a857c]">
                Submit a new role or organization request for admin review.
              </p>
            </div>

            <div className="p-5">
              {error && (
                <div role="alert" className="mb-4 flex items-start gap-2 rounded-lg border border-[#efd2cc] bg-[#fff5f2] p-3 text-xs leading-5 text-[#8d3f32]">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              {message && (
                <div role="status" className="mb-4 flex items-start gap-2 rounded-lg border border-[#cfe0d1] bg-[#edf6ef] p-3 text-xs leading-5 text-[#315b47]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{message}</span>
                </div>
              )}

              <form onSubmit={handleRequestRole} className="space-y-4">
                <div>
                  <label htmlFor="profile-org" className="mb-1.5 block text-xs font-semibold text-[#405447]">
                    Organization
                  </label>
                  <select
                    id="profile-org"
                    value={selectedOrgId}
                    onChange={(e) => setSelectedOrgId(e.target.value)}
                    className="w-full rounded-lg border border-[#dfe3d9] bg-[#fafbf8] px-3 py-2.5 text-sm text-[#26382e] outline-none transition focus:border-[#91a697] focus:bg-white focus:ring-3 focus:ring-[#dce8de]"
                  >
                    {organizations.map((org) => (
                      <option key={org.id} value={org.id}>
                        {org.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="profile-role" className="mb-1.5 block text-xs font-semibold text-[#405447]">
                    Requested role
                  </label>
                  <select
                    id="profile-role"
                    value={selectedRole}
                    onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                    className="w-full rounded-lg border border-[#dfe3d9] bg-[#fafbf8] px-3 py-2.5 text-sm text-[#26382e] outline-none transition focus:border-[#91a697] focus:bg-white focus:ring-3 focus:ring-[#dce8de]"
                  >
                    {ALL_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex w-full cursor-pointer items-center justify-center rounded-lg border border-[#315b47] bg-[#315b47] px-4 py-2.5 text-sm font-semibold text-white shadow-[0_7px_16px_rgba(49,91,71,0.14)] transition hover:bg-[#244635] disabled:cursor-wait disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    'Submit request'
                  )}
                </button>
              </form>
            </div>
          </aside>
        )}
      </div>
      </div>
    </div>
  );
};
