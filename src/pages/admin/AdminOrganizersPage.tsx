import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  ArrowLeftRight,
  Award,
  Check,
  CheckCircle2,
  Eye,
  History,
  PauseCircle,
  PlayCircle,
  ShieldOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AdminLayout } from '../../components/AdminLayout';
import { ConfirmModal } from '../../components/ConfirmModal';
import { useAuth } from '../../context/AuthContext';
import { logAdminAction } from '../../lib/adminAudit';
import { db, makeSafeId } from '../../lib/firebase';
import { formatDate, formatINR } from '../../lib/scoring';
import type {
  OrganizerApplication,
  OrganizerLog,
  OrganizerRecord,
  Tournament,
} from '../../lib/types';

type Tab = 'applications' | 'organizers' | 'logs';

export function AdminOrganizersPage() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('applications');
  const [applications, setApplications] = useState<OrganizerApplication[]>([]);
  const [organizers, setOrganizers] = useState<OrganizerRecord[]>([]);
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [logs, setLogs] = useState<OrganizerLog[]>([]);
  const [logFilter, setLogFilter] = useState('');

  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Confirm modals
  const [approveApp, setApproveApp] = useState<OrganizerApplication | null>(null);
  const [rejectApp, setRejectApp] = useState<OrganizerApplication | null>(null);
  const [suspendApp, setSuspendApp] = useState<OrganizerApplication | null>(null);
  const [orgAction, setOrgAction] = useState<{
    org: OrganizerRecord;
    mode: 'suspend' | 'reactivate' | 'revoke';
  } | null>(null);

  // View tournaments per organizer
  const [inspectOrg, setInspectOrg] = useState<OrganizerRecord | null>(null);

  // Transfer Ownership modal
  const [transferTour, setTransferTour] = useState<Tournament | null>(null);
  const [transferTargetUid, setTransferTargetUid] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [appSnap, orgSnap, tSnap, lSnap] = await Promise.all([
        getDocs(query(collection(db, 'organizerApplications'), limit(100))),
        getDocs(query(collection(db, 'organizers'), limit(100))),
        getDocs(query(collection(db, 'tournaments'), limit(120))),
        getDocs(query(collection(db, 'organizerLogs'), limit(150))),
      ]);
      setApplications(
        appSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as OrganizerApplication)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
      setOrganizers(
        orgSnap.docs
          .map((d) => ({ ...d.data(), uid: d.id }) as OrganizerRecord)
          .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
      );
      setTournaments(
        tSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as Tournament)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
      setLogs(
        lSnap.docs
          .map((d) => ({ id: d.id, ...d.data() }) as OrganizerLog)
          .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load organizer management data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const pendingAppsCount = applications.filter((a) => a.status === 'Pending').length;
  const activeOrganizers = useMemo(
    () => organizers.filter((o) => o.status === 'active'),
    [organizers],
  );

  const tournamentsByOrg = useMemo(() => {
    const map: Record<string, Tournament[]> = {};
    for (const t of tournaments) {
      const key = t.organizerId || '';
      if (!key) continue;
      if (!map[key]) map[key] = [];
      map[key].push(t);
    }
    return map;
  }, [tournaments]);

  const filteredLogs = useMemo(() => {
    const q = logFilter.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter(
      (l) =>
        (l.actorEmail || '').toLowerCase().includes(q) ||
        (l.actorName || '').toLowerCase().includes(q) ||
        (l.action || '').toLowerCase().includes(q) ||
        (l.summary || '').toLowerCase().includes(q),
    );
  }, [logs, logFilter]);

  const handleApproveApp = async () => {
    if (!approveApp || !user) return;
    setBusy(true);
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, 'organizers', approveApp.applicantUid), {
        uid: approveApp.applicantUid,
        email: approveApp.email,
        fullName: approveApp.fullName,
        status: 'active',
        approvedBy: user.uid,
        approvedByEmail: user.email || '',
        approvedAt: now,
        updatedAt: now,
      });

      const profRef = doc(db, 'profiles', approveApp.applicantUid);
      const profSnap = await getDoc(profRef);
      if (profSnap.exists()) {
        await updateDoc(profRef, { role: 'organizer', updatedAt: now });
      }

      await updateDoc(doc(db, 'organizerApplications', approveApp.id), {
        status: 'Approved',
        reviewedBy: user.uid,
        reviewedByEmail: user.email || '',
        reviewedAt: now,
        updatedAt: now,
      });

      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: approveApp.applicantUid,
        title: 'Organizer Role Approved!',
        message: 'Congratulations! Your Tournament Organizer application was approved. Sign in or open the Organizer Portal to submit tournament proposals.',
        category: 'Account',
        read: false,
        createdAt: now,
      });

      await logAdminAction(
        'APPROVE_ORGANIZER',
        'organizer',
        `Approved Tournament Organizer role for ${approveApp.fullName} (${approveApp.email})`,
        approveApp.applicantUid,
      );

      setNotice(`Approved ${approveApp.fullName} as an active Tournament Organizer.`);
      setApproveApp(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to approve organizer application.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectApp = async (reason: string) => {
    if (!rejectApp || !user) return;
    setBusy(true);
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'organizerApplications', rejectApp.id), {
        status: 'Rejected',
        rejectionReason: reason,
        reviewedBy: user.uid,
        reviewedByEmail: user.email || '',
        reviewedAt: now,
        updatedAt: now,
      });
      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: rejectApp.applicantUid,
        title: 'Organizer Application Rejected',
        message: `Your Tournament Organizer application was not approved. Reason: ${reason}`,
        category: 'Account',
        read: false,
        createdAt: now,
      });
      await logAdminAction(
        'REJECT_ORGANIZER_APP',
        'organizerApplication',
        `Rejected organizer application for ${rejectApp.fullName}: ${reason}`,
        rejectApp.id,
      );
      setNotice(`Rejected application from ${rejectApp.fullName}.`);
      setRejectApp(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reject application.');
    } finally {
      setBusy(false);
    }
  };

  const handleSuspendApp = async (reason: string) => {
    if (!suspendApp || !user) return;
    setBusy(true);
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'organizerApplications', suspendApp.id), {
        status: 'Suspended',
        rejectionReason: reason,
        reviewedBy: user.uid,
        reviewedByEmail: user.email || '',
        reviewedAt: now,
        updatedAt: now,
      });
      const orgRef = doc(db, 'organizers', suspendApp.applicantUid);
      const orgSnap = await getDoc(orgRef);
      if (orgSnap.exists()) {
        await updateDoc(orgRef, { status: 'suspended', reason, updatedAt: now });
      }
      await logAdminAction(
        'SUSPEND_ORGANIZER_APP',
        'organizerApplication',
        `Suspended organizer application for ${suspendApp.fullName}: ${reason}`,
        suspendApp.id,
      );
      setNotice(`Suspended ${suspendApp.fullName}.`);
      setSuspendApp(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to suspend applicant.');
    } finally {
      setBusy(false);
    }
  };

  const handleOrganizerStatusChange = async (reason: string) => {
    if (!orgAction || !user) return;
    setBusy(true);
    setError('');
    setNotice('');
    const { org, mode } = orgAction;
    const now = new Date().toISOString();
    const nextStatus =
      mode === 'suspend' ? 'suspended' : mode === 'reactivate' ? 'active' : 'revoked';
    try {
      await updateDoc(doc(db, 'organizers', org.uid), {
        status: nextStatus,
        reason: reason || `Updated by Super Admin (${mode})`,
        updatedAt: now,
      });

      const profRef = doc(db, 'profiles', org.uid);
      const profSnap = await getDoc(profRef);
      if (profSnap.exists()) {
        await updateDoc(profRef, {
          role: mode === 'reactivate' ? 'organizer' : 'player',
          updatedAt: now,
        });
      }

      await setDoc(doc(db, 'notifications', makeSafeId('ntf')), {
        recipientUid: org.uid,
        title:
          mode === 'reactivate'
            ? 'Organizer Access Restored'
            : mode === 'suspend'
              ? 'Organizer Access Suspended'
              : 'Organizer Role Revoked',
        message:
          mode === 'reactivate'
            ? 'Your Tournament Organizer permissions have been reactivated by Super Admin.'
            : `Your Tournament Organizer role has been ${nextStatus}. ${reason ? `Reason: ${reason}` : ''}`,
        category: 'Account',
        read: false,
        createdAt: now,
      });

      await logAdminAction(
        `${mode.toUpperCase()}_ORGANIZER`,
        'organizer',
        `Set organizer ${org.fullName} (${org.email}) to ${nextStatus}${reason ? `: ${reason}` : ''}`,
        org.uid,
      );

      setNotice(`Organizer "${org.fullName}" is now ${nextStatus}.`);
      setOrgAction(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update organizer status.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransferOwnership = async () => {
    if (!transferTour || !transferTargetUid || !user) return;
    setBusy(true);
    setError('');
    setNotice('');
    const now = new Date().toISOString();
    const isToSuperAdmin = transferTargetUid === user.uid;
    const targetOrg = activeOrganizers.find((o) => o.uid === transferTargetUid);
    const nextName = isToSuperAdmin ? 'Super Admin' : targetOrg?.fullName || 'Organizer';
    try {
      await updateDoc(doc(db, 'tournaments', transferTour.id), {
        organizerId: transferTargetUid,
        organizerName: nextName,
        organizerType: isToSuperAdmin ? 'admin' : 'player',
        updatedAt: now,
      });

      await logAdminAction(
        'TRANSFER_TOURNAMENT_OWNERSHIP',
        'tournament',
        `Transferred "${transferTour.name}" ownership to ${nextName} (${transferTargetUid})`,
        transferTour.id,
      );

      setNotice(`Transferred "${transferTour.name}" ownership to ${nextName}.`);
      setTransferTour(null);
      setTransferTargetUid('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to transfer tournament ownership.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminLayout title="Organizers & Applications">
      <div className="space-y-6">
        {notice && (
          <div className="p-3.5 rounded-xl bg-[#16A34A]/15 border border-[#16A34A]/35 text-sm text-[#86EFAC] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" /> {notice}</span>
            <button type="button" onClick={() => setNotice('')}><X className="w-4 h-4" /></button>
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-[#DC2626]/15 border border-[#DC2626]/35 text-sm text-[#FCA5A5] flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</span>
            <button type="button" onClick={() => setError('')}><X className="w-4 h-4" /></button>
          </div>
        )}

        {/* KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            { label: 'Pending Applications', value: pendingAppsCount, gold: true },
            { label: 'Active Organizers', value: activeOrganizers.length, green: true },
            { label: 'Total Organizers (incl. Past)', value: organizers.length },
            { label: 'Activity Log Entries', value: logs.length },
          ].map((k) => (
            <div key={k.label} className="bg-[#111114] border border-[#27272F] rounded-xl p-5">
              <div className="text-xs text-[#A1A1AA]">{k.label}</div>
              <div
                className={`font-display text-3xl font-bold tabular-nums mt-1 ${
                  k.gold ? 'text-[#F5B82E]' : k.green ? 'text-[#4ADE80]' : 'text-[#F5F5F7]'
                }`}
              >
                {loading ? '—' : k.value}
              </div>
            </div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('applications')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold ${
              tab === 'applications'
                ? 'bg-[#F5B82E] text-[#08080A]'
                : 'bg-[#111114] border border-[#27272F] text-[#A1A1AA] hover:text-white'
            }`}
          >
            <Award className="w-3.5 h-3.5" /> Applications ({pendingAppsCount} pending)
          </button>
          <button
            type="button"
            onClick={() => setTab('organizers')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold ${
              tab === 'organizers'
                ? 'bg-[#F5B82E] text-[#08080A]'
                : 'bg-[#111114] border border-[#27272F] text-[#A1A1AA] hover:text-white'
            }`}
          >
            Active &amp; Past Organizers ({organizers.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('logs')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold ${
              tab === 'logs'
                ? 'bg-[#F5B82E] text-[#08080A]'
                : 'bg-[#111114] border border-[#27272F] text-[#A1A1AA] hover:text-white'
            }`}
          >
            <History className="w-3.5 h-3.5" /> Activity Logs ({logs.length})
          </button>
        </div>

        {/* TAB 1: APPLICATIONS */}
        {tab === 'applications' && (
          <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                  <th className="py-3 px-4 text-left">Applicant</th>
                  <th className="py-3 px-3 text-left">Gaming &amp; Organizing Experience</th>
                  <th className="py-3 px-3 text-left">Reason</th>
                  <th className="py-3 px-3 text-left">Status</th>
                  <th className="py-3 px-4 text-right">Decision</th>
                </tr>
              </thead>
              <tbody>
                {applications.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-10 text-center text-[#71717A]">
                      No organizer applications submitted yet.
                    </td>
                  </tr>
                ) : (
                  applications.map((a) => (
                    <tr key={a.id} className="border-b border-[#1E1E25] last:border-b-0 align-top">
                      <td className="py-3.5 px-4 text-xs">
                        <div className="font-semibold text-[#F5F5F7]">{a.fullName}</div>
                        <div className="text-[#A1A1AA]">{a.email}</div>
                        <div className="text-[#71717A]">{a.phone}</div>
                        <div className="text-[10px] text-[#71717A] mt-1">{formatDate(a.createdAt)}</div>
                      </td>
                      <td className="py-3.5 px-3 text-xs max-w-[260px]">
                        <div className="text-[#D4D4D8]"><span className="text-[#71717A]">Gaming:</span> {a.gamingExperience}</div>
                        <div className="text-[#D4D4D8] mt-1"><span className="text-[#71717A]">Events:</span> {a.organizingExperience}</div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-[#A1A1AA] max-w-[240px]">
                        {a.reason}
                        {a.rejectionReason && (
                          <div className="text-[10px] text-[#FCA5A5] mt-1">Note: {a.rejectionReason}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs">
                        <span
                          className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            a.status === 'Approved'
                              ? 'bg-[#16A34A]/15 text-[#4ADE80] border-[#16A34A]/30'
                              : a.status === 'Rejected'
                                ? 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/30'
                                : a.status === 'Suspended'
                                  ? 'bg-[#FB923C]/15 text-[#FB923C] border-[#FB923C]/30'
                                  : 'bg-[#F5B82E]/15 text-[#FDE68A] border-[#F5B82E]/30'
                          }`}
                        >
                          {a.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        {a.status === 'Pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => setApproveApp(a)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#F5B82E] text-[#08080A] font-semibold text-xs"
                            >
                              <Check className="w-3.5 h-3.5" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => setRejectApp(a)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#DC2626]/45 text-[#EF4444] text-xs"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {a.status !== 'Suspended' && (
                          <button
                            type="button"
                            onClick={() => setSuspendApp(a)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#FB923C]/40 text-[#FB923C] text-xs"
                          >
                            <PauseCircle className="w-3.5 h-3.5" /> Suspend
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 2: ORGANIZERS & TOURNAMENT OWNERSHIP */}
        {tab === 'organizers' && (
          <div className="space-y-6">
            <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-xs text-[#A1A1AA]">
                    <th className="py-3 px-4 text-left">Organizer</th>
                    <th className="py-3 px-3 text-left">Status</th>
                    <th className="py-3 px-3 text-right">Tournaments</th>
                    <th className="py-3 px-3 text-left">Approved</th>
                    <th className="py-3 px-4 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {organizers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-10 text-center text-[#71717A]">
                        No Tournament Organizers approved yet.
                      </td>
                    </tr>
                  ) : (
                    organizers.map((o) => {
                      const count = (tournamentsByOrg[o.uid] || []).length;
                      return (
                        <tr key={o.uid} className="border-b border-[#1E1E25] last:border-b-0 hover:bg-[#17171C]">
                          <td className="py-3 px-4 text-xs">
                            <div className="font-semibold text-[#F5F5F7]">{o.fullName}</div>
                            <div className="text-[#71717A]">{o.email}</div>
                            {o.reason && <div className="text-[10px] text-[#FB923C] mt-0.5">{o.reason}</div>}
                          </td>
                          <td className="py-3 px-3 text-xs">
                            <span
                              className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold uppercase ${
                                o.status === 'active'
                                  ? 'bg-[#16A34A]/15 text-[#4ADE80] border-[#16A34A]/30'
                                  : o.status === 'suspended'
                                    ? 'bg-[#FB923C]/15 text-[#FB923C] border-[#FB923C]/30'
                                    : 'bg-[#DC2626]/15 text-[#FCA5A5] border-[#DC2626]/30'
                              }`}
                            >
                              {o.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-right font-mono text-xs tabular-nums">{count}</td>
                          <td className="py-3 px-3 text-xs text-[#A1A1AA]">{formatDate(o.approvedAt)}</td>
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                            <button
                              type="button"
                              onClick={() => setInspectOrg(o)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#27272F] text-[#D4D4D8] hover:border-[#F5B82E] text-xs"
                            >
                              <Eye className="w-3.5 h-3.5" /> Tournaments
                            </button>
                            {o.status === 'active' ? (
                              <button
                                type="button"
                                onClick={() => setOrgAction({ org: o, mode: 'suspend' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#FB923C]/40 text-[#FB923C] text-xs"
                              >
                                <PauseCircle className="w-3.5 h-3.5" /> Suspend
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setOrgAction({ org: o, mode: 'reactivate' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#16A34A]/40 text-[#4ADE80] text-xs"
                              >
                                <PlayCircle className="w-3.5 h-3.5" /> Reactivate
                              </button>
                            )}
                            {o.status !== 'revoked' && (
                              <button
                                type="button"
                                onClick={() => setOrgAction({ org: o, mode: 'revoke' })}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#DC2626]/40 text-[#EF4444] text-xs"
                              >
                                <ShieldOff className="w-3.5 h-3.5" /> Revoke
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {inspectOrg && (
              <div className="bg-[#111114] border border-[#F5B82E]/30 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">
                    Tournaments Owned by {inspectOrg.fullName}
                  </h3>
                  <button type="button" onClick={() => setInspectOrg(null)} className="p-1 text-[#A1A1AA] hover:text-white"><X className="w-5 h-5" /></button>
                </div>
                {(tournamentsByOrg[inspectOrg.uid] || []).length === 0 ? (
                  <p className="text-sm text-[#71717A]">No tournaments assigned to this organizer.</p>
                ) : (
                  <div className="divide-y divide-[#1E1E25]">
                    {(tournamentsByOrg[inspectOrg.uid] || []).map((t) => (
                      <div key={t.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm">
                        <div>
                          <div className="font-semibold text-[#F5F5F7]">{t.name}</div>
                          <div className="text-xs text-[#71717A]">
                            {formatDate(t.tournamentDate)} · {formatINR(t.prizePool)} · {t.status}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setTransferTour(t);
                            setTransferTargetUid(user?.uid || '');
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#F5B82E]/40 text-[#F5B82E] text-xs"
                        >
                          <ArrowLeftRight className="w-3.5 h-3.5" /> Transfer Ownership
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Quick ownership transfer list for all tournaments */}
            <div className="bg-[#111114] border border-[#27272F] rounded-xl p-6 space-y-3">
              <h3 className="font-display text-2xl font-bold text-[#F5F5F7]">Transfer Tournament Ownership</h3>
              <p className="text-xs text-[#71717A]">Reassign any tournament to another active organizer or back to Super Admin.</p>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-[#27272F] text-[#A1A1AA]">
                      <th className="py-2.5 px-3 text-left">Tournament</th>
                      <th className="py-2.5 px-3 text-left">Current Owner</th>
                      <th className="py-2.5 px-3 text-left">Status</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {tournaments.slice(0, 30).map((t) => (
                      <tr key={t.id} className="border-b border-[#1E1E25] last:border-b-0">
                        <td className="py-2.5 px-3 font-medium text-[#F5F5F7]">{t.name}</td>
                        <td className="py-2.5 px-3 text-[#D4D4D8]">
                          {t.organizerName || (t.organizerType === 'admin' ? 'Super Admin' : t.organizerId || 'Admin')}
                        </td>
                        <td className="py-2.5 px-3 text-[#F5B82E]">{t.status}</td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setTransferTour(t);
                              setTransferTargetUid(user?.uid || '');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#27272F] hover:border-[#F5B82E] text-[#F5B82E]"
                          >
                            <ArrowLeftRight className="w-3 h-3" /> Transfer
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: IMMUTABLE ORGANIZER ACTIVITY LOGS */}
        {tab === 'logs' && (
          <div className="space-y-4">
            <input
              value={logFilter}
              onChange={(e) => setLogFilter(e.target.value)}
              placeholder="Filter logs by organizer name, email, action, or summary..."
              className="w-full max-w-md px-3.5 py-2.5 bg-[#111114] border border-[#27272F] rounded-lg text-sm"
            />
            <div className="bg-[#111114] border border-[#27272F] rounded-xl overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#27272F] bg-[#0C0C0F] text-[#A1A1AA]">
                    <th className="py-3 px-4 text-left">Timestamp</th>
                    <th className="py-3 px-3 text-left">Organizer</th>
                    <th className="py-3 px-3 text-left">Action</th>
                    <th className="py-3 px-4 text-left">Summary</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.length === 0 ? (
                    <tr><td colSpan={4} className="py-10 text-center text-[#71717A]">No organizer activity logs found.</td></tr>
                  ) : (
                    filteredLogs.map((l) => (
                      <tr key={l.id} className="border-b border-[#1E1E25] last:border-b-0">
                        <td className="py-2.5 px-4 text-[#71717A] whitespace-nowrap">{formatDate(l.createdAt)}</td>
                        <td className="py-2.5 px-3">
                          <div className="text-[#F5F5F7] font-medium">{l.actorName || 'Organizer'}</div>
                          <div className="text-[#71717A]">{l.actorEmail}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[#F5B82E] whitespace-nowrap">{l.action}</td>
                        <td className="py-2.5 px-4 text-[#D4D4D8]">{l.summary}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Confirm Modals */}
      <ConfirmModal
        open={Boolean(approveApp)}
        title="Approve Tournament Organizer"
        message={`Grant Tournament Organizer permissions to ${approveApp?.fullName || ''} (${approveApp?.email || ''})? They will gain access to the separate Organizer Portal only — NOT the Admin Portal, payment verification, room IDs, or scoring.`}
        confirmLabel="Approve Organizer"
        tone="gold"
        busy={busy}
        onCancel={() => setApproveApp(null)}
        onConfirm={() => void handleApproveApp()}
      />

      <ConfirmModal
        open={Boolean(rejectApp)}
        title="Reject Organizer Application"
        message={`Reject the organizer application from ${rejectApp?.fullName || ''}?`}
        confirmLabel="Reject Application"
        tone="danger"
        requireReason
        reasonLabel="Rejection reason (sent to applicant)"
        busy={busy}
        onCancel={() => setRejectApp(null)}
        onConfirm={(reason) => void handleRejectApp(reason)}
      />

      <ConfirmModal
        open={Boolean(suspendApp)}
        title="Suspend Applicant"
        message={`Suspend ${suspendApp?.fullName || ''}'s organizer application and disable organizer access if currently active?`}
        confirmLabel="Suspend"
        tone="warning"
        requireReason
        busy={busy}
        onCancel={() => setSuspendApp(null)}
        onConfirm={(reason) => void handleSuspendApp(reason)}
      />

      <ConfirmModal
        open={Boolean(orgAction)}
        title={
          orgAction?.mode === 'suspend'
            ? 'Suspend Organizer'
            : orgAction?.mode === 'reactivate'
              ? 'Reactivate Organizer'
              : 'Revoke Organizer Role'
        }
        message={`Change ${orgAction?.org.fullName || ''}'s organizer status to ${orgAction?.mode === 'reactivate' ? 'active' : orgAction?.mode === 'suspend' ? 'suspended' : 'revoked'}?`}
        confirmLabel={
          orgAction?.mode === 'suspend'
            ? 'Suspend Organizer'
            : orgAction?.mode === 'reactivate'
              ? 'Reactivate'
              : 'Revoke Role'
        }
        tone={orgAction?.mode === 'reactivate' ? 'gold' : orgAction?.mode === 'suspend' ? 'warning' : 'danger'}
        requireReason={orgAction?.mode !== 'reactivate'}
        busy={busy}
        onCancel={() => setOrgAction(null)}
        onConfirm={(reason) => void handleOrganizerStatusChange(reason)}
      />

      <ConfirmModal
        open={Boolean(transferTour)}
        title="Transfer Tournament Ownership"
        message={`Choose the new owner for "${transferTour?.name || ''}".`}
        confirmLabel="Transfer Ownership"
        tone="gold"
        busy={busy}
        onCancel={() => setTransferTour(null)}
        onConfirm={() => void handleTransferOwnership()}
      >
        <div className="space-y-1.5">
          <label className="block text-xs text-[#A1A1AA]">New Owner</label>
          <select
            value={transferTargetUid}
            onChange={(e) => setTransferTargetUid(e.target.value)}
            className="w-full px-3.5 py-2.5 bg-[#08080A] border border-[#27272F] rounded-lg text-sm text-[#F5F5F7]"
          >
            {user && <option value={user.uid}>Super Admin ({user.email})</option>}
            {activeOrganizers.map((o) => (
              <option key={o.uid} value={o.uid}>
                {o.fullName} ({o.email})
              </option>
            ))}
          </select>
        </div>
      </ConfirmModal>
    </AdminLayout>
  );
}
