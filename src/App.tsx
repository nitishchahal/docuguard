import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  FlaskConical,
  FolderKanban,
  MessageSquareHeart,
  MessageSquareText,
  UserCheck,
  UserCircle2,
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
import { UploadDocumentModal } from './components/UploadDocumentModal';
import { WorkspaceContent } from './components/workspace/WorkspaceContent';
import { WorkspaceHeader } from './components/workspace/WorkspaceHeader';
import { WorkspaceSidebar } from './components/workspace/WorkspaceSidebar';
import type {
  WorkspaceNavItem,
  WorkspaceTab,
} from './components/workspace/types';

export default function App() {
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
  const [pendingUserCount, setPendingUserCount] = useState(0);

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
    setActiveTab(
      user.roleStatus === 'approved' && user.approvedRole
        ? 'query'
        : 'guest_chat'
    );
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
        // Ignore transient network errors during logout.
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
          latestUser?.roleStatus === 'approved' &&
          Boolean(latestUser?.approvedRole);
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
      // Ignore transient workspace fetch errors.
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

  const navItems = useMemo<WorkspaceNavItem[]>(() => {
    if (!isApproved) {
      return [
        {
          id: 'guest_chat',
          label: 'General & Health Chat',
          icon: MessageSquareHeart,
        },
        {
          id: 'profile',
          label: 'My Profile & Role',
          icon: UserCircle2,
        },
      ];
    }

    if (isAdmin) {
      return [
        {
          id: 'query',
          label: 'Query Workspace',
          icon: MessageSquareText,
        },
        {
          id: 'knowledge',
          label: 'Knowledge & Queue',
          icon: FolderKanban,
        },
        {
          id: 'approvals',
          label: 'Role Approvals',
          icon: UserCheck,
        },
        {
          id: 'eval',
          label: 'Evaluation Lab',
          icon: FlaskConical,
        },
        {
          id: 'observability',
          label: 'Observability & Cache',
          icon: Activity,
        },
        {
          id: 'profile',
          label: 'My Profile',
          icon: UserCircle2,
        },
      ];
    }

    return [
      {
        id: 'query',
        label: 'Query Workspace',
        icon: MessageSquareText,
      },
      {
        id: 'observability',
        label: 'Observability & Cache',
        icon: Activity,
      },
      {
        id: 'profile',
        label: 'My Profile',
        icon: UserCircle2,
      },
    ];
  }, [isApproved, isAdmin]);

  useEffect(() => {
    if (!authToken) return;
    if (!navItems.some((item) => item.id === activeTab)) {
      setActiveTab(navItems[0].id);
    }
  }, [authToken, navItems, activeTab]);

  if (!authToken && guestMode) {
    return (
      <div className="h-screen w-screen overflow-hidden flex flex-col bg-[#F8FAFC] text-slate-900">
        <GuestChatView isGuest onExitToAuth={() => setGuestMode(false)} />
      </div>
    );
  }

  if (!authToken || !currentUser) {
    return (
      <AuthGate
        onAuthenticated={handleAuthenticated}
        onContinueAsGuest={() => setGuestMode(true)}
      />
    );
  }

  const activeOrg: Organization = organizations.find(
    (organization) => organization.id === effectiveOrgId
  ) ?? {
    id: currentUser.orgId,
    name: currentUser.orgName,
    sector: 'Organization',
    description: '',
  };

  const selectTab = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    setMobileNavOpen(false);
  };

  const renderSidebar = () => (
    <WorkspaceSidebar
      activeTab={activeTab}
      adminPreviewOrgId={adminPreviewOrgId}
      adminPreviewRole={adminPreviewRole}
      cacheEntryCount={cacheEntries.length}
      currentUser={currentUser}
      documentsCount={documents.length}
      isAdmin={isAdmin}
      isApproved={isApproved}
      jobs={jobs}
      navItems={navItems}
      organizations={organizations}
      pendingUserCount={pendingUserCount}
      effectiveOrgId={effectiveOrgId}
      onCloseMobileNav={() => setMobileNavOpen(false)}
      onLogout={() => void handleLogout()}
      onOrgChange={setAdminPreviewOrgId}
      onRoleChange={setAdminPreviewRole}
      onSelectTab={selectTab}
    />
  );

  return (
    <div className="workspace-shell h-screen w-screen overflow-hidden flex text-slate-900">
      <aside className="hidden lg:flex h-full">{renderSidebar()}</aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="relative z-10 h-full">{renderSidebar()}</div>
          <div
            className="flex-1 bg-slate-900/35"
            onClick={() => setMobileNavOpen(false)}
          />
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <WorkspaceHeader
          activeOrg={activeOrg}
          activeTab={activeTab}
          currentUser={currentUser}
          effectiveRole={effectiveRole}
          isAdmin={isAdmin}
          isApproved={isApproved}
          navItems={navItems}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          onOpenUpload={() => setUploadOpen(true)}
          onSelectTab={selectTab}
        />

        <WorkspaceContent
          activeTab={activeTab}
          activeOrg={activeOrg}
          authToken={authToken}
          cacheEntries={cacheEntries}
          currentUser={currentUser}
          documents={documents}
          effectiveRole={effectiveRole}
          evalCases={evalCases}
          evalSummary={evalSummary}
          isAdmin={isAdmin}
          isApproved={isApproved}
          logs={logs}
          organizations={organizations}
          pipelineInfo={pipelineInfo}
          refreshingProfile={refreshingProfile}
          jobs={jobs}
          onCaseAdded={() => void loadWorkspaceData()}
          onLoadWorkspaceData={() => void loadWorkspaceData()}
          onOpenUpload={() => setUploadOpen(true)}
          onRefreshProfile={() => void refreshProfileStatus()}
          onUpdateEvalSummary={setEvalSummary}
          onUpdateUser={(updated) => {
            setCurrentUser(updated);
            void loadWorkspaceData();
          }}
        />
      </div>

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
