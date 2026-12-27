import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Send, ShieldCheck, Sparkles, Volume2, VolumeX } from 'lucide-react';
import { api } from '../lib/api';

const QUICK_QUESTIONS = [
  'Who is the top scorer?',
  'Who took the most wickets?',
  'What is the current score and run rate?',
  'How many fours and sixes so far?',
  'Which over was the most expensive?',
  'What is the weather at the stadium?',
];

export function AskMatchPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [speakAnswers, setSpeakAnswers] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [entries, setEntries] = useState([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask anything about the live match — top scorer, wickets, run rate, extras, or over breakdowns. Every answer is grounded strictly in the stored ball-by-ball ledger and refuses what the data cannot prove.',
      engine: 'grounding-guard',
      grounded: true,
    },
  ]);
  const recognitionRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    setVoiceSupported(Boolean(SR));
  }, []);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [entries.length, loading]);

  function speakText(txt) {
    if (!speakAnswers || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(txt);
      utter.rate = 1.04;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore synthesis failure
    }
  }

  async function askQuestion(rawQ) {
    const q = String(rawQ || '').trim();
    if (!q || loading) return;

    const userEntry = { id: `u-${Date.now()}`, role: 'user', text: q };
    setEntries((prev) => [...prev, userEntry]);
    setQuestion('');
    setLoading(true);

    try {
      const res = await api.askMatch(matchId, q);
      const ans = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        text: res.answer,
        engine: res.engine || 'grounded',
        refused: Boolean(res.refused),
        grounded: res.grounded !== false,
      };
      setEntries((prev) => [...prev, ans]);
      speakText(res.answer);
    } catch (err) {
      setEntries((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          text: `Error: ${err.message}`,
          engine: 'error',
          isError: true,
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  function toggleVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;

    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const rec = new SR();
    rec.lang = 'en-IN';
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let finalTranscript = '';

    rec.onstart = () => setListening(true);
    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalTranscript += chunk;
        else interim += chunk;
      }
      setQuestion(finalTranscript || interim);
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => {
      setListening(false);
      if (finalTranscript.trim()) {
        askQuestion(finalTranscript.trim());
      }
    };

    recognitionRef.current = rec;
    rec.start();
  }

  return (
    <div className="flex h-[560px] flex-col rounded-2xl border border-slate-800/90 bg-[#0b1826]/85">
      <div className="flex items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="font-display text-sm font-bold text-white">Ask the Match</h2>
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <ShieldCheck className="h-2.5 w-2.5" aria-hidden="true" />
            Grounded
          </span>
        </div>

        <button
          type="button"
          onClick={() => setSpeakAnswers((v) => !v)}
          aria-label={speakAnswers ? 'Mute voice replies' : 'Read answers aloud'}
          title={speakAnswers ? 'Voice reply ON' : 'Voice reply OFF'}
          className={`inline-flex h-7.5 w-7.5 items-center justify-center rounded-lg border transition ${
            speakAnswers
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-slate-700/70 bg-slate-900/70 text-slate-400 hover:text-slate-200'
          }`}
        >
          {speakAnswers ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Quick suggestions */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-slate-800/60 px-3 py-2 no-scrollbar">
        {QUICK_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => askQuestion(q)}
            disabled={loading}
            className="shrink-0 rounded-full border border-slate-700/70 bg-slate-900/80 px-3 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-200 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Conversation */}
      <div ref={listRef} role="log" aria-live="polite" className="kb-scroll flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {entries.map((e) => (
          <div
            key={e.id}
            className={`flex flex-col ${e.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed sm:text-[13px] ${
                e.role === 'user'
                  ? 'rounded-tr-sm bg-sky-500/20 text-sky-50 ring-1 ring-sky-500/35'
                  : e.refused
                    ? 'rounded-tl-sm border border-amber-500/30 bg-amber-500/10 text-amber-100'
                    : e.isError
                      ? 'rounded-tl-sm border border-rose-500/30 bg-rose-500/10 text-rose-200'
                      : 'rounded-tl-sm border border-slate-700/70 bg-slate-900/90 text-slate-100'
              }`}
            >
              <p>{e.text}</p>
              {e.role === 'assistant' && !e.isError && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span>{e.refused ? 'Refused (out of data scope)' : 'Verified against live ledger'}</span>
                  <span className="text-slate-600">·</span>
                  <span className="font-mono text-slate-500">{e.engine}</span>
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span className="h-2 w-2 animate-ping rounded-full bg-emerald-400" />
            Checking ball-by-ball ledger…
          </div>
        )}
      </div>

      {/* Input + Voice button */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          askQuestion(question);
        }}
        className="border-t border-slate-800/80 p-3"
      >
        <div className="flex items-center gap-2">
          {voiceSupported && (
            <button
              type="button"
              onClick={toggleVoice}
              aria-label={listening ? 'Stop voice input' : 'Ask by voice'}
              title={listening ? 'Listening… click to stop' : 'Voice Ask the Match'}
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                listening
                  ? 'animate-pulse border-rose-400 bg-rose-500 text-white'
                  : 'border-slate-700/80 bg-slate-900/80 text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300'
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <label htmlFor="ask-match-input" className="sr-only">
            Ask a question about the match
          </label>
          <input
            id="ask-match-input"
            type="text"
            value={question}
            maxLength={300}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={listening ? 'Listening to your question…' : 'Ask e.g. Who is the top scorer?'}
            className="flex-1 rounded-xl border border-slate-700/80 bg-slate-950/70 px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none sm:text-sm"
          />
          <button
            type="submit"
            aria-label="Submit question"
            disabled={loading || !question.trim()}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </div>
  );
}
