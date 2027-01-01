import { collection, doc, getDocs, limit, query, writeBatch } from 'firebase/firestore';
import { Database } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminLayout } from '../../components/AdminLayout';
import { useAuth } from '../../context/AuthContext';
import { ASSETS } from '../../lib/assets';
import { logAdminAction } from '../../lib/adminAudit';
import { db } from '../../lib/firebase';
import { DEFAULT_SCORING_RULES, calculateMatchScore, formatDate, formatINR } from '../../lib/scoring';
import type { AuditLog, Match, Payment, Profile, Team, Tournament } from '../../lib/types';

export function AdminDashboardPage() {
  const { user } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Profile[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState('');

  const loadAll = async () => {
    setLoading(true);
    try {
      const [tSnap, teamSnap, pSnap, paySnap, mSnap, lSnap] = await Promise.all([
        getDocs(query(collection(db, 'tournaments'), limit(50))),
        getDocs(query(collection(db, 'teams'), limit(100))),
        getDocs(query(collection(db, 'profiles'), limit(100))),
        getDocs(query(collection(db, 'payments'), limit(100))),
        getDocs(query(collection(db, 'matches'), limit(50))),
        getDocs(query(collection(db, 'auditLogs'), limit(20))),
      ]);
      setTournaments(tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Tournament));
      setTeams(teamSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
      setPlayers(pSnap.docs.map((d) => d.data() as Profile));
      setPayments(paySnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Payment));
      setMatches(mSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Match));
      setLogs(
        lSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as AuditLog)
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      );
    } catch (err) {
      console.error('Admin overview load error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const stats = useMemo(() => {
    const active = tournaments.filter((t) => t.status === 'Live' || t.status === 'Registration Open').length;
    const upcoming = tournaments.filter((t) => t.status === 'Upcoming').length;
    const completed = tournaments.filter((t) => t.status === 'Completed').length;
    const paid = payments.filter((p) => p.status === 'Successful');
    const pending = payments.filter((p) => p.status === 'Pending');
    const revenue = paid.reduce((sum, p) => sum + (p.amount || 0), 0);
    const totalPrize = tournaments.reduce((sum, t) => sum + (t.prizePool || 0), 0);
    return { active, upcoming, completed, paidCount: paid.length, pendingCount: pending.length, revenue, totalPrize };
  }, [tournaments, payments]);

  const tournamentChartData = useMemo(
    () =>
      tournaments.slice(0, 6).map((t) => ({
        name: t.name.length > 16 ? `${t.name.slice(0, 14)}…` : t.name,
        registered: t.registeredCount || 0,
        prizePool: t.prizePool || 0,
      })),
    [tournaments],
  );

  const handleSeedSampleSeason = async () => {
    if (!user) return;
    setSeeding(true);
    setSeedMessage('');
    try {
      const batch = writeBatch(db);
      const now = new Date().toISOString();
      const inFiveDays = new Date(Date.now() + 5 * 86_400_000).toISOString();
      const inTwoDays = new Date(Date.now() + 2 * 86_400_000).toISOString();

      const sampleTournaments = [
        {
          id: 'gh_championship_s1',
          name: 'GH Leagues Championship',
          bannerUrl: ASSETS.maps.Bermuda,
          description: 'Flagship 12-squad Free Fire Bermuda & Purgatory championship series with verified cash prize payouts.',
          gameMode: 'Squad',
          maps: ['Bermuda', 'Purgatory'],
          status: 'Registration Open',
          registrationOpenDate: now,
          registrationCloseDate: inTwoDays,
          tournamentDate: inFiveDays,
          matchTime: '19:30 IST',
          entryFee: 100,
          prizePool: 5000,
          prizeBreakdown: [
            { rank: 1, label: '1st Place', amount: 3000 },
            { rank: 2, label: '2nd Place', amount: 1500 },
            { rank: 3, label: '3rd Place', amount: 500 },
          ],
          maxTeams: 12,
          minTeams: 4,
          registeredCount: 4,
          numberOfMatches: 3,
          rules: '1. Mobile devices only — emulators strictly prohibited.\n2. Only registered Free Fire UIDs may enter the lobby.\n3. Join room 10 minutes before match start.',
          scoringRules: DEFAULT_SCORING_RULES,
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'gh_kalahari_showdown',
          name: 'Kalahari Desert Showdown',
          bannerUrl: ASSETS.maps.Kalahari,
          description: 'High-tempo squad skirmish set across the Kalahari canyon ruins.',
          gameMode: 'Squad',
          maps: ['Kalahari'],
          status: 'Live',
          tournamentDate: now,
          matchTime: '20:00 IST',
          entryFee: 150,
          prizePool: 10000,
          maxTeams: 12,
          minTeams: 6,
          registeredCount: 4,
          numberOfMatches: 2,
          rules: 'Standard GH LEAGUES competitive rulebook applies.',
          scoringRules: DEFAULT_SCORING_RULES,
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'gh_nexterra_cup',
          name: 'NeXTerra Night Cup',
          bannerUrl: ASSETS.maps.NeXTerra,
          description: 'Late-night urban warfare cup with boosted kill rewards.',
          gameMode: 'Squad',
          maps: ['NeXTerra', 'Alpine'],
          status: 'Upcoming',
          tournamentDate: new Date(Date.now() + 9 * 86_400_000).toISOString(),
          matchTime: '21:00 IST',
          entryFee: 80,
          prizePool: 4000,
          maxTeams: 12,
          minTeams: 4,
          registeredCount: 0,
          numberOfMatches: 3,
          rules: 'No teaming or unauthorized exploits allowed.',
          scoringRules: DEFAULT_SCORING_RULES,
          createdBy: user.uid,
          createdAt: now,
          updatedAt: now,
        },
      ];

      for (const t of sampleTournaments) {
        const { id, ...data } = t;
        batch.set(doc(db, 'tournaments', id), data);
      }

      const sampleTeams = [
        { id: 'team_alpha', code: 'GHL-101', name: 'Team Alpha', tag: 'ALP', captain: 'Arjun Mehta', kills: 19, booyah: 1, pts: 44 },
        { id: 'team_inferno', code: 'GHL-102', name: 'Inferno Squad', tag: 'INF', captain: 'Vikram Singh', kills: 14, booyah: 0, pts: 31 },
        { id: 'team_titan', code: 'GHL-103', name: 'Titan Gaming', tag: 'TTN', captain: 'Kabir Sharma', kills: 11, booyah: 0, pts: 26 },
        { id: 'team_viper', code: 'GHL-104', name: 'Viper Esports', tag: 'VPR', captain: 'Rahul Patel', kills: 8, booyah: 0, pts: 21 },
      ];

      for (const tm of sampleTeams) {
        batch.set(doc(db, 'teams', tm.id), {
          teamCode: tm.code,
          name: tm.name,
          tag: tm.tag,
          captainUid: user.uid,
          captainName: tm.captain,
          roster: [
            { slot: 'Player 1', name: tm.captain, freeFireUid: '1002345611' },
            { slot: 'Player 2', name: `${tm.tag} Scout`, freeFireUid: '1002345612' },
            { slot: 'Player 3', name: `${tm.tag} Rusher`, freeFireUid: '1002345613' },
            { slot: 'Player 4', name: `${tm.tag} Sniper`, freeFireUid: '1002345614' },
          ],
          memberUids: [user.uid],
          matchesPlayed: 2,
          booyahs: tm.booyah,
          totalKills: tm.kills,
          totalPoints: tm.pts,
          createdAt: now,
          updatedAt: now,
        });
      }

      // Sample match + published results
      batch.set(doc(db, 'matches', 'match_kalahari_1'), {
        tournamentId: 'gh_kalahari_showdown',
        tournamentName: 'Kalahari Desert Showdown',
        matchNumber: 1,
        map: 'Kalahari',
        matchDate: now,
        matchTime: '20:00 IST',
        status: 'Results Published',
        roomPublished: false,
        participatingTeamIds: sampleTeams.map((t) => t.id),
        createdAt: now,
      });

      const matchEntries = [
        { teamId: 'team_alpha', teamName: 'Team Alpha', placement: 1, kills: 12, booyah: true },
        { teamId: 'team_inferno', teamName: 'Inferno Squad', placement: 2, kills: 9, booyah: false },
        { teamId: 'team_titan', teamName: 'Titan Gaming', placement: 3, kills: 7, booyah: false },
        { teamId: 'team_viper', teamName: 'Viper Esports', placement: 4, kills: 5, booyah: false },
      ];

      for (const e of matchEntries) {
        const score = calculateMatchScore(e.placement, e.kills, e.booyah, DEFAULT_SCORING_RULES);
        batch.set(doc(db, 'matchResults', `res_kal1_${e.teamId}`), {
          tournamentId: 'gh_kalahari_showdown',
          tournamentName: 'Kalahari Desert Showdown',
          matchId: 'match_kalahari_1',
          matchNumber: 1,
          map: 'Kalahari',
          teamId: e.teamId,
          teamName: e.teamName,
          placement: e.placement,
          kills: e.kills,
          booyah: e.booyah,
          ...score,
          status: 'published',
          enteredBy: user.uid,
          updatedAt: now,
        });
      }

      batch.set(doc(db, 'announcements', 'ann_season_open'), {
        title: 'GH Leagues Season 1 Registrations Are Open',
        body: 'Squad slots for the GH Leagues Championship are now open. Entry fee ₹100 per team with a ₹5,000 guaranteed prize pool.',
        category: 'Tournament',
        tournamentId: 'gh_championship_s1',
        createdBy: user.uid,
        createdAt: now,
      });

      await batch.commit();
      await logAdminAction('SEED_SAMPLE_SEASON', 'system', 'Loaded sample Season 1 tournaments, squads, and results');
      setSeedMessage('Sample Season 1 data loaded into Firestore.');
      await loadAll();
    } catch (err) {
      setSeedMessage(err instanceof Error ? err.message : 'Unable to load sample data.');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <AdminLayout title="Dashboard Overview">
      <div className="space-y-8">
        {tournaments.length === 0 && !loading && (
          <div className="bg-[#111114] border border-[#F5B82E]/35 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#F5B82E]">Initialize your first season</h2>
              <p className="text-sm text-[#A1A1AA] mt-1">
                Create tournaments manually or load a sample Season 1 bracket (3 tournaments, 4 squads, published Kalahari results).
              </p>
            </div>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedSampleSeason}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Database className="w-4 h-4" /> {seeding ? 'Loading...' : 'Load Sample Season'}
            </button>
          </div>
        )}

        {seedMessage && (
          <div className="p-3 rounded-lg bg-[#17171C] border border-[#27272F] text-sm text-[#F5B82E]">
            {seedMessage}
          </div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {[
            { label: 'Total Tournaments', value: tournaments.length },
            { label: 'Active / Open', value: stats.active },
            { label: 'Upcoming', value: stats.upcoming },
            { label: 'Completed', value: stats.completed },
            { label: 'Registered Teams', value: teams.length },
            { label: 'Registered Players', value: players.length },
            { label: 'Paid Transactions', value: stats.paidCount },
            { label: 'Pending Payments', value: stats.pendingCount },
            { label: 'Total Revenue', value: formatINR(stats.revenue), gold: true },
            { label: 'Total Prize Pools', value: formatINR(stats.totalPrize), gold: true },
          ].map((item) => (
            <div key={item.label} className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
              <div className="text-xs text-[#A1A1AA] mb-1.5">{item.label}</div>
              <div className={`font-display text-3xl font-bold tabular-nums ${item.gold ? 'text-[#F5B82E]' : 'text-[#F5F5F7]'}`}>
                {item.value}
              </div>
            </div>
          ))}
        </div>

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4">Team Registrations by Tournament</h2>
            <div className="h-64">
              {tournamentChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-[#71717A]">
                  No tournament data yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tournamentChartData}>
                    <CartesianGrid stroke="#27272F" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" stroke="#A1A1AA" fontSize={11} />
                    <YAxis stroke="#A1A1AA" fontSize={11} allowDecimals={false} />
                    <Tooltip contentStyle={{ backgroundColor: '#111114', border: '1px solid #27272F', borderRadius: 8 }} />
                    <Bar dataKey="registered" fill="#F5B82E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4">Prize Pool Distribution (INR)</h2>
            <div className="h-64">
              {tournamentChartData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-sm text-[#71717A]">
                  No prize pool data yet.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tournamentChartData}>
                    <CartesianGrid stroke="#27272F" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" stroke="#A1A1AA" fontSize={11} />
                    <YAxis stroke="#A1A1AA" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#111114', border: '1px solid #27272F', borderRadius: 8 }} />
                    <Bar dataKey="prizePool" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>
        </div>

        {/* Upcoming Matches & Audit Logs */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4">Recent Matches</h2>
            <div className="divide-y divide-[#1E1E25]">
              {matches.length === 0 ? (
                <p className="text-sm text-[#71717A] py-4">No matches scheduled yet.</p>
              ) : (
                matches.slice(0, 6).map((m) => (
                  <div key={m.id} className="py-3 flex items-center justify-between gap-4 text-sm">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#F5F5F7] truncate">{m.tournamentName} · M{m.matchNumber}</div>
                      <div className="text-xs text-[#71717A]">{m.map} · {formatDate(m.matchDate)}</div>
                    </div>
                    <span className="text-xs text-[#F5B82E] whitespace-nowrap">{m.status}</span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <h2 className="font-display text-2xl font-bold text-[#F5F5F7] mb-4">Admin Audit Log</h2>
            <div className="divide-y divide-[#1E1E25]">
              {logs.length === 0 ? (
                <p className="text-sm text-[#71717A] py-4">No audit entries recorded yet.</p>
              ) : (
                logs.slice(0, 6).map((l) => (
                  <div key={l.id} className="py-3 text-sm">
                    <div className="text-[#F5F5F7] font-medium">{l.summary}</div>
                    <div className="text-xs text-[#71717A] mt-0.5 font-mono">
                      {l.action} · {l.actorEmail} · {formatDate(l.createdAt)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
