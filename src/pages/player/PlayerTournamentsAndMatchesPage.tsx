import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Bell,
  BellOff,
  BellRing,
  Calendar,
  Check,
  Clock,
  Copy,
  KeyRound,
  Lock,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LeaderboardTable } from '../../components/LeaderboardTable';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import {
  formatCountdown,
  parseMatchStartIST,
  showBrowserNotification,
} from '../../lib/reminders';
import { buildLeaderboard, formatDate, formatINR } from '../../lib/scoring';
import type {
  Match,
  MatchNotification,
  MatchResult,
  MatchRoomDetails,
  TournamentRegistration,
} from '../../lib/types';

export function PlayerTournamentsAndMatchesPage({
  section,
}: {
  section:
    | 'my-tournaments'
    | 'matches'
    | 'room-details'
    | 'reminders'
    | 'results'
    | 'leaderboard'
    | 'stats';
}) {
  const { user } = useAuth();
  const [regs, setRegs] = useState<TournamentRegistration[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [rooms, setRooms] = useState<MatchRoomDetails[]>([]);
  const [reminders, setReminders] = useState<MatchNotification[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedKey, setCopiedKey] = useState('');
  const [pushPerm, setPushPerm] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unsupported',
  );
  const firedAlertsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!user) return;
    getDocs(
      query(
        collection(db, 'tournamentRegistrations'),
        where('captainUid', '==', user.uid),
        limit(50),
      ),
    ).then((s) =>
      setRegs(s.docs.map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration)),
    );
    getDocs(query(collection(db, 'matches'), limit(100))).then((s) =>
      setMatches(
        s.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Match)
          .sort((a, b) => a.matchNumber - b.matchNumber),
      ),
    );
    const unsubRooms = onSnapshot(
      query(
        collection(db, 'matchRoomDetails'),
        where('published', '==', true),
        where('participantUids', 'array-contains', user.uid),
        limit(40),
      ),
      (s) => setRooms(s.docs.map((d) => d.data() as MatchRoomDetails)),
      () => setRooms([]),
    );
    const unsubRem = onSnapshot(
      query(
        collection(db, 'matchNotifications'),
        where('userId', '==', user.uid),
        limit(80),
      ),
      (s) =>
        setReminders(
          s.docs
            .map((d) => ({ id: d.id, ...d.data() }) as MatchNotification)
            .sort((a, b) => (b.scheduledAt || '').localeCompare(a.scheduledAt || '')),
        ),
      () => setReminders([]),
    );
    const unsubResults = onSnapshot(
      query(collection(db, 'matchResults'), where('status', '==', 'published'), limit(300)),
      (s) => setResults(s.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult)),
    );
    return () => {
      unsubRooms();
      unsubRem();
      unsubResults();
    };
  }, [user]);

  // 1-second tick for live countdown timers
  useEffect(() => {
    if (section !== 'room-details' && section !== 'reminders') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [section]);

  // Server-backed reminder check when viewing reminders/room-details
  useEffect(() => {
    if (!user || !rooms.length || (section !== 'reminders' && section !== 'room-details')) return;
    const checkDue = async () => {
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/reminders/evaluate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            matches: rooms.map((rm) => ({
              matchId: rm.matchId,
              matchDate: rm.matchDate || '',
              matchTime: rm.matchTime || '',
              reminderMinutes: rm.reminderMinutes || [30, 10, 0],
            })),
          }),
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          due?: Array<{ matchId: string; type: string; minutesBefore: number }>;
        };
        if (pushPerm !== 'granted') return;
        for (const item of data.due || []) {
          const key = `${item.matchId}_${item.type}`;
          if (firedAlertsRef.current.has(key)) continue;
          firedAlertsRef.current.add(key);
          const rm = rooms.find((r) => r.matchId === item.matchId);
          if (rm) {
            void showBrowserNotification(
              item.minutesBefore === 0
                ? `Match Starting Now: M${rm.matchNumber || ''}`
                : `${item.minutesBefore}m Reminder: ${rm.tournamentName || 'GH LEAGUES'} M${rm.matchNumber || ''}`,
              `Room ID: ${rm.roomId} · Password: ${rm.roomPassword}`,
            );
          }
        }
      } catch {
        // Non-blocking background check
      }
    };
    void checkDue();
    const poll = window.setInterval(() => void checkDue(), 60000);
    return () => window.clearInterval(poll);
  }, [user, rooms, section, pushPerm]);

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // Clipboard may be restricted
    }
  };

  const handleEnablePush = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPerm('unsupported');
      return;
    }
    try {
      const p = await Notification.requestPermission();
      setPushPerm(p);
      if (p === 'granted') {
        void showBrowserNotification(
          'GH LEAGUES Match Reminders Enabled',
          'You will receive browser alerts before your confirmed tournament matches.',
        );
      }
    } catch {
      // Ignore permission dialog cancellation
    }
  };

  const markReminderRead = async (rem: MatchNotification) => {
    if (rem.read) return;
    try {
      await updateDoc(doc(db, 'matchNotifications', rem.id), { read: true });
    } catch {
      // Non-blocking
    }
  };

  const matchById = useMemo(() => {
    const map = new Map<string, Match>();
    matches.forEach((m) => map.set(m.id, m));
    return map;
  }, [matches]);

  const myTeamIds = useMemo(() => new Set(regs.map((r) => r.teamId)), [regs]);
  const myResults = useMemo(() => results.filter((r) => myTeamIds.has(r.teamId)), [results, myTeamIds]);
  const leaderboard = useMemo(() => buildLeaderboard(results), [results]);

  const stats = useMemo(() => {
    const matchesPlayed = myResults.length;
    const totalKills = myResults.reduce((s, r) => s + r.kills, 0);
    const totalBooyahs = myResults.filter((r) => r.booyah).length;
    const totalPoints = myResults.reduce((s, r) => s + r.totalPoints, 0);
    const avgKills = matchesPlayed ? (totalKills / matchesPlayed).toFixed(1) : '0.0';
    const bestPlacement = matchesPlayed ? Math.min(...myResults.map((r) => r.placement)) : null;
    return { matchesPlayed, totalKills, totalBooyahs, totalPoints, avgKills, bestPlacement };
  }, [myResults]);

  const unreadRemindersCount = useMemo(
    () => reminders.filter((r) => !r.read && r.deliveryStatus !== 'cancelled').length,
    [reminders],
  );

  const titles = {
    'my-tournaments': 'My Tournaments',
    matches: 'Match Schedule',
    'room-details': 'Room Details',
    reminders: 'My Match Reminders',
    results: 'Match Results',
    leaderboard: 'Leaderboard',
    stats: 'My Statistics',
  };

  const renderRoomCards = () =>
    rooms.length === 0 ? (
      <div className="bg-[#111114] border border-[#27272F] rounded-xl p-10 text-center space-y-2">
        <Lock className="w-8 h-8 mx-auto text-[#71717A]" />
        <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">No room details unlocked yet</h3>
        <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
          Room IDs, passwords, and live countdown timers appear here strictly after your team registration
          is confirmed and an administrator publishes the lobby credentials.
        </p>
      </div>
    ) : (
      <div className="space-y-4">
        {rooms.map((rm) => {
          const matchObj = matchById.get(rm.matchId);
          const dateStr = rm.matchDate || matchObj?.matchDate || '';
          const timeStr = rm.matchTime || matchObj?.matchTime || '19:30 IST';
          const startDate = parseMatchStartIST(dateStr, timeStr);
          const countdown = formatCountdown(startDate, nowMs);
          const titleText = `${rm.tournamentName || matchObj?.tournamentName || 'Tournament'} — Match #${
            rm.matchNumber || matchObj?.matchNumber || ''
          } (${rm.map || matchObj?.map || 'TBD'})`;

          return (
            <div
              key={rm.matchId}
              className="bg-[#111114] border border-[#F5B82E]/40 rounded-xl p-6 space-y-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs text-[#F5B82E] font-semibold">
                    <KeyRound className="w-4 h-4" /> Confirmed Lobby Credentials
                  </div>
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mt-1">
                    {titleText}
                  </h3>
                  <div className="text-xs text-[#A1A1AA] mt-0.5">
                    {dateStr ? formatDate(dateStr) : 'Date TBD'} · {timeStr} (Asia/Kolkata)
                  </div>
                </div>

                <div
                  className={`px-3.5 py-2 rounded-lg border text-right ${
                    countdown.isLive
                      ? 'bg-[#DC2626]/20 border-[#DC2626]/50 text-[#FCA5A5]'
                      : countdown.isPast
                        ? 'bg-[#17171C] border-[#27272F] text-[#71717A]'
                        : 'bg-[#F5B82E]/10 border-[#F5B82E]/40 text-[#FDE68A]'
                  }`}
                >
                  <div className="text-[10px] uppercase tracking-wider inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {countdown.isLive || countdown.isPast ? 'Status' : 'Match Starts In'}
                  </div>
                  <div className="font-mono text-lg font-bold tabular-nums">{countdown.label}</div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#71717A]">Room ID</div>
                    <div className="font-mono text-2xl font-bold text-[#F5F5F7] mt-1">
                      {rm.roomId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(rm.roomId, `id_${rm.matchId}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-[#F5F5F7] shrink-0"
                  >
                    {copiedKey === `id_${rm.matchId}` ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#F5B82E]" /> COPY ROOM ID
                      </>
                    )}
                  </button>
                </div>

                <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-4 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#71717A]">Password</div>
                    <div className="font-mono text-2xl font-bold text-[#F5B82E] mt-1">
                      {rm.roomPassword}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(rm.roomPassword, `pw_${rm.matchId}`)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-[#F5F5F7] shrink-0"
                  >
                    {copiedKey === `pw_${rm.matchId}` ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#4ADE80]" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#F5B82E]" /> COPY PASSWORD
                      </>
                    )}
                  </button>
                </div>
              </div>

              {rm.note && <p className="text-xs text-[#A1A1AA]">{rm.note}</p>}
            </div>
          );
        })}
      </div>
    );

  return (
    <PlayerLayout title={titles[section]}>
      {section === 'my-tournaments' && (
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 text-left">Code</th>
                <th className="py-3 px-4 text-left">Tournament</th>
                <th className="py-3 px-4 text-left">Squad</th>
                <th className="py-3 px-3 text-right">Entry Fee</th>
                <th className="py-3 px-4 text-left">Payment</th>
                <th className="py-3 px-4 text-left">Status</th>
              </tr>
            </thead>
            <tbody>
              {regs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#71717A]">
                    You haven&apos;t joined any tournaments yet.
                  </td>
                </tr>
              ) : (
                regs.map((r) => (
                  <tr key={r.id} className="border-b border-[#1E1E25] last:border-b-0">
                    <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{r.registrationCode}</td>
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{r.tournamentName}</td>
                    <td className="py-3 px-4 text-[#D4D4D8]">{r.teamName}</td>
                    <td className="py-3 px-3 text-right font-mono">{formatINR(r.entryFee)}</td>
                    <td className="py-3 px-4 text-xs">{r.paymentStatus}</td>
                    <td className="py-3 px-4 text-xs text-[#F5B82E]">{r.approvalStatus}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {section === 'matches' && (
        <div className="bg-[#111114] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
          {matches.length === 0 ? (
            <p className="p-8 text-center text-sm text-[#71717A]">No matches scheduled yet.</p>
          ) : (
            matches.map((m) => (
              <div key={m.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-[#F5F5F7]">
                    {m.tournamentName} — Match #{m.matchNumber}
                  </div>
                  <div className="text-xs text-[#A1A1AA] mt-0.5 inline-flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5" /> {formatDate(m.matchDate)} {m.matchTime} · Map:{' '}
                    {m.map}
                  </div>
                </div>
                <span className="text-xs text-[#F5B82E] font-medium">{m.status}</span>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'room-details' && renderRoomCards()}

      {section === 'reminders' && (
        <div className="space-y-6">
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#F5B82E]">
                <BellRing className="w-4 h-4" /> MY MATCH REMINDERS
                {unreadRemindersCount > 0 && (
                  <span className="px-2 py-0.5 rounded bg-[#DC2626] text-white text-[10px]">
                    {unreadRemindersCount} new
                  </span>
                )}
              </div>
              <p className="text-xs text-[#A1A1AA]">
                Live IST countdowns, room credentials, and scheduled alerts (30m, 10m, and match start)
                for your confirmed tournaments.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleEnablePush()}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                pushPerm === 'granted'
                  ? 'bg-[#16A34A]/15 border border-[#16A34A]/40 text-[#4ADE80]'
                  : 'bg-[#F5B82E] text-[#08080A] hover:bg-[#E0A21B]'
              }`}
            >
              {pushPerm === 'granted' ? (
                <>
                  <Bell className="w-3.5 h-3.5" /> Browser Alerts Active
                </>
              ) : pushPerm === 'unsupported' ? (
                <>
                  <BellOff className="w-3.5 h-3.5" /> Push Unsupported
                </>
              ) : (
                <>
                  <BellRing className="w-3.5 h-3.5" /> Enable Browser Alerts
                </>
              )}
            </button>
          </div>

          {renderRoomCards()}

          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#27272F] bg-[#0C0C0F]">
              <h3 className="font-display text-xl font-bold text-[#F5F5F7]">
                Reminder Delivery Log
              </h3>
            </div>
            {reminders.length === 0 ? (
              <div className="p-8 text-center text-sm text-[#71717A]">
                No match reminders scheduled for your account yet.
              </div>
            ) : (
              <div className="divide-y divide-[#1E1E25]">
                {reminders.map((rem) => (
                  <div
                    key={rem.id}
                    onClick={() => void markReminderRead(rem)}
                    className={`p-5 cursor-pointer transition-colors hover:bg-[#17171C] ${
                      !rem.read && rem.deliveryStatus !== 'cancelled' ? 'bg-[#F5B82E]/[0.04]' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-sm text-[#F5F5F7] inline-flex items-center gap-2">
                        {!rem.read && rem.deliveryStatus !== 'cancelled' && (
                          <span className="w-2 h-2 rounded-full bg-[#F5B82E]" />
                        )}
                        {rem.title}
                      </div>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          rem.deliveryStatus === 'sent'
                            ? 'bg-[#16A34A]/15 text-[#4ADE80] border-[#16A34A]/30'
                            : rem.deliveryStatus === 'cancelled'
                              ? 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/30'
                              : 'bg-[#F5B82E]/15 text-[#FDE68A] border-[#F5B82E]/30'
                        }`}
                      >
                        {rem.deliveryStatus}
                      </span>
                    </div>
                    <pre className="whitespace-pre-wrap font-sans text-xs text-[#A1A1AA] mt-2 leading-relaxed">
                      {rem.message}
                    </pre>
                    <div className="flex flex-wrap gap-3 mt-3 text-[10px] text-[#71717A]">
                      <span>In-App: {rem.channelInApp}</span>
                      <span>
                        Email:{' '}
                        {rem.channelEmailStatus === 'not_configured'
                          ? 'Not configured'
                          : rem.channelEmailStatus}
                      </span>
                      <span>
                        Push: {pushPerm === 'granted' ? 'browser enabled' : rem.channelPushStatus}
                      </span>
                      <span>Scheduled: {formatDate(rem.scheduledAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'results' && (
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 text-left">Tournament</th>
                <th className="py-3 px-3 text-center">Match</th>
                <th className="py-3 px-4 text-left">Team</th>
                <th className="py-3 px-3 text-right">Pos</th>
                <th className="py-3 px-3 text-right">Kills</th>
                <th className="py-3 px-3 text-center">Booyah</th>
                <th className="py-3 px-4 text-right text-[#F5B82E]">Total Pts</th>
              </tr>
            </thead>
            <tbody>
              {(myResults.length ? myResults : results).length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#71717A]">
                    No official match results published yet.
                  </td>
                </tr>
              ) : (
                (myResults.length ? myResults : results).map((r) => (
                  <tr key={r.id} className="border-b border-[#1E1E25] last:border-b-0">
                    <td className="py-3 px-4 text-[#D4D4D8]">{r.tournamentName}</td>
                    <td className="py-3 px-3 text-center font-mono">M{r.matchNumber}</td>
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{r.teamName}</td>
                    <td className="py-3 px-3 text-right font-mono">#{r.placement}</td>
                    <td className="py-3 px-3 text-right font-mono">{r.kills}</td>
                    <td className="py-3 px-3 text-center text-xs text-[#F5B82E]">
                      {r.booyah ? 'Yes' : 'No'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#F5F5F7]">
                      {r.totalPoints}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {section === 'leaderboard' && (
        <LeaderboardTable rows={leaderboard} title="Live GH LEAGUES Standings" />
      )}

      {section === 'stats' && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            { label: 'Total Matches Played', value: stats.matchesPlayed },
            { label: 'Total Kills', value: stats.totalKills },
            { label: 'Total Booyahs', value: stats.totalBooyahs, gold: true },
            { label: 'Average Kills / Match', value: stats.avgKills },
            {
              label: 'Best Placement',
              value: stats.bestPlacement ? `#${stats.bestPlacement}` : '—',
            },
            { label: 'Total Points Earned', value: stats.totalPoints, gold: true },
          ].map((s) => (
            <div key={s.label} className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
              <div className="text-xs text-[#A1A1AA] mb-2">{s.label}</div>
              <div
                className={`font-display text-4xl font-bold tabular-nums ${
                  s.gold ? 'text-[#F5B82E]' : 'text-[#F5F5F7]'
                }`}
              >
                {s.value}
              </div>
            </div>
          ))}
        </div>
      )}
    </PlayerLayout>
  );
}
