export type UserRole = 'Admin' | 'Clinician' | 'HR' | 'Intern';

export type RoleApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  orgId: string;
  orgName: string;
  emailVerified: boolean;
  requestedRole: UserRole;
  approvedRole: UserRole | null;
  roleStatus: RoleApprovalStatus;
  roleReviewedBy: string | null;
  roleReviewedAt: string | null;
  createdAt: string;
}

export type EmailDeliveryMode = 'brevo' | 'resend' | 'preview';

export interface AuthBootstrapStatus {
  adminConfigured: boolean;
  envAdminConfigured: boolean;
  emailDeliveryMode: EmailDeliveryMode;
}

export type RetrievalMode = 'hybrid_rerank' | 'hybrid_rrf' | 'dense' | 'bm25';

export type RerankerProvider = 'cohere_rerank_v3.5' | 'gemini_cross_encoder' | 'none';

export type AnswerSource = 'grounded_rag' | 'general_knowledge' | 'rbac_refusal';

export interface PipelineRuntimeInfo {
  retrievalFramework: string;
  textSplitter: string;
  embeddingModel: string;
  generationModel: string;
  activeReranker: RerankerProvider;
  citationFormat: string;
}

export interface StructuredCitationClaim {
  statement: string;
  citationIndices: number[];
  exactQuote: string;
  confidence: number;
}

export interface StructuredCitationResponse {
  supported: boolean;
  answerSource?: AnswerSource;
  answerSummary: string;
  claims: StructuredCitationClaim[];
  refusalReason: string | null;
}

export interface Organization {
  id: string;
  name: string;
  sector: string;
  description: string;
}

export interface DocumentPage {
  pageNumber: number;
  heading: string;
  content: string;
}

export interface StoredDocument {
  id: string;
  code: string;
  title: string;
  category: string;
  orgId: string;
  allowedRoles: UserRole[];
  fileName: string;
  mimeType: string;
  uploadedBy: string;
  uploadedAt: string;
  chunkSizeTokens: number;
  overlapPercent: number;
  pages: DocumentPage[];
  chunkCount: number;
  embeddedCount: number;
  /** Optional base64 PDF payload for native PDF preview if user uploaded a .pdf */
  pdfBase64?: string;
}

export interface DocumentChunk {
  id: string;
  docId: string;
  docCode: string;
  docTitle: string;
  category: string;
  orgId: string;
  allowedRoles: UserRole[];
  pageNumber: number;
  sectionTitle: string;
  chunkIndex: number;
  text: string;
  tokenEstimate: number;
  startOffset: number;
  endOffset: number;
  embedding?: number[];
}

export interface RetrievedChunk {
  citationIndex: number;
  chunkId: string;
  docId: string;
  docCode: string;
  docTitle: string;
  category: string;
  pageNumber: number;
  sectionTitle: string;
  text: string;
  allowedRoles: UserRole[];
  denseScore: number;
  bm25Score: number;
  rrfScore: number;
  rerankScore: number | null;
  rerankerProvider?: RerankerProvider;
  stage1Rank: number;
  finalRank: number;
  rankDelta: number;
  matchedTerms: string[];
  rerankReason?: string;
}

export interface RbacFilterStats {
  totalCorpusChunks: number;
  tenantChunks: number;
  authorizedChunks: number;
  blockedByTenant: number;
  blockedByRole: number;
  orgId: string;
  role: UserRole;
}

export interface QueryLatency {
  embedMs: number;
  retrieveMs: number;
  rerankMs: number;
  generateMs: number;
  totalMs: number;
}

export interface QueryLogEntry {
  id: string;
  timestamp: string;
  orgId: string;
  orgName: string;
  role: UserRole;
  query: string;
  retrievalMode: RetrievalMode;
  rerankerProvider: RerankerProvider;
  answerSource?: AnswerSource;
  cacheHit: boolean;
  cacheSimilarity: number | null;
  latency: QueryLatency;
  promptTokens: number;
  completionTokens: number;
  rbacStats: RbacFilterStats;
  citationCount: number;
  verifiedClaimCount: number;
  topSourceTitle: string | null;
  refused: boolean;
  feedback: 'up' | 'down' | null;
}

export interface SemanticCacheEntry {
  id: string;
  orgId: string;
  role: UserRole;
  retrievalMode: RetrievalMode;
  rerankerProvider: RerankerProvider;
  answerSource?: AnswerSource;
  allowGeneralFallback?: boolean;
  query: string;
  answer: string;
  structuredOutput: StructuredCitationResponse | null;
  citations: RetrievedChunk[];
  rbacStats: RbacFilterStats;
  promptTokens: number;
  completionTokens: number;
  createdAt: string;
  lastHitAt: string;
  hitCount: number;
}

export type IngestionStage = 'queued' | 'extracting' | 'chunking' | 'embedding' | 'indexed' | 'failed';

export interface IngestionJob {
  id: string;
  docId: string;
  fileName: string;
  docTitle: string;
  orgId: string;
  allowedRoles: UserRole[];
  stage: IngestionStage;
  progressPercent: number;
  totalChunks: number;
  embeddedChunks: number;
  startedAt: string;
  completedAt?: string;
  error?: string;
}

export interface EvalTestCase {
  id: string;
  question: string;
  orgId: string;
  role: UserRole;
  expectedDocCodes: string[];
  expectedAnswerKey: string;
  expectRefusal: boolean;
  category: 'Exact Keyword' | 'Multi-Hop SOP' | 'Clinical Dosing' | 'RBAC Access Control';
}

export interface EvalCaseResult {
  caseId: string;
  question: string;
  role: UserRole;
  category: EvalTestCase['category'];
  expectRefusal: boolean;
  baselinePrecision: number;
  hybridPrecision: number;
  baselineMrr: number;
  hybridMrr: number;
  faithfulness: number;
  answerRelevancy: number;
  rbacPassed: boolean;
  refusedCorrectly: boolean;
  hybridLatencyMs: number;
  baselineLatencyMs: number;
  generatedAnswer: string;
  retrievedDocCodes: string[];
}

export interface EvalSuiteSummary {
  runAt: string;
  orgId: string;
  totalCases: number;
  avgBaselinePrecision: number;
  avgHybridPrecision: number;
  precisionLiftPercent: number;
  avgBaselineMrr: number;
  avgHybridMrr: number;
  avgFaithfulness: number;
  avgAnswerRelevancy: number;
  rbacPassRate: number;
  avgHybridLatencyMs: number;
  results: EvalCaseResult[];
}
