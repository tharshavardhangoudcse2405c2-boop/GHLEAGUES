import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { ArrowRight, KeyRound, Trophy, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlayerLayout } from '../../components/PlayerLayout';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { buildLeaderboard } from '../../lib/scoring';
import type { MatchResult, Team, TournamentRegistration } from '../../lib/types';

export function PlayerDashboardPage() {
  const { user, profile, isOrganizer } = useAuth();
  const [teams, setTeams] = useState<Team[]>([]);
  const [regs, setRegs] = useState<TournamentRegistration[]>([]);
  const [results, setResults] = useState<MatchResult[]>([]);

  useEffect(() => {
    if (!user) return;
    Promise.all([
      getDocs(query(collection(db, 'teams'), where('captainUid', '==', user.uid), limit(10))),
      getDocs(query(collection(db, 'tournamentRegistrations'), where('captainUid', '==', user.uid), limit(30))),
      getDocs(query(collection(db, 'matchResults'), where('status', '==', 'published'), limit(200))),
    ])
      .then(([tmSnap, rSnap, resSnap]) => {
        setTeams(tmSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
        setRegs(rSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration));
        setResults(resSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as MatchResult));
      })
      .catch((err) => console.error(err));
  }, [user]);

  const myTeam = teams[0];
  const leaderboard = useMemo(() => buildLeaderboard(results), [results]);
  const myStanding = myTeam ? leaderboard.find((l) => l.teamId === myTeam.id) : undefined;

  return (
    <PlayerLayout title="My Dashboard">
      <div className="space-y-8">
        {/* Player Identity Header */}
        <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div>
            <div className="text-xs text-[#F5B82E] font-medium mb-1">
              Free Fire UID: {profile?.freeFireUid || 'Not linked yet'}
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#F5F5F7]">
              {profile?.fullName || 'Player'}
            </h2>
            <p className="text-sm text-[#A1A1AA] mt-1">
              @{profile?.username || 'player'} · Squad: {myTeam?.name || 'No team created'}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            {!myTeam && (
              <Link
                to="/player/team"
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#17171C] border border-[#27272F] rounded-lg text-sm font-medium hover:border-[#F5B82E]"
              >
                <Users className="w-4 h-4 text-[#F5B82E]" /> Create Squad
              </Link>
            )}
            <Link
              to="/player/tournaments"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#DC2626] text-white rounded-lg text-sm font-semibold hover:bg-[#B91C1C]"
            >
              Join Tournament <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>

        {/* Career KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
          {[
            { label: 'Tournaments Joined', value: regs.length },
            { label: 'Matches Played', value: myStanding?.matchesPlayed || myTeam?.matchesPlayed || 0 },
            { label: 'Total Kills', value: myStanding?.totalKills || myTeam?.totalKills || 0 },
            { label: 'Total Booyahs', value: myStanding?.booyahs || myTeam?.booyahs || 0, gold: true },
            { label: 'Current Rank', value: myStanding ? `#${myStanding.rank}` : '—', gold: true },
            { label: 'Total Points', value: myStanding?.totalPoints || myTeam?.totalPoints || 0 },
          ].map((stat) => (
            <div key={stat.label} className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
              <div className="text-xs text-[#A1A1AA] mb-1.5">{stat.label}</div>
              <div className={`font-display text-3xl font-bold tabular-nums ${stat.gold ? 'text-[#F5B82E]' : 'text-[#F5F5F7]'}`}>
                {stat.value}
              </div>
            </div>
          ))}
        </div>

        {/* Quick Links & Recent Registrations */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-[#111114] border border-[#27272F] rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">My Registrations</h3>
              <Link to="/player/my-tournaments" className="text-xs text-[#F5B82E] hover:underline">View all</Link>
            </div>
            {regs.length === 0 ? (
              <div className="py-8 text-center text-sm text-[#71717A]">
                <Trophy className="w-7 h-7 mx-auto mb-2 opacity-40" />
                You have not registered a squad for any tournament yet.
              </div>
            ) : (
              <div className="divide-y divide-[#1E1E25]">
                {regs.slice(0, 5).map((r) => (
                  <div key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div>
                      <div className="font-semibold text-[#F5F5F7]">{r.tournamentName}</div>
                      <div className="text-xs text-[#71717A]">
                        {r.teamName} · Code {r.registrationCode}
                      </div>
                    </div>
                    <div className="text-xs text-right">
                      <div className="text-[#F5B82E] font-medium">{r.approvalStatus}</div>
                      <div className="text-[#A1A1AA]">Payment: {r.paymentStatus}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-3">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7] mb-2">Matchday Shortcuts</h3>
            <Link to="/player/room-details" className="flex items-center gap-3 p-3.5 rounded-lg bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E]/50 text-sm">
              <KeyRound className="w-4 h-4 text-[#F5B82E]" /> View Room ID & Password
            </Link>
            <Link to="/player/leaderboard" className="flex items-center gap-3 p-3.5 rounded-lg bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E]/50 text-sm">
              <Trophy className="w-4 h-4 text-[#F5B82E]" /> Live Standings
            </Link>
            <Link to="/player/payments" className="flex items-center gap-3 p-3.5 rounded-lg bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E]/50 text-sm">
              <Users className="w-4 h-4 text-[#F5B82E]" /> Payment History & Receipts
            </Link>
          </div>
        </div>

        {/* Become a Tournament Organizer Section */}
        <div className="bg-[#111114] border border-[#F5B82E]/25 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#F5B82E] font-semibold uppercase tracking-wider mb-1">
              {isOrganizer ? 'Tournament Organizer Role Active' : 'Host Official Cups'}
            </div>
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
              {isOrganizer ? 'OPEN ORGANIZER PORTAL' : 'BECOME A TOURNAMENT ORGANIZER'}
            </h3>
            <p className="text-xs text-[#A1A1AA] mt-1 max-w-xl">
              {isOrganizer
                ? 'Manage your approved tournaments, submit new proposals, schedule matches, and post updates from the dedicated Organizer Dashboard.'
                : 'Apply for Tournament Organizer permissions to submit tournament proposals and host community events under Super Admin oversight.'}
            </p>
          </div>
          <Link
            to={isOrganizer ? '/organizer/dashboard' : '/player/become-organizer'}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] whitespace-nowrap shrink-0"
          >
            {isOrganizer ? 'Organizer Dashboard' : 'Apply Now'} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </PlayerLayout>
  );
}
