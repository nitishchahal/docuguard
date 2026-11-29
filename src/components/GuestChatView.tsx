import React, { useRef, useState } from 'react';
import {
  Send,
  Loader2,
  RotateCcw,
  AlertCircle,
  Globe,
  MessageSquareHeart,
  LogIn,
  Clock,
  RefreshCw,
} from 'lucide-react';
import type { UserProfile } from '../types/rag';

interface GuestTurn {
  id: string;
  query: string;
  answer: string;
  streaming: boolean;
  stageLabel: string;
  latencyMs?: number;
  error?: string;
}

interface GuestChatViewProps {
  /** True when browsing without signing in; false when embedded inside Home for pending-approval users */
  isGuest: boolean;
  user?: UserProfile | null;
  onExitToAuth?: () => void;
  onRefreshStatus?: () => void;
  refreshingStatus?: boolean;
}

const HEALTH_AND_GENERAL_PRESETS = [
  {
    label: 'Fever, Bloating & Nausea',
    prompt: 'I have fever, I feel like bloating, nausea. What could cause this and when should I see a doctor?',
    note: 'General health triage guidance',
  },
  {
    label: 'Sore Throat & Body Aches',
    prompt: 'I woke up with a sore throat, fatigue, and mild headache. What home care helps and what red flags should I watch for?',
    note: 'Symptom care & warning signs',
  },
  {
    label: 'Dehydration & Stomach Cramps',
    prompt: 'What are the best ways to rehydrate safely if I have mild stomach cramps and low appetite?',
    note: 'Everyday wellness advice',
  },
  {
    label: 'Sleep & Stress Fatigue',
    prompt: 'Why do I feel lightheaded and tired after several nights of poor sleep, and how can I recover safely?',
    note: 'General question',
  },
];

export const GuestChatView: React.FC<GuestChatViewProps> = ({
  isGuest,
  user,
  onExitToAuth,
  onRefreshStatus,
  refreshingStatus,
}) => {
  const [turns, setTurns] = useState<GuestTurn[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const runGuestQuery = async (queryText: string) => {
    const trimmed = queryText.trim();
    if (!trimmed || isStreaming) return;

    const turnId = `guest_${Date.now()}`;
    setTurns((prev) => [
      ...prev,
      {
        id: turnId,
        query: trimmed,
        answer: '',
        streaming: true,
        stageLabel: 'Generating general health & everyday guidance...',
      },
    ]);
    setInput('');
    setIsStreaming(true);

    setTimeout(() => {
      feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }, 40);

    try {
      const response = await fetch('/api/query/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: trimmed }),
      });

      if (!response.ok || !response.body) {
        const errBody = await response.json().catch(() => ({}));
        throw new Error(errBody.error || `Request failed (${response.status})`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventType = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventType === 'stage') {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? { ...t, stageLabel: String(payload.label ?? '') }
                  : t
              )
            );
          } else if (eventType === 'token') {
            const text = String(payload.text ?? '');
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId ? { ...t, answer: t.answer + text } : t
              )
            );
          } else if (eventType === 'done') {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      streaming: false,
                      latencyMs: payload.latency?.totalMs,
                    }
                  : t
              )
            );
          } else if (eventType === 'error') {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === turnId
                  ? {
                      ...t,
                      streaming: false,
                      error: payload.message || 'Unable to generate response.',
                    }
                  : t
              )
            );
          }
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to send question.';
      setTurns((prev) =>
        prev.map((t) =>
          t.id === turnId ? { ...t, streaming: false, error: msg } : t
        )
      );
    } finally {
      setIsStreaming(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-white">
      {/* Guest Standalone Header */}
      {isGuest && (
        <header className="h-14 px-5 bg-white border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              DocuGuard
            </span>
            <span className="text-slate-300">/</span>
            <span className="text-xs font-medium text-slate-700 truncate">
              Guest General & Health Assistant
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => setTurns([])}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Clear
              </button>
            )}
            {onExitToAuth && (
              <button
                type="button"
                onClick={onExitToAuth}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign In / Sign Up</span>
              </button>
            )}
          </div>
        </header>
      )}

      {/* Pending / Rejected Role Banner for Signed-In Unapproved Users */}
      {!isGuest && user && user.roleStatus !== 'approved' && (
        <div className="px-5 py-3 border-b border-amber-200 bg-amber-50/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 text-xs text-amber-950 min-w-0">
            <Clock className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {user.roleStatus === 'rejected' ? (
                <>
                  Your request for role <strong>{user.requestedRole}</strong> at{' '}
                  <strong>{user.orgName}</strong> was declined by an Administrator. You can request a different role in <strong>My Profile</strong> or continue using General & Health Chat below.
                </>
              ) : (
                <>
                  Role approval pending — you requested <strong>{user.requestedRole}</strong> at{' '}
                  <strong>{user.orgName}</strong>. Internal SOP documents unlock once an Admin confirms your role.
                </>
              )}
            </span>
          </div>
          {onRefreshStatus && (
            <button
              type="button"
              onClick={onRefreshStatus}
              disabled={refreshingStatus}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-950 bg-white border border-amber-300 rounded-md hover:bg-amber-100/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
              <span>{refreshingStatus ? 'Checking...' : 'Check Approval Status'}</span>
            </button>
          )}
        </div>
      )}

      {/* Isolation Info Strip */}
      <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Globe className="w-4 h-4 text-blue-700 shrink-0" />
          <span className="truncate">
            {isGuest
              ? 'Guest Mode — general & health AI assistance with zero access to private organization SOPs.'
              : 'General AI Knowledge Mode — private organization SOPs remain isolated until Admin approves your role.'}
          </span>
        </div>
        {!isGuest && turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      {/* Conversation Feed */}
      <div className="flex-1 overflow-y-auto px-5 py-6">
        {turns.length === 0 ? (
          <div className="max-w-2xl mx-auto py-6 space-y-6">
            <div>
              <div className="flex items-center gap-2 text-blue-700 text-xs font-medium mb-1.5">
                <MessageSquareHeart className="w-4 h-4" />
                <span>General & Everyday Health Assistant</span>
              </div>
              <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
                Ask any everyday question or health symptom
              </h1>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Describe symptoms like fever, bloating, nausea, or ask general wellness and everyday questions. Responses include practical guidance and clear warning signs for when to seek medical care.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">
                Try an example question
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {HEALTH_AND_GENERAL_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => runGuestQuery(p.prompt)}
                    className="text-left p-3.5 rounded-lg border border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70 transition-colors cursor-pointer group"
                  >
                    <div className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 transition-colors">
                      {p.label}
                    </div>
                    <div className="text-xs text-slate-600 mt-1 line-clamp-2 leading-relaxed">
                      {p.prompt}
                    </div>
                    <div className="text-[11px] text-slate-400 mt-2 font-mono">
                      {p.note}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-7">
            {turns.map((turn) => (
              <div key={turn.id} className="space-y-3">
                <div className="pb-2 border-b border-slate-100">
                  <div className="text-[11px] font-mono text-slate-500">
                    {isGuest ? 'Guest User' : `${user?.name ?? 'User'} (Pending Role)`} · General AI Knowledge
                  </div>
                  <p className="text-[15px] font-medium text-slate-900 mt-0.5">
                    {turn.query}
                  </p>
                </div>

                {turn.error ? (
                  <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2.5 text-xs text-red-800">
                    <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <div>{turn.error}</div>
                  </div>
                ) : turn.streaming && !turn.answer ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 shrink-0" />
                    <span>{turn.stageLabel}</span>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                      {turn.answer}
                    </div>
                    {!turn.streaming && (
                      <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] font-mono text-slate-500">
                        <span>General AI informational guidance · Not a substitute for professional medical diagnosis</span>
                        {turn.latencyMs !== undefined && (
                          <span className="tabular-nums">{turn.latencyMs} ms</span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            <div ref={feedEndRef} />
          </div>
        )}
      </div>

      {/* Sticky Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runGuestQuery(input);
        }}
        className="px-5 py-3.5 border-t border-slate-200 bg-white shrink-0"
      >
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isStreaming}
            placeholder="Describe your symptoms or ask any everyday question..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-45 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {isStreaming ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{isStreaming ? 'Answering' : 'Ask'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};
