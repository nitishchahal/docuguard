import {
  Building2,
  Clock,
  LogOut,
  Shield,
  ShieldCheck,
  UserCircle2,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import type {
  IngestionJob,
  Organization,
  UserProfile,
  UserRole,
} from '../../types/rag';
import type { WorkspaceNavItem, WorkspaceTab } from './types';

const ALL_ROLES: UserRole[] = ['Admin', 'Clinician', 'HR', 'Intern'];

interface WorkspaceSidebarProps {
  activeTab: WorkspaceTab;
  adminPreviewOrgId: string;
  adminPreviewRole: UserRole;
  cacheEntryCount: number;
  currentUser: UserProfile;
  documentsCount: number;
  isAdmin: boolean;
  isApproved: boolean;
  jobs: IngestionJob[];
  navItems: WorkspaceNavItem[];
  organizations: Organization[];
  pendingUserCount: number;
  effectiveOrgId: string;
  onCloseMobileNav: () => void;
  onLogout: () => void;
  onOrgChange: (orgId: string) => void;
  onRoleChange: (role: UserRole) => void;
  onSelectTab: (tab: WorkspaceTab) => void;
}

export function WorkspaceSidebar({
  activeTab,
  adminPreviewOrgId,
  adminPreviewRole,
  cacheEntryCount,
  currentUser,
  documentsCount,
  isAdmin,
  isApproved,
  jobs,
  navItems,
  organizations,
  pendingUserCount,
  effectiveOrgId,
  onCloseMobileNav,
  onLogout,
  onOrgChange,
  onRoleChange,
  onSelectTab,
}: WorkspaceSidebarProps) {
  const activeJobCount = jobs.filter(
    (job) =>
      job.orgId === effectiveOrgId &&
      job.stage !== 'indexed' &&
      job.stage !== 'failed'
  ).length;

  return (
    <div className="workspace-sidebar h-full flex flex-col border-r w-64 shrink-0">
      <div className="workspace-brand h-16 px-5 flex items-center justify-between border-b shrink-0">
        <a
          href="#home"
          onClick={(event) => {
            event.preventDefault();
            onSelectTab(isApproved ? 'query' : 'guest_chat');
          }}
          className="font-display text-lg font-bold tracking-tight whitespace-nowrap shrink-0 flex items-center gap-2.5"
        >
          <span className="workspace-brand-mark" aria-hidden="true">
            <ShieldCheck className="w-4 h-4" />
          </span>
          <span>DocuGuard</span>
        </a>
        <button
          type="button"
          onClick={onCloseMobileNav}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="px-4 pt-5 pb-2 workspace-nav-heading">Workspace</div>
      <nav className="px-3 pb-3 space-y-1 flex-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`workspace-nav-item w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                isActive ? 'workspace-nav-active' : 'workspace-nav-idle'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-emerald-800' : 'text-slate-400'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {item.id === 'knowledge' && activeJobCount > 0 && (
                <span className="font-mono text-[11px] text-blue-700 tabular-nums">
                  {activeJobCount}
                </span>
              )}
              {item.id === 'approvals' && pendingUserCount > 0 && (
                <span className="font-mono text-[11px] font-semibold text-amber-700 tabular-nums">
                  {pendingUserCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {isAdmin && (
        <div className="p-4 border-t border-slate-200 bg-white space-y-3 shrink-0">
          <div>
            <label
              htmlFor="tenant-select"
              className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1.5"
            >
              <Building2 className="w-3.5 h-3.5 text-slate-400" />
              Admin Tenant Scope
            </label>
            <select
              id="tenant-select"
              value={adminPreviewOrgId}
              onChange={(event) => onOrgChange(event.target.value)}
              className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {organizations.map((org) => (
                <option key={org.id} value={org.id}>
                  {org.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 mb-1.5">
              <Shield className="w-3.5 h-3.5 text-slate-400" />
              Test Role View (RBAC)
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {ALL_ROLES.map((role) => {
                const selected = adminPreviewRole === role;
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => onRoleChange(role)}
                    className={`px-2 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:border-slate-300 hover:text-slate-900'
                    }`}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 text-[11px] font-mono tabular-nums text-slate-500 flex items-center justify-between">
            <span>{documentsCount} tenant docs</span>
            <span>{cacheEntryCount} cached</span>
          </div>
        </div>
      )}

      <div className="workspace-user-card p-3 border-t shrink-0">
        <button
          type="button"
          onClick={() => onSelectTab('profile')}
          className="w-full text-left group cursor-pointer px-1 py-1"
        >
          <div className="flex items-center gap-2.5">
            <div className="workspace-avatar" aria-hidden="true">
              {currentUser.name
                .split(' ')
                .map((part) => part[0])
                .slice(0, 2)
                .join('')
                .toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-slate-900 group-hover:text-emerald-700 truncate transition-colors">
                {currentUser.name}
              </div>
              <div className="text-[11px] text-slate-500 truncate mt-0.5">
                {currentUser.email}
              </div>
            </div>
          </div>
          <div className="mt-2.5 text-[11px] font-medium flex items-center gap-1 px-0.5">
            {isApproved && currentUser.approvedRole ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {currentUser.approvedRole} · {currentUser.orgName}
                </span>
              </span>
            ) : currentUser.roleStatus === 'rejected' ? (
              <span className="inline-flex items-center gap-1 text-red-700">
                <XCircle className="w-3.5 h-3.5 shrink-0" />
                <span>Role Declined ({currentUser.requestedRole})</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700">
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span>Pending: {currentUser.requestedRole}</span>
              </span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={onLogout}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );
}
