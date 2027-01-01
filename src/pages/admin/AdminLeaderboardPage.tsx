import { collection, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { LeaderboardTable } from '../../components/LeaderboardTable';
import { db } from '../../lib/firebase';
import { buildLeaderboard } from '../../lib/scoring';
import type { MatchResult, Tournament } from '../../lib/types';

export function AdminLeaderboardPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [selected, setSelected] = useState('all');
  const [results, setResults] = useState<MatchResult[]>([]);

  useEffect(() => {
    getDocs(query(collection(db, 'tournaments'), limit(50))).then((snap) =>
      setTournaments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament)),
    );
    const unsub = onSnapshot(
      query(collection(db, 'matchResults'), where('status', '==', 'published'), limit(500)),
      (snap) => setResults(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult)),
    );
    return unsub;
  }, []);

  const rows = useMemo(
    () => buildLeaderboard(selected === 'all' ? results : results.filter((r) => r.tournamentId === selected)),
    [results, selected],
  );

  return (
    <AdminLayout title="Leaderboard Management">
      <div className="space-y-6">
        <div className="flex justify-end">
          <select value={selected} onChange={(e) => setSelected(e.target.value)} className="px-4 py-2.5 bg-[#111114] border border-[#27272F] rounded-lg text-sm">
            <option value="all">Global Leaderboard</option>
            {tournaments.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </div>
        <LeaderboardTable rows={rows} title="Official Admin Leaderboard" />
      </div>
    </AdminLayout>
  );
}
