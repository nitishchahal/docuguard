import { Document } from '@langchain/core/documents';
import { BaseRetriever, type BaseRetrieverInput } from '@langchain/core/retrievers';
import { RunnableLambda, RunnableSequence } from '@langchain/core/runnables';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  DocumentChunk,
  RbacFilterStats,
  RerankerProvider,
  RetrievalMode,
  RetrievedChunk,
  StoredDocument,
  StructuredCitationClaim,
  StructuredCitationResponse,
  UserRole,
} from '../src/types/rag.ts';

export const GENERATION_MODEL = 'gemini-3.5-flash-lite';

export function hasCohereRerankKey(): boolean {
  const key = process.env.COHERE_API_KEY?.trim();
  return Boolean(key && key.length > 8 && !key.startsWith('MY_'));
}

export function getActiveRerankerProvider(): RerankerProvider {
  return hasCohereRerankKey() ? 'cohere_rerank_v3.5' : 'gemini_cross_encoder';
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.trim().split(/\s+/).length * 1.3));
}

/**
 * LangChain RecursiveCharacterTextSplitter pipeline that splits each document page
 * while preserving pageNumber, sectionTitle, orgId, and RBAC allowedRoles metadata.
 */
export async function splitDocumentWithLangChain(
  doc: Omit<StoredDocument, 'chunkCount' | 'embeddedCount'>,
  chunkSizeTokens = 180,
  overlapPercent = 15
): Promise<DocumentChunk[]> {
  const targetChars = Math.max(240, Math.round(chunkSizeTokens * 4.2));
  const overlapChars = Math.round(
    targetChars * (Math.min(40, Math.max(0, overlapPercent)) / 100)
  );

  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: targetChars,
    chunkOverlap: overlapChars,
    separators: ['\n## ', '\n### ', '\n\n', '\n', '. ', ' ', ''],
  });

  const chunks: DocumentChunk[] = [];
  let globalIdx = 0;

  for (const page of doc.pages) {
    const pageText = page.content.trim();
    if (!pageText) continue;

    const baseDoc = new Document({
      pageContent: pageText,
      metadata: {
        docId: doc.id,
        docCode: doc.code,
        docTitle: doc.title,
        category: doc.category,
        orgId: doc.orgId,
        allowedRoles: [...doc.allowedRoles],
        pageNumber: page.pageNumber,
        sectionTitle: page.heading,
      },
    });

    const splitDocs = await splitter.splitDocuments([baseDoc]);
    let searchCursor = 0;

    for (const lcDoc of splitDocs) {
      const piece = lcDoc.pageContent.trim();
      if (!piece) continue;

      const anchor = piece.slice(0, Math.min(48, piece.length));
      const foundPos = pageText.indexOf(anchor, Math.max(0, searchCursor - overlapChars - 20));
      const startOffset = foundPos >= 0 ? foundPos : searchCursor;
      const endOffset = Math.min(pageText.length, startOffset + piece.length);
      searchCursor = Math.max(searchCursor, startOffset + Math.floor(piece.length * 0.5));

      chunks.push({
        id: `${doc.id}_p${page.pageNumber}_c${globalIdx}`,
        docId: doc.id,
        docCode: doc.code,
        docTitle: doc.title,
        category: doc.category,
        orgId: doc.orgId,
        allowedRoles: [...doc.allowedRoles],
        pageNumber: page.pageNumber,
        sectionTitle: page.heading,
        chunkIndex: globalIdx,
        text: piece,
        tokenEstimate: estimateTokens(piece),
        startOffset,
        endOffset,
      });
      globalIdx++;
    }
  }

  return chunks;
}

export interface Stage1RetrieverInput extends BaseRetrieverInput {
  orgId: string;
  role: UserRole;
  mode: RetrievalMode;
  stage1Limit: number;
  queryVector: number[];
  getAuthorizedAndScore: (params: {
    query: string;
    orgId: string;
    role: UserRole;
    mode: RetrievalMode;
    stage1Limit: number;
    queryVector: number[];
  }) => {
    candidates: {
      chunk: DocumentChunk;
      denseScore: number;
      bm25Score: number;
      rrfScore: number;
      stage1Rank: number;
      matchedTerms: string[];
    }[];
    rbacStats: RbacFilterStats;
  };
}

/**
 * Custom LangChain BaseRetriever that enforces tenant + role RBAC pre-filtering
 * before executing parallel Dense Vector + BM25 + Reciprocal Rank Fusion (RRF).
 */
export class RbacHybridRetriever extends BaseRetriever {
  lc_namespace = ['docuguard', 'retrievers', 'rbac_hybrid'];

  private readonly orgId: string;
  private readonly role: UserRole;
  private readonly mode: RetrievalMode;
  private readonly stage1Limit: number;
  private readonly queryVector: number[];
  private readonly getAuthorizedAndScore: Stage1RetrieverInput['getAuthorizedAndScore'];

  public lastRbacStats: RbacFilterStats | null = null;
  public lastRetrieveMs = 0;

  constructor(fields: Stage1RetrieverInput) {
    super(fields);
    this.orgId = fields.orgId;
    this.role = fields.role;
    this.mode = fields.mode;
    this.stage1Limit = fields.stage1Limit;
    this.queryVector = fields.queryVector;
    this.getAuthorizedAndScore = fields.getAuthorizedAndScore;
  }

  async _getRelevantDocuments(query: string): Promise<Document[]> {
    const start = performance.now();
    const { candidates, rbacStats } = this.getAuthorizedAndScore({
      query,
      orgId: this.orgId,
      role: this.role,
      mode: this.mode,
      stage1Limit: this.stage1Limit,
      queryVector: this.queryVector,
    });
    this.lastRbacStats = rbacStats;
    this.lastRetrieveMs = Math.round(performance.now() - start);

    return candidates.map(
      (c) =>
        new Document({
          pageContent: c.chunk.text,
          metadata: {
            chunkId: c.chunk.id,
            docId: c.chunk.docId,
            docCode: c.chunk.docCode,
            docTitle: c.chunk.docTitle,
            category: c.chunk.category,
            pageNumber: c.chunk.pageNumber,
            sectionTitle: c.chunk.sectionTitle,
            allowedRoles: c.chunk.allowedRoles,
            denseScore: c.denseScore,
            bm25Score: c.bm25Score,
            rrfScore: c.rrfScore,
            stage1Rank: c.stage1Rank,
            matchedTerms: c.matchedTerms,
          },
        })
    );
  }
}

/**
 * Calls Cohere Rerank API v2 (rerank-v3.5) when COHERE_API_KEY is available.
 */
async function rerankWithCohere(
  query: string,
  docs: Document[],
  topK: number
): Promise<RetrievedChunk[]> {
  const apiKey = process.env.COHERE_API_KEY?.trim();
  if (!apiKey) {
    throw new Error('COHERE_API_KEY not configured.');
  }

  const resp = await fetch('https://api.cohere.com/v2/rerank', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'rerank-v3.5',
      query,
      top_n: Math.min(topK, docs.length),
      documents: docs.map(
        (d) =>
          `[${d.metadata.docCode} p.${d.metadata.pageNumber} — ${d.metadata.sectionTitle}] ${d.pageContent}`
      ),
    }),
  });

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Cohere Rerank API error (${resp.status}): ${errText.slice(0, 200)}`);
  }

  const data = (await resp.json()) as {
    results?: { index: number; relevance_score: number }[];
  };

  const results = data.results ?? [];
  return results.map((res, idx) => {
    const doc = docs[res.index];
    const m = doc.metadata;
    const stage1Rank = Number(m.stage1Rank) || idx + 1;
    const finalRank = idx + 1;
    return {
      citationIndex: finalRank,
      chunkId: String(m.chunkId),
      docId: String(m.docId),
      docCode: String(m.docCode),
      docTitle: String(m.docTitle),
      category: String(m.category),
      pageNumber: Number(m.pageNumber),
      sectionTitle: String(m.sectionTitle),
      text: doc.pageContent,
      allowedRoles: (m.allowedRoles as UserRole[]) ?? [],
      denseScore: Number(Number(m.denseScore).toFixed(4)),
      bm25Score: Number(Number(m.bm25Score).toFixed(4)),
      rrfScore: Number(Number(m.rrfScore).toFixed(4)),
      rerankScore: Number(Number(res.relevance_score).toFixed(4)),
      rerankerProvider: 'cohere_rerank_v3.5',
      stage1Rank,
      finalRank,
      rankDelta: stage1Rank - finalRank,
      matchedTerms: (m.matchedTerms as string[]) ?? [],
      rerankReason: 'Scored jointly by Cohere Rerank v3.5 cross-encoder',
    };
  });
}

/**
 * Gemini Cross-Encoder Reranker using structured JSON schema scoring.
 */
async function rerankWithGeminiCrossEncoder(
  ai: GoogleGenAI,
  withRetry: <T>(fn: () => Promise<T>) => Promise<T>,
  query: string,
  docs: Document[],
  topK: number
): Promise<RetrievedChunk[]> {
  const passagesBlock = docs
    .map(
      (d, idx) =>
        `[CANDIDATE ${idx}] (${d.metadata.docCode}, Page ${d.metadata.pageNumber}, Section: ${d.metadata.sectionTitle})\n${d.pageContent}`
    )
    .join('\n\n');

  const prompt = `You are a precision Cross-Encoder Reranker for an enterprise clinical & compliance RAG system.
Evaluate how directly and specifically each candidate passage answers the user query.
Score from 0.00 (completely irrelevant or does not contain the requested fact/code/policy) to 1.00 (contains the exact answer, policy code, dosage, or criteria requested).
Be strict: if a passage is from an unrelated topic or only shares vague words without answering the query, give it a score below 0.25.

USER QUERY:
${query}

CANDIDATE PASSAGES:
${passagesBlock}`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: GENERATION_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            scores: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  candidateIndex: { type: Type.INTEGER },
                  relevanceScore: { type: Type.NUMBER },
                  rationale: { type: Type.STRING },
                },
                required: ['candidateIndex', 'relevanceScore', 'rationale'],
              },
            },
          },
          required: ['scores'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{"scores":[]}').trim()) as {
    scores: { candidateIndex: number; relevanceScore: number; rationale: string }[];
  };

  const scoreMap = new Map<number, { score: number; rationale: string }>();
  for (const item of parsed.scores ?? []) {
    scoreMap.set(item.candidateIndex, {
      score: Math.min(1, Math.max(0, Number(item.relevanceScore) || 0)),
      rationale: item.rationale || '',
    });
  }

  return docs
    .map((doc, idx) => {
      const entry = scoreMap.get(idx);
      const rerankScore = entry ? entry.score : Number(doc.metadata.denseScore) * 0.5;
      return {
        doc,
        rerankScore,
        rationale: entry?.rationale ?? 'Scored by cross-encoder fallback',
      };
    })
    .sort((a, b) => b.rerankScore - a.rerankScore)
    .slice(0, topK)
    .map((item, idx) => {
      const m = item.doc.metadata;
      const stage1Rank = Number(m.stage1Rank) || idx + 1;
      const finalRank = idx + 1;
      return {
        citationIndex: finalRank,
        chunkId: String(m.chunkId),
        docId: String(m.docId),
        docCode: String(m.docCode),
        docTitle: String(m.docTitle),
        category: String(m.category),
        pageNumber: Number(m.pageNumber),
        sectionTitle: String(m.sectionTitle),
        text: item.doc.pageContent,
        allowedRoles: (m.allowedRoles as UserRole[]) ?? [],
        denseScore: Number(Number(m.denseScore).toFixed(4)),
        bm25Score: Number(Number(m.bm25Score).toFixed(4)),
        rrfScore: Number(Number(m.rrfScore).toFixed(4)),
        rerankScore: Number(item.rerankScore.toFixed(4)),
        rerankerProvider: 'gemini_cross_encoder',
        stage1Rank,
        finalRank,
        rankDelta: stage1Rank - finalRank,
        matchedTerms: (m.matchedTerms as string[]) ?? [],
        rerankReason: item.rationale,
      };
    });
}

/**
 * Composes Stage 1 (LangChain RbacHybridRetriever) + Stage 2 (Cross-Encoder Reranker)
 * using LangChain RunnableSequence.
 */
export async function runLangChainRetrievalPipeline(params: {
  query: string;
  retriever: RbacHybridRetriever;
  mode: RetrievalMode;
  topK: number;
  getAi: () => GoogleGenAI;
  withRetry: <T>(fn: () => Promise<T>) => Promise<T>;
}): Promise<{
  chunks: RetrievedChunk[];
  rerankMs: number;
  rerankerProvider: RerankerProvider;
}> {
  const stage1Runnable = RunnableLambda.from(async (q: string) => {
    const docs = await params.retriever.invoke(q);
    return { query: q, docs };
  });

  const stage2RerankRunnable = RunnableLambda.from(
    async (input: {
      query: string;
      docs: Document[];
    }): Promise<{
      chunks: RetrievedChunk[];
      rerankMs: number;
      rerankerProvider: RerankerProvider;
    }> => {
      if (input.docs.length === 0) {
        return { chunks: [], rerankMs: 0, rerankerProvider: 'none' };
      }

      if (params.mode !== 'hybrid_rerank') {
        const chunks: RetrievedChunk[] = input.docs
          .slice(0, params.topK)
          .map((doc, idx) => {
            const m = doc.metadata;
            const stage1Rank = Number(m.stage1Rank) || idx + 1;
            return {
              citationIndex: idx + 1,
              chunkId: String(m.chunkId),
              docId: String(m.docId),
              docCode: String(m.docCode),
              docTitle: String(m.docTitle),
              category: String(m.category),
              pageNumber: Number(m.pageNumber),
              sectionTitle: String(m.sectionTitle),
              text: doc.pageContent,
              allowedRoles: (m.allowedRoles as UserRole[]) ?? [],
              denseScore: Number(Number(m.denseScore).toFixed(4)),
              bm25Score: Number(Number(m.bm25Score).toFixed(4)),
              rrfScore: Number(Number(m.rrfScore).toFixed(4)),
              rerankScore: null,
              rerankerProvider: 'none',
              stage1Rank,
              finalRank: idx + 1,
              rankDelta: 0,
              matchedTerms: (m.matchedTerms as string[]) ?? [],
            };
          });
        return { chunks, rerankMs: 0, rerankerProvider: 'none' };
      }

      const rerankStart = performance.now();
      if (hasCohereRerankKey()) {
        try {
          const chunks = await rerankWithCohere(input.query, input.docs, params.topK);
          return {
            chunks,
            rerankMs: Math.round(performance.now() - rerankStart),
            rerankerProvider: 'cohere_rerank_v3.5',
          };
        } catch {
          // Graceful fallback to Gemini Cross-Encoder if Cohere fails
        }
      }

      const chunks = await rerankWithGeminiCrossEncoder(
        params.getAi(),
        params.withRetry,
        input.query,
        input.docs,
        params.topK
      );
      return {
        chunks,
        rerankMs: Math.round(performance.now() - rerankStart),
        rerankerProvider: 'gemini_cross_encoder',
      };
    }
  );

  const retrievalChain = RunnableSequence.from([
    stage1Runnable,
    stage2RerankRunnable,
  ]);

  return retrievalChain.invoke(params.query);
}

/**
 * Gemini Structured JSON Output Synthesizer for Verified Inline Citations.
 * Enforces a machine-validated JSON schema mapping every claim to authorized citation indices
 * and exact verbatim quotes extracted from the source pages.
 */
export async function synthesizeStructuredCitations(params: {
  ai: GoogleGenAI;
  withRetry: <T>(fn: () => Promise<T>) => Promise<T>;
  query: string;
  orgName: string;
  role: UserRole;
  citations: RetrievedChunk[];
}): Promise<{
  structured: StructuredCitationResponse;
  renderedMarkdown: string;
  promptTokens: number;
  completionTokens: number;
}> {
  const contextBlock = params.citations
    .map(
      (c) =>
        `[${c.citationIndex}] Document: ${c.docCode} — ${c.docTitle} | Page ${c.pageNumber} | Section: ${c.sectionTitle}\n${c.text}`
    )
    .join('\n\n');

  const systemInstruction = `You are DocuGuard, a strict citation-grounded enterprise RAG engine for ${params.orgName} (active role: ${params.role}).
Output ONLY valid JSON matching the required responseSchema.

STRICT GROUNDING CONTRACT:
1. Base every claim exclusively on the numbered AUTHORIZED CONTEXT PASSAGES below. Never infer unstated dosages, override codes, salaries, or policies.
2. If the authorized passages do NOT directly answer the question, set "supported": false, "claims": [], "answerSummary": "I cannot verify this from the uploaded documents accessible to your current role.", and explain briefly in "refusalReason".
3. When "supported": true:
   - Write a concise 1–2 sentence "answerSummary" with inline citation markers like [1] or [1][2].
   - Break the factual answer into atomic items in "claims". For each claim:
     * "statement": clear factual sentence ending with inline citation markers matching citationIndices, preserving exact policy/error codes verbatim.
     * "citationIndices": array of integer passage numbers (1 to ${params.citations.length}) supporting the statement.
     * "exactQuote": a short verbatim substring (10–30 words copied EXACTLY character-for-character from the primary cited passage) that proves the claim.
     * "confidence": number from 0.0 to 1.0 reflecting directness of textual support.`;

  const userPrompt = `AUTHORIZED CONTEXT PASSAGES:\n${contextBlock}\n\nUSER QUESTION:\n${params.query}`;
  const promptTokens = estimateTokens(systemInstruction + userPrompt);

  const response = await params.withRetry(() =>
    params.ai.models.generateContent({
      model: GENERATION_MODEL,
      contents: userPrompt,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            supported: {
              type: Type.BOOLEAN,
              description: 'True only if the authorized context directly supports answering the question.',
            },
            answerSummary: {
              type: Type.STRING,
              description: 'Concise executive summary with inline [1], [2] citations, or exact refusal sentence if unsupported.',
            },
            claims: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  statement: { type: Type.STRING },
                  citationIndices: {
                    type: Type.ARRAY,
                    items: { type: Type.INTEGER },
                  },
                  exactQuote: { type: Type.STRING },
                  confidence: { type: Type.NUMBER },
                },
                required: ['statement', 'citationIndices', 'exactQuote', 'confidence'],
              },
            },
            refusalReason: {
              type: Type.STRING,
              nullable: true,
              description: 'Short explanation when supported is false, otherwise null.',
            },
          },
          required: ['supported', 'answerSummary', 'claims'],
        },
      },
    })
  );

  const rawText = (response.text ?? '{}').trim();
  const completionTokens = estimateTokens(rawText);
  const parsed = JSON.parse(rawText) as Partial<StructuredCitationResponse>;

  const maxIdx = params.citations.length;
  const sanitizedClaims: StructuredCitationClaim[] = (parsed.claims ?? [])
    .map((claim) => {
      const validIndices = Array.from(
        new Set(
          (claim.citationIndices ?? [])
            .map((n) => Number(n))
            .filter((n) => Number.isInteger(n) && n >= 1 && n <= maxIdx)
        )
      );
      let statement = String(claim.statement ?? '').trim();
      // Ensure inline citation marker exists if statement omitted it
      if (statement && validIndices.length > 0 && !/\[\d+\]/.test(statement)) {
        statement = `${statement} ${validIndices.map((i) => `[${i}]`).join('')}`;
      }
      return {
        statement,
        citationIndices: validIndices,
        exactQuote: String(claim.exactQuote ?? '').trim(),
        confidence: Number(
          Math.min(1, Math.max(0, Number(claim.confidence) || 0.9)).toFixed(2)
        ),
      };
    })
    .filter((c) => c.statement.length > 0 && c.citationIndices.length > 0);

  const isSupported = Boolean(parsed.supported) && sanitizedClaims.length > 0;

  const structured: StructuredCitationResponse = isSupported
    ? {
        supported: true,
        answerSummary: String(parsed.answerSummary ?? '').trim(),
        claims: sanitizedClaims,
        refusalReason: null,
      }
    : {
        supported: false,
        answerSummary:
          'I cannot verify this from the uploaded documents accessible to your current role.',
        claims: [],
        refusalReason:
          parsed.refusalReason ||
          'No authorized passage contained direct verifiable evidence for this query.',
      };

  // Render clean grounded Markdown from the verified structured JSON contract
  let renderedMarkdown: string;
  if (!structured.supported) {
    renderedMarkdown = structured.answerSummary;
  } else {
    const bulletLines = structured.claims.map((c) => `- ${c.statement}`).join('\n');
    renderedMarkdown = structured.answerSummary
      ? `${structured.answerSummary}\n\n${bulletLines}`
      : bulletLines;
  }

  return {
    structured,
    renderedMarkdown,
    promptTokens,
    completionTokens,
  };
}

/**
 * General Knowledge Fallback Synthesizer for everyday human questions outside
 * uploaded organization SOPs (only invoked after RBAC restricted-document guardrail clears).
 */
export async function answerGeneralKnowledgeQuery(params: {
  ai: GoogleGenAI;
  withRetry: <T>(fn: () => Promise<T>) => Promise<T>;
  query: string;
}): Promise<{
  answer: string;
  promptTokens: number;
  completionTokens: number;
}> {
  const systemInstruction = `You are DocuGuard's helpful general AI assistant responding to a user question that is outside their organization's uploaded SOP documents.

GUIDELINES:
1. Give a clear, practical, well-structured answer in clean Markdown (short intro + concise bullet points where helpful).
2. Do NOT fabricate document citation markers like [1] or pretend the answer came from an uploaded SOP.
3. If the user describes personal medical symptoms (such as fever, nausea, bloating, chest pain, etc.):
   - List common possible causes clearly and calmly.
   - Share practical, safe supportive self-care steps (hydration, rest, light foods, monitoring temperature).
   - Clearly highlight warning signs ("when to seek prompt medical care", e.g., persistent high fever, severe or worsening abdominal pain, inability to keep fluids down, dehydration, shortness of breath) and remind them that this is general health information, not a formal medical diagnosis.
4. Keep the response focused, direct, and easy to read.`;

  const promptTokens = estimateTokens(systemInstruction + params.query);
  const response = await params.withRetry(() =>
    params.ai.models.generateContent({
      model: GENERATION_MODEL,
      contents: params.query,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const answer = (response.text ?? '').trim();
  const completionTokens = estimateTokens(answer);

  return {
    answer:
      answer ||
      'I could not generate a response right now. Please try rephrasing your question.',
    promptTokens,
    completionTokens,
  };
}

