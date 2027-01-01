import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  ClipboardList,
  Megaphone,
  PlusCircle,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { OrganizerLayout } from '../../components/OrganizerLayout';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { formatDate, formatINR } from '../../lib/scoring';
import type { Announcement, Match, Tournament, TournamentProposal } from '../../lib/types';

export function OrganizerDashboardPage() {
  const { user, profile } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [proposals, setProposals] = useState<TournamentProposal[]>([]);
  const [matches, setMatches] = useState<Match[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoading(true);
    setError('');

    Promise.all([
      getDocs(query(collection(db, 'tournaments'), where('organizerId', '==', user.uid), limit(50))),
      getDocs(query(collection(db, 'tournamentProposals'), where('organizerId', '==', user.uid), limit(50))),
      getDocs(query(collection(db, 'announcements'), where('createdBy', '==', user.uid), limit(30))),
    ])
      .then(async ([tSnap, pSnap, aSnap]) => {
        if (!active) return;
        const myTours = tSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        const myProps = pSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as TournamentProposal)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        const myAnns = aSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Announcement)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

        setTournaments(myTours);
        setProposals(myProps);
        setAnnouncements(myAnns);

        if (myTours.length > 0) {
          const ids = myTours.slice(0, 10).map((t) => t.id);
          const mSnap = await getDocs(
            query(collection(db, 'matches'), where('tournamentId', 'in', ids), limit(80)),
          );
          if (!active) return;
          setMatches(
            mSnap.docs
              .map((d) => ({ id: d.id, ...d.data() }) as Match)
              .sort((a, b) => (a.matchDate || '').localeCompare(b.matchDate || '')),
          );
        } else {
          setMatches([]);
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load organizer dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const stats = useMemo(() => {
    const approvedTours = tournaments.filter((t) => !t.approvalStatus || t.approvalStatus === 'Approved');
    const pendingProps = proposals.filter((p) => p.approvalStatus === 'Pending Admin Approval');
    const totalRegistered = approvedTours.reduce((sum, t) => sum + (t.registeredCount || 0), 0);
    const totalCapacity = approvedTours.reduce((sum, t) => sum + (t.maxTeams || 0), 0);
    const upcomingMatches = matches.filter((m) => m.status === 'Upcoming' || m.status === 'Room Details Published');
    return {
      myTournamentsCount: tournaments.length + pendingProps.length,
      pendingCount: pendingProps.length,
      approvedCount: approvedTours.length,
      totalRegistered,
      totalCapacity,
      fillPct: totalCapacity > 0 ? Math.min(100, Math.round((totalRegistered / totalCapacity) * 100)) : 0,
      upcomingMatchesCount: upcomingMatches.length,
      announcementsCount: announcements.length,
    };
  }, [tournaments, proposals, matches, announcements]);

  return (
    <OrganizerLayout title="Organizer Dashboard">
      <div className="space-y-8">
        {error && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" /> {error}
          </div>
        )}

        {/* Organizer Identity Banner */}
        <div className="bg-[#111114] border border-[#F5B82E]/25 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs text-[#F5B82E] font-semibold uppercase tracking-wider mb-1.5">
              <ShieldCheck className="w-3.5 h-3.5" /> Authorized Tournament Organizer
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-[#F5F5F7]">
              {profile?.fullName || 'Tournament Organizer'}
            </h2>
            <p className="text-xs text-[#A1A1AA] mt-1 max-w-2xl">
              Submit tournament proposals for Super Admin approval, manage your approved tournament details, configure match schedules, upload UPI QR codes, and post updates. Payment approvals, official scoring, and room IDs/passwords are strictly controlled by Super Admin.
            </p>
          </div>
          <Link
            to="/organizer/create-tournament"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#F5B82E] text-[#08080A] font-semibold text-sm rounded-lg hover:bg-[#E0A21B] whitespace-nowrap shrink-0"
          >
            <PlusCircle className="w-4 h-4" /> Submit Proposal
          </Link>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {[
            { label: 'My Tournaments', value: stats.myTournamentsCount, icon: Trophy },
            { label: 'Pending Approval', value: stats.pendingCount, icon: ClipboardList, accent: 'gold' },
            { label: 'Approved Tournaments', value: stats.approvedCount, icon: ShieldCheck, accent: 'green' },
            { label: 'Registered Teams', value: stats.totalRegistered, icon: Users },
            { label: 'Upcoming Matches', value: stats.upcomingMatchesCount, icon: Swords },
            { label: 'Announcements', value: stats.announcementsCount, icon: Megaphone },
          ].map(({ label, value, icon: Icon, accent }) => (
            <div key={label} className="bg-[#111114] border border-[#27272F] rounded-xl p-5 space-y-2">
              <div className="flex items-center justify-between text-[#71717A]">
                <span className="text-[11px] font-medium">{label}</span>
                <Icon className={`w-4 h-4 ${accent === 'gold' ? 'text-[#F5B82E]' : accent === 'green' ? 'text-[#4ADE80]' : 'text-[#A1A1AA]'}`} />
              </div>
              <div
                className={`font-display text-3xl font-bold tabular-nums ${
                  accent === 'gold'
                    ? 'text-[#F5B82E]'
                    : accent === 'green'
                      ? 'text-[#4ADE80]'
                      : 'text-[#F5F5F7]'
                }`}
              >
                {loading ? '—' : value}
              </div>
            </div>
          ))}
        </div>

        {/* Registration Statistics & Quick Links */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">Registration Statistics</h3>
              <Link to="/organizer/tournaments" className="text-xs text-[#F5B82E] hover:underline">
                Manage tournaments
              </Link>
            </div>

            {tournaments.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#71717A]">
                <Trophy className="w-8 h-8 mx-auto mb-2 opacity-35" />
                No approved tournaments assigned to your account yet. Submit a proposal to get started.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-lg bg-[#0C0C0F] border border-[#27272F] flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="text-xs text-[#A1A1AA]">Overall Slot Fill Rate</div>
                    <div className="font-display text-2xl font-bold text-[#F5B82E] tabular-nums">
                      {stats.totalRegistered} / {stats.totalCapacity} Teams ({stats.fillPct}%)
                    </div>
                  </div>
                  <div className="w-full sm:w-56 h-2.5 bg-[#1C1C24] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#F5B82E] transition-all"
                      style={{ width: `${stats.fillPct}%` }}
                    />
                  </div>
                </div>

                <div className="divide-y divide-[#1E1E25]">
                  {tournaments.slice(0, 6).map((t) => {
                    const count = t.registeredCount || 0;
                    const pct = t.maxTeams > 0 ? Math.min(100, Math.round((count / t.maxTeams) * 100)) : 0;
                    return (
                      <div key={t.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[#F5F5F7] truncate">{t.name}</div>
                          <div className="text-xs text-[#71717A]">
                            {formatDate(t.tournamentDate)} · Entry {formatINR(t.entryFee)} · Prize {formatINR(t.prizePool)}
                          </div>
                        </div>
                        <div className="flex items-center gap-4 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-mono text-[#F5F5F7] tabular-nums">
                              {count} / {t.maxTeams}
                            </div>
                            <div className="text-[10px] text-[#71717A]">{pct}% filled</div>
                          </div>
                          <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-[#27272F] text-[#F5B82E]">
                            {t.status}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-6">
            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-3">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">Organizer Actions</h3>
              {[
                { to: '/organizer/create-tournament', label: 'Create Tournament Proposal', icon: PlusCircle },
                { to: '/organizer/proposals', label: `Pending Proposals (${stats.pendingCount})`, icon: ClipboardList },
                { to: '/organizer/matches', label: 'Configure Match Schedules', icon: CalendarClock },
                { to: '/organizer/announcements', label: 'Post Tournament Announcements', icon: Megaphone },
              ].map(({ to, label, icon: Icon }) => (
                <Link
                  key={to}
                  to={to}
                  className="flex items-center justify-between p-3.5 rounded-lg bg-[#17171C] border border-[#27272F] hover:border-[#F5B82E]/50 text-sm transition-colors"
                >
                  <span className="flex items-center gap-2.5 text-[#F5F5F7]">
                    <Icon className="w-4 h-4 text-[#F5B82E]" /> {label}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#71717A]" />
                </Link>
              ))}
            </div>

            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-xl font-bold text-[#F5F5F7]">Recent Announcements</h3>
                <Link to="/organizer/announcements" className="text-xs text-[#F5B82E] hover:underline">
                  View all
                </Link>
              </div>
              {announcements.length === 0 ? (
                <p className="text-xs text-[#71717A] py-4">No announcements posted yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {announcements.slice(0, 3).map((a) => (
                    <div key={a.id} className="p-3 rounded-lg bg-[#0C0C0F] border border-[#1E1E25]">
                      <div className="text-xs font-semibold text-[#F5F5F7]">{a.title}</div>
                      <div className="text-[11px] text-[#71717A] mt-0.5 line-clamp-2">{a.body}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </OrganizerLayout>
  );
}
