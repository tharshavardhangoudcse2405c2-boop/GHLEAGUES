import { collection, doc, getDoc, getDocs, limit, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Crown,
  Download,
  Flame,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Trophy,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { PublicLayout } from '../components/PublicLayout';
import { db } from '../lib/firebase';
import {
  buildLeaderboard,
  exportRowsToCSV,
  exportRowsToExcel,
  exportTableToPDF,
  formatDate,
} from '../lib/scoring';
import type {
  Match,
  MatchResult,
  MatchResultScreenshot,
  PlayerMatchStat,
  Team,
  Tournament,
  TournamentStatus,
} from '../lib/types';

type ResultTab =
  | 'overall'
  | 'matches'
  | 'team'
  | 'fraggers'
  | 'booyahs';

const TABS: Array<{ id: ResultTab; label: string; icon: typeof Trophy }> = [
  { id: 'overall', label: 'OVERALL STANDINGS', icon: Trophy },
  { id: 'matches', label: 'MATCH RESULTS', icon: BarChart3 },
  { id: 'team', label: 'TEAM PERFORMANCE', icon: Flame },
  { id: 'fraggers', label: 'TOP FRAGGERS', icon: Crosshair },
  { id: 'booyahs', label: 'BOOYAH RECORDS', icon: Crown },
];

const STATUS_FILTER_OPTIONS: Array<'All' | TournamentStatus> = [
  'All',
  'Live',
  'Completed',
  'Registration Open',
  'Upcoming',
];

function TeamAvatar({ name, logoUrl, size = 'sm' }: { name: string; logoUrl?: string; size?: 'sm' | 'md' | 'lg' }) {
  const dims = size === 'lg' ? 'w-14 h-14 text-lg' : size === 'md' ? 'w-10 h-10 text-sm' : 'w-8 h-8 text-xs';
  const initials = (name || 'GH')
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');

  if (logoUrl && (logoUrl.startsWith('https://') || logoUrl.startsWith('http://') || logoUrl.startsWith('data:image/'))) {
    return (
      <img
        src={logoUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${dims} rounded-lg object-cover border border-[#27272F] bg-[#08080A] shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dims} rounded-lg border border-[#27272F] bg-[#17171C] text-[#F5B82E] font-display font-bold flex items-center justify-center shrink-0`}
    >
      {initials || 'GH'}
    </div>
  );
}

export function ResultsPage() {
  const [activeTab, setActiveTab] = useState<ResultTab>('overall');
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);
  const [playerStats, setPlayerStats] = useState<PlayerMatchStat[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'All' | TournamentStatus>('All');
  const [selectedTournamentId, setSelectedTournamentId] = useState<string>('all');
  const [selectedMatchKey, setSelectedMatchKey] = useState<string>('all');
  const [teamSearch, setTeamSearch] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState('');

  // Match expansion & lazy official screenshots
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [matchShots, setMatchShots] = useState<Record<string, MatchResultScreenshot | null>>({});
  const [loadingShots, setLoadingShots] = useState<Record<string, boolean>>({});
  const [shotModal, setShotModal] = useState<{ title: string; imageDataUrl: string } | null>(null);

  const loadMetadata = useCallback(async () => {
    const [tSnap, mSnap, tmSnap] = await Promise.all([
      getDocs(query(collection(db, 'tournaments'), limit(60))),
      getDocs(query(collection(db, 'matches'), limit(200))),
      getDocs(query(collection(db, 'teams'), limit(150))),
    ]);
    setTournaments(tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament));
    setMatches(mSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Match));
    setTeams(tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
  }, []);

  useEffect(() => {
    void loadMetadata();

    // Real-time published-only listeners (drafts never appear publicly)
    const unsubResults = onSnapshot(
      query(collection(db, 'matchResults'), where('status', '==', 'published'), limit(600)),
      (snap) => {
        setResults(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult));
        setLoading(false);
      },
      (err) => {
        console.error(err);
        setLoading(false);
      },
    );

    const unsubPlayers = onSnapshot(
      query(collection(db, 'playerMatchStats'), where('status', '==', 'published'), limit(600)),
      (snap) => {
        setPlayerStats(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as PlayerMatchStat));
      },
      (err) => console.error(err),
    );

    return () => {
      unsubResults();
      unsubPlayers();
    };
  }, [loadMetadata]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      const [rSnap, pSnap] = await Promise.all([
        getDocs(query(collection(db, 'matchResults'), where('status', '==', 'published'), limit(600))),
        getDocs(query(collection(db, 'playerMatchStats'), where('status', '==', 'published'), limit(600))),
        loadMetadata(),
      ]);
      setResults(rSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult));
      setPlayerStats(pSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as PlayerMatchStat));
      setMatchShots({});
    } finally {
      setRefreshing(false);
    }
  };

  // Lookups
  const teamMap = useMemo(() => {
    const map = new Map<string, Team>();
    teams.forEach((t) => map.set(t.id, t));
    return map;
  }, [teams]);

  const tournamentMap = useMemo(() => {
    const map = new Map<string, Tournament>();
    tournaments.forEach((t) => map.set(t.id, t));
    return map;
  }, [tournaments]);

  const matchMap = useMemo(() => {
    const map = new Map<string, Match>();
    matches.forEach((m) => map.set(m.id, m));
    return map;
  }, [matches]);

  // Tournaments available after status filter
  const visibleTournaments = useMemo(() => {
    const filtered = tournaments.filter((t) => statusFilter === 'All' || t.status === statusFilter);
    // Include any tournament IDs present in results even if not loaded yet
    if (statusFilter === 'All') {
      const seen = new Set(filtered.map((t) => t.id));
      const extras: Tournament[] = [];
      results.forEach((r) => {
        if (!seen.has(r.tournamentId)) {
          seen.add(r.tournamentId);
          extras.push({
            id: r.tournamentId,
            name: r.tournamentName || r.tournamentId,
            status: 'Completed',
            entryFee: 0,
            prizePool: 0,
            maxTeams: 12,
            tournamentDate: r.updatedAt,
            scoringRules: { placementPoints: {}, killPointsPerKill: 1, booyahBonus: 5 },
            createdBy: '',
            createdAt: r.updatedAt,
          });
        }
      });
      return [...filtered, ...extras];
    }
    return filtered;
  }, [tournaments, results, statusFilter]);

  const allowedTournamentIds = useMemo(
    () => new Set(visibleTournaments.map((t) => t.id)),
    [visibleTournaments],
  );

  // Scoped published results
  const scopedResults = useMemo(() => {
    return results.filter((r) => {
      if (r.status !== 'published') return false;
      if (statusFilter !== 'All' && !allowedTournamentIds.has(r.tournamentId)) return false;
      if (selectedTournamentId !== 'all' && r.tournamentId !== selectedTournamentId) return false;
      return true;
    });
  }, [results, statusFilter, allowedTournamentIds, selectedTournamentId]);

  // Match groups (for match selector & Match Results tab)
  const matchGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        matchId: string;
        tournamentId: string;
        tournamentName: string;
        matchNumber: number;
        map: string;
        matchDate: string;
        matchTime: string;
        matchStatus: string;
        rows: MatchResult[];
      }
    >();

    for (const r of scopedResults) {
      const key = `${r.tournamentId}::${r.matchId}`;
      const existing = map.get(key);
      if (!existing) {
        const metaMatch = matchMap.get(r.matchId);
        const metaTour = tournamentMap.get(r.tournamentId);
        map.set(key, {
          key,
          matchId: r.matchId,
          tournamentId: r.tournamentId,
          tournamentName: r.tournamentName || metaTour?.name || 'Tournament',
          matchNumber: r.matchNumber,
          map: r.map || metaMatch?.map || 'Bermuda',
          matchDate: metaMatch?.matchDate || metaTour?.tournamentDate || r.updatedAt,
          matchTime: metaMatch?.matchTime || metaTour?.matchTime || '',
          matchStatus: metaMatch?.status || 'Completed',
          rows: [r],
        });
      } else {
        existing.rows.push(r);
      }
    }

    return Array.from(map.values())
      .map((g) => ({
        ...g,
        rows: [...g.rows].sort((a, b) => a.placement - b.placement),
      }))
      .sort((a, b) => a.matchNumber - b.matchNumber);
  }, [scopedResults, matchMap, tournamentMap]);

  // Auto-expand the first match when match groups first load
  useEffect(() => {
    if (matchGroups.length > 0 && expandedKeys.size === 0) {
      setExpandedKeys(new Set([matchGroups[0].key]));
      void fetchOfficialScreenshot(matchGroups[0].matchId);
    }
  }, [matchGroups.length]);

  const fetchOfficialScreenshot = async (matchId: string) => {
    if (matchId in matchShots || loadingShots[matchId]) return;
    setLoadingShots((prev) => ({ ...prev, [matchId]: true }));
    try {
      const snap = await getDoc(doc(db, 'matchResultScreenshots', matchId));
      if (snap.exists() && snap.data().published) {
        setMatchShots((prev) => ({ ...prev, [matchId]: snap.data() as MatchResultScreenshot }));
      } else {
        setMatchShots((prev) => ({ ...prev, [matchId]: null }));
      }
    } catch {
      setMatchShots((prev) => ({ ...prev, [matchId]: null }));
    } finally {
      setLoadingShots((prev) => ({ ...prev, [matchId]: false }));
    }
  };

  const toggleMatchExpand = (key: string, matchId: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
        void fetchOfficialScreenshot(matchId);
      }
      return next;
    });
  };

  // Filtered match groups based on Match selector & Search team
  const filteredMatchGroups = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return matchGroups
      .filter((g) => selectedMatchKey === 'all' || g.key === selectedMatchKey)
      .filter((g) => !q || g.rows.some((r) => r.teamName.toLowerCase().includes(q)));
  }, [matchGroups, selectedMatchKey, teamSearch]);

  // Overall Standings (optionally narrowed by match selector)
  const leaderboardBase = useMemo(() => {
    const source =
      selectedMatchKey === 'all'
        ? scopedResults
        : scopedResults.filter((r) => `${r.tournamentId}::${r.matchId}` === selectedMatchKey);
    return buildLeaderboard(source).map((row) => ({
      ...row,
      teamLogoUrl: row.teamLogoUrl || teamMap.get(row.teamId)?.logoUrl,
    }));
  }, [scopedResults, selectedMatchKey, teamMap]);

  const filteredLeaderboard = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    if (!q) return leaderboardBase;
    return leaderboardBase.filter((r) => r.teamName.toLowerCase().includes(q));
  }, [leaderboardBase, teamSearch]);

  const topThree = useMemo(() => leaderboardBase.slice(0, 3), [leaderboardBase]);

  // Keep selected team valid in Team Performance tab
  useEffect(() => {
    if (!leaderboardBase.length) {
      setSelectedTeamId('');
      return;
    }
    const q = teamSearch.trim().toLowerCase();
    if (q) {
      const match = leaderboardBase.find((t) => t.teamName.toLowerCase().includes(q));
      if (match) {
        setSelectedTeamId(match.teamId);
        return;
      }
    }
    if (!selectedTeamId || !leaderboardBase.some((t) => t.teamId === selectedTeamId)) {
      setSelectedTeamId(leaderboardBase[0].teamId);
    }
  }, [leaderboardBase, teamSearch, selectedTeamId]);

  const selectedTeamRow = useMemo(
    () => leaderboardBase.find((t) => t.teamId === selectedTeamId) || null,
    [leaderboardBase, selectedTeamId],
  );

  const selectedTeamHistory = useMemo(() => {
    if (!selectedTeamId) return [];
    return scopedResults
      .filter((r) => r.teamId === selectedTeamId)
      .sort((a, b) => a.matchNumber - b.matchNumber)
      .map((r) => ({
        label: `M${String(r.matchNumber).padStart(2, '0')}`,
        matchNumber: r.matchNumber,
        map: r.map || matchMap.get(r.matchId)?.map || 'Bermuda',
        tournamentName: r.tournamentName || tournamentMap.get(r.tournamentId)?.name || '',
        placement: r.placement,
        kills: r.kills,
        booyah: r.booyah,
        placementPoints: r.placementPoints,
        killPoints: r.killPoints,
        booyahPoints: r.booyahPoints,
        totalPoints: r.totalPoints,
      }));
  }, [scopedResults, selectedTeamId, matchMap, tournamentMap]);

  // Top Fraggers (ONLY verified published playerMatchStats)
  const topFraggers = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    const map = new Map<
      string,
      {
        key: string;
        playerName: string;
        teamId: string;
        teamName: string;
        freeFireUid?: string;
        matches: number;
        totalKills: number;
      }
    >();

    for (const s of playerStats) {
      if (s.status !== 'published') continue;
      if (statusFilter !== 'All' && !allowedTournamentIds.has(s.tournamentId)) continue;
      if (selectedTournamentId !== 'all' && s.tournamentId !== selectedTournamentId) continue;
      if (selectedMatchKey !== 'all' && `${s.tournamentId}::${s.matchId}` !== selectedMatchKey) continue;
      if (
        q &&
        !s.playerName.toLowerCase().includes(q) &&
        !s.teamName.toLowerCase().includes(q)
      ) {
        continue;
      }
      const key = `${s.teamId}::${s.playerName.trim().toLowerCase()}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, {
          key,
          playerName: s.playerName,
          teamId: s.teamId,
          teamName: s.teamName,
          freeFireUid: s.publicUid && s.freeFireUid ? s.freeFireUid : undefined,
          matches: 1,
          totalKills: s.kills,
        });
      } else {
        existing.matches += 1;
        existing.totalKills += s.kills;
        if (!existing.freeFireUid && s.publicUid && s.freeFireUid) {
          existing.freeFireUid = s.freeFireUid;
        }
      }
    }

    return Array.from(map.values())
      .sort((a, b) => b.totalKills - a.totalKills || a.matches - b.matches)
      .map((p, idx) => ({
        ...p,
        rank: idx + 1,
        avgKills: p.matches > 0 ? (p.totalKills / p.matches).toFixed(2) : '0.00',
      }));
  }, [playerStats, statusFilter, allowedTournamentIds, selectedTournamentId, selectedMatchKey, teamSearch]);

  // Booyah Records
  const booyahRecords = useMemo(() => {
    const q = teamSearch.trim().toLowerCase();
    return [...leaderboardBase]
      .filter((r) => !q || r.teamName.toLowerCase().includes(q))
      .sort((a, b) => b.booyahs - a.booyahs || b.totalPoints - a.totalPoints || b.totalKills - a.totalKills)
      .map((r, idx) => ({ ...r, booyahRank: idx + 1 }));
  }, [leaderboardBase, teamSearch]);

  const handleExportOverall = (format: 'csv' | 'excel' | 'pdf') => {
    const exportData = filteredLeaderboard.map((r) => ({
      Rank: r.rank,
      Team: r.teamName,
      Matches: r.matchesPlayed,
      Booyahs: r.booyahs,
      Kills: r.totalKills,
      'Placement Points': r.placementPoints,
      'Kill Points': r.killPoints,
      'Booyah Bonus': r.booyahPoints,
      'Total Points': r.totalPoints,
    }));
    if (format === 'csv') exportRowsToCSV('gh-leagues-standings.csv', exportData);
    else if (format === 'excel') exportRowsToExcel('gh-leagues-standings.xlsx', 'Standings', exportData);
    else {
      exportTableToPDF(
        'gh-leagues-standings.pdf',
        'GH LEAGUES — Overall Tournament Standings',
        ['Rank', 'Team', 'M', 'Booyah', 'Kills', 'Place Pts', 'Kill Pts', 'Bonus', 'Total'],
        filteredLeaderboard.map((r) => [
          r.rank,
          r.teamName,
          r.matchesPlayed,
          r.booyahs,
          r.totalKills,
          r.placementPoints,
          r.killPoints,
          r.booyahPoints,
          r.totalPoints,
        ]),
      );
    }
  };

  return (
    <PublicLayout>
      <section className="max-w-[1280px] mx-auto px-4 sm:px-6 py-10 space-y-8">
        {/* 1. RESULTS PAGE HEADER */}
        <div className="bg-[#111114] border border-[#27272F] rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="font-display text-4xl sm:text-6xl font-extrabold tracking-tight text-[#F5F5F7]">
                TOURNAMENT <span className="text-[#F5B82E]">RESULTS</span>
              </h1>
              <p className="text-sm text-[#A1A1AA] mt-1.5">
                Track match performances, team rankings and tournament standings.
              </p>
            </div>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg text-xs font-semibold text-[#F5F5F7] transition-colors whitespace-nowrap w-fit disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#F5B82E] ${refreshing ? 'animate-spin' : ''}`} />
              {refreshing ? 'Refreshing...' : 'Refresh Results'}
            </button>
          </div>

          {/* Filter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-[#1E1E25]">
            <select
              value={selectedTournamentId}
              onChange={(e) => {
                setSelectedTournamentId(e.target.value);
                setSelectedMatchKey('all');
                setExpandedKeys(new Set());
              }}
              aria-label="Select tournament"
              className="px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
            >
              <option value="all">All Tournaments</option>
              {visibleTournaments.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>

            <select
              value={selectedMatchKey}
              onChange={(e) => setSelectedMatchKey(e.target.value)}
              aria-label="Select match"
              className="px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
            >
              <option value="all">All Matches</option>
              {matchGroups.map((g) => (
                <option key={g.key} value={g.key}>
                  Match {String(g.matchNumber).padStart(2, '0')} – {g.map}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'All' | TournamentStatus);
                setSelectedTournamentId('all');
                setSelectedMatchKey('all');
              }}
              aria-label="Filter by tournament status"
              className="px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] focus:border-[#F5B82E] focus:outline-none"
            >
              {STATUS_FILTER_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st === 'All' ? 'All Tournament Statuses' : st}
                </option>
              ))}
            </select>

            <div className="relative">
              <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={teamSearch}
                onChange={(e) => setTeamSearch(e.target.value)}
                placeholder="Search team..."
                className="w-full pl-9 pr-3 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] placeholder:text-[#71717A] focus:border-[#F5B82E] focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* 2. RESULTS CATEGORY NAVIGATION (ALL ON SAME PAGE) */}
        <div className="overflow-x-auto pb-1">
          <div className="inline-flex min-w-full sm:min-w-0 gap-2 border-b border-[#27272F] pb-3">
            {TABS.map(({ id, label, icon: Icon }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold tracking-wider transition-all duration-200 whitespace-nowrap shrink-0 border ${
                    isActive
                      ? 'bg-[#F5B82E] border-[#F5B82E] text-[#08080A]'
                      : 'bg-[#111114] border-[#27272F] text-[#A1A1AA] hover:text-[#F5F5F7] hover:border-[#F5B82E]/50'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-16 text-center text-[#A1A1AA] text-sm">
            Loading official published tournament results...
          </div>
        ) : (
          <div className="transition-opacity duration-200">
            {/* 3. OVERALL STANDINGS */}
            {activeTab === 'overall' && (
              <div className="space-y-8">
                {/* Top 3 Podium */}
                {topThree.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-end">
                    {[
                      topThree[1] ? { row: topThree[1], place: 2, ring: 'border-[#D4D4D8]/50', color: 'text-[#D4D4D8]', bg: 'from-[#D4D4D8]/10 to-transparent', order: 'md:order-1' } : null,
                      topThree[0] ? { row: topThree[0], place: 1, ring: 'border-[#F5B82E]/70', color: 'text-[#F5B82E]', bg: 'from-[#F5B82E]/15 to-transparent', order: 'md:order-2 md:pb-8' } : null,
                      topThree[2] ? { row: topThree[2], place: 3, ring: 'border-[#D97706]/55', color: 'text-[#D97706]', bg: 'from-[#D97706]/12 to-transparent', order: 'md:order-3' } : null,
                    ]
                      .filter(Boolean)
                      .map((item) => {
                        const p = item!;
                        return (
                          <div
                            key={p.row.teamId}
                            className={`bg-gradient-to-b ${p.bg} bg-[#111114] border ${p.ring} rounded-2xl p-6 text-center space-y-3 ${p.order}`}
                          >
                            <div className={`font-display text-2xl font-extrabold tracking-wide ${p.color}`}>
                              {p.place === 1 ? '1ST PLACE · CHAMPION' : p.place === 2 ? '2ND PLACE · SILVER' : '3RD PLACE · BRONZE'}
                            </div>
                            <div className="flex justify-center">
                              <TeamAvatar name={p.row.teamName} logoUrl={p.row.teamLogoUrl} size="lg" />
                            </div>
                            <div className="font-display text-2xl font-bold text-[#F5F5F7] truncate">{p.row.teamName}</div>
                            <div className={`font-display text-4xl font-extrabold tabular-nums ${p.color}`}>
                              {p.row.totalPoints} <span className="text-sm font-sans font-medium text-[#A1A1AA]">PTS</span>
                            </div>
                            <div className="text-xs text-[#A1A1AA] font-mono">
                              {p.row.booyahs} Booyahs · {p.row.totalKills} Kills · {p.row.matchesPlayed} Matches
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}

                {/* Complete Standings Table */}
                <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-[#27272F] flex flex-wrap items-center justify-between gap-3">
                    <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">Overall Leaderboard</h2>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!filteredLeaderboard.length}
                        onClick={() => handleExportOverall('csv')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E] disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" /> CSV
                      </button>
                      <button
                        type="button"
                        disabled={!filteredLeaderboard.length}
                        onClick={() => handleExportOverall('excel')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#17171C] border border-[#27272F] rounded-lg hover:border-[#F5B82E] disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" /> Excel
                      </button>
                      <button
                        type="button"
                        disabled={!filteredLeaderboard.length}
                        onClick={() => handleExportOverall('pdf')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded-lg disabled:opacity-40"
                      >
                        <Download className="w-3.5 h-3.5" /> PDF
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                          <th className="py-3 px-4 text-left">Rank</th>
                          <th className="py-3 px-3 text-left">Logo</th>
                          <th className="py-3 px-4 text-left">Team Name</th>
                          <th className="py-3 px-3 text-right">Matches</th>
                          <th className="py-3 px-3 text-right">Booyahs</th>
                          <th className="py-3 px-3 text-right">Total Kills</th>
                          <th className="py-3 px-3 text-right">Place Pts</th>
                          <th className="py-3 px-3 text-right">Kill Pts</th>
                          <th className="py-3 px-3 text-right">Booyah Bonus</th>
                          <th className="py-3 px-4 text-right text-[#F5B82E]">Total Points</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredLeaderboard.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="py-12 text-center text-[#71717A]">
                              <Trophy className="w-8 h-8 mx-auto mb-2 opacity-35" />
                              <p className="text-sm">No official published standings match your filters yet.</p>
                            </td>
                          </tr>
                        ) : (
                          filteredLeaderboard.map((row) => {
                            const rankColor =
                              row.rank === 1
                                ? 'text-[#F5B82E]'
                                : row.rank === 2
                                  ? 'text-[#E4E4E7]'
                                  : row.rank === 3
                                    ? 'text-[#D97706]'
                                    : 'text-[#A1A1AA]';
                            const rowBg =
                              row.rank === 1
                                ? 'bg-[#F5B82E]/[0.08]'
                                : row.rank === 2
                                  ? 'bg-[#E4E4E7]/[0.05]'
                                  : row.rank === 3
                                    ? 'bg-[#D97706]/[0.07]'
                                    : 'hover:bg-[#17171C]';
                            return (
                              <tr key={row.teamId} className={`border-b border-[#1E1E25] last:border-b-0 transition-colors ${rowBg}`}>
                                <td className={`py-3 px-4 font-mono font-bold tabular-nums ${rankColor}`}>#{row.rank}</td>
                                <td className="py-3 px-3">
                                  <TeamAvatar name={row.teamName} logoUrl={row.teamLogoUrl} size="sm" />
                                </td>
                                <td className="py-3 px-4 font-semibold text-[#F5F5F7] whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedTeamId(row.teamId);
                                      setActiveTab('team');
                                    }}
                                    className="hover:text-[#F5B82E] transition-colors text-left"
                                  >
                                    {row.teamName}
                                  </button>
                                </td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-[#D4D4D8]">{row.matchesPlayed}</td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{row.booyahs}</td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-[#D4D4D8]">{row.totalKills}</td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">{row.placementPoints}</td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">{row.killPoints}</td>
                                <td className="py-3 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">{row.booyahPoints}</td>
                                <td className={`py-3 px-4 text-right font-mono font-bold tabular-nums text-base ${rankColor}`}>
                                  {row.totalPoints}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {/* 4. MATCH RESULTS + 8. INLINE MATCH DETAIL VIEW */}
            {activeTab === 'matches' && (
              <div className="space-y-6">
                {/* Match Filter Strip */}
                {matchGroups.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedMatchKey('all')}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                        selectedMatchKey === 'all'
                          ? 'bg-[#DC2626] border-[#DC2626] text-white'
                          : 'bg-[#111114] border-[#27272F] text-[#A1A1AA] hover:text-[#F5F5F7]'
                      }`}
                    >
                      All Matches
                    </button>
                    {matchGroups.map((g) => (
                      <button
                        key={g.key}
                        type="button"
                        onClick={() => {
                          setSelectedMatchKey(g.key);
                          setExpandedKeys(new Set([g.key]));
                          void fetchOfficialScreenshot(g.matchId);
                        }}
                        className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors ${
                          selectedMatchKey === g.key
                            ? 'bg-[#DC2626] border-[#DC2626] text-white'
                            : 'bg-[#111114] border-[#27272F] text-[#A1A1AA] hover:text-[#F5F5F7]'
                        }`}
                      >
                        Match {String(g.matchNumber).padStart(2, '0')}
                      </button>
                    ))}
                  </div>
                )}

                {filteredMatchGroups.length === 0 ? (
                  <div className="bg-[#111114] border border-[#27272F] rounded-xl p-12 text-center text-[#71717A]">
                    <BarChart3 className="w-8 h-8 mx-auto mb-2 opacity-35" />
                    <p className="text-sm">No published match results match your filters yet.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {filteredMatchGroups.map((g) => {
                      const isExpanded = expandedKeys.has(g.key);
                      const shot = matchShots[g.matchId];
                      const shotLoading = loadingShots[g.matchId];
                      return (
                        <div key={g.key} className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() => toggleMatchExpand(g.key, g.matchId)}
                            className="w-full px-5 py-4 bg-[#0C0C0F] hover:bg-[#15151A] transition-colors flex flex-wrap items-center justify-between gap-4 text-left"
                          >
                            <div>
                              <div className="font-display text-2xl font-bold text-[#F5F5F7] tracking-wide">
                                MATCH {String(g.matchNumber).padStart(2, '0')} – {g.map.toUpperCase()}
                              </div>
                              <div className="text-xs text-[#A1A1AA] mt-1">
                                {g.tournamentName} · {formatDate(g.matchDate)}{g.matchTime ? ` · ${g.matchTime}` : ''} ·{' '}
                                <span className="text-[#F5B82E] font-medium">Match Status: {g.matchStatus}</span>
                              </div>
                            </div>
                            <div className="inline-flex items-center gap-2 text-xs text-[#A1A1AA] shrink-0">
                              <span className="font-mono text-[#F5F5F7]">{g.rows.length} teams</span>
                              {isExpanded ? <ChevronUp className="w-4 h-4 text-[#F5B82E]" /> : <ChevronDown className="w-4 h-4 text-[#F5B82E]" />}
                            </div>
                          </button>

                          {isExpanded && (
                            <div className="border-t border-[#27272F] space-y-5 p-5">
                              {/* Official Screenshot (if published) */}
                              {shotLoading && (
                                <div className="text-xs text-[#71717A]">Checking official match screenshot...</div>
                              )}
                              {shot && (
                                <div className="bg-[#08080A] border border-[#27272F] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                                  <div className="flex items-center gap-4">
                                    <img
                                      src={shot.imageDataUrl}
                                      alt={`Match ${g.matchNumber} official result`}
                                      className="h-20 w-32 object-cover rounded-lg border border-[#27272F]"
                                    />
                                    <div>
                                      <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#F5B82E]">
                                        <ImageIcon className="w-3.5 h-3.5" /> Official Result Screenshot
                                      </div>
                                      <div className="text-xs text-[#A1A1AA] mt-1">
                                        {g.tournamentName} · Match {String(g.matchNumber).padStart(2, '0')} – {g.map}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setShotModal({
                                        title: `${g.tournamentName} — Match ${String(g.matchNumber).padStart(2, '0')} (${g.map})`,
                                        imageDataUrl: shot.imageDataUrl,
                                      })
                                    }
                                    className="px-3.5 py-2 text-xs font-semibold bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E] rounded-lg whitespace-nowrap w-fit"
                                  >
                                    View Full Screenshot
                                  </button>
                                </div>
                              )}

                              <div className="overflow-x-auto rounded-lg border border-[#1E1E25]">
                                <table className="w-full text-sm">
                                  <thead>
                                    <tr className="border-b border-[#1E1E25] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                                      <th className="py-2.5 px-4 text-left">Rank</th>
                                      <th className="py-2.5 px-4 text-left">Team</th>
                                      <th className="py-2.5 px-3 text-right">Kills</th>
                                      <th className="py-2.5 px-3 text-right">Placement Points</th>
                                      <th className="py-2.5 px-3 text-right">Kill Points</th>
                                      <th className="py-2.5 px-3 text-right">Booyah Bonus</th>
                                      <th className="py-2.5 px-4 text-right text-[#F5B82E]">Total</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {g.rows.map((r) => {
                                      const logo = r.teamLogoUrl || teamMap.get(r.teamId)?.logoUrl;
                                      return (
                                        <tr
                                          key={r.id}
                                          className={`border-b border-[#1E1E25] last:border-b-0 ${
                                            r.booyah ? 'bg-[#F5B82E]/[0.07]' : 'hover:bg-[#17171C]'
                                          }`}
                                        >
                                          <td className="py-2.5 px-4 font-mono tabular-nums text-[#D4D4D8]">#{r.placement}</td>
                                          <td className="py-2.5 px-4">
                                            <div className="flex items-center gap-2.5">
                                              <TeamAvatar name={r.teamName} logoUrl={logo} size="sm" />
                                              <span className="font-semibold text-[#F5F5F7]">{r.teamName}</span>
                                              {r.booyah && (
                                                <span className="text-[11px] font-bold text-[#F5B82E] tracking-wide">
                                                  BOOYAH
                                                </span>
                                              )}
                                            </div>
                                          </td>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums">{r.kills}</td>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">{r.placementPoints}</td>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">{r.killPoints}</td>
                                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{r.booyahPoints}</td>
                                          <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#F5F5F7]">
                                            {r.totalPoints}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 5. TEAM PERFORMANCE */}
            {activeTab === 'team' && (
              <div className="space-y-6">
                {leaderboardBase.length === 0 ? (
                  <div className="bg-[#111114] border border-[#27272F] rounded-xl p-12 text-center text-[#71717A]">
                    <Flame className="w-8 h-8 mx-auto mb-2 opacity-35" />
                    <p className="text-sm">No team performance data available until match results are published.</p>
                  </div>
                ) : (
                  <>
                    <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-3.5">
                        {selectedTeamRow && (
                          <TeamAvatar name={selectedTeamRow.teamName} logoUrl={selectedTeamRow.teamLogoUrl} size="lg" />
                        )}
                        <div>
                          <div className="text-xs text-[#F5B82E] font-medium">
                            {selectedTeamRow ? `Current Rank #${selectedTeamRow.rank}` : 'Select a squad'}
                          </div>
                          <h2 className="font-display text-3xl font-bold text-[#F5F5F7]">
                            {selectedTeamRow?.teamName || 'Team Performance'}
                          </h2>
                        </div>
                      </div>
                      <select
                        value={selectedTeamId}
                        onChange={(e) => setSelectedTeamId(e.target.value)}
                        className="px-4 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7] sm:min-w-[240px]"
                      >
                        {leaderboardBase.map((t) => (
                          <option key={t.teamId} value={t.teamId}>
                            #{t.rank} · {t.teamName} ({t.totalPoints} pts)
                          </option>
                        ))}
                      </select>
                    </div>

                    {selectedTeamRow && (
                      <>
                        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
                          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
                            <div className="text-xs text-[#71717A]">Tournament Rank</div>
                            <div className="font-display text-3xl font-bold text-[#F5B82E] tabular-nums">#{selectedTeamRow.rank}</div>
                          </div>
                          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
                            <div className="text-xs text-[#71717A]">Total Points</div>
                            <div className="font-display text-3xl font-bold text-[#F5F5F7] tabular-nums">{selectedTeamRow.totalPoints}</div>
                          </div>
                          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
                            <div className="text-xs text-[#71717A]">Total Kills</div>
                            <div className="font-display text-3xl font-bold text-[#F5F5F7] tabular-nums">{selectedTeamRow.totalKills}</div>
                          </div>
                          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
                            <div className="text-xs text-[#71717A]">Total Booyahs</div>
                            <div className="font-display text-3xl font-bold text-[#F5B82E] tabular-nums">{selectedTeamRow.booyahs}</div>
                          </div>
                          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
                            <div className="text-xs text-[#71717A]">Matches Played</div>
                            <div className="font-display text-3xl font-bold text-[#F5F5F7] tabular-nums">{selectedTeamRow.matchesPlayed}</div>
                          </div>
                          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-4">
                            <div className="text-xs text-[#71717A]">Avg Kills / Match</div>
                            <div className="font-display text-3xl font-bold text-[#DC2626] tabular-nums">
                              {selectedTeamRow.matchesPlayed > 0
                                ? (selectedTeamRow.totalKills / selectedTeamRow.matchesPlayed).toFixed(1)
                                : '0.0'}
                            </div>
                          </div>
                        </div>

                        {/* Performance Chart */}
                        {selectedTeamHistory.length > 0 && (
                          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-5 space-y-3">
                            <h3 className="font-display text-xl font-bold text-[#F5F5F7]">
                              Points &amp; Kills Across Matches
                            </h3>
                            <div className="h-72 w-full">
                              <ResponsiveContainer width="100%" height="100%">
                                <ComposedChart data={selectedTeamHistory} margin={{ top: 10, right: 16, left: -12, bottom: 0 }}>
                                  <CartesianGrid stroke="#1E1E25" strokeDasharray="3 3" />
                                  <XAxis dataKey="label" stroke="#71717A" fontSize={12} />
                                  <YAxis stroke="#71717A" fontSize={12} />
                                  <Tooltip
                                    contentStyle={{
                                      backgroundColor: '#111114',
                                      border: '1px solid #27272F',
                                      borderRadius: '8px',
                                      color: '#F5F5F7',
                                      fontSize: '12px',
                                    }}
                                  />
                                  <Bar dataKey="totalPoints" name="Total Points" fill="#F5B82E" radius={[4, 4, 0, 0]} />
                                  <Line type="monotone" dataKey="kills" name="Kills" stroke="#DC2626" strokeWidth={2.5} dot={{ fill: '#DC2626', r: 4 }} />
                                </ComposedChart>
                              </ResponsiveContainer>
                            </div>
                          </div>
                        )}

                        {/* Match-by-Match History Table */}
                        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
                          <div className="px-5 py-3.5 border-b border-[#27272F] bg-[#0C0C0F]">
                            <h3 className="font-display text-xl font-bold text-[#F5F5F7]">Match-by-Match &amp; Placement History</h3>
                          </div>
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-[#1E1E25] text-xs text-[#A1A1AA]">
                                <th className="py-2.5 px-4 text-left">Match</th>
                                <th className="py-2.5 px-4 text-left">Map</th>
                                <th className="py-2.5 px-3 text-center">Placement</th>
                                <th className="py-2.5 px-3 text-right">Kills</th>
                                <th className="py-2.5 px-3 text-right">Place Pts</th>
                                <th className="py-2.5 px-3 text-right">Kill Pts</th>
                                <th className="py-2.5 px-3 text-right">Booyah Bonus</th>
                                <th className="py-2.5 px-4 text-right text-[#F5B82E]">Total</th>
                              </tr>
                            </thead>
                            <tbody>
                              {selectedTeamHistory.map((h, idx) => (
                                <tr key={`${h.label}-${idx}`} className="border-b border-[#1E1E25] last:border-b-0">
                                  <td className="py-2.5 px-4 font-semibold text-[#F5F5F7]">Match {String(h.matchNumber).padStart(2, '0')}</td>
                                  <td className="py-2.5 px-4 text-[#A1A1AA]">{h.map}</td>
                                  <td className="py-2.5 px-3 text-center font-mono font-semibold text-[#F5B82E]">
                                    #{h.placement}{h.booyah ? ' · BOOYAH' : ''}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">{h.kills}</td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">{h.placementPoints}</td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#A1A1AA]">{h.killPoints}</td>
                                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{h.booyahPoints}</td>
                                  <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums text-[#F5F5F7]">{h.totalPoints}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            )}

            {/* 6. TOP FRAGGERS (VERIFIED PLAYER-LEVEL DATA ONLY) */}
            {activeTab === 'fraggers' && (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#27272F] bg-[#0C0C0F] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">Top Fraggers</h2>
                    <p className="text-xs text-[#71717A] mt-0.5">
                      Verified individual player kills published by administrators. Never inferred from team totals.
                    </p>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#1E1E25] text-xs text-[#A1A1AA]">
                        <th className="py-3 px-4 text-left">Rank</th>
                        <th className="py-3 px-4 text-left">Player Name</th>
                        <th className="py-3 px-4 text-left">Team</th>
                        <th className="py-3 px-4 text-left">Free Fire UID</th>
                        <th className="py-3 px-3 text-right">Matches</th>
                        <th className="py-3 px-3 text-right text-[#F5B82E]">Total Kills</th>
                        <th className="py-3 px-4 text-right">Avg Kills / Match</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topFraggers.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-14 px-6 text-center text-[#71717A]">
                            <Crosshair className="w-8 h-8 mx-auto mb-3 opacity-35" />
                            <p className="text-sm text-[#A1A1AA]">No verified player-level kill statistics published yet.</p>
                            <p className="text-xs mt-1">
                              Individual fragger rankings appear here once administrators publish verified player kill data for a match.
                            </p>
                          </td>
                        </tr>
                      ) : (
                        topFraggers.map((p) => {
                          const rankColor =
                            p.rank === 1
                              ? 'text-[#F5B82E]'
                              : p.rank === 2
                                ? 'text-[#E4E4E7]'
                                : p.rank === 3
                                  ? 'text-[#D97706]'
                                  : 'text-[#A1A1AA]';
                          return (
                            <tr key={p.key} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                              <td className={`py-3 px-4 font-mono font-bold tabular-nums ${rankColor}`}>#{p.rank}</td>
                              <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{p.playerName}</td>
                              <td className="py-3 px-4 text-[#D4D4D8]">{p.teamName}</td>
                              <td className="py-3 px-4 font-mono text-xs text-[#A1A1AA]">{p.freeFireUid || 'Hidden'}</td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums">{p.matches}</td>
                              <td className={`py-3 px-3 text-right font-mono font-bold tabular-nums ${rankColor}`}>{p.totalKills}</td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-[#DC2626]">{p.avgKills}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* 7. BOOYAH RECORDS */}
            {activeTab === 'booyahs' && (
              <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#27272F] bg-[#0C0C0F]">
                  <h2 className="font-display text-2xl font-bold text-[#F5F5F7]">Booyah Records</h2>
                  <p className="text-xs text-[#71717A] mt-0.5">
                    Teams ranked by total Booyah victories, tie-broken by tournament points and kills.
                  </p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-[#1E1E25] text-xs text-[#A1A1AA]">
                        <th className="py-3 px-4 text-left">Rank</th>
                        <th className="py-3 px-3 text-left">Logo</th>
                        <th className="py-3 px-4 text-left">Team Name</th>
                        <th className="py-3 px-3 text-right text-[#F5B82E]">Total Booyahs</th>
                        <th className="py-3 px-3 text-right">Matches Played</th>
                        <th className="py-3 px-4 text-right">Total Points</th>
                      </tr>
                    </thead>
                    <tbody>
                      {booyahRecords.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-12 text-center text-[#71717A]">
                            <Crown className="w-8 h-8 mx-auto mb-2 opacity-35" />
                            <p className="text-sm">No Booyah records published yet.</p>
                          </td>
                        </tr>
                      ) : (
                        booyahRecords.map((row) => {
                          const rankColor =
                            row.booyahRank === 1
                              ? 'text-[#F5B82E]'
                              : row.booyahRank === 2
                                ? 'text-[#E4E4E7]'
                                : row.booyahRank === 3
                                  ? 'text-[#D97706]'
                                  : 'text-[#A1A1AA]';
                          return (
                            <tr
                              key={row.teamId}
                              className={`border-b border-[#1E1E25] last:border-b-0 ${
                                row.booyahRank === 1 && row.booyahs > 0 ? 'bg-[#F5B82E]/[0.07]' : 'hover:bg-[#17171C]'
                              }`}
                            >
                              <td className={`py-3 px-4 font-mono font-bold tabular-nums ${rankColor}`}>
                                #{row.booyahRank}
                              </td>
                              <td className="py-3 px-3">
                                <TeamAvatar name={row.teamName} logoUrl={row.teamLogoUrl} size="sm" />
                              </td>
                              <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{row.teamName}</td>
                              <td className="py-3 px-3 text-right font-mono font-bold text-base text-[#F5B82E] tabular-nums">
                                {row.booyahs}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-[#D4D4D8]">
                                {row.matchesPlayed}
                              </td>
                              <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#F5F5F7]">
                                {row.totalPoints}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Full Official Match Result Screenshot Modal */}
      {shotModal && (
        <div className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4">
          <div className="bg-[#111114] border border-[#27272F] rounded-2xl max-w-4xl w-full p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-xl font-bold text-[#F5F5F7] truncate">{shotModal.title}</h3>
              <button type="button" onClick={() => setShotModal(null)} className="p-1 text-[#A1A1AA] hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#08080A] rounded-xl p-2 flex justify-center max-h-[75vh] overflow-auto">
              <img src={shotModal.imageDataUrl} alt={shotModal.title} className="max-w-full object-contain rounded" />
            </div>
          </div>
        </div>
      )}
    </PublicLayout>
  );
}
