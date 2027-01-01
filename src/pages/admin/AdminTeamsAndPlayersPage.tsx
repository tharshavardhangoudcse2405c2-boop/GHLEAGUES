import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  limit,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  AlertCircle,
  Ban,
  Check,
  CheckCircle2,
  Eye,
  Pencil,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { ConfirmModal } from '../../components/ConfirmModal';
import { logAdminAction } from '../../lib/adminAudit';
import { db, makeSafeId } from '../../lib/firebase';
import { formatDate, formatINR } from '../../lib/scoring';
import type { Profile, Team, TournamentRegistration } from '../../lib/types';

export function AdminTeamsAndPlayersPage({ tab = 'teams' }: { tab?: 'teams' | 'players' | 'registrations' }) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [players, setPlayers] = useState<Profile[]>([]);
  const [registrations, setRegistrations] = useState<TournamentRegistration[]>([]);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Team view/edit/delete
  const [viewTeam, setViewTeam] = useState<Team | null>(null);
  const [editTeam, setEditTeam] = useState<Team | null>(null);
  const [teamNameDraft, setTeamNameDraft] = useState('');
  const [teamTagDraft, setTeamTagDraft] = useState('');
  const [teamStatusDraft, setTeamStatusDraft] = useState<NonNullable<Team['status']>>('Active');
  const [deleteTeamTarget, setDeleteTeamTarget] = useState<{ team: Team; hasDeps: boolean } | null>(null);

  // Player view/edit/suspend/delete
  const [viewPlayer, setViewPlayer] = useState<Profile | null>(null);
  const [editPlayer, setEditPlayer] = useState<Profile | null>(null);
  const [playerNameDraft, setPlayerNameDraft] = useState('');
  const [playerPhoneDraft, setPlayerPhoneDraft] = useState('');
  const [playerUidDraft, setPlayerUidDraft] = useState('');
  const [suspendTarget, setSuspendTarget] = useState<Profile | null>(null);
  const [deletePlayerTarget, setDeletePlayerTarget] = useState<Profile | null>(null);

  // Registration actions
  const [viewReg, setViewReg] = useState<TournamentRegistration | null>(null);
  const [rejectRegTarget, setRejectRegTarget] = useState<TournamentRegistration | null>(null);
  const [cancelRegTarget, setCancelRegTarget] = useState<TournamentRegistration | null>(null);
  const [deleteRegTarget, setDeleteRegTarget] = useState<TournamentRegistration | null>(null);

  const load = async () => {
    try {
      const [tSnap, pSnap, rSnap] = await Promise.all([
        getDocs(query(collection(db, 'teams'), limit(120))),
        getDocs(query(collection(db, 'profiles'), limit(120))),
        getDocs(query(collection(db, 'tournamentRegistrations'), limit(150))),
      ]);
      setTeams(tSnap.docs.map((d) => ({ id: d.id, ...d.data() }) as Team));
      setPlayers(pSnap.docs.map((d) => d.data() as Profile));
      setRegistrations(
        rSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as TournamentRegistration)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load records.');
    }
  };

  useEffect(() => {
    void load();
  }, []);

  // --- TEAM HANDLERS ---
  const openEditTeam = (team: Team) => {
    setEditTeam(team);
    setTeamNameDraft(team.name);
    setTeamTagDraft(team.tag || '');
    setTeamStatusDraft(team.status || 'Active');
  };

  const handleSaveTeam = async (e: FormEvent) => {
    e.preventDefault();
    if (!editTeam) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'teams', editTeam.id), {
        name: teamNameDraft.trim().slice(0, 60),
        tag: teamTagDraft.trim().slice(0, 12),
        status: teamStatusDraft,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction('UPDATE_TEAM', 'team', `Updated team "${teamNameDraft}" (${teamStatusDraft})`, editTeam.id);
      setNotice(`Updated team "${teamNameDraft}".`);
      setEditTeam(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team.');
    } finally {
      setBusy(false);
    }
  };

  const handleTeamStatus = async (team: Team, status: NonNullable<Team['status']>) => {
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'teams', team.id), { status, updatedAt: new Date().toISOString() });
      await logAdminAction('TEAM_STATUS', 'team', `Marked team "${team.name}" as ${status}`, team.id);
      setNotice(`Team "${team.name}" set to ${status}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update team status.');
    }
  };

  const requestDeleteTeam = async (team: Team) => {
    setError('');
    try {
      const [regSnap, paySnap] = await Promise.all([
        getDocs(query(collection(db, 'tournamentRegistrations'), where('teamId', '==', team.id), limit(3))),
        getDocs(query(collection(db, 'payments'), where('teamId', '==', team.id), limit(3))),
      ]);
      setDeleteTeamTarget({ team, hasDeps: !regSnap.empty || !paySnap.empty });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check team dependencies.');
    }
  };

  const confirmDeleteTeam = async () => {
    if (!deleteTeamTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    const { team, hasDeps } = deleteTeamTarget;
    try {
      if (hasDeps) {
        await updateDoc(doc(db, 'teams', team.id), {
          status: 'Removed',
          updatedAt: new Date().toISOString(),
        });
        await logAdminAction('SOFT_DELETE_TEAM', 'team', `Marked team "${team.name}" as Removed to preserve records`, team.id);
        setNotice(`"${team.name}" has registration/payment history, so it was marked Removed instead of deleted.`);
      } else {
        await deleteDoc(doc(db, 'teams', team.id));
        await logAdminAction('DELETE_TEAM', 'team', `Deleted team "${team.name}"`, team.id);
        setNotice(`Deleted team "${team.name}".`);
      }
      setDeleteTeamTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete team.');
    } finally {
      setBusy(false);
    }
  };

  // --- PLAYER HANDLERS ---
  const openEditPlayer = (p: Profile) => {
    setEditPlayer(p);
    setPlayerNameDraft(p.fullName || '');
    setPlayerPhoneDraft(p.phone || '');
    setPlayerUidDraft(p.freeFireUid || '');
  };

  const handleSavePlayer = async (e: FormEvent) => {
    e.preventDefault();
    if (!editPlayer) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'profiles', editPlayer.uid), {
        fullName: playerNameDraft.trim().slice(0, 80),
        phone: playerPhoneDraft.trim().slice(0, 20),
        freeFireUid: playerUidDraft.trim().slice(0, 24),
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction('UPDATE_PLAYER', 'profile', `Updated player profile ${editPlayer.email}`, editPlayer.uid);
      setNotice(`Updated player "${playerNameDraft}".`);
      setEditPlayer(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update player profile.');
    } finally {
      setBusy(false);
    }
  };

  const confirmSuspendPlayer = async (reason: string) => {
    if (!suspendTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    const nextState = !suspendTarget.suspended;
    try {
      await updateDoc(doc(db, 'profiles', suspendTarget.uid), {
        suspended: nextState,
        updatedAt: new Date().toISOString(),
      });
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: suspendTarget.uid,
        title: nextState ? 'Account Suspended' : 'Account Reactivated',
        message: nextState
          ? `Your account was suspended by an administrator. ${reason ? `Reason: ${reason}` : ''}`
          : 'Your GH LEAGUES account has been reactivated.',
        category: 'Account',
        read: false,
        createdAt: new Date().toISOString(),
      });
      await logAdminAction(
        nextState ? 'SUSPEND_PLAYER' : 'REACTIVATE_PLAYER',
        'profile',
        `${nextState ? 'Suspended' : 'Reactivated'} ${suspendTarget.email}${reason ? `: ${reason}` : ''}`,
        suspendTarget.uid,
      );
      setNotice(`${suspendTarget.fullName} has been ${nextState ? 'suspended' : 'reactivated'}.`);
      setSuspendTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update account status.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDeletePlayer = async () => {
    if (!deletePlayerTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deleteDoc(doc(db, 'profiles', deletePlayerTarget.uid));
      await logAdminAction('DELETE_PLAYER', 'profile', `Deleted profile ${deletePlayerTarget.email}`, deletePlayerTarget.uid);
      setNotice(`Removed player profile "${deletePlayerTarget.fullName}".`);
      setDeletePlayerTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete player profile.');
    } finally {
      setBusy(false);
    }
  };

  // --- REGISTRATION HANDLERS ---
  const handleApproveReg = async (reg: TournamentRegistration) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const wasAlreadyConfirmed =
        reg.approvalStatus === 'Approved' ||
        reg.approvalStatus === 'Confirmed' ||
        reg.approvalStatus === 'Registration Confirmed';
      await updateDoc(doc(db, 'tournamentRegistrations', reg.id), {
        approvalStatus: 'Registration Confirmed',
        updatedAt: new Date().toISOString(),
      });
      if (!wasAlreadyConfirmed) {
        try {
          await updateDoc(doc(db, 'tournaments', reg.tournamentId), {
            registeredCount: increment(1),
          });
        } catch {
          // Tournament may be archived or deleted
        }
      }
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: reg.captainUid,
        title: 'Registration Confirmed',
        message: `Your squad "${reg.teamName}" registration (${reg.registrationCode}) for ${reg.tournamentName} has been confirmed.`,
        category: 'Tournament',
        read: false,
        createdAt: new Date().toISOString(),
      });
      await logAdminAction('REG_APPROVED', 'registration', `Confirmed ${reg.teamName} for ${reg.tournamentName}`, reg.id);
      setNotice(`Confirmed registration for "${reg.teamName}".`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to approve registration.');
    } finally {
      setBusy(false);
    }
  };

  const confirmRejectReg = async (reason: string) => {
    if (!rejectRegTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'tournamentRegistrations', rejectRegTarget.id), {
        approvalStatus: 'Rejected',
        rejectionReason: reason,
        updatedAt: new Date().toISOString(),
      });
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: rejectRegTarget.captainUid,
        title: 'Registration Rejected',
        message: `Your squad "${rejectRegTarget.teamName}" registration for ${rejectRegTarget.tournamentName} was rejected. Reason: ${reason}`,
        category: 'Tournament',
        read: false,
        createdAt: new Date().toISOString(),
      });
      await logAdminAction(
        'REG_REJECTED',
        'registration',
        `Rejected ${rejectRegTarget.teamName} for ${rejectRegTarget.tournamentName}: ${reason}`,
        rejectRegTarget.id,
      );
      setNotice(`Rejected registration for "${rejectRegTarget.teamName}".`);
      setRejectRegTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reject registration.');
    } finally {
      setBusy(false);
    }
  };

  const confirmCancelReg = async (reason: string) => {
    if (!cancelRegTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await updateDoc(doc(db, 'tournamentRegistrations', cancelRegTarget.id), {
        approvalStatus: 'Cancelled',
        rejectionReason: reason,
        updatedAt: new Date().toISOString(),
      });
      await logAdminAction(
        'REG_CANCELLED',
        'registration',
        `Cancelled ${cancelRegTarget.registrationCode} (${cancelRegTarget.teamName}): ${reason}`,
        cancelRegTarget.id,
      );
      setNotice(`Cancelled registration ${cancelRegTarget.registrationCode}.`);
      setCancelRegTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to cancel registration.');
    } finally {
      setBusy(false);
    }
  };

  const confirmDeleteReg = async () => {
    if (!deleteRegTarget) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await deleteDoc(doc(db, 'tournamentRegistrations', deleteRegTarget.id));
      await logAdminAction(
        'REG_DELETED',
        'registration',
        `Removed duplicate/cancelled registration ${deleteRegTarget.registrationCode}`,
        deleteRegTarget.id,
      );
      setNotice(`Deleted registration ${deleteRegTarget.registrationCode}.`);
      setDeleteRegTarget(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete registration.');
    } finally {
      setBusy(false);
    }
  };

  const title = tab === 'teams' ? 'Manage Teams' : tab === 'players' ? 'Manage Players' : 'Team Registrations';

  return (
    <AdminLayout title={title}>
      <div className="space-y-5">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/35 text-sm text-[#86EFAC] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}
            </span>
            <button type="button" onClick={() => setNotice('')} className="p-1 opacity-75 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" /> {error}
            </span>
            <button type="button" onClick={() => setError('')} className="p-1 opacity-75 hover:opacity-100">
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {tab === 'teams' && (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 text-left">Code</th>
                  <th className="py-3 px-4 text-left">Team Name</th>
                  <th className="py-3 px-4 text-left">Captain</th>
                  <th className="py-3 px-3 text-left">Status</th>
                  <th className="py-3 px-3 text-right">Members</th>
                  <th className="py-3 px-3 text-right">Kills</th>
                  <th className="py-3 px-3 text-right">Points</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {teams.length === 0 ? (
                  <tr><td colSpan={8} className="py-10 text-center text-[#71717A]">No teams registered yet.</td></tr>
                ) : (
                  teams.map((t) => (
                    <tr key={t.id} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                      <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{t.teamCode}</td>
                      <td className="py-3 px-4 font-semibold text-[#F5F5F7]">{t.name}</td>
                      <td className="py-3 px-4 text-[#A1A1AA]">{t.captainName}</td>
                      <td className="py-3 px-3 text-xs">
                        <span
                          className={
                            t.status === 'Rejected' || t.status === 'Removed'
                              ? 'text-[#EF4444]'
                              : t.status === 'Approved' || t.status === 'Active' || !t.status
                                ? 'text-[#4ADE80]'
                                : 'text-[#F5B82E]'
                          }
                        >
                          {t.status || 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{t.roster?.length || 0}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums">{t.totalKills || 0}</td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[#F5B82E]">{t.totalPoints || 0}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                        <button type="button" onClick={() => setViewTeam(t)} className="p-1.5 text-[#A1A1AA] hover:text-white" title="View roster">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => openEditTeam(t)} className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]" title="Edit team">
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => void handleTeamStatus(t, 'Approved')} className="p-1.5 text-[#A1A1AA] hover:text-[#4ADE80]" title="Approve team">
                          <Check className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => void handleTeamStatus(t, 'Rejected')} className="p-1.5 text-[#A1A1AA] hover:text-[#FB923C]" title="Reject team">
                          <X className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => void requestDeleteTeam(t)} className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]" title="Delete team">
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
                  <th className="py-3 px-3 text-left">Role</th>
                  <th className="py-3 px-3 text-left">Status</th>
                  <th className="py-3 px-3 text-left">Joined</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {players.length === 0 ? (
                  <tr><td colSpan={7} className="py-10 text-center text-[#71717A]">No player accounts found.</td></tr>
                ) : (
                  players.map((p) => (
                    <tr key={p.uid} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                      <td className="py-3 px-4 font-semibold text-[#F5F5F7]">
                        {p.fullName} <span className="text-xs font-normal text-[#71717A]">@{p.username}</span>
                      </td>
                      <td className="py-3 px-4 text-[#A1A1AA]">{p.email}</td>
                      <td className="py-3 px-4 font-mono text-xs text-[#F5B82E]">{p.freeFireUid || '—'}</td>
                      <td className="py-3 px-3 text-xs capitalize text-[#D4D4D8]">{p.role}</td>
                      <td className="py-3 px-3 text-xs">
                        {p.suspended ? (
                          <span className="text-[#EF4444] font-semibold">Suspended</span>
                        ) : (
                          <span className="text-[#4ADE80]">Active</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-xs text-[#A1A1AA]">{formatDate(p.createdAt)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1">
                        <button type="button" onClick={() => setViewPlayer(p)} className="p-1.5 text-[#A1A1AA] hover:text-white" title="View player">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button type="button" onClick={() => openEditPlayer(p)} className="p-1.5 text-[#A1A1AA] hover:text-[#F5B82E]" title="Edit player">
                          <Pencil className="w-4 h-4" />
                        </button>
                        {p.role !== 'admin' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSuspendTarget(p)}
                              className={`p-1.5 ${p.suspended ? 'text-[#4ADE80] hover:text-[#86EFAC]' : 'text-[#A1A1AA] hover:text-[#FB923C]'}`}
                              title={p.suspended ? 'Reactivate player' : 'Suspend player'}
                            >
                              {p.suspended ? <ShieldCheck className="w-4 h-4" /> : <Ban className="w-4 h-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeletePlayerTarget(p)}
                              className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]"
                              title="Delete player profile"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </td>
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
                  <th className="py-3 px-3 text-left">Payment</th>
                  <th className="py-3 px-3 text-left">Approval</th>
                  <th className="py-3 px-4 text-right">Actions</th>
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
                      <td className="py-3 px-3 text-xs text-[#D4D4D8]">{r.paymentStatus}</td>
                      <td className="py-3 px-3 text-xs">
                        <span
                          className={
                            r.approvalStatus === 'Rejected' || r.approvalStatus === 'Cancelled' || r.approvalStatus === 'Payment Rejected'
                              ? 'text-[#EF4444]'
                              : r.approvalStatus === 'Registration Confirmed' || r.approvalStatus === 'Approved' || r.approvalStatus === 'Confirmed'
                                ? 'text-[#4ADE80]'
                                : 'text-[#F5B82E]'
                          }
                        >
                          {r.approvalStatus}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button type="button" onClick={() => setViewReg(r)} className="p-1.5 text-[#A1A1AA] hover:text-white" title="View details">
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleApproveReg(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs bg-[#F5B82E] text-[#08080A] font-semibold rounded disabled:opacity-45"
                        >
                          <Check className="w-3.5 h-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setRejectRegTarget(r)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs border border-[#DC2626]/50 text-[#EF4444] rounded disabled:opacity-45"
                        >
                          <X className="w-3.5 h-3.5" /> Reject
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setCancelRegTarget(r)}
                          className="p-1.5 text-[#A1A1AA] hover:text-[#FB923C]"
                          title="Cancel registration"
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteRegTarget(r)}
                          className="p-1.5 text-[#A1A1AA] hover:text-[#EF4444]"
                          title="Remove duplicate registration"
                        >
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
      </div>

      {/* View Team Modal */}
      {viewTeam && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono text-[#F5B82E]">{viewTeam.teamCode}</div>
                <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">{viewTeam.name}</h3>
                <p className="text-xs text-[#A1A1AA]">Captain: {viewTeam.captainName} · {viewTeam.captainEmail || viewTeam.captainPhone || '—'}</p>
              </div>
              <button type="button" onClick={() => setViewTeam(null)} className="p-1 text-[#A1A1AA] hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="bg-[#08080A] border border-[#27272F] rounded-xl divide-y divide-[#1E1E25]">
              {(viewTeam.roster || []).length === 0 ? (
                <div className="p-4 text-xs text-[#71717A]">No roster members listed.</div>
              ) : (
                viewTeam.roster.map((m, idx) => (
                  <div key={idx} className="p-3 flex items-center justify-between text-sm">
                    <span className="text-[#F5F5F7]">
                      {m.slot || `Player ${idx + 1}`}: <strong>{m.name}</strong>
                      {m.isSubstitute && <span className="ml-2 text-[10px] text-[#F5B82E]">(Sub)</span>}
                    </span>
                    <span className="font-mono text-xs text-[#A1A1AA]">UID {m.freeFireUid}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Edit Team Modal */}
      {editTeam && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={handleSaveTeam} className="w-full max-w-md bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">Edit Team</h3>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Team Name</label>
              <input required value={teamNameDraft} onChange={(e) => setTeamNameDraft(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Team Tag</label>
              <input value={teamTagDraft} onChange={(e) => setTeamTagDraft(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Status</label>
              <select value={teamStatusDraft} onChange={(e) => setTeamStatusDraft(e.target.value as NonNullable<Team['status']>)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm">
                <option value="Active">Active</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
                <option value="Rejected">Rejected</option>
                <option value="Removed">Removed</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTeam(null)} className="px-4 py-2 text-xs border border-[#27272F] rounded-lg">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg">Save Changes</button>
            </div>
          </form>
        </div>
      )}

      {/* View Player Modal */}
      {viewPlayer && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-3">
            <div className="flex items-start justify-between">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">{viewPlayer.fullName}</h3>
              <button type="button" onClick={() => setViewPlayer(null)} className="p-1 text-[#A1A1AA] hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-xs space-y-2 text-[#D4D4D8]">
              <div><span className="text-[#71717A]">Username:</span> @{viewPlayer.username}</div>
              <div><span className="text-[#71717A]">Email:</span> {viewPlayer.email}</div>
              <div><span className="text-[#71717A]">Phone:</span> {viewPlayer.phone || '—'}</div>
              <div><span className="text-[#71717A]">Free Fire UID:</span> <span className="font-mono text-[#F5B82E]">{viewPlayer.freeFireUid || '—'}</span></div>
              <div><span className="text-[#71717A]">Role:</span> {viewPlayer.role}</div>
              <div><span className="text-[#71717A]">Account Status:</span> {viewPlayer.suspended ? 'Suspended' : 'Active'}</div>
              <div><span className="text-[#71717A]">Joined:</span> {formatDate(viewPlayer.createdAt)}</div>
            </div>
          </div>
        </div>
      )}

      {/* Edit Player Modal */}
      {editPlayer && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <form onSubmit={handleSavePlayer} className="w-full max-w-md bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-4">
            <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">Edit Player Details</h3>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Full Name</label>
              <input required value={playerNameDraft} onChange={(e) => setPlayerNameDraft(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Phone</label>
              <input value={playerPhoneDraft} onChange={(e) => setPlayerPhoneDraft(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm" />
            </div>
            <div>
              <label className="block text-xs text-[#A1A1AA] mb-1">Free Fire UID</label>
              <input value={playerUidDraft} onChange={(e) => setPlayerUidDraft(e.target.value)} className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm font-mono" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditPlayer(null)} className="px-4 py-2 text-xs border border-[#27272F] rounded-lg">Cancel</button>
              <button type="submit" disabled={busy} className="px-5 py-2 text-xs font-semibold bg-[#F5B82E] text-[#08080A] rounded-lg">Save Player</button>
            </div>
          </form>
        </div>
      )}

      {/* View Registration Modal */}
      {viewReg && (
        <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-[#111114] border border-[#27272F] rounded-2xl p-6 space-y-3">
            <div className="flex items-start justify-between">
              <div>
                <div className="text-xs font-mono text-[#F5B82E]">{viewReg.registrationCode}</div>
                <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">{viewReg.teamName}</h3>
              </div>
              <button type="button" onClick={() => setViewReg(null)} className="p-1 text-[#A1A1AA] hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="text-xs space-y-2 text-[#D4D4D8]">
              <div><span className="text-[#71717A]">Tournament:</span> {viewReg.tournamentName}</div>
              <div><span className="text-[#71717A]">Captain:</span> {viewReg.captainName || '—'} ({viewReg.captainEmail || viewReg.captainPhone || '—'})</div>
              <div><span className="text-[#71717A]">Entry Fee:</span> {formatINR(viewReg.entryFee)}</div>
              <div><span className="text-[#71717A]">Payment Status:</span> {viewReg.paymentStatus}</div>
              <div><span className="text-[#71717A]">Approval Status:</span> {viewReg.approvalStatus}</div>
              {viewReg.rejectionReason && (
                <div className="p-2.5 rounded bg-[#DC2626]/15 border border-[#DC2626]/30 text-[#FCA5A5]">
                  Reason: {viewReg.rejectionReason}
                </div>
              )}
              <div><span className="text-[#71717A]">Submitted:</span> {formatDate(viewReg.createdAt)}</div>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTeamTarget)}
        title={deleteTeamTarget?.hasDeps ? 'Mark Team as Removed' : 'Delete Team'}
        message={
          deleteTeamTarget?.hasDeps
            ? `"${deleteTeamTarget.team.name}" has tournament registration or payment history. It will be marked Removed to keep audit trails intact.`
            : `Permanently delete team "${deleteTeamTarget?.team.name || ''}"?`
        }
        confirmLabel={deleteTeamTarget?.hasDeps ? 'Mark Removed' : 'Delete Team'}
        tone={deleteTeamTarget?.hasDeps ? 'warning' : 'danger'}
        busy={busy}
        onCancel={() => setDeleteTeamTarget(null)}
        onConfirm={() => void confirmDeleteTeam()}
      />

      <ConfirmModal
        open={Boolean(suspendTarget)}
        title={suspendTarget?.suspended ? 'Reactivate Player Account' : 'Suspend Player Account'}
        message={
          suspendTarget?.suspended
            ? `Reactivate "${suspendTarget.fullName}" so they can participate again?`
            : `Suspend "${suspendTarget?.fullName || ''}"? Their historical records remain preserved.`
        }
        confirmLabel={suspendTarget?.suspended ? 'Reactivate' : 'Suspend Player'}
        tone={suspendTarget?.suspended ? 'gold' : 'warning'}
        requireReason={!suspendTarget?.suspended}
        reasonLabel="Suspension reason"
        busy={busy}
        onCancel={() => setSuspendTarget(null)}
        onConfirm={(reason) => void confirmSuspendPlayer(reason)}
      />

      <ConfirmModal
        open={Boolean(deletePlayerTarget)}
        title="Delete Player Profile"
        message={`Delete the Firestore profile record for "${deletePlayerTarget?.fullName || ''}" (${deletePlayerTarget?.email || ''})?`}
        confirmLabel="Delete Profile"
        tone="danger"
        busy={busy}
        onCancel={() => setDeletePlayerTarget(null)}
        onConfirm={() => void confirmDeletePlayer()}
      />

      <ConfirmModal
        open={Boolean(rejectRegTarget)}
        title="Reject Registration"
        message={`Reject "${rejectRegTarget?.teamName || ''}" from "${rejectRegTarget?.tournamentName || ''}"?`}
        confirmLabel="Reject Registration"
        tone="danger"
        requireReason
        reasonLabel="Rejection reason (sent to captain)"
        busy={busy}
        onCancel={() => setRejectRegTarget(null)}
        onConfirm={(reason) => void confirmRejectReg(reason)}
      />

      <ConfirmModal
        open={Boolean(cancelRegTarget)}
        title="Cancel Registration"
        message={`Cancel registration ${cancelRegTarget?.registrationCode || ''}?`}
        confirmLabel="Cancel Registration"
        tone="warning"
        requireReason
        reasonLabel="Cancellation reason"
        busy={busy}
        onCancel={() => setCancelRegTarget(null)}
        onConfirm={(reason) => void confirmCancelReg(reason)}
      />

      <ConfirmModal
        open={Boolean(deleteRegTarget)}
        title="Remove Registration Record"
        message={`Permanently remove registration ${deleteRegTarget?.registrationCode || ''} (${deleteRegTarget?.teamName || ''})? Use this only for duplicate or test entries.`}
        confirmLabel="Remove Registration"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteRegTarget(null)}
        onConfirm={() => void confirmDeleteReg()}
      />
    </AdminLayout>
  );
}
