import React, { useState } from 'react';
import {
  User,
  Mail,
  Building2,
  ShieldCheck,
  Clock,
  XCircle,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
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
    <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-4xl w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
            My Profile & Role Verification
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            View your verified email identity, organization membership, and Admin role approval status.
          </p>
        </div>

        <button
          type="button"
          onClick={onRefreshStatus}
          disabled={refreshing}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Refreshing...' : 'Refresh Approval Status'}</span>
        </button>
      </div>

      {/* Role Status Summary Card */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              {user.name
                .split(' ')
                .map((part) => part[0])
                .join('')
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900">{user.name}</h2>
              <div className="text-xs text-slate-500 flex items-center gap-1.5 mt-0.5">
                <Mail className="w-3.5 h-3.5 text-slate-400" />
                <span>{user.email}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Email Verified and Checked Against Organization Domain
                </span>
              </div>
            </div>
          </div>

          <div className="text-xs font-medium">
            {user.roleStatus === 'approved' && user.approvedRole ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700">
                <ShieldCheck className="w-4 h-4" />
                <span>Approved Role: {user.approvedRole}</span>
              </span>
            ) : user.roleStatus === 'rejected' ? (
              <span className="inline-flex items-center gap-1.5 text-red-700">
                <XCircle className="w-4 h-4" />
                <span>Role Request Not Accepted</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-amber-700">
                <Clock className="w-4 h-4" />
                <span>Pending Admin Approval</span>
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
          <div className="p-5">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              Organization
            </div>
            <div className="text-sm font-semibold text-slate-900 mt-1.5">
              {user.orgName}
            </div>
            <div className="text-[11px] font-mono text-slate-400 mt-0.5">
              {user.orgId}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-slate-400" />
              Selected / Requested Role
            </div>
            <div className="text-sm font-semibold text-slate-900 mt-1.5">
              {user.requestedRole}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Chosen during sign up
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-400" />
              Active Approved Role
            </div>
            <div
              className={`text-sm font-semibold mt-1.5 ${
                user.approvedRole ? 'text-emerald-700' : 'text-amber-700'
              }`}
            >
              {user.approvedRole ?? 'None (Awaiting Admin)'}
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              {user.approvedRole
                ? 'Active in RBAC retrieval'
                : 'SOP access locked'}
            </div>
          </div>

          <div className="p-5">
            <div className="text-xs text-slate-500">Admin Review Audit</div>
            <div className="text-xs font-medium text-slate-900 mt-1.5 truncate">
              {user.roleReviewedBy ?? 'Not yet reviewed'}
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 mt-0.5">
              {user.roleReviewedAt
                ? new Date(user.roleReviewedAt).toLocaleString()
                : 'Awaiting review'}
            </div>
          </div>
        </div>
      </section>

      {/* Request Role or Organization Change */}
      {user.approvedRole !== 'Admin' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Update Requested Role or Organization
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Need a different role or organization? Submit a new request below. Changing your role or organization sets your status back to pending until an Administrator confirms it.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 flex items-center gap-2 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {message && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 flex items-center gap-2 text-xs text-blue-900">
              <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" />
              <span>{message}</span>
            </div>
          )}

          <form onSubmit={handleRequestRole} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
            <div>
              <label
                htmlFor="profile-org"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Organization
              </label>
              <select
                id="profile-org"
                value={selectedOrgId}
                onChange={(e) => setSelectedOrgId(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {organizations.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="profile-role"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                Requested Role
              </label>
              <select
                id="profile-role"
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting ? 'Submitting...' : 'Submit Role Request'}
            </button>
          </form>
        </section>
      )}
    </div>
  );
};
