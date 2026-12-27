import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, MessageSquare, Send, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api';
import { formatTime } from '../lib/format';

export function ChatPanel({ matchId, messages, user, token, onRequireAuth }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = setInterval(() => {
      setCooldownSec((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => clearInterval(t);
  }, [cooldownSec]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    const trimmed = text.trim();
    if (!trimmed || sending || cooldownSec > 0) return;

    setSending(true);
    setError(null);
    try {
      await api.sendChat(matchId, token, trimmed);
      setText('');
    } catch (err) {
      if (err.status === 422) {
        setError({ kind: 'mod', text: `Blocked by moderation: ${err.message}` });
      } else if (err.status === 429) {
        const wait = err.data?.retryAfterSec || 5;
        setCooldownSec(wait);
        setError({ kind: 'rate', text: err.message });
      } else {
        setError({ kind: 'err', text: err.message });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex h-[540px] flex-col rounded-2xl border border-slate-800/90 bg-[#0b1826]/85">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-sky-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-white">Live Fan Chat</h2>
        </div>
        <span className="text-[10px] font-medium text-slate-400">
          5 msgs / 10s · AI Moderated
        </span>
      </div>

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        className="kb-scroll flex-1 space-y-2.5 overflow-y-auto px-4 py-3"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center text-xs text-slate-400">
            <MessageSquare className="mb-2 h-6 w-6 text-slate-600" aria-hidden="true" />
            <p>No messages yet. Start the stadium banter!</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.userId === user?.id;
            return (
              <div
                key={m.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className={`font-semibold ${isMe ? 'text-emerald-300' : 'text-slate-300'}`}>
                    {m.userName}
                  </span>
                  {m.userRole === 'admin' && (
                    <ShieldCheck className="h-3 w-3 text-amber-400" aria-label="Admin" />
                  )}
                  <span className="tabular-nums text-slate-500">{formatTime(m.createdAt)}</span>
                </div>
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed break-words sm:text-[13px] ${
                    isMe
                      ? 'rounded-tr-sm bg-emerald-500/20 text-emerald-50 ring-1 ring-emerald-500/30'
                      : 'rounded-tl-sm bg-slate-800/80 text-slate-100 ring-1 ring-slate-700/60'
                  }`}
                >
                  {m.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-3 mb-2 flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
            error.kind === 'mod'
              ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
          }`}
        >
          {error.kind === 'mod' ? (
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{error.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="border-t border-slate-800/80 p-3">
        <div className="flex items-center gap-2">
          <label htmlFor="fan-chat-input" className="sr-only">
            Send a chat message
          </label>
          <input
            id="fan-chat-input"
            type="text"
            value={text}
            maxLength={300}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              !user
                ? 'Sign in to join fan chat…'
                : cooldownSec > 0
                  ? `Rate limited — wait ${cooldownSec}s…`
                  : 'Cheer for your team…'
            }
            disabled={!user || cooldownSec > 0}
            className="flex-1 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none disabled:opacity-60 sm:text-sm"
          />
          <button
            type="submit"
            aria-label="Send message"
            disabled={sending || cooldownSec > 0 || (user && !text.trim())}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
        {!user && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-2 w-full rounded-lg bg-slate-800/80 py-1.5 text-[11px] font-semibold text-emerald-300 transition hover:bg-slate-800"
          >
            Sign in or create a free fan account to chat
          </button>
        )}
      </form>
    </div>
  );
}
