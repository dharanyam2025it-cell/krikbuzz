import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { api, getStoredAuth, setStoredAuth } from './lib/api';
import { createMatchSocket } from './lib/ws';
import {
  getNotificationPermission,
  loadOfflineSnapshot,
  registerServiceWorker,
  requestNotificationPermission,
  saveOfflineSnapshot,
  sendWicketNotification,
} from './lib/pwa';
import { Header } from './components/Header';
import { Scoreboard } from './components/Scoreboard';
import { InningsBanner } from './components/InningsBanner';
import { BallFeed } from './components/BallFeed';
import { PredictionsPanel } from './components/PredictionsPanel';
import { LeaderboardPanel } from './components/LeaderboardPanel';
import { ChatPanel } from './components/ChatPanel';
import { AskMatchPanel } from './components/AskMatchPanel';
import { ScorecardTab } from './components/ScorecardTab';
import { AdminPanel } from './components/AdminPanel';
import { AuthModal } from './components/AuthModal';

const TABS = [
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
  { id: 'scorecard', label: 'Scorecard', icon: BarChart3 },
  { id: 'leaderboard', label: 'Leaders', icon: Trophy },
];

export default function App() {
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  const [match, setMatch] = useState(null);
  const [scorecard, setScorecard] = useState(null);
  const [balls, setBalls] = useState([]);
  const [summaries, setSummaries] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [activeTab, setActiveTab] = useState('live');
  const [wsStatus, setWsStatus] = useState('connecting');
  const [viewerCount, setViewerCount] = useState(0);
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [offlineSavedAt, setOfflineSavedAt] = useState(null);
  const [flashKind, setFlashKind] = useState(null);
  const [toast, setToast] = useState(null);

  const [auth, setAuth] = useState(() => getStoredAuth());
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [wicketAlerts, setWicketAlerts] = useState(() => getNotificationPermission() === 'granted');

  const socketRef = useRef(null);
  const wicketAlertsRef = useRef(wicketAlerts);
  wicketAlertsRef.current = wicketAlerts;

  const showToast = useCallback((text, tone = 'emerald') => {
    setToast({ text, tone });
    setTimeout(() => setToast(null), 4000);
  }, []);

  // Register PWA service worker + online/offline listeners
  useEffect(() => {
    registerServiceWorker();
    const goOnline = () => setIsOffline(false);
    const goOffline = () => setIsOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  // Validate stored token on load
  useEffect(() => {
    if (!auth.token) return;
    api
      .me(auth.token)
      .then((res) => {
        setAuth((prev) => ({ ...prev, user: res.user }));
        setStoredAuth(auth.token, res.user);
      })
      .catch(() => {
        setAuth({ token: null, user: null });
        setStoredAuth(null, null);
      });
  }, []);

  // Persist offline scorecard snapshot whenever match/scorecard updates
  useEffect(() => {
    if (match && scorecard) {
      saveOfflineSnapshot(match.id, { match, scorecard, summaries, balls: balls.slice(0, 30) });
    }
  }, [match, scorecard, summaries, balls]);

  // Load matches list + active match state + connect WebSocket
  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      setLoading(true);
      setLoadError('');
      try {
        const [matchesRes, detailRes, ballsRes, chatRes, lbRes] = await Promise.all([
          api.listMatches(),
          api.getMatch(selectedMatchId),
          api.getBallsSince(selectedMatchId, 0),
          api.getChat(selectedMatchId, 50),
          api.getLeaderboard(selectedMatchId),
        ]);
        if (cancelled) return;

        setMatches(matchesRes.matches || []);
        setMatch(detailRes.match);
        setScorecard(detailRes.match.scorecard);
        setSummaries(detailRes.summaries || []);
        setViewerCount(detailRes.match.viewerCount || 0);

        const loadedBalls = [...(ballsRes.balls || [])].reverse();
        setBalls(loadedBalls);
        setChatMessages(chatRes.messages || []);
        setLeaderboard(lbRes.leaderboard || []);
        setOfflineSavedAt(null);

        const initialSeq = ballsRes.latestSeq || detailRes.match.lastSeq || 0;

        // Open WebSocket with replay from initialSeq
        socketRef.current?.close();
        socketRef.current = createMatchSocket({
          matchId: selectedMatchId,
          initialSeq,
          onStatus: (st) => {
            if (!cancelled) setWsStatus(st);
          },
          onEvent: (evt) => {
            if (cancelled) return;
            handleRealtimeEvent(evt);
          },
        });
      } catch (err) {
        if (cancelled) return;
        const cached = loadOfflineSnapshot(selectedMatchId);
        if (cached) {
          setMatch(cached.match);
          setScorecard(cached.scorecard);
          setSummaries(cached.summaries || []);
          setBalls(cached.balls || []);
          setOfflineSavedAt(cached.savedAt);
        } else {
          setLoadError(err.message || 'Unable to load match data.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    function handleRealtimeEvent(evt) {
      if (evt.type === 'connected') {
        setViewerCount(evt.viewerCount || 0);
        return;
      }

      if (evt.type === 'ball') {
        setBalls((prev) => {
          if (prev.some((b) => b.seq === evt.seq)) return prev;
          return [evt, ...prev].slice(0, 120);
        });
        if (evt.scorecard) {
          setScorecard(evt.scorecard);
          setMatch((prev) =>
            prev
              ? {
                  ...prev,
                  lastSeq: evt.seq,
                  status: evt.scorecard.status,
                  currentInnings: evt.scorecard.currentInnings,
                  currentCycle: evt.scorecard.cycle,
                  target: evt.scorecard.target,
                  winner: evt.scorecard.winner,
                  resultText: evt.scorecard.resultText,
                }
              : prev
          );
        }

        if (evt.isWicket) {
          setFlashKind('wicket');
          setTimeout(() => setFlashKind(null), 900);
          showToast(`WICKET! ${evt.batter} out b ${evt.bowler}`, 'rose');
          if (wicketAlertsRef.current) {
            sendWicketNotification(evt);
          }
        } else if (evt.runsBat === 4 || evt.runsBat === 6) {
          setFlashKind('boundary');
          setTimeout(() => setFlashKind(null), 700);
        }
        return;
      }

      if (evt.type === 'commentary') {
        setBalls((prev) =>
          prev.map((b) =>
            b.id === evt.ballId || b.seq === evt.seq
              ? { ...b, commentary: evt.commentary, commentaryEngine: evt.engine }
              : b
          )
        );
        return;
      }

      if (evt.type === 'chat' && evt.message) {
        setChatMessages((prev) => {
          if (prev.some((m) => m.id === evt.message.id)) return prev;
          return [...prev, evt.message].slice(-120);
        });
        return;
      }

      if (evt.type === 'leaderboard' && Array.isArray(evt.leaderboard)) {
        setLeaderboard(evt.leaderboard);
        return;
      }

      if (evt.type === 'prediction_result') {
        showToast(
          `Over ${evt.over} finished: ${evt.actualRuns} runs (${evt.actualBucket}) · predictions scored!`,
          'sky'
        );
        if (auth.token) {
          api
            .getMyPredictions(selectedMatchId, auth.token)
            .then((r) => setPredictions(r.predictions || []))
            .catch(() => {});
        }
        return;
      }

      if (evt.type === 'innings_summary' && evt.summary) {
        setSummaries((prev) => {
          const others = prev.filter((s) => s.innings !== evt.summary.innings);
          return [...others, evt.summary].sort((a, b) => a.innings - b.innings);
        });
        return;
      }

      if (evt.type === 'match_reset') {
        setSummaries([]);
        setPredictions([]);
        api
          .getMatch(selectedMatchId)
          .then((r) => {
            setMatch(r.match);
            setScorecard(r.match.scorecard);
          })
          .catch(() => {});
        showToast('New live match started! Sequences keep climbing.', 'emerald');
      }
    }

    bootstrap();

    return () => {
      cancelled = true;
      socketRef.current?.close();
    };
  }, [selectedMatchId]);

  // Load user's predictions whenever user or match changes
  useEffect(() => {
    if (!auth.token) {
      setPredictions([]);
      return;
    }
    api
      .getMyPredictions(selectedMatchId, auth.token)
      .then((res) => setPredictions(res.predictions || []))
      .catch(() => {});
  }, [selectedMatchId, auth.token]);

  async function handleToggleWicketAlerts() {
    if (wicketAlerts) {
      setWicketAlerts(false);
      showToast('Wicket notifications muted.', 'slate');
      return;
    }
    const perm = await requestNotificationPermission();
    if (perm === 'granted') {
      setWicketAlerts(true);
      showToast('Wicket push notifications enabled!', 'emerald');
    } else if (perm === 'unsupported') {
      showToast('Browser notifications are not supported on this device.', 'amber');
    } else {
      showToast('Notification permission denied in browser settings.', 'amber');
    }
  }

  function handleAuthSuccess(token, user) {
    setAuth({ token, user });
    setStoredAuth(token, user);
    showToast(`Signed in as ${user.name}${user.role === 'admin' ? ' (Admin)' : ''}`, 'emerald');
  }

  function handleLogout() {
    setAuth({ token: null, user: null });
    setStoredAuth(null, null);
    setPredictions([]);
    showToast('Logged out.', 'slate');
  }

  return (
    <div className="min-h-dvh pb-20 lg:pb-8">
      <Header
        matches={matches}
        selectedMatchId={selectedMatchId}
        onSelectMatch={setSelectedMatchId}
        wsStatus={wsStatus}
        viewerCount={viewerCount}
        isOffline={isOffline}
        user={auth.user}
        onOpenAuth={() => setAuthModalOpen(true)}
        onLogout={handleLogout}
        wicketAlerts={wicketAlerts}
        onToggleWicketAlerts={handleToggleWicketAlerts}
      />

      {/* Live Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 left-1/2 z-40 w-[92%] max-w-md -translate-x-1/2 lg:bottom-6"
        >
          <div
            className={`rounded-xl border px-4 py-2.5 text-center text-xs font-semibold shadow-xl backdrop-blur-md ${
              toast.tone === 'rose'
                ? 'border-rose-400/50 bg-rose-950/90 text-rose-100'
                : toast.tone === 'sky'
                  ? 'border-sky-400/50 bg-sky-950/90 text-sky-100'
                  : toast.tone === 'amber'
                    ? 'border-amber-400/50 bg-amber-950/90 text-amber-100'
                    : 'border-emerald-400/50 bg-emerald-950/90 text-emerald-100'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-4 px-3 pt-4 sm:px-5">
        {loadError && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-4 text-sm text-rose-200"
          >
            {loadError}
          </div>
        )}

        {/* Hero Live Scoreboard */}
        <Scoreboard
          match={match}
          scorecard={scorecard}
          flashKind={flashKind}
          isOffline={isOffline}
          offlineSavedAt={offlineSavedAt}
        />

        {/* G2: AI Innings Summary */}
        <InningsBanner summaries={summaries} />

        {/* Admin Controls */}
        <AdminPanel matchId={selectedMatchId} token={auth.token} user={auth.user} />

        {/* Desktop Tabs (primary 2-col layout below) */}
        <nav
          aria-label="Match centre sections"
          className="hidden gap-1.5 rounded-2xl border border-slate-800/80 bg-[#0b1826]/70 p-1.5 lg:flex"
        >
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex flex-1 items-center justify-center gap-2 rounded-xl py-2 text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/20'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                {t.label}
              </button>
            );
          })}
        </nav>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Primary Column */}
          <div className="lg:col-span-7">
            {activeTab === 'live' && <BallFeed balls={balls} loading={loading} />}
            {activeTab === 'predict' && (
              <PredictionsPanel
                matchId={selectedMatchId}
                scorecard={scorecard}
                user={auth.user}
                token={auth.token}
                predictions={predictions}
                onPredictionAdded={(p) => setPredictions((prev) => [p, ...prev])}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}
            {activeTab === 'chat' && (
              <ChatPanel
                matchId={selectedMatchId}
                messages={chatMessages}
                user={auth.user}
                token={auth.token}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}
            {activeTab === 'ask' && <AskMatchPanel matchId={selectedMatchId} />}
            {activeTab === 'scorecard' && <ScorecardTab match={match} scorecard={scorecard} />}
            {activeTab === 'leaderboard' && (
              <LeaderboardPanel leaderboard={leaderboard} currentUserId={auth.user?.id} />
            )}
          </div>

          {/* Right Rail (always visible on desktop for a live match-centre feel) */}
          <aside className="hidden space-y-4 lg:col-span-5 lg:block">
            {activeTab !== 'ask' && <AskMatchPanel matchId={selectedMatchId} />}
            {activeTab !== 'chat' && (
              <ChatPanel
                matchId={selectedMatchId}
                messages={chatMessages}
                user={auth.user}
                token={auth.token}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}
            {activeTab === 'chat' && (
              <PredictionsPanel
                matchId={selectedMatchId}
                scorecard={scorecard}
                user={auth.user}
                token={auth.token}
                predictions={predictions}
                onPredictionAdded={(p) => setPredictions((prev) => [p, ...prev])}
                onRequireAuth={() => setAuthModalOpen(true)}
              />
            )}
            {activeTab === 'ask' && (
              <LeaderboardPanel leaderboard={leaderboard} currentUserId={auth.user?.id} />
            )}
          </aside>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-800/90 bg-[#07111a]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
      >
        <div className="grid grid-cols-6">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`flex flex-col items-center justify-center gap-0.5 py-2.5 text-[10px] font-semibold transition ${
                  active ? 'text-emerald-400' : 'text-slate-500 hover:text-slate-300'
                }`}
              >
                <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
