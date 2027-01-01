import { collection, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowRight, Calendar, Trophy, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CountdownTimer } from '../components/CountdownTimer';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { PublicLayout } from '../components/PublicLayout';
import { ASSETS, getTournamentBanner } from '../lib/assets';
import { db } from '../lib/firebase';
import { buildLeaderboard, formatDate, formatINR } from '../lib/scoring';
import type { Announcement, MatchResult, Prize, Team, Tournament } from '../lib/types';

export function HomePage() {
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [prizes, setPrizes] = useState<Prize[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadInitial() {
      try {
        const [tSnap, teamSnap, prizeSnap, annSnap] = await Promise.all([
          getDocs(query(collection(db, 'tournaments'), limit(24))),
          getDocs(query(collection(db, 'teams'), limit(40))),
          getDocs(query(collection(db, 'prizes'), where('published', '==', true), limit(12))),
          getDocs(query(collection(db, 'announcements'), limit(6))),
        ]);
        if (!active) return;
        setTournaments(tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament));
        setTeams(teamSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
        setPrizes(prizeSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Prize));
        setAnnouncements(annSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Announcement));
      } catch (err) {
        console.error('Homepage load error:', err);
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadInitial();

    // Real-time subscription for published match results (live leaderboard)
    const resultsQ = query(
      collection(db, 'matchResults'),
      where('status', '==', 'published'),
      limit(200),
    );
    const unsub = onSnapshot(
      resultsQ,
      (snap) => {
        setResults(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult));
      },
      (err) => console.error('Leaderboard listener error:', err),
    );

    return () => {
      active = false;
      unsub();
    };
  }, []);

  const leaderboard = useMemo(() => buildLeaderboard(results), [results]);
  const top3 = leaderboard.slice(0, 3);
  const latestResults = useMemo(
    () => [...results].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5),
    [results],
  );
  const visibleTournaments = useMemo(
    () =>
      tournaments.filter(
        (t) =>
          t.publicationStatus !== 'Unpublished' &&
          t.publicationStatus !== 'Archived' &&
          t.publicationStatus !== 'Draft' &&
          t.status !== 'Archived' &&
          t.status !== 'Pending Approval' &&
          t.status !== 'Rejected' &&
          t.approvalStatus !== 'Pending Admin Approval' &&
          t.approvalStatus !== 'Rejected',
      ),
    [tournaments],
  );
  const totalPrizeMoney = useMemo(
    () => visibleTournaments.reduce((sum, t) => sum + (t.prizePool || 0), 0),
    [visibleTournaments],
  );
  const totalPlayers = useMemo(
    () => teams.reduce((sum, t) => sum + (t.roster?.length || 0), 0),
    [teams],
  );
  const featuredTournaments = useMemo(
    () =>
      [...visibleTournaments]
        .sort((a, b) => {
          const order: Record<string, number> = {
            Live: 0,
            'Registration Open': 1,
            Upcoming: 2,
            'Registration Closed': 3,
            Completed: 4,
            Cancelled: 5,
            Archived: 6,
            'Pending Approval': 7,
            Rejected: 8,
          };
          return (order[a.status] ?? 9) - (order[b.status] ?? 9);
        })
        .slice(0, 6),
    [visibleTournaments],
  );

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-[#27272F]">
        <div className="relative min-h-[540px] flex items-center">
          <img
            src={ASSETS.heroArena}
            alt="GH LEAGUES championship arena stage"
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#08080A] via-[#08080A]/85 to-[#08080A]/45" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08080A] via-transparent to-transparent" />

          <div className="relative z-10 max-w-[1280px] mx-auto w-full px-6 py-20">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-[#F5B82E] mb-4">
                Official Free Fire Esports Circuit
              </p>
              <h1
                className="font-display font-extrabold text-[#F5F5F7] leading-[0.98] tracking-tight mb-5"
                style={{ fontSize: 'clamp(2.75rem, 6vw, 4.75rem)', textWrap: 'balance' }}
              >
                Play Hard. Win Big. Rule the Battle.
              </h1>
              <p className="text-base sm:text-lg text-[#D4D4D8] max-w-xl leading-relaxed mb-8">
                Compete in structured Free Fire squad tournaments with automatic placement and kill scoring, real-time leaderboards, and verified cash prize payouts.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] transition-colors whitespace-nowrap"
                >
                  Register Now <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/tournaments"
                  className="inline-flex items-center gap-2 px-6 py-3 bg-[#17171C]/90 border border-[#3F3F46] text-[#F5F5F7] font-semibold text-sm rounded-lg hover:border-[#F5B82E]/60 transition-colors whitespace-nowrap"
                >
                  Explore Tournaments
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width 4-Column Platform Stats Row */}
        <div className="bg-[#0C0C0F] border-t border-[#27272F]">
          <div className="max-w-[1280px] mx-auto px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
            <div>
              <div className="font-display text-4xl font-bold text-[#F5F5F7] tabular-nums">
                {teams.length}
              </div>
              <div className="text-xs text-[#A1A1AA] mt-1">Registered Squads</div>
            </div>
            <div>
              <div className="font-display text-4xl font-bold text-[#F5F5F7] tabular-nums">
                {totalPlayers}
              </div>
              <div className="text-xs text-[#A1A1AA] mt-1">Registered Players</div>
            </div>
            <div>
              <div className="font-display text-4xl font-bold text-[#F5F5F7] tabular-nums">
                {tournaments.length}
              </div>
              <div className="text-xs text-[#A1A1AA] mt-1">Total Tournaments</div>
            </div>
            <div>
              <div className="font-display text-4xl font-bold text-[#F5B82E] tabular-nums">
                {formatINR(totalPrizeMoney)}
              </div>
              <div className="text-xs text-[#A1A1AA] mt-1">Total Prize Pools</div>
            </div>
          </div>
        </div>
      </section>

      {/* Tournaments Showcase */}
      <section className="max-w-[1280px] mx-auto px-6 py-16">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#F5F5F7]">
              Active & Upcoming Tournaments
            </h2>
            <p className="text-sm text-[#A1A1AA] mt-1">
              Registration-open cups, live lobbies, and completed championships.
            </p>
          </div>
          <Link
            to="/tournaments"
            className="text-sm font-medium text-[#F5B82E] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
          >
            View all tournaments <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-80 rounded-xl bg-[#111114] border border-[#27272F] animate-pulse" />
            ))}
          </div>
        ) : featuredTournaments.length === 0 ? (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-12 text-center">
            <Trophy className="w-10 h-10 text-[#F5B82E]/50 mx-auto mb-3" />
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-2">
              No tournaments published yet
            </h3>
            <p className="text-sm text-[#A1A1AA] max-w-md mx-auto mb-6">
              Administrators can create tournaments and publish schedules from the Admin Portal.
            </p>
            <Link
              to="/admin/login"
              className="inline-flex px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B]"
            >
              Open Admin Portal
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {featuredTournaments.map((t) => (
              <Link
                key={t.id}
                to={`/tournaments/${t.id}`}
                className="group bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden hover:border-[#F5B82E]/50 transition-colors flex flex-col"
              >
                <div className="relative aspect-[16/9] overflow-hidden bg-[#17171C]">
                  <img
                    src={getTournamentBanner(t.bannerUrl, t.maps)}
                    alt={t.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-transparent to-transparent" />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="text-xs text-[#A1A1AA] mb-1.5">
                    <span className={t.status === 'Live' ? 'text-[#EF4444] font-semibold' : t.status === 'Registration Open' ? 'text-[#F5B82E] font-medium' : ''}>
                      {t.status}
                    </span>
                    <span className="mx-2">·</span>
                    <span>{t.gameMode || 'Squad'}</span>
                    <span className="mx-2">·</span>
                    <span>{t.maps?.[0] || 'Bermuda'}</span>
                  </div>
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-3 group-hover:text-[#F5B82E] transition-colors">
                    {t.name}
                  </h3>
                  <div className="grid grid-cols-2 gap-4 py-3 border-y border-[#1E1E25] text-sm mb-4">
                    <div>
                      <div className="text-xs text-[#71717A]">Prize Pool</div>
                      <div className="font-mono font-semibold text-[#F5B82E] tabular-nums">
                        {formatINR(t.prizePool)}
                      </div>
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
                      <Calendar className="w-3.5 h-3.5" />
                      {formatDate(t.tournamentDate)}
                    </span>
                    {(t.status === 'Upcoming' || t.status === 'Registration Open') ? (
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

      {/* Live Leaderboard & Top 3 Squads */}
      <section className="bg-[#0C0C0F] border-y border-[#27272F] py-16">
        <div className="max-w-[1280px] mx-auto px-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#F5F5F7]">
                Global Leaderboard
              </h2>
              <p className="text-sm text-[#A1A1AA] mt-1">
                Updated automatically when official match results are published.
              </p>
            </div>
            <Link
              to="/leaderboard"
              className="text-sm font-medium text-[#F5B82E] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Full standings <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {top3.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
              {top3.map((team) => {
                const accent =
                  team.rank === 1
                    ? 'border-[#F5B82E]/50 text-[#F5B82E]'
                    : team.rank === 2
                      ? 'border-[#D4D4D8]/40 text-[#E4E4E7]'
                      : 'border-[#D97706]/40 text-[#D97706]';
                return (
                  <div
                    key={team.teamId}
                    className={`bg-[#111114] border rounded-xl p-6 ${accent.split(' ')[0]}`}
                  >
                    <div className={`font-mono text-xs font-semibold mb-2 ${accent.split(' ')[1]}`}>
                      #{team.rank} Overall
                    </div>
                    <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-3">
                      {team.teamName}
                    </h3>
                    <div className="flex items-center gap-5 text-xs text-[#A1A1AA] font-mono tabular-nums">
                      <span>{team.totalPoints} pts</span>
                      <span>{team.booyahs} Booyah</span>
                      <span>{team.totalKills} kills</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <LeaderboardTable rows={leaderboard.slice(0, 8)} compact />
        </div>
      </section>

      {/* Latest Results, Winners & Announcements */}
      <section className="max-w-[1280px] mx-auto px-6 py-16 grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div>
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4">Latest Results</h2>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
            {latestResults.length === 0 ? (
              <p className="p-6 text-sm text-[#71717A]">No published match results yet.</p>
            ) : (
              latestResults.map((r) => (
                <div key={r.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#F5F5F7] truncate">{r.teamName}</div>
                    <div className="text-xs text-[#71717A] truncate">
                      Match {r.matchNumber} · #{r.placement} · {r.kills} kills
                    </div>
                  </div>
                  <div className="font-mono font-bold text-sm text-[#F5B82E] tabular-nums shrink-0">
                    {r.totalPoints} pts
                  </div>
                </div>
              ))
            )}
          </div>
          <Link to="/results" className="inline-block mt-3 text-xs font-medium text-[#F5B82E] hover:underline">
            View all match results →
          </Link>
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4">Latest Winners</h2>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
            {prizes.length === 0 ? (
              <p className="p-6 text-sm text-[#71717A]">Winners will be displayed here after finals.</p>
            ) : (
              prizes.slice(0, 5).map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-[#F5F5F7] truncate">{p.teamName}</div>
                    <div className="text-xs text-[#71717A] truncate">
                      {p.tournamentName} · #{p.rank} Place
                    </div>
                  </div>
                  <div className="font-mono font-semibold text-sm text-[#F5B82E] tabular-nums shrink-0">
                    {formatINR(p.amount)}
                  </div>
                </div>
              ))
            )}
          </div>
          <Link to="/winners" className="inline-block mt-3 text-xs font-medium text-[#F5B82E] hover:underline">
            View winners gallery →
          </Link>
        </div>

        <div>
          <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4">Announcements</h2>
          <div className="bg-[#111114] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
            {announcements.length === 0 ? (
              <p className="p-6 text-sm text-[#71717A]">No tournament announcements posted yet.</p>
            ) : (
              announcements.slice(0, 4).map((a) => (
                <div key={a.id} className="p-4">
                  <div className="text-xs text-[#F5B82E] mb-1">
                    {a.category} · {formatDate(a.createdAt)}
                  </div>
                  <div className="font-semibold text-sm text-[#F5F5F7] mb-1">{a.title}</div>
                  <p className="text-xs text-[#A1A1AA] line-clamp-2">{a.body}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
