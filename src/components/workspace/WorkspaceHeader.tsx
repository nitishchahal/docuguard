import { Menu, Upload, UserCircle2 } from 'lucide-react';
import type { Organization, UserProfile, UserRole } from '../../types/rag';
import type { WorkspaceNavItem, WorkspaceTab } from './types';

interface WorkspaceHeaderProps {
  activeOrg: Organization;
  activeTab: WorkspaceTab;
  currentUser: UserProfile;
  effectiveRole: UserRole;
  isAdmin: boolean;
  isApproved: boolean;
  navItems: WorkspaceNavItem[];
  onOpenMobileNav: () => void;
  onOpenUpload: () => void;
  onSelectTab: (tab: WorkspaceTab) => void;
}

export function WorkspaceHeader({
  activeOrg,
  activeTab,
  currentUser,
  effectiveRole,
  isAdmin,
  isApproved,
  navItems,
  onOpenMobileNav,
  onOpenUpload,
  onSelectTab,
}: WorkspaceHeaderProps) {
  const activeItem =
    navItems.find((item) => item.id === activeTab) ?? navItems[0];
  const ActiveIcon = activeItem.icon;

  return (
    <header className="workspace-header h-16 px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-6 shrink-0">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation"
          className="lg:hidden p-1.5 rounded-md text-slate-600 hover:bg-slate-100"
        >
          <Menu className="w-4 h-4" />
        </button>

        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-2 text-xs text-slate-500 min-w-0 truncate"
        >
          <div className="workspace-page-icon" aria-hidden="true">
            <ActiveIcon className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
              {activeOrg.name}
            </div>
            <div className="text-sm font-semibold text-slate-900 whitespace-nowrap truncate mt-0.5">
              {activeItem.label}
            </div>
          </div>
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div className="workspace-role-pill hidden md:flex">
          <span className="workspace-status-dot" />
          <span>
            {isApproved
              ? effectiveRole
              : currentUser.roleStatus === 'rejected'
                ? 'Role Declined'
                : `Pending · ${currentUser.requestedRole}`}
          </span>
        </div>
        {isAdmin ? (
          <button
            type="button"
            onClick={onOpenUpload}
            className="workspace-primary-action inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload Document</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <UserCircle2 className="w-3.5 h-3.5" />
            <span>My Profile</span>
          </button>
        )}
      </div>
    </header>
  );
}
