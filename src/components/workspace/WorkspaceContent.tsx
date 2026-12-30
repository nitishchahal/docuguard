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
} from '../../types/rag';
import { AdminApprovalsView } from '../AdminApprovalsView';
import { EvaluationLabView } from '../EvaluationLabView';
import { GuestChatView } from '../GuestChatView';
import { KnowledgeQueueView } from '../KnowledgeQueueView';
import { ObservabilityCacheView } from '../ObservabilityCacheView';
import { ProfileView } from '../ProfileView';
import { QueryWorkspace } from '../QueryWorkspace';
import type { WorkspaceTab } from './types';

interface WorkspaceContentProps {
  activeTab: WorkspaceTab;
  activeOrg: Organization;
  authToken: string;
  cacheEntries: SemanticCacheEntry[];
  currentUser: UserProfile;
  documents: StoredDocument[];
  effectiveRole: UserRole;
  evalCases: EvalTestCase[];
  evalSummary: EvalSuiteSummary | null;
  isAdmin: boolean;
  isApproved: boolean;
  logs: QueryLogEntry[];
  organizations: Organization[];
  pipelineInfo: PipelineRuntimeInfo | null;
  refreshingProfile: boolean;
  jobs: IngestionJob[];
  onCaseAdded: () => void;
  onLoadWorkspaceData: () => void;
  onOpenUpload: () => void;
  onRefreshProfile: () => void;
  onUpdateEvalSummary: (summary: EvalSuiteSummary) => void;
  onUpdateUser: (user: UserProfile) => void;
}

const FALLBACK_ORGANIZATIONS: Organization[] = [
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
];

export function WorkspaceContent({
  activeTab,
  activeOrg,
  authToken,
  cacheEntries,
  currentUser,
  documents,
  effectiveRole,
  evalCases,
  evalSummary,
  isAdmin,
  isApproved,
  logs,
  organizations,
  pipelineInfo,
  refreshingProfile,
  jobs,
  onCaseAdded,
  onLoadWorkspaceData,
  onOpenUpload,
  onRefreshProfile,
  onUpdateEvalSummary,
  onUpdateUser,
}: WorkspaceContentProps) {
  const profileOrganizations =
    organizations.length > 0 ? organizations : FALLBACK_ORGANIZATIONS;

  return (
    <main className="workspace-main flex-1 flex flex-col min-h-0 overflow-hidden">
      {activeTab === 'guest_chat' && (
        <GuestChatView
          isGuest={false}
          user={currentUser}
          onRefreshStatus={onRefreshProfile}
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
          onQueryCompleted={onLoadWorkspaceData}
        />
      )}

      {activeTab === 'knowledge' && isAdmin && (
        <KnowledgeQueueView
          authToken={authToken}
          activeOrg={activeOrg}
          documents={documents}
          jobs={jobs}
          onOpenUpload={onOpenUpload}
          onRefresh={onLoadWorkspaceData}
        />
      )}

      {activeTab === 'approvals' && isAdmin && (
        <AdminApprovalsView
          authToken={authToken}
          currentAdminId={currentUser.id}
          onApprovalsChanged={onLoadWorkspaceData}
        />
      )}

      {activeTab === 'eval' && isAdmin && (
        <EvaluationLabView
          authToken={authToken}
          activeOrg={activeOrg}
          documents={documents}
          evalCases={evalCases}
          summary={evalSummary}
          onSummaryUpdated={onUpdateEvalSummary}
          onCaseAdded={onCaseAdded}
        />
      )}

      {activeTab === 'observability' && isApproved && (
        <ObservabilityCacheView
          authToken={authToken}
          isAdmin={isAdmin}
          activeOrg={activeOrg}
          logs={logs}
          cacheEntries={cacheEntries}
          onRefresh={onLoadWorkspaceData}
        />
      )}

      {activeTab === 'profile' && (
        <ProfileView
          user={currentUser}
          organizations={profileOrganizations}
          authToken={authToken}
          onUserUpdated={onUpdateUser}
          onRefreshStatus={onRefreshProfile}
          refreshing={refreshingProfile}
        />
      )}
    </main>
  );
}
