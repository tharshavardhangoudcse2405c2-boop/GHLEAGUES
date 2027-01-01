import { collection, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { PublicLayout } from '../components/PublicLayout';
import { db } from '../lib/firebase';
import { buildLeaderboard } from '../lib/scoring';
import type { MatchResult, Tournament } from '../lib/types';

export function LeaderboardPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selectedTournament, setSelectedTournament] = useState<string>('all');
  const [results, setResults] = useState<MatchResult[]>([]);

  useEffect(() => {
    getDocs(query(collection(db, 'tournaments'), limit(50)))
      .then((snap) => setTournaments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament)))
      .catch((err) => console.error(err));

    const unsub = onSnapshot(
      query(collection(db, 'matchResults'), where('status', '==', 'published'), limit(500)),
      (snap) => setResults(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult)),
      (err) => console.error(err),
    );
    return unsub;
  }, []);

  const filteredResults = useMemo(() => {
    if (selectedTournament === 'all') return results;
    return results.filter((r) => r.tournamentId === selectedTournament);
  }, [results, selectedTournament]);

  const rows = useMemo(() => buildLeaderboard(filteredResults), [filteredResults]);

  const activeName =
    selectedTournament === 'all'
      ? 'Global GH LEAGUES Leaderboard'
      : tournaments.find((t) => t.id === selectedTournament)?.name || 'Tournament Leaderboard';

  return (
    <PublicLayout>
      <section className="max-w-[1280px] mx-auto px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F5F5F7]">
              Live Leaderboard
            </h1>
            <p className="text-sm text-[#A1A1AA] mt-2">
              Tie-breaker order: Total Points → Booyahs → Total Kills → Best Placement.
            </p>
          </div>
          <select
            value={selectedTournament}
            onChange={(e) => setSelectedTournament(e.target.value)}
            className="px-4 py-2.5 bg-[#111114] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
          >
            <option value="all">All Tournaments (Global)</option>
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <LeaderboardTable rows={rows} title={activeName} />
      </section>
    </PublicLayout>
  );
}
