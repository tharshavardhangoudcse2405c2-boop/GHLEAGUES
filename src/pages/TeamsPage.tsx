import { collection, getDocs, limit, query } from 'firebase/firestore';
import { Search, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { db } from '../lib/firebase';
import type { Team } from '../lib/types';

export function TeamsPage() {
  const [teams, setTeams] = useState<Team[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(query(collection(db, 'teams'), limit(100)))
      .then((snap) => setTeams(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team)))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teams;
    return teams.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.teamCode.toLowerCase().includes(q) ||
        t.captainName.toLowerCase().includes(q),
    );
  }, [teams, search]);

  return (
    <PublicLayout>
      <section className="max-w-[1280px] mx-auto px-6 py-12">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F5F5F7]">Registered Teams</h1>
            <p className="text-sm text-[#A1A1AA] mt-2">
              Official Free Fire squads competing across GH LEAGUES events.
            </p>
          </div>
          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search team or code..."
              className="w-full pl-9 pr-3 py-2.5 bg-[#111114] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] placeholder:text-[#71717A] focus:border-[#F5B82E] focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => <div key={i} className="h-52 rounded-xl bg-[#111114] border border-[#27272F] animate-pulse" />)}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-12 text-center text-[#71717A]">
            <Users className="w-8 h-8 mx-auto mb-3 opacity-40" />
            <p className="text-sm">No teams registered yet.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((team) => (
              <div key={team.id} className="bg-[#111114] border border-[#27272F] rounded-xl p-6 flex flex-col">
                <div className="flex items-start justify-between gap-3 mb-4">
                  <div>
                    <div className="font-mono text-xs text-[#F5B82E] mb-1">{team.teamCode}</div>
                    <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">{team.name}</h2>
                    <div className="text-xs text-[#A1A1AA]">Captain: {team.captainName}</div>
                  </div>
                  <div className="w-11 h-11 rounded-lg bg-[#17171C] border border-[#27272F] flex items-center justify-center font-display text-lg font-bold text-[#F5B82E] shrink-0">
                    {(team.tag || team.name.slice(0, 2)).toUpperCase()}
                  </div>
                </div>
                <div className="text-xs text-[#A1A1AA] border-t border-[#1E1E25] pt-3 space-y-1.5 mb-4">
                  {(team.roster || []).map((m, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-2">
                      <span className="truncate text-[#D4D4D8]">{m.name} {m.isSubstitute ? '(Sub)' : ''}</span>
                      <span className="font-mono text-[#71717A] shrink-0">{m.freeFireUid}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-auto pt-3 border-t border-[#1E1E25] flex items-center justify-between text-xs font-mono tabular-nums text-[#A1A1AA]">
                  <span>{team.totalPoints || 0} pts</span>
                  <span>{team.booyahs || 0} Booyah</span>
                  <span>{team.totalKills || 0} kills</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
