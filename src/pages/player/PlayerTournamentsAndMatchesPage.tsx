import { collection, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import { Calendar, KeyRound, Lock } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { LeaderboardTable } from '../../components/LeaderboardTable';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { buildLeaderboard, formatDate, formatINR } from '../../lib/scoring';
import type { Match, MatchResult, MatchRoomDetails, TournamentRegistration } from '../../lib/types';

export function PlayerTournamentsAndMatchesPage({
  section,
}: {
  section: 'my-tournaments' | 'matches' | 'room-details' | 'results' | 'leaderboard' | 'stats';
}) {
  const { user } = useAuth();
  const [regs, setRegs] = useState<TournamentRegistration[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [rooms, setRooms] = useState<MatchRoomDetails[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);

  useEffect(() => {
    if (!user) return;
    getDocs(query(collection(db, 'tournamentRegistrations'), where('captainUid', '==', user.uid), limit(50))).then((s) =>
      setRegs(s.docs.map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration)),
    );
    getDocs(query(collection(db, 'matches'), limit(80))).then((s) =>
      setMatches(s.docs.map((d) => ({ id: d.id, ...d.data() }) as Match).sort((a, b) => a.matchNumber - b.matchNumber)),
    );
    getDocs(
      query(
        collection(db, 'matchRoomDetails'),
        where('published', '==', true),
        where('participantUids', 'array-contains', user.uid),
        limit(30),
      ),
    )
      .then((s) => setRooms(s.docs.map((d) => d.data() as MatchRoomDetails)))
      .catch(() => setRooms([]));

    const unsub = onSnapshot(
      query(collection(db, 'matchResults'), where('status', '==', 'published'), limit(300)),
      (s) => setResults(s.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult)),
    );
    return unsub;
  }, [user]);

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

  const titles = {
    'my-tournaments': 'My Tournaments',
    matches: 'Match Schedule',
    'room-details': 'Room Details',
    results: 'Match Results',
    leaderboard: 'Leaderboard',
    stats: 'My Statistics',
  };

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
                <tr><td colSpan={6} className="py-10 text-center text-[#71717A]">You haven&apos;t joined any tournaments yet.</td></tr>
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
                  <div className="font-semibold text-[#F5F5F7]">{m.tournamentName} — Match #{m.matchNumber}</div>
                  <div className="text-xs text-[#A1A1AA] mt-0.5 inline-flex items-center gap-2">
                    <Calendar className="w-3.5 h-3.5" /> {formatDate(m.matchDate)} {m.matchTime} · Map: {m.map}
                  </div>
                </div>
                <span className="text-xs text-[#F5B82E] font-medium">{m.status}</span>
              </div>
            ))
          )}
        </div>
      )}

      {section === 'room-details' && (
        <div className="space-y-4">
          {rooms.length === 0 ? (
            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-10 text-center space-y-2">
              <Lock className="w-8 h-8 mx-auto text-[#71717A]" />
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">No room details unlocked yet</h3>
              <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                Room IDs and passwords appear here strictly after your team registration is confirmed and the administrator publishes the lobby credentials.
              </p>
            </div>
          ) : (
            rooms.map((rm) => (
              <div key={rm.matchId} className="bg-[#111114] border border-[#F5B82E]/40 rounded-xl p-6 space-y-3">
                <div className="inline-flex items-center gap-2 text-xs text-[#F5B82E] font-semibold">
                  <KeyRound className="w-4 h-4" /> Match Lobby Credentials
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-4">
                    <div className="text-xs text-[#71717A]">Room ID</div>
                    <div className="font-mono text-2xl font-bold text-[#F5F5F7] mt-1">{rm.roomId}</div>
                  </div>
                  <div className="bg-[#08080A] border border-[#27272F] rounded-lg p-4">
                    <div className="text-xs text-[#71717A]">Password</div>
                    <div className="font-mono text-2xl font-bold text-[#F5B82E] mt-1">{rm.roomPassword}</div>
                  </div>
                </div>
                {rm.note && <p className="text-xs text-[#A1A1AA]">{rm.note}</p>}
              </div>
            ))
          )}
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
                <tr><td colSpan={7} className="py-10 text-center text-[#71717A]">No official match results published yet.</td></tr>
              ) : (
                (myResults.length ? myResults : results).map((r) => (
                  <tr key={r.id} className="border-b border-[#1E1E25] last:border-b-0">
                    <td className="py-3 px-4 text-[#D4D4D8]">{r.tournamentName}</td>
                    <td className="py-3 px-3 text-center font-mono">M{r.matchNumber}</td>
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{r.teamName}</td>
                    <td className="py-3 px-3 text-right font-mono">#{r.placement}</td>
                    <td className="py-3 px-3 text-right font-mono">{r.kills}</td>
                    <td className="py-3 px-3 text-center text-xs text-[#F5B82E]">{r.booyah ? 'Yes' : 'No'}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold text-[#F5F5F7]">{r.totalPoints}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {section === 'leaderboard' && <LeaderboardTable rows={leaderboard} title="Live GH LEAGUES Standings" />}

      {section === 'stats' && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            { label: 'Total Matches Played', value: stats.matchesPlayed },
            { label: 'Total Kills', value: stats.totalKills },
            { label: 'Total Booyahs', value: stats.totalBooyahs, gold: true },
            { label: 'Average Kills / Match', value: stats.avgKills },
            { label: 'Best Placement', value: stats.bestPlacement ? `#${stats.bestPlacement}` : '—' },
            { label: 'Total Points Earned', value: stats.totalPoints, gold: true },
          ].map((s) => (
            <div key={s.label} className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
              <div className="text-xs text-[#A1A1AA] mb-2">{s.label}</div>
              <div className={`font-display text-4xl font-bold tabular-nums ${s.gold ? 'text-[#F5B82E]' : 'text-[#F5F5F7]'}`}>
                {s.value}
              </div>
            </div>
          ))}
        </div>
      )}
    </PlayerLayout>
  );
}
