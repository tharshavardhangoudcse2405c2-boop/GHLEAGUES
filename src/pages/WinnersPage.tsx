import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { Award, Trophy } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { db } from '../lib/firebase';
import { formatDate, formatINR } from '../lib/scoring';
import type { Prize } from '../lib/types';

export function WinnersPage() {
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(query(collection(db, 'prizes'), where('published', '==', true), limit(100)))
      .then((snap) => setPrizes(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Prize)))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  const byTournament = useMemo(() => {
    const map = new Map<string, Prize[]>();
    for (const p of prizes) {
      const list = map.get(p.tournamentId) || [];
      list.push(p);
      map.set(p.tournamentId, list);
    }
    return Array.from(map.entries()).map(([id, items]) => ({
      id,
      name: items[0].tournamentName,
      date: items[0].tournamentDate,
      items: [...items].sort((a, b) => a.rank - b.rank),
    }));
  }, [prizes]);

  return (
    <PublicLayout>
      <section className="max-w-[1280px] mx-auto px-6 py-12">
        <div className="mb-10">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F5F5F7]">Hall of Champions</h1>
          <p className="text-sm text-[#A1A1AA] mt-2">
            Official podium finishers and verified tournament prize awards.
          </p>
        </div>

        {loading ? (
          <div className="h-64 rounded-xl bg-[#111114] border border-[#27272F] animate-pulse" />
        ) : byTournament.length === 0 ? (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-12 text-center text-[#71717A]">
            <Award className="w-8 h-8 mx-auto mb-3 opacity-40" />
            <p className="text-sm">Published tournament winners will appear here after championship finals.</p>
          </div>
        ) : (
          <div className="space-y-12">
            {byTournament.map((tour) => (
              <div key={tour.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
                  <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">{tour.name}</h2>
                  <span className="text-xs text-[#A1A1AA]">{formatDate(tour.date)}</span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {tour.items.map((p) => {
                    const style =
                      p.rank === 1
                        ? 'border-[#F5B82E]/60 bg-[#F5B82E]/[0.05] text-[#F5B82E]'
                        : p.rank === 2
                          ? 'border-[#D4D4D8]/40 bg-white/[0.03] text-[#E4E4E7]'
                          : 'border-[#B45309]/50 bg-[#B45309]/[0.05] text-[#D97706]';
                    const rankText = p.rank === 1 ? '1st Place — Champion' : p.rank === 2 ? '2nd Place — Runner Up' : p.rank === 3 ? '3rd Place' : `#${p.rank} Place`;
                    return (
                      <div key={p.id} className={`border rounded-xl p-6 ${style.split(' ').slice(0, 2).join(' ')}`}>
                        <div className={`inline-flex items-center gap-1.5 text-xs font-semibold mb-3 ${style.split(' ')[2]}`}>
                          <Trophy className="w-4 h-4" /> {rankText}
                        </div>
                        <h3 className="font-display text-3xl font-bold text-[#F5F5F7] mb-3">{p.teamName}</h3>
                        <div className="font-mono text-2xl font-bold text-[#F5B82E] tabular-nums">
                          {formatINR(p.amount)}
                        </div>
                        <div className="text-xs text-[#A1A1AA] mt-2">Payout Status: {p.status}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
