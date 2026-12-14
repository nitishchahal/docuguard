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
  ShieldCheck,
  Sparkles,
  ArrowUp,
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
        stageLabel: 'Generating general health & everyday guidance',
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
    <div className="relative flex-1 flex flex-col min-h-0 overflow-hidden bg-[#f4f2eb] text-[#1d2b24]">
      <div className="pointer-events-none absolute inset-0 opacity-70">
        <div className="absolute -left-24 -top-32 h-96 w-96 rounded-full bg-[#dce4d2]/70 blur-3xl" />
        <div className="absolute -right-28 top-1/3 h-80 w-80 rounded-full bg-[#eadfc7]/55 blur-3xl" />
      </div>

      {/* Guest Standalone Header */}
      {isGuest && (
        <header className="relative z-20 h-16 px-5 sm:px-7 border-b border-[#d9d5c8]/80 bg-[#f8f7f1]/85 backdrop-blur-xl flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#315b47] text-[#f6f4e9] shadow-[0_6px_18px_rgba(49,91,71,.18)]">
              <MessageSquareHeart className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-display text-[17px] font-bold tracking-tight text-[#20372b] whitespace-nowrap">
                  DocuGuard
                </span>
                <span className="hidden sm:inline-flex rounded-full border border-[#d9d7cc] bg-white/70 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-[#68746d]">
                  General care
                </span>
              </div>
              <p className="hidden sm:block text-[10px] font-medium tracking-wide text-[#788077]">
                Everyday health & wellness assistant
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {turns.length > 0 && (
              <button
                type="button"
                onClick={() => setTurns([])}
                className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-[#66736b] hover:bg-white/80 hover:text-[#20372b] transition-all cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Clear chat</span>
              </button>
            )}
            {onExitToAuth && (
              <button
                type="button"
                onClick={onExitToAuth}
                className="inline-flex items-center gap-2 rounded-full border border-[#315b47] bg-[#315b47] px-4 py-2 text-xs font-semibold text-[#fffdf6] shadow-[0_5px_16px_rgba(49,91,71,.16)] hover:bg-[#244635] transition-all cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </header>
      )}

      {/* Pending / Rejected Role Banner for Signed-In Unapproved Users */}
      {!isGuest && user && user.roleStatus !== 'approved' && (
        <div className="relative z-20 px-5 py-3 border-b border-[#d7c69e] bg-[#f6eedb]/90 backdrop-blur-xl flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 text-xs text-[#68532f] min-w-0">
            <Clock className="w-4 h-4 text-[#9a8055] shrink-0" />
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#68532f] bg-white/70 border border-[#d7c69e] rounded-full hover:bg-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
              <span>{refreshingStatus ? 'Checking...' : 'Check Approval Status'}</span>
            </button>
          )}
        </div>
      )}

      {/* Isolation Info Strip */}
      <div className="relative z-20 px-5 sm:px-7 py-2.5 border-b border-[#ddd9cd]/80 bg-[#faf9f4]/75 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#68746d] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <ShieldCheck className="w-4 h-4 text-[#315b47] shrink-0" />
          <span className="truncate">
            {isGuest
              ? 'Private by design · General guidance only · No organization data access'
              : 'General knowledge mode · Private organization data remains isolated'}
          </span>
        </div>
        {!isGuest && turns.length > 0 && (
          <button
            type="button"
            onClick={() => setTurns([])}
            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#68746d] hover:text-[#20372b] cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear
          </button>
        )}
      </div>

      {/* Conversation Feed */}
      <div className="relative z-10 flex-1 overflow-y-auto px-5 sm:px-7 py-8 sm:py-10">
        {turns.length === 0 ? (
          <div className="max-w-4xl mx-auto">
            <section className="relative overflow-hidden rounded-[28px] border border-[#d9d5c8] bg-[#fffefa]/90 px-6 py-8 sm:px-10 sm:py-10 shadow-[0_22px_60px_rgba(57,65,49,.08)]">
              <div className="absolute right-0 top-0 h-40 w-40 rounded-bl-[120px] bg-[#eef1e6]" />
              <div className="absolute right-8 top-8 h-16 w-16 rounded-full border border-[#d8dccc]" />
              <div className="relative max-w-2xl">
                <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-[#d9d7cc] bg-white/75 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-[#617362]">
                  <Sparkles className="h-3.5 w-3.5 text-[#9a8055]" />
                  Thoughtful everyday guidance
                </div>
                <h1 className="font-display max-w-[14ch] text-[2.25rem] sm:text-[3.15rem] font-bold leading-[1.05] tracking-[-0.045em] text-[#20372b]">
                  Ask with confidence.
                  <span className="block text-[#687b62]">Feel informed.</span>
                </h1>
                <p className="mt-5 max-w-xl text-sm sm:text-[15px] leading-7 text-[#66736b]">
                  Describe symptoms or ask an everyday health question. Receive clear, practical guidance with important warning signs—without sharing private organization information.
                </p>
              </div>
            </section>

            <div className="mt-7">
              <div className="mb-3 flex items-end justify-between gap-4">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#7b826f]">
                    Suggested conversations
                  </p>
                  <p className="mt-1 text-xs text-[#68746d]">Choose a starting point or write your own below.</p>
                </div>
                <Globe className="hidden sm:block h-4 w-4 text-[#9a8055]" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {HEALTH_AND_GENERAL_PRESETS.map((p) => (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => runGuestQuery(p.prompt)}
                    className="group relative text-left overflow-hidden rounded-2xl border border-[#dad8cf] bg-[#fffefa]/75 p-5 hover:-translate-y-0.5 hover:border-[#becabb] hover:bg-[#fffefa] hover:shadow-[0_12px_30px_rgba(57,65,49,.07)] transition-all cursor-pointer"
                  >
                    <div className="absolute inset-y-0 left-0 w-[3px] bg-[#315b47] opacity-0 group-hover:opacity-100 transition-opacity" />
                    <div className="text-sm font-semibold text-[#26382e] group-hover:text-[#315b47] transition-colors">
                      {p.label}
                    </div>
                    <div className="text-xs text-[#68746d] mt-2 line-clamp-2 leading-relaxed">
                      {p.prompt}
                    </div>
                    <div className="mt-3 flex items-center justify-between">
                      <span className="text-[9px] font-bold uppercase tracking-[0.14em] text-[#8a8f85]">
                      {p.note}
                      </span>
                      <ArrowUp className="h-3.5 w-3.5 rotate-45 text-[#9a8055] opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-8">
            {turns.map((turn) => (
              <article key={turn.id} className="space-y-4">
                <div className="ml-auto max-w-[88%] rounded-[22px] rounded-br-md bg-[#315b47] px-5 py-4 text-[#fffdf6] shadow-[0_10px_28px_rgba(49,91,71,.14)]">
                  <div className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.15em] text-[#c7d3c9]">
                    {isGuest ? 'Guest' : `${user?.name ?? 'User'} · Pending role`}
                  </div>
                  <p className="text-sm leading-6">
                    {turn.query}
                  </p>
                </div>

                {turn.error ? (
                  <div className="p-4 rounded-2xl bg-[#fff2ef] border border-[#edcbc4] flex items-start gap-3 text-xs text-[#9a3f32]">
                    <AlertCircle className="w-4 h-4 text-[#b84f40] shrink-0 mt-0.5" />
                    <div>{turn.error}</div>
                  </div>
                ) : turn.streaming && !turn.answer ? (
                  <div className="flex items-center gap-3 rounded-2xl border border-[#ddd9cd] bg-[#fffefa]/75 px-5 py-4 text-xs text-[#68746d]">
                    <div className="grid h-8 w-8 place-items-center rounded-full bg-[#edf1e9]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#315b47] shrink-0" />
                    </div>
                    <span className="font-medium">{turn.stageLabel}</span>
                  </div>
                ) : (
                  <div className="rounded-[22px] border border-[#d9d5c8] bg-[#fffefa]/90 p-5 sm:p-6 shadow-[0_12px_36px_rgba(57,65,49,.055)]">
                    <div className="mb-4 flex items-center gap-2 text-[9px] font-bold uppercase tracking-[0.16em] text-[#617362]">
                      <Sparkles className="h-3.5 w-3.5 text-[#9a8055]" />
                      DocuGuard guidance
                    </div>
                    <div className="text-sm sm:text-[15px] text-[#26382e] leading-7 whitespace-pre-wrap">
                      {turn.answer}
                    </div>
                    {!turn.streaming && (
                      <div className="mt-5 pt-4 border-t border-[#e5e2d9] flex flex-wrap items-center justify-between gap-2 text-[10px] text-[#7b826f]">
                        <span>Informational guidance · Not a substitute for professional medical diagnosis</span>
                        {turn.latencyMs !== undefined && (
                          <span className="tabular-nums">{turn.latencyMs} ms</span>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </article>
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
        className="relative z-20 px-5 sm:px-7 py-4 border-t border-[#d9d5c8]/80 bg-[#f8f7f1]/90 backdrop-blur-xl shrink-0"
      >
        <div className="max-w-3xl mx-auto flex items-center gap-2 rounded-[18px] border border-[#d2d1c7] bg-[#fffefa] p-1.5 shadow-[0_10px_30px_rgba(57,65,49,.08)] focus-within:border-[#8ba18f] focus-within:ring-4 focus-within:ring-[#315b47]/8 transition-all">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={isStreaming}
            placeholder="Describe your symptoms or ask any everyday question..."
            className="flex-1 px-3.5 py-2.5 text-sm bg-transparent text-[#26382e] placeholder:text-[#92988f] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            className="inline-flex h-10 items-center gap-2 rounded-[13px] bg-[#315b47] px-4 text-xs font-semibold text-[#fffdf6] shadow-[0_5px_14px_rgba(49,91,71,.2)] hover:bg-[#244635] disabled:opacity-40 disabled:shadow-none transition-all cursor-pointer whitespace-nowrap shrink-0"
          >
            {isStreaming ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5" />
            )}
            <span>{isStreaming ? 'Thinking' : 'Ask'}</span>
          </button>
        </div>
        <p className="mt-2 text-center text-[9px] uppercase tracking-[0.14em] text-[#92988f]">
          For general information only · Seek urgent care for severe or worsening symptoms
        </p>
      </form>
    </div>
  );
};
