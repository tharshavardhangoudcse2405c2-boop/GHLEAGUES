import { collection, deleteDoc, doc, getDocs, limit, query, setDoc, updateDoc } from 'firebase/firestore';
import { Check, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { logAdminAction } from '../../lib/adminAudit';
import { OperationType, db, handleFirestoreError, makeSafeId } from '../../lib/firebase';
import { formatDate, formatINR } from '../../lib/scoring';
import type { Profile, Team, TournamentRegistration } from '../../lib/types';

export function AdminTeamsAndPlayersPage({ tab = 'teams' }: { tab?: 'teams' | 'players' | 'registrations' }) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Profile[]>([]);
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);

  const load = async () => {
    const [tSnap, pSnap, rSnap] = await Promise.all([
      getDocs(query(collection(db, 'teams'), limit(100))),
      getDocs(query(collection(db, 'profiles'), limit(100))),
      getDocs(query(collection(db, 'tournamentRegistrations'), limit(100))),
    ]);
    setTeams(tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
    setPlayers(pSnap.docs.map((d) => d.data() as Profile));
    setRegistrations(rSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration));
  };

  useEffect(() => {
    void load();
  }, []);

  const handleRegDecision = async (reg: TournamentRegistration, decision: 'Approved' | 'Rejected') => {
    try {
      await updateDoc(doc(db, 'tournamentRegistrations', reg.id), { approvalStatus: decision });
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: reg.captainUid,
        title: `Registration ${decision}`,
        message: `Your squad "${reg.teamName}" registration for ${reg.tournamentName} has been ${decision.toLowerCase()}.`,
        category: 'Tournament',
        read: false,
        createdAt: new Date().toISOString(),
      });
      await logAdminAction(`REG_${decision.toUpperCase()}`, 'registration', `${decision} ${reg.teamName} for ${reg.tournamentName}`, reg.id);
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `tournamentRegistrations/${reg.id}`);
    }
  };

  const handleDeleteTeam = async (team: Team) => {
    if (!window.confirm(`Delete team "${team.name}"?`)) return;
    try {
      await deleteDoc(doc(db, 'teams', team.id));
      await logAdminAction('DELETE_TEAM', 'team', `Removed team "${team.name}"`, team.id);
      await load();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `teams/${team.id}`);
    }
  };

  const title = tab === 'teams' ? 'Manage Teams' : tab === 'players' ? 'Manage Players' : 'Team Registrations';

  return (
    <AdminLayout title={title}>
      {tab === 'teams' && (
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 text-left">Code</th>
                <th className="py-3 px-4 text-left">Team Name</th>
                <th className="py-3 px-4 text-left">Captain</th>
                <th className="py-3 px-3 text-right">Members</th>
                <th className="py-3 px-3 text-right">Kills</th>
                <th className="py-3 px-3 text-right">Points</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {teams.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-[#71717A]">No teams registered yet.</td></tr>
              ) : (
                teams.map((t) => (
                  <tr key={t.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                    <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{t.teamCode}</td>
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{t.name}</td>
                    <td className="py-3 px-4 text-[#A1A1AA]">{t.captainName}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{t.roster?.length || 0}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{t.totalKills || 0}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{t.totalPoints || 0}</td>
                    <td className="py-3 px-4 text-right">
                      <button type="button" onClick={() => handleDeleteTeam(t)} className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]" aria-label="Delete team">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'players' && (
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 text-left">Player</th>
                <th className="py-3 px-4 text-left">Email</th>
                <th className="py-3 px-4 text-left">Free Fire UID</th>
                <th className="py-3 px-4 text-left">Role</th>
                <th className="py-3 px-4 text-left">Joined</th>
              </tr>
            </thead>
            <tbody>
              {players.length === 0 ? (
                <tr><td colSpan={5} className="py-10 text-center text-[#71717A]">No player accounts found.</td></tr>
              ) : (
                players.map((p) => (
                  <tr key={p.uid} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7]">
                      {p.fullName} <span className="text-xs font-normal text-[#71717A]">@{p.username}</span>
                    </td>
                    <td className="py-3 px-4 text-[#A1A1AA]">{p.email}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{p.freeFireUid || '—'}</td>
                    <td className="py-3 px-4 text-xs capitalize text-[#D4D4D8]">{p.role}</td>
                    <td className="py-3 px-4 text-xs text-[#A1A1AA]">{formatDate(p.createdAt)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'registrations' && (
        <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                <th className="py-3 px-4 text-left">Reg Code</th>
                <th className="py-3 px-4 text-left">Tournament</th>
                <th className="py-3 px-4 text-left">Team</th>
                <th className="py-3 px-3 text-right">Fee</th>
                <th className="py-3 px-4 text-left">Payment</th>
                <th className="py-3 px-4 text-left">Approval</th>
                <th className="py-3 px-4 text-right">Decision</th>
              </tr>
            </thead>
            <tbody>
              {registrations.length === 0 ? (
                <tr><td colSpan={7} className="py-10 text-center text-[#71717A]">No tournament registrations submitted yet.</td></tr>
              ) : (
                registrations.map((r) => (
                  <tr key={r.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                    <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{r.registrationCode}</td>
                    <td className="py-3 px-4 text-[#F5F5F7]">{r.tournamentName}</td>
                    <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{r.teamName}</td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums">{formatINR(r.entryFee)}</td>
                    <td className="py-3 px-4 text-xs text-[#D4D4D8]">{r.paymentStatus}</td>
                    <td className="py-3 px-4 text-xs text-[#F5B82E]">{r.approvalStatus}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                      <button
                        type="button"
                        onClick={() => handleRegDecision(r, 'Approved')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegDecision(r, 'Rejected')}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#DC2626]/50 text-[#EF4444] rounded"
                      >
                        <X className="w-3.5 h-3.5" /> Reject
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </AdminLayout>
  );
}
