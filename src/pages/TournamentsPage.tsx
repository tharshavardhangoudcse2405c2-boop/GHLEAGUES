import { collection, getDocs, limit, query } from 'firebase/firestore';
import { Calendar, Search, Trophy, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CountdownTimer } from '../components/CountdownTimer';
import { PublicLayout } from '../components/PublicLayout';
import { getTournamentBanner } from '../lib/assets';
import { db } from '../lib/firebase';
import { formatDate, formatINR } from '../lib/scoring';
import type { Tournament, TournamentStatus } from '../lib/types';

const STATUS_TABS: Array<'All' | TournamentStatus> = [
  'All',
  'Registration Open',
  'Live',
  'Upcoming',
  'Completed',
];

export function TournamentsPage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [statusFilter, setStatusFilter] = useState<'All' | TournamentStatus>('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getDocs(query(collection(db, 'tournaments'), limit(60)))
      .then((snap) => setTournaments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament)))
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tournaments.filter((t) => {
      if (
        t.publicationStatus === 'Unpublished' ||
        t.publicationStatus === 'Archived' ||
        t.publicationStatus === 'Draft' ||
        t.status === 'Archived' ||
        t.status === 'Pending Approval' ||
        t.status === 'Rejected' ||
        t.approvalStatus === 'Pending Admin Approval' ||
        t.approvalStatus === 'Rejected'
      ) {
        return false;
      }
      if (statusFilter !== 'All' && t.status !== statusFilter) return false;
      if (q && !t.name.toLowerCase().includes(q) && !(t.maps || []).join(' ').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [tournaments, statusFilter, search]);

  return (
    <PublicLayout>
      <section className="max-w-[1280px] mx-auto px-6 py-12">
        <div className="mb-8">
          <h1 className="font-display text-4xl sm:text-5xl font-bold text-[#F5F5F7]">Tournaments</h1>
          <p className="text-sm text-[#A1A1AA] mt-2">
            Browse open Free Fire championships, inspect prize pools and rules, and register your squad.
          </p>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div className="flex items-center gap-1 p-1 bg-[#111114] border border-[#27272F] rounded-lg overflow-x-auto">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStatusFilter(tab)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  statusFilter === tab
                    ? 'bg-[#F5B82E] text-[#08080A] font-semibold'
                    : 'text-[#A1A1AA] hover:text-[#F5F5F7]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tournament or map..."
              className="w-full pl-9 pr-3 py-2.5 bg-[#111114] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] placeholder:text-[#71717A] focus:border-[#F5B82E] focus:outline-none"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-80 rounded-xl bg-[#111114] border border-[#27272F] animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-12 text-center">
            <Trophy className="w-8 h-8 mx-auto mb-3 text-[#71717A]" />
            <p className="text-sm text-[#A1A1AA]">No tournaments match your current filter.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((t) => (
              <Link
                key={t.id}
                to={`/tournaments/${t.id}`}
                className="group bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden hover:border-[#F5B82E]/50 transition-colors flex flex-col"
              >
                <div className="relative aspect-[16/9] bg-[#17171C] overflow-hidden">
                  <img
                    src={getTournamentBanner(t.bannerUrl, t.maps)}
                    alt={t.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-[#A1A1AA] mb-1.5">
                    <span className={t.status === 'Live' ? 'text-[#EF4444] font-semibold' : t.status === 'Registration Open' ? 'text-[#F5B82E] font-medium' : ''}>
                      {t.status}
                    </span>
                    <span className="mx-2">·</span>
                    <span>{t.gameMode || 'Squad'}</span>
                    <span className="mx-2">·</span>
                    <span>{(t.maps || ['Bermuda']).join(', ')}</span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-3 group-hover:text-[#F5B82E]">
                    {t.name}
                  </h2>
                  <div className="grid grid-cols-2 gap-4 py-3 border-y border-[#1E1E25] mb-4">
                    <div>
                      <div className="text-xs text-[#71717A]">Prize Pool</div>
                      <div className="font-mono font-semibold text-[#F5B82E] tabular-nums">{formatINR(t.prizePool)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-[#71717A]">Entry Fee</div>
                      <div className="font-mono font-semibold text-[#F5F5F7] tabular-nums">
                        {t.entryFee === 0 ? 'Free' : formatINR(t.entryFee)}
                      </div>
                    </div>
                  </div>
                  <div className="mt-auto flex items-center justify-between text-xs text-[#A1A1AA]">
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" /> {formatDate(t.tournamentDate)}
                    </span>
                    {t.status === 'Upcoming' || t.status === 'Registration Open' ? (
                      <CountdownTimer targetDate={t.tournamentDate} />
                    ) : (
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" /> {t.registeredCount || 0}/{t.maxTeams}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </PublicLayout>
  );
}
