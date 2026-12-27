import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  MessageSquareText,
  FolderKanban,
  FlaskConical,
  Activity,
  Upload,
  Building2,
  Shield,
  Menu,
  X,
  UserCheck,
  UserCircle2,
  LogOut,
  MessageSquareHeart,
  Clock,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  EvalSuiteSummary,
  EvalTestCase,
  IngestionJob,
  Organization,
  PipelineRuntimeInfo,
  QueryLogEntry,
  SemanticCacheEntry,
  StoredDocument,
  UserProfile,
  UserRole,
} from './types/rag';
import { AuthGate } from './components/AuthGate';
import { GuestChatView } from './components/GuestChatView';
import { ProfileView } from './components/ProfileView';
import { AdminApprovalsView } from './components/AdminApprovalsView';
import { QueryWorkspace } from './components/QueryWorkspace';
import { KnowledgeQueueView } from './components/KnowledgeQueueView';
import { EvaluationLabView } from './components/EvaluationLabView';
import { ObservabilityCacheView } from './components/ObservabilityCacheView';
import { UploadDocumentModal } from './components/UploadDocumentModal';

type WorkspaceTab =
  | 'query'
  | 'guest_chat'
  | 'knowledge'
  | 'approvals'
  | 'eval'
  | 'observability'
  | 'profile';

const ALL_ROLES: UserRole[] = ['Admin', 'Clinician', 'HR', 'Intern'];

export default function App() {
  // Auth token is held strictly in React memory (never persisted to localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [guestMode, setGuestMode] = useState(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('query');
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [adminPreviewOrgId, setAdminPreviewOrgId] = useState<string>('org_mercy');
  const [adminPreviewRole, setAdminPreviewRole] = useState<UserRole>('Admin');

  const [documents, setDocuments] = useState<StoredDocument[]>([]);
  const [pipelineInfo, setPipelineInfo] = useState<PipelineRuntimeInfo | null>(null);
  const [jobs, setJobs] = useState<IngestionJob[]>([]);
  const [evalCases, setEvalCases] = useState<EvalTestCase[]>([]);
  const [evalSummary, setEvalSummary] = useState<EvalSuiteSummary | null>(null);
  const [logs, setLogs] = useState<QueryLogEntry[]>([]);
  const [cacheEntries, setCacheEntries] = useState<SemanticCacheEntry[]>([]);
  const [pendingUserCount, setPendingUserCount] = useState<number>(0);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [refreshingProfile, setRefreshingProfile] = useState(false);

  const isApproved =
    Boolean(currentUser) &&
    currentUser!.roleStatus === 'approved' &&
    Boolean(currentUser!.approvedRole);

  const isAdmin = isApproved && currentUser!.approvedRole === 'Admin';

  const effectiveOrgId = isAdmin
    ? adminPreviewOrgId
    : currentUser?.orgId ?? 'org_mercy';

  const effectiveRole: UserRole = isAdmin
    ? adminPreviewRole
    : currentUser?.approvedRole ?? 'Intern';

  const handleAuthenticated = (token: string, user: UserProfile) => {
    setAuthToken(token);
    setCurrentUser(user);
    setGuestMode(false);
    setAdminPreviewOrgId(user.orgId);
    setAdminPreviewRole(user.approvedRole ?? 'Admin');
    if (user.roleStatus === 'approved' && user.approvedRole) {
      setActiveTab('query');
    } else {
      setActiveTab('guest_chat');
    }
  };

  const handleLogout = async () => {
    const tokenToRevoke = authToken;
    setAuthToken(null);
    setCurrentUser(null);
    setGuestMode(false);
    setDocuments([]);
    setJobs([]);
    setLogs([]);
    setCacheEntries([]);
    setEvalCases([]);
    setEvalSummary(null);
    setPendingUserCount(0);
    setUploadOpen(false);
    setMobileNavOpen(false);

    if (tokenToRevoke) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${tokenToRevoke}` },
        });
      } catch {
        // ignore transient network error on logout
      }
    }
  };

  const loadWorkspaceData = useCallback(async () => {
    if (!authToken) return;
    try {
      const headers = { Authorization: `Bearer ${authToken}` };
      const bootResp = await fetch(
        `/api/bootstrap?orgId=${encodeURIComponent(effectiveOrgId)}&role=${encodeURIComponent(effectiveRole)}`,
        { headers }
      );

      if (bootResp.status === 401) {
        setAuthToken(null);
        setCurrentUser(null);
        return;
      }

      if (bootResp.ok) {
        const boot = await bootResp.json();
        const latestUser: UserProfile | undefined = boot.user;
        if (latestUser) {
          setCurrentUser((prev) => {
            if (
              prev &&
              prev.roleStatus !== 'approved' &&
              latestUser.roleStatus === 'approved'
            ) {
              setActiveTab('query');
            }
            return latestUser;
          });
        }
        setOrganizations(boot.organizations ?? []);
        setDocuments(boot.documents ?? []);
        setPipelineInfo(boot.pipelineInfo ?? null);
        setJobs(boot.jobs ?? []);
        setEvalCases(boot.evalCases ?? []);
        setPendingUserCount(Number(boot.pendingUserCount ?? 0));
        if (boot.lastEvalSummary) {
          setEvalSummary(boot.lastEvalSummary);
        }

        const userIsApproved =
          latestUser?.roleStatus === 'approved' && Boolean(latestUser?.approvedRole);
        if (userIsApproved) {
          const obsResp = await fetch(
            `/api/observability?orgId=${encodeURIComponent(effectiveOrgId)}&role=${encodeURIComponent(effectiveRole)}`,
            { headers }
          );
          if (obsResp.ok) {
            const obs = await obsResp.json();
            setLogs(obs.logs ?? []);
            setCacheEntries(obs.cacheEntries ?? []);
          }
        } else {
          setLogs([]);
          setCacheEntries([]);
        }
      }
    } catch {
      // ignore transient fetch errors
    }
  }, [authToken, effectiveOrgId, effectiveRole]);

  useEffect(() => {
    if (authToken) {
      void loadWorkspaceData();
    }
  }, [authToken, loadWorkspaceData]);

  const refreshProfileStatus = useCallback(async () => {
    if (!authToken) return;
    setRefreshingProfile(true);
    try {
      await loadWorkspaceData();
    } finally {
      setRefreshingProfile(false);
    }
  }, [authToken, loadWorkspaceData]);

  const navItems = useMemo(() => {
    if (!isApproved) {
      return [
        {
          id: 'guest_chat' as WorkspaceTab,
          label: 'General & Health Chat',
          icon: MessageSquareHeart,
        },
        {
          id: 'profile' as WorkspaceTab,
          label: 'My Profile & Role',
          icon: UserCircle2,
        },
      ];
    }

    if (isAdmin) {
      return [
        {
          id: 'query' as WorkspaceTab,
          label: 'Query Workspace',
          icon: MessageSquareText,
        },
        {
          id: 'knowledge' as WorkspaceTab,
          label: 'Knowledge & Queue',
          icon: FolderKanban,
        },
        {
          id: 'approvals' as WorkspaceTab,
          label: 'Role Approvals',
          icon: UserCheck,
        },
        {
          id: 'eval' as WorkspaceTab,
          label: 'Evaluation Lab',
          icon: FlaskConical,
        },
        {
          id: 'observability' as WorkspaceTab,
          label: 'Observability & Cache',
          icon: Activity,
        },
        {
          id: 'profile' as WorkspaceTab,
          label: 'My Profile',
          icon: UserCircle2,
        },
      ];
    }

    return [
      {
        id: 'query' as WorkspaceTab,
        label: 'Query Workspace',
        icon: MessageSquareText,
      },
      {
        id: 'observability' as WorkspaceTab,
        label: 'Observability & Cache',
        icon: Activity,
      },
      {
        id: 'profile' as WorkspaceTab,
        label: 'My Profile',
        icon: UserCircle2,
      },
    ];
  }, [isApproved, isAdmin]);

  // Keep activeTab valid if user role changes
  useEffect(() => {
    if (!authToken) return;
    if (!navItems.some((item) => item.id === activeTab)) {
      setActiveTab(navItems[0].id);
    }
  }, [authToken, navItems, activeTab]);

  // 1) Guest Chat Entry (no login required)
  if (!authToken && guestMode) {
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F8FAFC] text-slate-900">
        <GuestChatView
          isGuest
          onExitToAuth={() => setGuestMode(false)}
        />
      </div>
    );
  }

  // 2) Login / Sign Up / Email Code Verification Entry
  if (!authToken || !currentUser) {
    return (
      <AuthGate
        onAuthenticated={handleAuthenticated}
        onContinueAsGuest={() => setGuestMode(true)}
      />
    );
  }

  // 3) Authenticated Home Workspace
  const activeOrg: Organization = organizations.find((o) => o.id === effectiveOrgId) ?? {
    id: currentUser.orgId,
    name: currentUser.orgName,
    sector: 'Organization',
    description: '',
  };

  const activeTabLabel =
    navItems.find((t) => t.id === activeTab)?.label ?? navItems[0].label;

  const activeJobCount = jobs.filter(
    (j) => j.orgId === effectiveOrgId && j.stage !== 'indexed' && j.stage !== 'failed'
  ).length;

  const sidebarContent = (
    <div className="workspace-sidebar h-full flex flex-col border-r w-64 shrink-0">
      {/* Brand Header */}
      <div className="workspace-brand h-16 px-5 flex items-center justify-between border-b shrink-0">
        <a
          href="#home"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab(isApproved ? 'query' : 'guest_chat');
            setMobileNavOpen(false);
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
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <div className="px-4 pt-5 pb-2 workspace-nav-heading">Workspace</div>
      <nav className="px-3 pb-3 space-y-1 flex-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveTab(item.id);
                setMobileNavOpen(false);
              }}
              className={`workspace-nav-item w-full flex items-center justify-between px-3 py-2.5 text-xs font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                isActive
                  ? 'workspace-nav-active'
                  : 'workspace-nav-idle'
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

      {/* Admin RBAC Scope Preview Switcher (Admins Only) */}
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
              onChange={(e) => setAdminPreviewOrgId(e.target.value)}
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
                    onClick={() => setAdminPreviewRole(role)}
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
            <span>{documents.length} tenant docs</span>
            <span>{cacheEntries.length} cached</span>
          </div>
        </div>
      )}

      {/* Signed-In User Profile Card & Sign Out */}
      <div className="workspace-user-card p-3 border-t shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveTab('profile');
            setMobileNavOpen(false);
          }}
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
          onClick={() => void handleLogout()}
          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="workspace-shell h-screen w-screen overflow-hidden flex text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex h-full">{sidebarContent}</aside>

      {/* Mobile Sidebar Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="relative z-10 h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-slate-900/35"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Bar Contract: Breadcrumb Left, 1 Primary Action Right */}
        <header className="workspace-header h-16 px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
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
                {(() => {
                  const ActiveIcon =
                    navItems.find((item) => item.id === activeTab)?.icon ?? MessageSquareText;
                  return <ActiveIcon className="w-4 h-4" />;
                })()}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                  {activeOrg.name}
                </div>
                <div className="text-sm font-semibold text-slate-900 whitespace-nowrap truncate mt-0.5">
                  {activeTabLabel}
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
                onClick={() => setUploadOpen(true)}
                className="workspace-primary-action inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white rounded-lg transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Document</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserCircle2 className="w-3.5 h-3.5" />
                <span>My Profile</span>
              </button>
            )}
          </div>
        </header>

        {/* Active Workspace Viewport */}
        <main className="workspace-main flex-1 flex flex-col min-h-0 overflow-hidden">
          {activeTab === 'guest_chat' && (
            <GuestChatView
              isGuest={false}
              user={currentUser}
              onRefreshStatus={() => void refreshProfileStatus()}
              refreshingStatus={refreshingProfile}
            />
          )}

          {activeTab === 'query' && isApproved && (
            <QueryWorkspace
              authToken={authToken}
              activeOrg={activeOrg}
              activeRole={effectiveRole}
              documents={documents}
              pipelineInfo={pipelineInfo}
              onQueryCompleted={() => void loadWorkspaceData()}
            />
          )}

          {activeTab === 'knowledge' && isAdmin && (
            <KnowledgeQueueView
              authToken={authToken}
              activeOrg={activeOrg}
              documents={documents}
              jobs={jobs}
              onOpenUpload={() => setUploadOpen(true)}
              onRefresh={() => void loadWorkspaceData()}
            />
          )}

          {activeTab === 'approvals' && isAdmin && (
            <AdminApprovalsView
              authToken={authToken}
              currentAdminId={currentUser.id}
              onApprovalsChanged={() => void loadWorkspaceData()}
            />
          )}

          {activeTab === 'eval' && isAdmin && (
            <EvaluationLabView
              authToken={authToken}
              activeOrg={activeOrg}
              documents={documents}
              evalCases={evalCases}
              summary={evalSummary}
              onSummaryUpdated={(s) => setEvalSummary(s)}
              onCaseAdded={() => void loadWorkspaceData()}
            />
          )}

          {activeTab === 'observability' && isApproved && (
            <ObservabilityCacheView
              authToken={authToken}
              isAdmin={isAdmin}
              activeOrg={activeOrg}
              logs={logs}
              cacheEntries={cacheEntries}
              onRefresh={() => void loadWorkspaceData()}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              user={currentUser}
              organizations={
                organizations.length > 0
                  ? organizations
                  : [
                      {
                        id: 'org_mercy',
                        name: 'Mercy General Health',
                        sector: 'Hospital Network',
                        description: '',
                      },
                      {
                        id: 'org_vertex',
                        name: 'Vertex BioLabs',
                        sector: 'Clinical Research',
                        description: '',
                      },
                    ]
              }
              authToken={authToken}
              onUserUpdated={(updated) => {
                setCurrentUser(updated);
                void loadWorkspaceData();
              }}
              onRefreshStatus={() => void refreshProfileStatus()}
              refreshing={refreshingProfile}
            />
          )}
        </main>
      </div>

      {/* Upload & Async Ingestion Modal (Admin Only) */}
      {isAdmin && (
        <UploadDocumentModal
          authToken={authToken}
          open={uploadOpen}
          organizations={organizations}
          activeOrgId={effectiveOrgId}
          onClose={() => setUploadOpen(false)}
          onIngested={() => {
            setActiveTab('knowledge');
            void loadWorkspaceData();
          }}
        />
      )}
    </div>
  );
}
